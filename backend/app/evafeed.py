"""The eva changes feed: a narrow, read-only stream of what was saved and read,
for hermes (eva's agent) to poll.

Rows come from `eva_changes` (written by triggers, see db.EVA_SCHEMA). A change
is only served once it's older than SETTLE_SECONDS and its item's enrichment
has settled, so hermes sees the summary and topics rather than a bare URL. The
cursor never steps past an item still being enriched: the page stops there and
the next poll picks up from it.
"""
from __future__ import annotations

import sqlite3

from . import store

MAX_LIMIT = 200
SETTLE_SECONDS = 60  # same rule in every app's feed

SAVED_LANES = ("saved", "bookmark")

_ITEM_COLS = (
    "i.id, i.lane, i.title, i.author, i.source, i.original_url, i.publish_date, "
    "i.date_saved, i.summary, i.category, i.source_type, i.enrichment_status, "
    "i.extraction_status, i.reading_minutes, i.logged_at, i.log_note"
)


def _iso(ts: str | None) -> str | None:
    """SQLite's 'YYYY-MM-DD HH:MM:SS' (UTC) → ISO 8601 with a Z."""
    if not ts:
        return ts
    return ts.replace(" ", "T") + ("Z" if len(ts) == 19 else "")


def _settled(row: sqlite3.Row) -> bool:
    """Enrichment has finished or won't happen. 'pending'/'enriching' are still
    coming — unless extraction failed, in which case no enrich job ever runs."""
    if row["enrichment_status"] in ("pending", "enriching"):
        return row["extraction_status"] == "failed"
    return True


def _qualifies(row: sqlite3.Row) -> bool:
    """Is the change still true? Deleted items, and reads since taken back out of
    the log, are skipped (the cursor still moves past them)."""
    if row["id"] is None:
        return False
    if row["kind"] == "saved":
        return row["lane"] in SAVED_LANES
    return row["logged_at"] is not None


def _data(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    data = {
        "id": row["id"],
        "url": row["original_url"],
        "title": row["title"],
        "author": row["author"],
        "source": row["source"],
        "lane": row["lane"],
        "published": row["publish_date"],
        "saved_at": _iso(row["date_saved"]),
        "summary": row["summary"],
        "topics": store._item_topics(conn, row["id"]),
        "category": row["category"],
        "source_type": row["source_type"],
        "reading_minutes": row["reading_minutes"],
        "enrichment": row["enrichment_status"],
    }
    if row["kind"] == "read":
        data["read_at"] = _iso(row["logged_at"])
        data["note"] = row["log_note"]
    return data


def changes(conn: sqlite3.Connection, after: int = 0, limit: int = 100) -> dict:
    """One page of changes after `after`. `next` is the cursor for the following
    call; `more` says another page is ready right now."""
    limit = max(1, min(MAX_LIMIT, limit))
    rows = conn.execute(
        f"SELECT c.seq, c.kind, c.created_at, {_ITEM_COLS} "
        "FROM eva_changes c LEFT JOIN items i ON i.id = c.item_id "
        "WHERE c.seq > ? AND c.created_at <= datetime('now', ?) "
        "ORDER BY c.seq LIMIT ?",
        (after, f"-{SETTLE_SECONDS} seconds", limit + 1),
    ).fetchall()

    items: list[dict] = []
    cursor = after
    held = False
    for row in rows[:limit]:
        if not _qualifies(row):
            cursor = row["seq"]
            continue
        if not _settled(row):
            held = True
            break
        items.append(
            {"seq": row["seq"], "kind": row["kind"], "occurred_at": _iso(row["created_at"]), "data": _data(conn, row)}
        )
        cursor = row["seq"]
    more = not held and len(rows) > limit
    return {"items": items, "next": cursor, "more": more}
