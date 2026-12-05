import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { api } from "../api";
import { bookmark, feed, full, summary, xAccount, xPost } from "./factory";

vi.mock("../api", () => ({
  api: {
    list: vi.fn(),
    get: vi.fn(),
    capture: vi.fn(),
    markRead: vi.fn(),
    markUnread: vi.fn(),
    retry: vi.fn(),
    remove: vi.fn(),
    save: vi.fn(),
    lens: vi.fn(),
    feeds: vi.fn(),
    addFeed: vi.fn(),
    removeFeed: vi.fn(),
    collections: vi.fn(),
    getCollection: vi.fn(),
    createCollection: vi.fn(),
    removeCollection: vi.fn(),
    addToCollection: vi.fn(),
    removeFromCollection: vi.fn(),
    highlights: vi.fn(),
    bookmarks: vi.fn(),
    addTag: vi.fn(),
    removeTag: vi.fn(),
    xStatus: vi.fn(),
    xAccounts: vi.fn(),
    xPosts: vi.fn(),
    followX: vi.fn(),
    unfollowX: vi.fn(),
    refreshX: vi.fn(),
    markXPosts: vi.fn(),
    setXTheme: vi.fn(),
    discover: vi.fn(),
    startDiscover: vi.fn(),
    followSuggestion: vi.fn(),
    dismissSuggestion: vi.fn(),
    paper: vi.fn(),
    printEdition: vi.fn(),
    edition: vi.fn(),
    savePaperSettings: vi.fn(),
    readingLog: vi.fn(),
  },
}));

const mockApi = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockApi.feeds.mockResolvedValue({ feeds: [] });
  mockApi.collections.mockResolvedValue({ collections: [] });
  mockApi.highlights.mockResolvedValue({ highlights: [] });
  mockApi.bookmarks.mockResolvedValue({ bookmarks: [] });
  mockApi.xStatus.mockResolvedValue({ configured: true, mode: "api", message: null });
  mockApi.xAccounts.mockResolvedValue({ accounts: [], unread_count: 0 });
  mockApi.xPosts.mockResolvedValue({ posts: [], unread_count: 0 });
  mockApi.discover.mockResolvedValue(discoverState());
  mockApi.paper.mockResolvedValue(paperState());
  mockApi.readingLog.mockResolvedValue({ items: [] });
});

/** A button in the bottom tab bar / left rail. */
const tab = (name: RegExp) => within(screen.getByRole("navigation", { name: "Sections" })).getByRole("button", { name });

/** Render and go to the Saved tab (the app opens on Today). */
async function openSaved() {
  render(<App />);
  await screen.findByRole("navigation", { name: "Sections" });
  await userEvent.click(tab(/^Saved/));
}

const SETTINGS = { schedule: "off", hour: 6, tz: "UTC", last_scheduled: null };

function paperState(over: Record<string, unknown> = {}) {
  return { editions: [], running: null, latest_id: null, settings: SETTINGS, ...over };
}

function story(id: number, headline: string, over: Record<string, unknown> = {}) {
  return {
    item_id: id, lane: "feed", headline, summary: `Summary of ${headline}.`, original_title: headline,
    source: "Example Weekly", author: null, url: `https://example.com/${id}`, image: null,
    published_at: "2026-11-20T08:00:00", ...over,
  };
}

const EDITION_1 = {
  id: 1, number: 1, status: "done", trigger: "manual", error: null, window_start: "2026-11-17 00:00:00",
  story_count: 3, created_at: "2026-11-20 06:00:00", finished_at: "2026-11-20 06:00:20",
};

function discoverState(over: Record<string, unknown> = {}) {
  return {
    run: null,
    runs: [],
    suggestions: [],
    profile: { topics: ["AI"], feed_count: 2, x_count: 0, collections: [] },
    x_configured: true,
    ...over,
  };
}

const wineBlog = {
  id: 11, run_id: 1, kind: "blog", name: "Wine Folly", url: "https://winefolly.com",
  feed_url: "https://winefolly.com/feed", handle: null, description: "Wine basics, beautifully drawn.",
  reason: "Matches your ask about wine.", topics: ["wine"], status: "new", created_at: "2026-11-14 10:00:00",
};

