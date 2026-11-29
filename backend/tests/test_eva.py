"""The eva changes feed (/api/eva/changes): what hermes polls for saves and reads."""
from __future__ import annotations

import pytest

from app import db, evafeed, store

KEY = "test-eva-key"


def _item(conn, url, lane="saved", enrichment="done", extraction="extracted"):
    cur = conn.execute(
        "INSERT INTO items (url_canonical, original_url, lane, title, summary, enrichment_status, extraction_status) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (url, url, lane, f"Title {url}", f"Summary {url}", enrichment, extraction),
    )
    conn.commit()
    return cur.lastrowid


def _age(conn, seconds=120):
    """Push every change past the 60-second hold."""
    conn.execute("UPDATE eva_changes SET created_at = datetime('now', ?)", (f"-{seconds} seconds",))
    conn.commit()


# ------------------------------------------------------------- recording ----
def test_saves_and_bookmarks_record_but_feed_and_x_do_not(conn):
    a = _item(conn, "https://ex.com/a")
    b = _item(conn, "https://ex.com/b", lane="bookmark")
    _item(conn, "https://ex.com/f", lane="feed")
    _item(conn, "https://x.com/p", lane="x")
    rows = conn.execute("SELECT kind, item_id FROM eva_changes ORDER BY seq").fetchall()
    assert [(r["kind"], r["item_id"]) for r in rows] == [("saved", a), ("saved", b)]


def test_promoting_a_feed_item_records_a_save(conn):
    f = _item(conn, "https://ex.com/f", lane="feed")
    store.promote_to_saved(conn, f)
    conn.commit()
    assert conn.execute("SELECT kind, item_id FROM eva_changes").fetchall()[0]["item_id"] == f


def test_reading_records_once_and_rereading_after_unread_records_again(conn):
    f = _item(conn, "https://ex.com/f", lane="feed")
    store.set_read_state(conn, f, "read")
    store.log_item(conn, f, "note")  # already logged: no second row
    store.set_read_state(conn, f, "unread")
    store.set_read_state(conn, f, "read")
    conn.commit()
    kinds = [r["kind"] for r in conn.execute("SELECT kind FROM eva_changes WHERE item_id = ?", (f,))]
    assert kinds == ["read", "read"]


def test_backfill_orders_history_by_when_it_happened(tmp_path):
    path = str(tmp_path / "old.db")
    db.init_db(path)
    with db.cursor(path) as c:
        for t in ("eva_saved_on_insert", "eva_saved_on_promote", "eva_read_on_log"):
            c.execute(f"DROP TRIGGER {t}")
        c.execute("DROP TABLE eva_changes")  # a DB from before the feed existed
        c.execute(
            "INSERT INTO items (url_canonical, original_url, lane, date_saved, logged_at) VALUES "
            "('a', 'a', 'saved', '2026-01-01 00:00:00', '2026-03-01 00:00:00'), "
            "('b', 'b', 'feed', '2026-02-01 00:00:00', '2026-02-02 00:00:00'), "
            "('c', 'c', 'bookmark', '2026-02-15 00:00:00', NULL)"
        )
        c.execute("PRAGMA user_version = 1")  # before the eva backfill ran
    db.init_db(path)
    with db.cursor(path) as c:
        rows = [(r["kind"], r["item_id"]) for r in c.execute("SELECT kind, item_id FROM eva_changes ORDER BY seq")]
    assert rows == [("saved", 1), ("read", 2), ("saved", 3), ("read", 1)]


