"""Pictures: kept in extracted articles, picked as thumbnails, backfilled."""
from app import extract, store, worker
from app.extract import BookmarkMeta, Extracted

_PARA = (
    "A platform is a product whose only customers are engineers, and engineers "
    "are the most ruthless users alive: they will route around anything slower."
)


def _html(og: str | None = None) -> str:
    body = "".join(f"<p>{_PARA} (Point {i}.)</p>" for i in range(8))
    meta = f'<meta property="og:image" content="{og}">' if og else ""
    return f"""<!doctype html><html><head><title>Pictures</title>{meta}</head><body><article>
    <h1>Pictures</h1>{body}
    <figure><img src="/img/diagram.jpg" alt="A diagram"><figcaption>The diagram</figcaption></figure>
    <img src="https://ex.com/pixel.gif?u=1" alt="">
    <img data-src="https://cdn.ex.com/lazy.png" src="data:image/gif;base64,R0lGOD" alt="lazy">
    <p>{_PARA} (Ending.)</p></article></body></html>"""


def test_extract_keeps_article_images_as_absolute_markdown():
    r = extract.extract_from_html(_html(), "https://ex.com/post/1")
    assert "![A diagram](https://ex.com/img/diagram.jpg)" in r.content_text
    assert "pixel.gif" not in r.content_text
    assert "data:image" not in r.content_text
    # The first picture stands in for a missing og:image.
    assert r.image == "https://ex.com/img/diagram.jpg"


def test_extract_prefers_og_image_and_words_exclude_image_syntax():
    with_imgs = extract.extract_from_html(_html("https://ex.com/og.jpg"), "https://ex.com/post/1")
    assert with_imgs.image == "https://ex.com/og.jpg"
    text_only = extract._IMAGE_MD.sub(" ", with_imgs.content_text)
    assert with_imgs.word_count == len(text_only.split())


def test_first_image_skips_junk():
    md = "![](data:x) ![](https://a.com/logo.svg) ![](https://a.com/1x1.gif) ![ok](https://a.com/p.jpg \"t\")"
    assert extract.first_image(md) == "https://a.com/p.jpg"
    assert extract.first_image("no pictures") is None


def test_bookmark_metadata_picks_up_a_picture():
    meta = extract.metadata_from_html(_html(), "https://ex.com/post/1")
    assert meta.image == "https://ex.com/img/diagram.jpg"
    meta = extract.metadata_from_html(_html("https://ex.com/og.jpg"), "https://ex.com/post/1")
    assert meta.image == "https://ex.com/og.jpg"


def test_apply_bookmark_stores_image(conn):
    item_id = store.create_item(conn, "https://ex.com/b", "https://ex.com/b", lane="bookmark", job_kind="bookmark")
    store.apply_bookmark(conn, item_id, BookmarkMeta(status="extracted", title="B", image="https://ex.com/b.jpg"), None)
    assert store.list_bookmarks(conn)[0]["image_url"] == "https://ex.com/b.jpg"


def _extracted_item(conn, url, content="old body without pictures", lane="saved"):
    item_id = store.create_item(conn, url, url, lane=lane)
    conn.execute("DELETE FROM jobs")
    conn.execute(
        "UPDATE items SET extraction_status = 'extracted', enrichment_status = 'done', content_text = ? WHERE id = ?",
        (content, item_id),
    )
    return item_id


def test_backfill_queues_live_articles_without_pictures(conn):
    plain = _extracted_item(conn, "https://ex.com/1")
    _extracted_item(conn, "https://ex.com/2", content="has ![p](https://ex.com/p.jpg)")
    archived = _extracted_item(conn, "https://ex.com/3")
    conn.execute("UPDATE items SET read_state = 'archived' WHERE id = ?", (archived,))
    highlighted = _extracted_item(conn, "https://ex.com/4")
    conn.execute(
        "INSERT INTO highlights (item_id, quote, start_offset, end_offset) VALUES (?, 'old', 0, 3)", (highlighted,)
    )
    assert store.enqueue_image_backfill(conn) == 1
    assert [r["item_id"] for r in conn.execute("SELECT item_id FROM jobs WHERE kind = 'images'")] == [plain]


def test_images_job_swaps_content_without_reenriching(conn):
    item_id = _extracted_item(conn, "https://ex.com/1")
    store.enqueue_image_backfill(conn)
    conn.commit()
    job = store.claim_next_job(conn)
    assert job["kind"] == "images"
    worker.process_job(
        conn, job,
        fetch_and_extract=lambda url: Extracted(
            status="extracted", content_text="new body ![p](https://ex.com/p.jpg)", word_count=2,
            reading_minutes=1, image="https://ex.com/og.jpg",
        ),
    )
    row = conn.execute("SELECT content_text, image_url, enrichment_status FROM items WHERE id = ?", (item_id,)).fetchone()
    assert "![p]" in row["content_text"]
    assert row["image_url"] == "https://ex.com/og.jpg"
    assert row["enrichment_status"] == "done"
    assert conn.execute("SELECT COUNT(*) FROM jobs WHERE kind = 'enrich'").fetchone()[0] == 0


def test_images_job_keeps_old_content_when_page_has_no_pictures(conn):
    item_id = _extracted_item(conn, "https://ex.com/1")
    store.apply_images(conn, item_id, content=Extracted(status="extracted", content_text="changed", word_count=1))
    assert conn.execute("SELECT content_text FROM items WHERE id = ?", (item_id,)).fetchone()[0] == "old body without pictures"


def test_backfill_jobs_wait_behind_new_work(conn):
    _extracted_item(conn, "https://ex.com/1")
    store.enqueue_image_backfill(conn)
    store.create_item(conn, "https://ex.com/new", "https://ex.com/new")
    conn.commit()
    assert store.claim_next_job(conn)["kind"] == "extract"