describe("App", () => {
  it("auto-marks an item read when opened and shows the reader", async () => {
    mockApi.list.mockResolvedValue({ items: [summary({ id: 5, read_state: "unread" })], unread_count: 1 });
    mockApi.get.mockResolvedValue({ item: full({ id: 5, read_state: "unread" }) });
    mockApi.markRead.mockResolvedValue({ item: full({ id: 5, read_state: "read" }), unread_count: 0 });

    await openSaved();
    const card = await screen.findByRole("button", { name: "The anatomy of an internal developer platform" });
    await userEvent.click(card);

    await waitFor(() => expect(mockApi.markRead).toHaveBeenCalledWith(5));
    expect(await screen.findByRole("button", { name: /mark unread/i })).toBeInTheDocument();
  });

  it("captures a URL and surfaces the extracting item in the reader", async () => {
    // initial empty library, then a list containing the new pending item
    mockApi.list
      .mockResolvedValueOnce({ items: [], unread_count: 0 })
      .mockResolvedValue({
        items: [summary({ id: 9, extraction_status: "extracting", enrichment_status: "pending", title: null, summary: null })],
        unread_count: 1,
      });
    mockApi.capture.mockResolvedValue({
      item: summary({ id: 9, extraction_status: "pending", enrichment_status: "pending", title: null, summary: null }),
      duplicate: false,
    });
    mockApi.get.mockResolvedValue({
      item: full({ id: 9, extraction_status: "extracting", enrichment_status: "pending", title: null, summary: null, content_text: null }),
    });

    await openSaved();
    await screen.findByText(/all caught up/i);

    await userEvent.click(screen.getByRole("button", { name: /save a url/i }));
    await userEvent.type(screen.getByLabelText(/url to save/i), "https://example.com/post");
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockApi.capture).toHaveBeenCalledWith("https://example.com/post", "saved"));
    expect(await screen.findByText(/extracting the article/i)).toBeInTheDocument();
  });

  it("orders the Saved tabs To read, Bookmarks, All", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    await openSaved();
    await screen.findByText(/all caught up/i);
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent ?? "");
    const order = ["To read", "Bookmarks", "All"].map((l) => tabs.findIndex((t) => t.startsWith(l)));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  it("opens the Bookmarks view without hitting the item-list endpoint", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.bookmarks.mockResolvedValue({ bookmarks: [bookmark({ id: 3, title: "ripgrep" })] });

    await openSaved();
    await screen.findByText(/all caught up/i);

    mockApi.list.mockClear();
    await userEvent.click(screen.getByRole("tab", { name: /^Bookmarks/ }));

    // the bookmark's title renders as an external link, not a reader item
    const link = await screen.findByRole("link", { name: "ripgrep" });
    expect(link).toHaveAttribute("target", "_blank");
    // switching to Bookmarks must never query the item list (it rejects that view)
    expect(mockApi.list).not.toHaveBeenCalled();
  });

  it("deletes an item and removes it from the list", async () => {
    mockApi.list
      .mockResolvedValueOnce({ items: [summary({ id: 5, title: "Doomed" })], unread_count: 1 })
      .mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.remove.mockResolvedValue({ deleted: true, unread_count: 0 });

    await openSaved();
    await screen.findByRole("button", { name: "Doomed" });

    await userEvent.click(screen.getByRole("button", { name: /delete doomed/i }));
    await userEvent.click(screen.getByRole("button", { name: /^delete$/i }));

    await waitFor(() => expect(mockApi.remove).toHaveBeenCalledWith(5));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Doomed" })).not.toBeInTheDocument());
  });

  it("runs a lens query and shows cross-lane results", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.lens.mockResolvedValue({
      query: "AI",
      items: [summary({ id: 1, lane: "saved", title: "Saved AI piece" }), summary({ id: 2, lane: "feed", title: "Feed AI piece" })],
      saved_count: 1,
      feed_count: 1,
    });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Search" }));
    await userEvent.type(screen.getByLabelText(/search your library/i), "AI");
    await waitFor(() => expect(mockApi.lens).toHaveBeenCalledWith("AI"));
    expect(await screen.findByText(/2 results · 1 saved, 1 from feeds/i)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Saved AI piece" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Feed AI piece" })).toBeInTheDocument();
  });

  it("saves a lens as a collection", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.lens.mockResolvedValue({
      query: "AI",
      items: [summary({ id: 1, lane: "saved" }), summary({ id: 2, lane: "feed" })],
      saved_count: 1,
      feed_count: 1,
    });
    mockApi.createCollection.mockResolvedValue({ collection: { id: 8, name: "AI", query: "AI", item_count: 2 } });
    mockApi.getCollection.mockResolvedValue({ collection: { id: 8, name: "AI", query: "AI", item_count: 2 }, items: [] });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Search" }));
    await userEvent.type(screen.getByLabelText(/search your library/i), "AI");
    await waitFor(() => expect(mockApi.lens).toHaveBeenCalledWith("AI"));

    await userEvent.click(await screen.findByRole("button", { name: /save as collection/i }));
    await userEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockApi.createCollection).toHaveBeenCalledWith("AI", "AI", [1, 2]));
  });

  it("opens on Today's paper", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeInTheDocument();
    expect(tab(/^Today/)).toHaveAttribute("aria-current", "page");
    await waitFor(() => expect(mockApi.paper).toHaveBeenCalled());
  });

  it("adds a blog from Manage blogs", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.feeds
      .mockResolvedValueOnce({ feeds: [] }) // initial
      .mockResolvedValue({ feeds: [feed({ id: 2, title: "Pragmatic Engineer", unread_count: 1 })] });
    mockApi.addFeed.mockResolvedValue({ feed: feed({ id: 2, title: "Pragmatic Engineer" }), duplicate: false });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Feeds/ }));
    await userEvent.click(screen.getByRole("button", { name: /manage blogs/i }));
    const sheet = screen.getByRole("dialog", { name: "Manage blogs" });
    // blogs only — people have their own screen
    expect(within(sheet).queryByRole("region", { name: "People on X" })).not.toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: /add a feed/i }));
    await userEvent.type(within(sheet).getByLabelText(/feed or site url/i), "https://blog.pragmaticengineer.com");
    await userEvent.click(within(sheet).getByRole("button", { name: /^add feed$/i }));

    await waitFor(() => expect(mockApi.addFeed).toHaveBeenCalledWith("https://blog.pragmaticengineer.com"));
    expect(await within(sheet).findByText("Pragmatic Engineer")).toBeInTheDocument();
  });

  it("reads a chosen few blogs, remembers the choice, and goes back to all", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.feeds.mockResolvedValue({
      feeds: [
        feed({ id: 2, title: "Pragmatic Engineer", unread_count: 1 }),
        feed({ id: 3, title: "Chartbook", unread_count: 0 }),
        feed({ id: 4, title: "Granted", unread_count: 2 }),
      ],
    });

    const { unmount } = render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Feeds/ }));
    await waitFor(() => expect(mockApi.list).toHaveBeenCalledWith("feed", undefined));
    await userEvent.click(await screen.findByRole("button", { name: /choose blogs/i }));

    const picker = screen.getByRole("dialog", { name: "Choose blogs" });
    await userEvent.click(within(picker).getByLabelText(/Granted/));
    await userEvent.click(within(picker).getByLabelText(/Chartbook/));
    await userEvent.click(within(picker).getByRole("button", { name: "Show 2 blogs" }));

    await waitFor(() => expect(mockApi.list).toHaveBeenLastCalledWith("feed", [3, 4]));
    expect(screen.getByRole("button", { name: /showing 2 blogs/i })).toHaveTextContent("Chartbook, Granted");

    // The choice survives a reload.
    unmount();
    mockApi.list.mockClear();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Feeds/ }));
    await waitFor(() => expect(mockApi.list).toHaveBeenCalledWith("feed", [3, 4]));

    await userEvent.click(await screen.findByRole("button", { name: "Show all" }));
    await waitFor(() => expect(mockApi.list).toHaveBeenLastCalledWith("feed", undefined));
  });

  it("shows every blog's posts together, grouped by day", async () => {
    const today = new Date().toISOString().slice(0, 19);
    mockApi.feeds.mockResolvedValue({ feeds: [feed({ id: 2, title: "Pragmatic Engineer", unread_count: 1 })] });
    mockApi.list.mockResolvedValue({
      items: [summary({ id: 4, lane: "feed", title: "Fresh post", source: "Pragmatic Engineer", published_at: today })],
      unread_count: 0,
    });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Feeds/ }));
    await waitFor(() => expect(mockApi.list).toHaveBeenCalledWith("feed", undefined));
    const day = await screen.findByRole("region", { name: "Today" });
    expect(within(day).getByRole("button", { name: "Fresh post" })).toBeInTheDocument();
  });

  it("unsubscribes from a blog in Sources after a confirm", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.feeds.mockResolvedValue({ feeds: [feed({ id: 2, title: "Pragmatic Engineer", unread_count: 1 })] });
    mockApi.removeFeed.mockResolvedValue({ deleted: true });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Feeds/ }));
    await userEvent.click(screen.getByRole("button", { name: /manage blogs/i }));
    const sheet = screen.getByRole("dialog", { name: "Manage blogs" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Unsubscribe" }));

    const confirm = await screen.findByRole("dialog", { name: /unsubscribe from pragmatic engineer/i });
    await userEvent.click(within(confirm).getByRole("button", { name: "Unsubscribe" }));
    await waitFor(() => expect(mockApi.removeFeed).toHaveBeenCalledWith(2));
  });

  it("follows someone on X and shows their posts under People", async () => {
    const acct = xAccount({ id: 3 });
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    mockApi.followX.mockResolvedValue({ account: acct, duplicate: false });
    mockApi.xAccounts.mockResolvedValueOnce({ accounts: [], unread_count: 0 }).mockResolvedValue({ accounts: [acct], unread_count: 1 });
    const now = new Date().toISOString().slice(0, 19);
    mockApi.xPosts.mockResolvedValue({ posts: [xPost({ id: 11, published_at: now })], unread_count: 1 });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Feeds/ }));
    await userEvent.click(screen.getByRole("tab", { name: /^People/ }));
    await userEvent.click(screen.getByRole("button", { name: /manage people/i }));
    const sheet = screen.getByRole("dialog", { name: "Manage people" });
    expect(within(sheet).queryByRole("region", { name: "Blogs" })).not.toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "Follow someone on X" }));
    await userEvent.type(within(sheet).getByLabelText("@handle or profile link"), "@jane");
    await userEvent.click(within(sheet).getByRole("button", { name: "Follow" }));

    await waitFor(() => expect(mockApi.followX).toHaveBeenCalledWith("@jane"));
    await waitFor(() => expect(mockApi.xPosts).toHaveBeenCalledWith(3));
    await userEvent.click(within(sheet).getByRole("button", { name: "Close manage people" }));
    expect(screen.getByRole("tab", { name: /^People/ })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("Agents need better evals.")).toBeInTheDocument();
  });

  it("logs what you open and takes it out when you mark it unread", async () => {
    mockApi.list.mockResolvedValue({ items: [summary({ id: 5, read_state: "unread" })], unread_count: 1 });
    mockApi.get.mockResolvedValue({ item: full({ id: 5, read_state: "unread" }) });
    mockApi.markRead.mockResolvedValue({ item: full({ id: 5, read_state: "read" }), unread_count: 0 });
    mockApi.markUnread.mockResolvedValue({ item: full({ id: 5, read_state: "unread" }), unread_count: 1 });

    await openSaved();
    await userEvent.click(await screen.findByRole("button", { name: "The anatomy of an internal developer platform" }));
    await waitFor(() => expect(mockApi.markRead).toHaveBeenCalledWith(5));

    mockApi.readingLog.mockResolvedValue({
      items: [{ ...summary({ id: 5 }), logged_at: new Date().toISOString().slice(0, 19), log_note: null,
        topics: ["Platform engineering"], highlight_count: 2 }],
    });
    await userEvent.click(screen.getByRole("button", { name: /^back/i }));
    await userEvent.click(tab(/^Log/));
    const today = await screen.findByRole("region", { name: "Today" });
    expect(within(today).getByRole("button", { name: "The anatomy of an internal developer platform" })).toBeInTheDocument();
    expect(screen.getByText("2 highlights")).toBeInTheDocument();

    // Reopen it from the log and mark it unread: it leaves the log.
    mockApi.readingLog.mockClear();
    await userEvent.click(within(today).getByRole("button", { name: "The anatomy of an internal developer platform" }));
    mockApi.readingLog.mockResolvedValue({ items: [] });
    await userEvent.click(await screen.findByRole("button", { name: /mark unread/i }));
    await waitFor(() => expect(mockApi.markUnread).toHaveBeenCalledWith(5));
    await waitFor(() => expect(mockApi.readingLog).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: /^back/i }));
    expect(await screen.findByText("Nothing read yet.")).toBeInTheDocument();
  });

  it("saves a blog post into the library and a new collection from one button", async () => {
    mockApi.feeds.mockResolvedValue({ feeds: [feed({ id: 2, title: "Pragmatic Engineer", unread_count: 1 })] });
    mockApi.list.mockResolvedValue({ items: [summary({ id: 4, lane: "feed", title: "Fresh post" })], unread_count: 0 });
    mockApi.get.mockResolvedValue({ item: full({ id: 4, lane: "feed", read_state: "read", collection_ids: [] }) });
    mockApi.markRead.mockResolvedValue({ item: full({ id: 4, lane: "feed", read_state: "read" }), unread_count: 0 });
    mockApi.save.mockResolvedValue({ item: full({ id: 4, lane: "saved" }) });
    mockApi.createCollection.mockResolvedValue({ collection: { id: 9, name: "Agents", query: null, item_count: 1 } });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Feeds/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Fresh post" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    const dialog = screen.getByRole("dialog", { name: "Save to your library" });
    await userEvent.type(within(dialog).getByLabelText("New collection"), "Agents");
    mockApi.get.mockResolvedValue({ item: full({ id: 4, lane: "saved", read_state: "read", collection_ids: [9] }) });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mockApi.save).toHaveBeenCalledWith(4));
    expect(mockApi.createCollection).toHaveBeenCalledWith("Agents", null, [4]);
    expect(await screen.findByText("Saved to your library and “Agents”.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "✓ Saved · 1 collection" })).toBeInTheDocument();
  });

  it("runs a discovery search with context and subscribes to a suggested blog", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    const running = { id: 1, context: "natural wine", kinds: "all", status: "running", error: null, found: 0,
      created_at: "", finished_at: null };
    mockApi.startDiscover.mockResolvedValue({ run: running });
    mockApi.followSuggestion.mockResolvedValue({ suggestion: { ...wineBlog, status: "followed" }, duplicate: false,
      feed: feed({ id: 4, title: "Wine Folly" }) });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Search" }));
    await userEvent.click(screen.getByRole("button", { name: /find new blogs and people/i }));
    expect(await screen.findByText(/shaped by AI · 2 feeds/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/anything specific/i), "natural wine");
    await userEvent.click(screen.getByRole("button", { name: "Find suggestions" }));
    expect(mockApi.startDiscover).toHaveBeenCalledWith("natural wine", "all");
    expect(await screen.findByRole("status")).toHaveTextContent("for “natural wine”");

    // The poll picks up the finished run.
    const done = { ...running, status: "done", found: 1, proposed: 22, passed: 1 };
    mockApi.discover.mockResolvedValue(discoverState({ run: done, runs: [done], suggestions: [wineBlog] }));
    expect(await screen.findByText("Wine Folly", {}, { timeout: 6000 })).toBeInTheDocument();
    expect(screen.getByText("Found 1 new suggestion.")).toBeInTheDocument();

    mockApi.feeds.mockResolvedValue({ feeds: [feed({ id: 4, title: "Wine Folly" })] });
    await userEvent.click(screen.getByRole("button", { name: "Subscribe" }));
    expect(mockApi.followSuggestion).toHaveBeenCalledWith(11);
    expect(await screen.findByText("Subscribed to Wine Folly.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Close discover" }));
    await userEvent.click(tab(/^Feeds/));
    await userEvent.click(await screen.findByRole("button", { name: /choose blogs/i }));
    expect(within(screen.getByRole("dialog", { name: "Choose blogs" })).getByLabelText(/Wine Folly/)).toBeInTheDocument();
    expect(screen.queryByText("Subscribed to Wine Folly.")).not.toBeInTheDocument();
  }, 10000);

  it("prints the first edition, then opens a story from it in the reader", async () => {
    mockApi.list.mockResolvedValue({ items: [], unread_count: 0 });
    const running = { ...EDITION_1, status: "running", number: null, story_count: null };
    mockApi.printEdition.mockResolvedValue(paperState({ editions: [running], running }));
    mockApi.edition.mockResolvedValue({
      edition: {
        ...EDITION_1,
        layout: {
          editors_note: "A quiet news day.",
          lead: story(5, "Nvidia gets a new CEO"),
          sections: [{ name: "Engineering", stories: [story(6, "Healthier code is cheaper to review")] }],
          from_x: [story(7, "Mitchell Hashimoto", { lane: "x", summary: "Rex now works over SSH." })],
          from_shelf: [],
          source_count: 2,
        },
      },
    });
    mockApi.get.mockResolvedValue({ item: full({ id: 6, read_state: "read", title: "Healthier code" }) });

    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Print the first edition" }));
    expect(mockApi.printEdition).toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent("Printing a new edition");

    // The poll sees the finished edition and shows it.
    mockApi.paper.mockResolvedValue(paperState({ editions: [EDITION_1], latest_id: 1 }));
    expect(await screen.findByText("Nvidia gets a new CEO", {}, { timeout: 6000 })).toBeInTheDocument();
    expect(screen.getByText("A quiet news day.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Engineering" })).toBeInTheDocument();
    expect(screen.getByText("Rex now works over SSH.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("link", { name: "Healthier code is cheaper to review" }));
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith(6));
    expect(await screen.findByRole("button", { name: /mark unread/i })).toBeInTheDocument();
  }, 12000);
});