# ------------------------------------------------------------------ feed ----
def test_page_shape_and_paging(conn):
    ids = [_item(conn, f"https://ex.com/{n}") for n in range(5)]
    store.set_read_state(conn, ids[0], "read")
    conn.commit()
    _age(conn)

    page = evafeed.changes(conn, after=0, limit=2)
    assert [i["data"]["id"] for i in page["items"]] == ids[:2]
    assert page["more"] is True and page["next"] == page["items"][-1]["seq"]
    first = page["items"][0]
    assert first["kind"] == "saved" and first["occurred_at"].endswith("Z")
    assert first["data"]["summary"] == "Summary https://ex.com/0" and first["data"]["topics"] == []

    page = evafeed.changes(conn, after=page["next"], limit=2)
    assert [i["data"]["id"] for i in page["items"]] == ids[2:4] and page["more"] is True
    page = evafeed.changes(conn, after=page["next"], limit=2)
    assert [(i["kind"], i["data"]["id"]) for i in page["items"]] == [("saved", ids[4]), ("read", ids[0])]
    assert page["more"] is False
    assert page["items"][1]["data"]["read_at"].endswith("Z")

    empty = evafeed.changes(conn, after=page["next"])
    assert empty == {"items": [], "next": page["next"], "more": False}


def test_rows_younger_than_60_seconds_wait(conn):
    _item(conn, "https://ex.com/a")
    assert evafeed.changes(conn)["items"] == []
    _age(conn, 61)
    assert len(evafeed.changes(conn)["items"]) == 1


def test_holds_at_first_item_still_enriching(conn):
    a = _item(conn, "https://ex.com/a")
    b = _item(conn, "https://ex.com/b", enrichment="enriching")
    _item(conn, "https://ex.com/c")
    _age(conn)
    page = evafeed.changes(conn)
    assert [i["data"]["id"] for i in page["items"]] == [a]
    assert page["next"] == page["items"][0]["seq"] and page["more"] is False

    conn.execute("UPDATE items SET enrichment_status = 'failed' WHERE id = ?", (b,))
    conn.commit()
    page = evafeed.changes(conn, after=page["next"])
    assert [i["data"]["id"] for i in page["items"]] == [b, b + 1]
    assert page["items"][0]["data"]["enrichment"] == "failed"


def test_pending_enrichment_holds_but_failed_extraction_does_not(conn):
    a = _item(conn, "https://ex.com/a", enrichment="pending", extraction="pending")
    _age(conn)
    assert evafeed.changes(conn)["items"] == []
    conn.execute("UPDATE items SET extraction_status = 'failed' WHERE id = ?", (a,))
    conn.commit()
    assert [i["data"]["id"] for i in evafeed.changes(conn)["items"]] == [a]


def test_deleted_and_unlogged_items_are_skipped_but_cursor_moves(conn):
    a = _item(conn, "https://ex.com/a")
    b = _item(conn, "https://ex.com/b")
    store.set_read_state(conn, b, "read")
    store.set_read_state(conn, b, "unread")
    store.delete_item(conn, a)
    conn.commit()
    _age(conn)
    page = evafeed.changes(conn)
    assert [(i["kind"], i["data"]["id"]) for i in page["items"]] == [("saved", b)]
    assert page["next"] == conn.execute("SELECT MAX(seq) FROM eva_changes").fetchone()[0]


# ------------------------------------------------------------------ auth ----
@pytest.fixture
def eva_client(client, monkeypatch):
    monkeypatch.setenv("TROVE_EVA_API_KEY", KEY)
    return client


def test_unset_key_returns_503(client, monkeypatch):
    monkeypatch.delenv("TROVE_EVA_API_KEY", raising=False)
    r = client.get("/api/eva/changes", headers={"Authorization": f"Bearer {KEY}"})
    assert r.status_code == 503


@pytest.mark.parametrize("header", [None, "Bearer wrong", f"Basic {KEY}", KEY])
def test_bad_or_missing_key_returns_401(eva_client, header):
    headers = {"Authorization": header} if header else {}
    r = eva_client.get("/api/eva/changes", headers=headers)
    assert r.status_code == 401


def test_good_key_serves_the_feed(eva_client):
    eva_client.post("/api/items", json={"url": "https://ex.com/a"})
    r = eva_client.get("/api/eva/changes?after=0&limit=10", headers={"Authorization": f"Bearer {KEY}"})
    assert r.status_code == 200
    assert r.json() == {"items": [], "next": 0, "more": False}  # too new yet


def test_limit_is_capped_at_200(eva_client):
    r = eva_client.get("/api/eva/changes?limit=201", headers={"Authorization": f"Bearer {KEY}"})
    assert r.status_code == 422

