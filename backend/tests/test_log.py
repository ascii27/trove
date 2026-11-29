from app import store


def _item(conn, url, lane="saved", feed_id=None):
    cur = conn.execute(
        "INSERT INTO items (url_canonical, original_url, lane, feed_id) VALUES (?, ?, ?, ?)", (url, url, lane, feed_id)
    )
    conn.commit()
    return cur.lastrowid


def test_log_and_list_newest_first_with_note(conn):
    a = _item(conn, "https://ex.com/a")
    b = _item(conn, "https://ex.com/b")
    assert store.log_item(conn, a, "  ")
    conn.execute("UPDATE items SET logged_at = '2026-11-01 08:00:00' WHERE id = ?", (a,))
    assert store.log_item(conn, b, "Great point about queues")
    conn.commit()
    log = store.list_log(conn)
    assert [i["id"] for i in log] == [b, a]
    assert log[0]["log_note"] == "Great point about queues"
    assert log[1]["log_note"] is None  # blank note stored as none
    assert log[0]["highlight_count"] == 0 and log[0]["topics"] == []


def test_relogging_keeps_first_date_and_updates_note(conn):
    a = _item(conn, "https://ex.com/a")
    store.log_item(conn, a, "first")
    conn.execute("UPDATE items SET logged_at = '2026-11-01 08:00:00' WHERE id = ?", (a,))
    store.log_item(conn, a, "second")
    conn.commit()
    item = store.get_item(conn, a)
    assert item["logged_at"] == "2026-11-01 08:00:00" and item["log_note"] == "second"


def test_unlog_removes_from_log(conn):
    a = _item(conn, "https://ex.com/a")
    store.log_item(conn, a, None)
    store.unlog_item(conn, a)
    conn.commit()
    assert store.list_log(conn) == []


def test_unsubscribing_keeps_logged_and_highlighted_feed_items(conn):
    fid = conn.execute("INSERT INTO feeds (url, title) VALUES ('https://f.example/feed', 'F')").lastrowid
    gone = _item(conn, "https://f.example/1", "feed", fid)
    logged = _item(conn, "https://f.example/2", "feed", fid)
    marked = _item(conn, "https://f.example/3", "feed", fid)
    store.log_item(conn, logged, None)
    store.create_highlight(conn, marked, "quote", 0, 5)
    store.delete_feed(conn, fid)
    conn.commit()
    left = {r["id"] for r in conn.execute("SELECT id FROM items")}
    assert left == {logged, marked} and gone not in left


def test_log_routes(client):
    item_id = client.post("/api/items", json={"url": "https://ex.com/post"}).json()["item"]["id"]
    r = client.post(f"/api/items/{item_id}/log", json={"note": "Share this one"})
    assert r.status_code == 200 and r.json()["item"]["log_note"] == "Share this one"
    log = client.get("/api/log").json()["items"]
    assert [i["id"] for i in log] == [item_id]
    assert client.delete(f"/api/items/{item_id}/log").json()["item"]["logged_at"] is None
    assert client.get("/api/log").json()["items"] == []
    assert client.post("/api/items/999/log", json={}).status_code == 404


def test_reading_a_saved_article_or_blog_post_logs_it(client):
    from app import db

    with db.cursor() as conn:
        saved = _item(conn, "https://ex.com/saved")
        post = _item(conn, "https://ex.com/post", lane="feed")
        tweet = _item(conn, "https://x.com/a/status/1", lane="x")
    for i in (saved, post, tweet):
        assert client.post(f"/api/items/{i}/read").status_code == 200
    logged = {i["id"] for i in client.get("/api/log").json()["items"]}
    assert logged == {saved, post}  # X posts are skimmed, not logged


def test_first_read_date_sticks_and_unread_removes_it(client):
    from app import db

    with db.cursor() as conn:
        a = _item(conn, "https://ex.com/a")
    client.post(f"/api/items/{a}/read")
    with db.cursor() as conn:
        conn.execute("UPDATE items SET logged_at = '2026-11-01 08:00:00' WHERE id = ?", (a,))
    item = client.post(f"/api/items/{a}/read").json()["item"]
    assert item["logged_at"] == "2026-11-01 08:00:00"
    item = client.post(f"/api/items/{a}/unread").json()["item"]
    assert item["logged_at"] is None
    assert client.get("/api/log").json()["items"] == []


def test_backfill_logs_earlier_reads_once(tmp_path):
    from app import db

    path = str(tmp_path / "old.db")
    db.init_db(path)
    with db.connect(path) as c:
        c.execute("PRAGMA user_version = 0")  # a database from before the log
        rows = [
            ("https://ex.com/read", "saved", "read", "2026-10-02 09:00:00"),
            ("https://ex.com/post", "feed", "read", "2026-10-05 07:30:00"),
            ("https://ex.com/unread", "saved", "unread", "2026-10-06 07:30:00"),
            ("https://x.com/a/status/1", "x", "read", "2026-10-06 07:30:00"),
        ]
        c.executemany(
            "INSERT INTO items (url_canonical, original_url, lane, read_state, date_saved) VALUES (?, ?, ?, ?, ?)",
            [(u, u, lane, rs, ds) for u, lane, rs, ds in rows],
        )
        c.commit()

    db.init_db(path)
    with db.connect(path) as c:
        logged = dict(c.execute("SELECT original_url, logged_at FROM items WHERE logged_at IS NOT NULL").fetchall())
        assert logged == {"https://ex.com/read": "2026-10-02 09:00:00", "https://ex.com/post": "2026-10-05 07:30:00"}
        # Taken out of the log later, it stays out across restarts.
        c.execute("UPDATE items SET logged_at = NULL WHERE original_url = 'https://ex.com/read'")
        c.commit()

    db.init_db(path)
    with db.connect(path) as c:
        assert c.execute("SELECT logged_at FROM items WHERE original_url = 'https://ex.com/read'").fetchone()[0] is None
