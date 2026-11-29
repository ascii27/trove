import pytest

from app import feedfetch
from app.feedfetch import Entry, ParsedFeed


@pytest.fixture
def fake_resolve(monkeypatch):
    def _install(parsed: ParsedFeed, feed_url="https://ex.com/feed"):
        monkeypatch.setattr(feedfetch, "resolve_feed", lambda url, **kw: (feed_url, parsed))

    return _install


def _entries(n):
    return [Entry(title=f"Post {i}", link=f"https://ex.com/{i}", summary=f"s{i}", published="2026-07-01") for i in range(n)]


def test_add_feed_and_list(client, fake_resolve):
    fake_resolve(ParsedFeed(title="Ex Blog", site_url="https://ex.com", entries=_entries(3)))
    r = client.post("/api/feeds", json={"url": "https://ex.com"})
    assert r.status_code == 201
    feed = r.json()["feed"]
    assert feed["title"] == "Ex Blog"
    assert feed["unread_count"] == 3

    feeds = client.get("/api/feeds").json()["feeds"]
    assert len(feeds) == 1 and feeds[0]["unread_count"] == 3

    fid = feed["id"]
    items = client.get(f"/api/items?view=feed&feed_id={fid}").json()["items"]
    assert len(items) == 3
    assert all(i["lane"] == "feed" for i in items)


def test_feed_view_without_id_merges_all_feeds(client, monkeypatch):
    parsed = {
        "https://a.com": ("https://a.com/feed", ParsedFeed(title="A", site_url="https://a.com", entries=[
            Entry(title="A1", link="https://a.com/1", summary="", published="2026-07-01")])),
        "https://b.com": ("https://b.com/feed", ParsedFeed(title="B", site_url="https://b.com", entries=[
            Entry(title="B1", link="https://b.com/1", summary="", published="2026-07-02")])),
    }
    monkeypatch.setattr(feedfetch, "resolve_feed", lambda url, **kw: parsed[url])
    client.post("/api/feeds", json={"url": "https://a.com"})
    client.post("/api/feeds", json={"url": "https://b.com"})
    r = client.get("/api/items?view=feed")
    assert r.status_code == 200
    assert {i["title"] for i in r.json()["items"]} == {"A1", "B1"}


def test_feed_view_with_several_ids_merges_just_those(client, monkeypatch):
    parsed = {
        u: (f"{u}/feed", ParsedFeed(title=n, site_url=u, entries=[
            Entry(title=f"{n}1", link=f"{u}/1", summary="", published="2026-07-01")]))
        for u, n in [("https://a.com", "A"), ("https://b.com", "B"), ("https://c.com", "C")]
    }
    monkeypatch.setattr(feedfetch, "resolve_feed", lambda url, **kw: parsed[url])
    ids = [client.post("/api/feeds", json={"url": u}).json()["feed"]["id"] for u in parsed]
    r = client.get(f"/api/items?view=feed&feed_ids={ids[0]},{ids[2]}")
    assert r.status_code == 200
    assert {i["title"] for i in r.json()["items"]} == {"A1", "C1"}
    assert client.get("/api/items?view=feed&feed_ids=1,x").status_code == 422


def test_saved_view_excludes_feed_items(client, fake_resolve):
    fake_resolve(ParsedFeed(title="Ex", site_url=None, entries=_entries(2)))
    client.post("/api/feeds", json={"url": "https://ex.com"})
    client.post("/api/items", json={"url": "https://saved.example.com/x"})
    saved = client.get("/api/items?view=all").json()["items"]
    assert len(saved) == 1 and saved[0]["lane"] == "saved"


def test_open_deferred_item_triggers_load(client, fake_resolve):
    fake_resolve(ParsedFeed(title="Ex", site_url=None, entries=_entries(11)))  # 11th deferred
    fid = client.post("/api/feeds", json={"url": "https://ex.com"}).json()["feed"]["id"]
    items = client.get(f"/api/items?view=feed&feed_id={fid}").json()["items"]
    deferred = [i for i in items if i["extraction_status"] == "deferred"]
    assert deferred, "expected a deferred item"
    opened = client.get(f"/api/items/{deferred[0]['id']}").json()["item"]
    assert opened["extraction_status"] == "pending"  # load kicked off


def test_save_promotes_feed_item(client, fake_resolve):
    fake_resolve(ParsedFeed(title="Ex", site_url=None, entries=_entries(2)))
    fid = client.post("/api/feeds", json={"url": "https://ex.com"}).json()["feed"]["id"]
    item_id = client.get(f"/api/items?view=feed&feed_id={fid}").json()["items"][0]["id"]
    saved = client.post(f"/api/items/{item_id}/save").json()["item"]
    assert saved["lane"] == "saved"
    assert item_id in [i["id"] for i in client.get("/api/items?view=all").json()["items"]]


def test_delete_feed(client, fake_resolve):
    fake_resolve(ParsedFeed(title="Ex", site_url=None, entries=_entries(2)))
    fid = client.post("/api/feeds", json={"url": "https://ex.com"}).json()["feed"]["id"]
    assert client.delete(f"/api/feeds/{fid}").status_code == 200
    assert client.get("/api/feeds").json()["feeds"] == []
    assert client.delete(f"/api/feeds/{fid}").status_code == 404


def test_add_feed_no_feed_found(client, monkeypatch):
    def boom(url, **kw):
        raise feedfetch.FeedError("Couldn't find a feed at that URL.")

    monkeypatch.setattr(feedfetch, "resolve_feed", boom)
    r = client.post("/api/feeds", json={"url": "https://nope.example.com"})
    assert r.status_code == 422


def test_opening_a_feed_item_starts_its_enrichment(client, fake_resolve):
    fake_resolve(ParsedFeed(title="Ex", site_url=None, entries=_entries(2)))
    fid = client.post("/api/feeds", json={"url": "https://ex.com"}).json()["feed"]["id"]
    items = client.get(f"/api/items?view=feed&feed_id={fid}").json()["items"]
    assert all(i["enrichment_status"] == "deferred" for i in items)

    opened = client.get(f"/api/items/{items[0]['id']}").json()["item"]
    assert opened["enrichment_status"] != "deferred"
