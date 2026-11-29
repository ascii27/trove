import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, type LensResponse } from "./api";
import { Capture } from "./components/Capture";
import { Rows, Chips, SubTabs } from "./components/Rows";
import { LogView } from "./components/LogView";
import { ManageSources } from "./components/ManageSources";
import { SearchPanel } from "./components/SearchPanel";
import { Sheet } from "./components/Sheet";
import { BlogFilterBar, BlogPicker } from "./components/BlogPicker";
import type { SaveChoice } from "./components/SaveButton";
import { Icon, type IconName } from "./components/icons";import { HighlightsList } from "./components/HighlightsList";
import { BookmarksList } from "./components/BookmarksList";
import { Reader } from "./components/Reader";
import { XStream } from "./components/XStream";
import { Discover } from "./components/Discover";
import { Newspaper } from "./components/Newspaper";
import { ManageAction } from "./components/ConfirmDialog";
import type { Grouping } from "./xgroup";
import {
  bookmarkPending,
  isPending,
  type Bookmark,
  type Collection,
  type DiscoverKinds,
  type DiscoverState,
  type Edition,
  type PaperSchedule,
  type PaperState,
  type PaperStory,
  type Feed,
  type HighlightArchiveEntry,
  type ItemFull,
  type ItemSummary,
  type LogEntry,
  type Suggestion,
  type XAccount,
  type XPost,
  type XStatus,
} from "./types";

type View =
  | "newspaper"
  | "feed" | "x"
  | "unread" | "all" | "bookmarks"
  | "log" | "highlights" | "collections" | "collection";
export type Tab = "today" | "feeds" | "saved" | "log";
type SheetKind = "search" | "discover" | "manage-blogs" | "manage-people" | "pick-blogs" | null;

export function tabOf(v: View): Tab {
  if (v === "newspaper") return "today";
  if (v === "feed" || v === "x") return "feeds";
  if (v === "unread" || v === "all" || v === "bookmarks") return "saved";
  return "log";
}
const TAB_HOME: Record<Tab, View> = { today: "newspaper", feeds: "feed", saved: "unread", log: "log" };

// Which blogs the Blogs stream shows; empty means all of them. Remembered per device.
const BLOGS_KEY = "trove.feeds.blogs";
function initialBlogs(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(BLOGS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

const GROUPING_KEY = "trove.x.grouping";
function initialGrouping(): Grouping {
  try {
    const g = localStorage.getItem(GROUPING_KEY);
    if (g === "date" || g === "theme" || g === "tag") return g;
  } catch {
    /* storage unavailable */
  }
  return "date";
}

export default function App() {
  const [view, setView] = useState<View>("newspaper");
  const [sheet, setSheet] = useState<SheetKind>(null);
  // Each tab remembers where you were in it.
  const lastView = useRef<Record<Tab, View>>({ ...TAB_HOME });
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);
  const [blogIds, setBlogIds] = useState<number[]>(initialBlogs);
  const blogKey = [...blogIds].sort((a, b) => a - b).join(",");
  useEffect(() => {
    try {
      localStorage.setItem(BLOGS_KEY, JSON.stringify(blogIds));
    } catch {
      /* storage unavailable */
    }
  }, [blogIds]);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionId, setCollectionId] = useState<number | null>(null);
  const [collectionName, setCollectionName] = useState<string>("");
  const [highlightsArchive, setHighlightsArchive] = useState<HighlightArchiveEntry[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [items, setItems] = useState<ItemSummary[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selected, setSelected] = useState<ItemFull | null>(null);
  // Lens: a live "read about X" query that overrides the current view across both lanes.
  const [lensQuery, setLensQuery] = useState("");
  const [lensResults, setLensResults] = useState<LensResponse | null>(null);
  const [matchedTopics, setMatchedTopics] = useState<string[]>([]);
  const [lensFocusTick, setLensFocusTick] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // Discover's own status line, so its messages never land on another view.
  const [discoverNotice, setDiscoverNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  // X lane: followed accounts and their posts, read as a grouped stream.
  const [xStatus, setXStatus] = useState<XStatus | null>(null);
  const [xAccounts, setXAccounts] = useState<XAccount[]>([]);
  const [xUnread, setXUnread] = useState(0);
  const [xAccountId, setXAccountId] = useState<number | null>(null);
  const [xPosts, setXPosts] = useState<XPost[]>([]);
  const [xGrouping, setXGrouping] = useState<Grouping>(initialGrouping);
  // Discover: AI-found blogs and X accounts to follow.
  const [discover, setDiscover] = useState<DiscoverState | null>(null);
  const discoverRunRef = useRef<DiscoverState["run"]>(null);
  // Newspaper: editions list + settings, and the issue on screen.
  const [paper, setPaper] = useState<PaperState | null>(null);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [loadingEdition, setLoadingEdition] = useState(false);
  const shownLatestRef = useRef<number | null>(null); // latest_id when we last followed it
  const editionIdRef = useRef<number | null>(null);

  const loadFeeds = useCallback(async () => {
    try {
      setFeeds((await api.feeds()).feeds);
    } catch {
      /* ignore */
    }
  }, []);

  const loadCollections = useCallback(async () => {
    try {
      setCollections((await api.collections()).collections);
    } catch {
      /* ignore */
    }
  }, []);

  const loadHighlights = useCallback(async () => {
    try {
      setHighlightsArchive((await api.highlights()).highlights);
    } catch {
      /* ignore */
    }
  }, []);

  const loadBookmarks = useCallback(async () => {
    try {
      setBookmarks((await api.bookmarks()).bookmarks);
    } catch {
      /* ignore */
    }
  }, []);

  const loadLog = useCallback(async () => {
    try {
      setLogEntries((await api.readingLog()).items);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const loadXAccounts = useCallback(async () => {
    try {
      const res = await api.xAccounts();
      setXAccounts(res.accounts);
      setXUnread(res.unread_count);
    } catch {
      /* ignore */
    }
  }, []);

  const loadXPosts = useCallback(async (accountId: number | null) => {
    try {
      const res = await api.xPosts(accountId);
      setXPosts(res.posts);
      setXUnread(res.unread_count);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const loadDiscover = useCallback(async () => {
    try {
      const next = await api.discover();
      // Announce when a search that was running finishes.
      const prev = discoverRunRef.current;
      if (prev?.status === "running" && next.run?.id === prev.id && next.run.status === "done") {
        const n = next.run.found;
        setDiscoverNotice(n > 0 ? `Found ${n} new suggestion${n === 1 ? "" : "s"}.` : "Nothing new turned up this time.");
      }
      discoverRunRef.current = next.run;
      setDiscover(next);
    } catch {
      /* ignore */
    }
  }, []);

  const showEdition = useCallback(async (id: number) => {
    editionIdRef.current = id;
    setLoadingEdition(true);
    try {
      const { edition: ed } = await api.edition(id);
      if (editionIdRef.current === id) setEdition(ed);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingEdition(false);
    }
  }, []);

  const loadPaper = useCallback(async () => {
    try {
      const next = await api.paper();
      setPaper(next);
      // Follow the newest issue unless you're reading a back issue.
      const viewingLatest = editionIdRef.current == null || editionIdRef.current === shownLatestRef.current;
      if (next.latest_id != null && next.latest_id !== shownLatestRef.current && viewingLatest) {
        shownLatestRef.current = next.latest_id;
        await showEdition(next.latest_id);
      }
    } catch {
      /* ignore */
    }
  }, [showEdition]);

  // "All saved" count in the sidebar — independent of whichever list is open.
  const [savedTotal, setSavedTotal] = useState(0);
  const loadSavedTotal = useCallback(async () => {
    try {
      setSavedTotal((await api.list("all")).items.length);
    } catch {
      /* ignore */
    }
  }, []);

  // Which screen `items` belongs to, so a tab never flashes another tab's list.
  const [itemsKey, setItemsKey] = useState("");
  const wantedKey = useRef("");
  const loadCurrent = useCallback(
    async (v: View, fids: string, cid: number | null) => {
      // Highlights/Bookmarks are their own lanes with dedicated loaders — never
      // hit the item list endpoint for them (it rejects those view names, and
      // polling calls their loaders separately).
      if (v === "highlights" || v === "bookmarks" || v === "x" || v === "newspaper" || v === "log" || v === "collections") return;
      const key = `${v}:${v === "feed" ? fids : ""}:${cid}`;
      wantedKey.current = key;
      try {
        if (v === "collection" && cid != null) {
          const res = await api.getCollection(cid);
          if (wantedKey.current !== key) return; // a newer screen asked since
          setItems(res.items);
          setCollectionName(res.collection.name);
        } else {
          const res = await api.list(
            v as "all" | "unread" | "feed",
            v === "feed" && fids ? fids.split(",").map(Number) : undefined
          );
          if (wantedKey.current !== key) return;
          setItems(res.items);
          setUnreadCount(res.unread_count);
          if (v === "all") setSavedTotal(res.items.length);
        }
        setItemsKey(key);
        setLoaded(true);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    []
  );

  const reloadCurrent = useCallback(
    () => loadCurrent(view, blogKey, collectionId),
    [loadCurrent, view, blogKey, collectionId]
  );

  // Debounced lens query. Empty query → no lens (show the current view).
  useEffect(() => {
    const q = lensQuery.trim();
    if (!q) {
      setLensResults(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        setLensResults(await api.lens(q));
      } catch (e) {
        setError((e as Error).message);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [lensQuery]);

  useEffect(() => {
    loadFeeds();
    loadCollections();
    loadHighlights();
    loadBookmarks();
    loadXAccounts();
    loadDiscover();
    loadPaper();
    api.xStatus().then(setXStatus).catch(() => {});
  }, [loadFeeds, loadCollections, loadHighlights, loadBookmarks, loadXAccounts, loadDiscover, loadPaper]);
  useEffect(() => {
    setLoaded(false);
    if (view === "highlights") {
      loadHighlights().then(() => setLoaded(true));
    } else if (view === "bookmarks") {
      loadBookmarks().then(() => setLoaded(true));
    } else if (view === "x") {
      loadXPosts(xAccountId).then(() => setLoaded(true));
    } else if (view === "log") {
      loadLog().then(() => setLoaded(true));
    } else if (view === "collections") {
      loadCollections().then(() => setLoaded(true));
    } else if (view === "newspaper") {
      loadPaper().then(() => setLoaded(true));
    } else {
      loadCurrent(view, blogKey, collectionId);
    }
  }, [view, blogKey, collectionId, xAccountId, loadCurrent, loadHighlights, loadBookmarks, loadXPosts, loadLog, loadCollections, loadPaper]);

  // An edition prints in the background; poll until it lands.
  const paperRunning = paper?.running != null;
  useEffect(() => {
    if (!paperRunning) return;
    const id = setInterval(loadPaper, 3000);
    return () => clearInterval(id);
  }, [paperRunning, loadPaper]);

  // A discovery search runs in the background for a minute or two; poll until it lands.
  const discoverRunning = discover?.run?.status === "running";
  useEffect(() => {
    if (!discoverRunning) return;
    const id = setInterval(loadDiscover, 4000);
    return () => clearInterval(id);
  }, [discoverRunning, loadDiscover]);

  // While reading X, quietly pick up new posts and themes as the worker lands them.
  useEffect(() => {
    if (view !== "x") return;
    const id = setInterval(() => {
      loadXPosts(xAccountId);
      loadXAccounts();
    }, 60000);
    return () => clearInterval(id);
  }, [view, xAccountId, loadXPosts, loadXAccounts]);

  // Poll while anything visible is still extracting/enriching.
  const anyPending =
    items.some(isPending) || (selected != null && isPending(selected)) || bookmarks.some(bookmarkPending);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  useEffect(() => {
    if (!anyPending) return;
    const id = setInterval(async () => {
      await reloadCurrent();
      await loadFeeds();
      await loadBookmarks();
      const cur = selectedRef.current;
      if (cur && isPending(cur)) {
        try {
          setSelected((await api.get(cur.id)).item);
        } catch {
          /* ignore transient */
        }
      }
    }, 2500);
    return () => clearInterval(id);
  }, [anyPending, reloadCurrent, loadFeeds, loadBookmarks]);

  const openItem = useCallback(
    async (id: number) => {
      setSelectedId(id);
      setNotice(null);
      // Carry the lens's matched topics for this item so the reader can highlight them.
      setMatchedTopics(lensResults?.items.find((i) => i.id === id)?.matched_topics ?? []);
      try {
        const { item } = await api.get(id); // GET also triggers lazy-load for deferred feed items
        if (item.read_state === "unread") {
          const res = await api.markRead(id);
          setSelected(res.item);
          setUnreadCount(res.unread_count);
          setItems((prev) => prev.map((i) => (i.id === id ? { ...i, read_state: "read" } : i)));
          loadFeeds();
        } else {
          setSelected(item);
        }
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [loadFeeds, lensResults]
  );

  // A story in the paper opens in the reader; if it's gone from the library, open the original.
  const onOpenStory = useCallback(
    async (story: PaperStory) => {
      try {
        await api.get(story.item_id);
      } catch {
        window.open(story.url, "_blank", "noopener");
        return;
      }
      openItem(story.item_id);
    },
    [openItem]
  );

  const onSearch = useCallback(() => {
    setSheet("search");
    setSelectedId(null);
    setSelected(null);
    setLensFocusTick((t) => t + 1);
  }, []);

  const go = useCallback((v: View) => {
    lastView.current[tabOf(v)] = v;
    setView(v);
    setSelectedId(null);
    setSelected(null);
    setNotice(null);
  }, []);

  const onSelectTab = useCallback(
    (t: Tab) => {
      setSheet(null);
      // Tapping the tab you're on returns to its home.
      go(tabOf(view) === t ? TAB_HOME[t] : lastView.current[t]);
    },
    [view, go]
  );

  const onCapture = useCallback(
    async (url: string, kind: "saved" | "bookmark") => {
      setNotice(null);
      const res = await api.capture(url, kind);
      if (kind === "bookmark") {
        go("bookmarks");
        await loadBookmarks();
        if (res.duplicate) setNotice("That URL is already saved.");
        return;
      }
      go("all");
      await loadCurrent("all", "", null);
      if (res.duplicate) setNotice("You've already saved that — here it is.");
      openItem(res.item.id);
    },
    [loadCurrent, openItem, loadBookmarks, go]
  );

  const onAddFeed = useCallback(
    async (url: string) => {
      const res = await api.addFeed(url);
      await loadFeeds();
      setNotice(res.duplicate ? "You already follow that feed." : `Following ${res.feed.title ?? "the feed"}.`);
      // If you're reading a chosen few blogs, the new one joins them.
      setBlogIds((ids) => (ids.length && !ids.includes(res.feed.id) ? [...ids, res.feed.id] : ids));
    },
    [loadFeeds]
  );

  const onDeleteFeed = useCallback(
    async (id: number) => {
      await api.removeFeed(id);
      await loadFeeds();
      setBlogIds((ids) => ids.filter((x) => x !== id));
    },
    [loadFeeds]
  );

  const onMarkUnread = useCallback(
    async (id: number) => {
      const res = await api.markUnread(id);
      setSelected(res.item);
      setUnreadCount(res.unread_count);
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, read_state: "unread" } : i)));
      loadFeeds();
      loadLog(); // unread takes it out of your history
    },
    [loadFeeds, loadLog]
  );

  const onRetry = useCallback(
    async (id: number) => {
      const { item } = await api.retry(id);
      setSelected(item);
      await reloadCurrent();
    },
    [reloadCurrent]
  );

  // The reader's one save: into the library, plus any collections you pick.
  const onSave = useCallback(
    async (id: number, choice: SaveChoice) => {
      const current = selected?.id === id ? selected : (await api.get(id)).item;
      const promoting = current.lane !== "saved";
      if (promoting) await api.save(id);
      for (const cid of choice.add) await api.addToCollection(cid, id);
      for (const cid of choice.remove) await api.removeFromCollection(cid, id);
      if (choice.newCollection) await api.createCollection(choice.newCollection, null, [id]);
      setSelected((await api.get(id)).item);
      const names = [
        ...collections.filter((c) => choice.add.includes(c.id)).map((c) => c.name),
        ...(choice.newCollection ? [choice.newCollection] : []),
      ];
      const into = names.length ? ` and ${names.map((n) => `“${n}”`).join(", ")}` : "";
      if (promoting) setNotice(`Saved to your library${into}.`);
      else if (names.length) setNotice(`Added to ${names.map((n) => `“${n}”`).join(", ")}.`);
      if (choice.add.length || choice.remove.length || choice.newCollection) loadCollections();
      if (promoting) {
        await reloadCurrent();
        loadFeeds();
        loadSavedTotal();
      }
    },
    [selected, collections, reloadCurrent, loadFeeds, loadSavedTotal, loadCollections]
  );

  const onDelete = useCallback(
    async (id: number) => {
      await api.remove(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      setSelectedId((cur) => (cur === id ? null : cur));
      setSelected((cur) => (cur && cur.id === id ? null : cur));
      await reloadCurrent();
      loadFeeds();
      loadSavedTotal();
    },
    [reloadCurrent, loadFeeds, loadSavedTotal]
  );

  const onBack = useCallback(() => {
    setSelectedId(null);
    setSelected(null);
  }, []);


  // --- collections ---
  const onSelectCollection = useCallback((id: number) => {
    go("collection");
    setCollectionId(id);
    setLensQuery("");
  }, []);

  const onSaveCollection = useCallback(
    async (name: string) => {
      const ids = (lensResults?.items ?? []).map((i) => i.id);
      const res = await api.createCollection(name, lensQuery.trim() || null, ids);
      await loadCollections();
      setLensQuery(""); // exit the lens
      setNotice(`Saved “${res.collection.name}” with ${res.collection.item_count} sources.`);
      setSheet(null);
      go("collection");
      setCollectionId(res.collection.id);
    },
    [lensResults, lensQuery, loadCollections]
  );

  const onDeleteCollection = useCallback(
    async (id: number) => {
      await api.removeCollection(id);
      await loadCollections();
      if (view === "collection" && collectionId === id) {
        go("collections");
        setCollectionId(null);
      }
    },
    [view, collectionId, loadCollections]
  );

  const onRemoveFromCollection = useCallback(
    async (cid: number, itemId: number) => {
      await api.removeFromCollection(cid, itemId);
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      loadCollections();
    },
    [loadCollections]
  );

  // Reader "add to collection" popover toggles + create-new.
  // --- highlights ---
  const onAddHighlight = useCallback(
    async (itemId: number, sel: { quote: string; start: number; end: number }) => {
      await api.addHighlight(itemId, sel);
      setSelected((await api.get(itemId)).item); // refetch → reader repaints the new mark
      loadHighlights();
    },
    [loadHighlights]
  );

  const onRemoveHighlight = useCallback(
    async (hid: number) => {
      await api.removeHighlight(hid);
      const cur = selectedRef.current;
      if (cur) setSelected((await api.get(cur.id)).item);
      loadHighlights();
    },
    [loadHighlights]
  );

  const onSelectHighlights = useCallback(() => {
    lastView.current[tabOf("highlights")] = "highlights";
    setView("highlights");
    setCollectionId(null);
    setLensQuery("");
  }, []);

  // --- bookmarks ---
  const onSelectBookmarks = useCallback(() => {
    lastView.current[tabOf("bookmarks")] = "bookmarks";
    setView("bookmarks");
    setCollectionId(null);
    setLensQuery("");
  }, []);

  const onDeleteBookmark = useCallback(
    async (id: number) => {
      await api.remove(id);
      setBookmarks((prev) => prev.filter((b) => b.id !== id));
    },
    []
  );

  const onAddBookmarkTag = useCallback(async (id: number, name: string) => {
    const { topics } = await api.addTag(id, name);
    setBookmarks((prev) => prev.map((b) => (b.id === id ? { ...b, topics } : b)));
  }, []);

  const onRemoveBookmarkTag = useCallback(async (id: number, name: string) => {
    const { topics } = await api.removeTag(id, name);
    setBookmarks((prev) => prev.map((b) => (b.id === id ? { ...b, topics } : b)));
  }, []);

  // --- X ---
  const onSelectX = useCallback((accountId: number | null) => {
    lastView.current[tabOf("x")] = "x";
    setView("x");
    setXAccountId(accountId);
    setCollectionId(null);
    setLensQuery("");
    setSelectedId(null);
    setSelected(null);
  }, []);

  const onFollowX = useCallback(
    async (handle: string) => {
      const res = await api.followX(handle);
      await loadXAccounts();
      const who = res.account.name ?? `@${res.account.handle}`;
      setNotice(res.duplicate ? `You already follow ${who}.` : `Following ${who}.`);
      onSelectX(res.account.id);
    },
    [loadXAccounts, onSelectX]
  );

  const onUnfollowX = useCallback(
    async (id: number) => {
      await api.unfollowX(id);
      await loadXAccounts();
      if (view === "x") {
        if (xAccountId === id) setXAccountId(null);
        else loadXPosts(xAccountId);
      }
    },
    [view, xAccountId, loadXAccounts, loadXPosts]
  );

  const onRefreshX = useCallback(
    async (id: number) => {
      await api.refreshX(id);
      await Promise.all([loadXPosts(xAccountId), loadXAccounts()]);
    },
    [xAccountId, loadXPosts, loadXAccounts]
  );

  // --- newspaper ---

  const onPrintEdition = useCallback(async () => {
    setPaper(await api.printEdition());
  }, []);

  const onSelectEdition = useCallback(
    (id: number) => {
      void showEdition(id);
    },
    [showEdition]
  );

  const onSavePaperSchedule = useCallback(async (schedule: PaperSchedule, hour: number) => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const { settings } = await api.savePaperSettings(schedule, hour, tz);
    setPaper((prev) => (prev ? { ...prev, settings } : prev));
  }, []);

  // --- discover ---
  const onSelectDiscover = useCallback(() => {
    setSheet("discover");
    setSelectedId(null);
    setSelected(null);
    loadDiscover();
  }, [loadDiscover]);

  const onStartDiscover = useCallback(async (context: string, kinds: DiscoverKinds) => {
    setDiscoverNotice(null);
    const { run } = await api.startDiscover(context, kinds);
    discoverRunRef.current = run;
    setDiscover((prev) => (prev ? { ...prev, run, runs: [run, ...prev.runs] } : prev));
  }, []);

  const dropSuggestion = useCallback((id: number) => {
    setDiscover((prev) => (prev ? { ...prev, suggestions: prev.suggestions.filter((x) => x.id !== id) } : prev));
  }, []);

  const onFollowSuggestion = useCallback(
    async (s: Suggestion) => {
      const res = await api.followSuggestion(s.id);
      dropSuggestion(s.id);
      if (s.kind === "blog") {
        await loadFeeds();
        setDiscoverNotice(res.duplicate ? `You already follow ${s.name}.` : `Subscribed to ${s.name}.`);
      } else {
        await loadXAccounts();
        setDiscoverNotice(res.duplicate ? `You already follow ${s.name}.` : `Following ${s.name}.`);
      }
    },
    [dropSuggestion, loadFeeds, loadXAccounts]
  );

  const onDismissSuggestion = useCallback(
    async (s: Suggestion) => {
      await api.dismissSuggestion(s.id);
      dropSuggestion(s.id);
    },
    [dropSuggestion]
  );

  const onGroupingChange = useCallback((g: Grouping) => {
    setXGrouping(g);
    try {
      localStorage.setItem(GROUPING_KEY, g);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const patchPost = useCallback((id: number, patch: Partial<XPost>) => {
    setXPosts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const onMarkX = useCallback(
    async (ids: number[], state: "read" | "unread") => {
      const set = new Set(ids);
      setXPosts((prev) => prev.map((p) => (set.has(p.id) ? { ...p, read_state: state } : p)));
      try {
        const res = await api.markXPosts(ids, state);
        setXUnread(res.unread_count);
        loadXAccounts();
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [loadXAccounts]
  );

  const onAddXTag = useCallback(
    async (id: number, name: string) => patchPost(id, { topics: (await api.addTag(id, name)).topics }),
    [patchPost]
  );
  const onRemoveXTag = useCallback(
    async (id: number, name: string) => patchPost(id, { topics: (await api.removeTag(id, name)).topics }),
    [patchPost]
  );
  const onSetXTheme = useCallback(
    async (id: number, theme: string | null) => patchPost(id, { theme: (await api.setXTheme(id, theme)).post.theme }),
    [patchPost]
  );
  const onAddXHighlight = useCallback(
    async (id: number, sel: { quote: string; start: number; end: number }) => {
      const { highlight } = await api.addHighlight(id, sel);
      setXPosts((prev) =>
        prev.map((p) =>
          p.id === id
            ? { ...p, highlights: [...p.highlights, highlight].sort((a, b) => a.start_offset - b.start_offset) }
            : p
        )
      );
      loadHighlights();
    },
    [loadHighlights]
  );
  const onRemoveXHighlight = useCallback(
    async (hid: number) => {
      await api.removeHighlight(hid);
      setXPosts((prev) => prev.map((p) => ({ ...p, highlights: p.highlights.filter((h) => h.id !== hid) })));
      loadHighlights();
    },
    [loadHighlights]
  );

  // The window scrolls (iOS collapses its bars that way), one screen at a time:
  // a new screen starts at the top; closing the reader returns you to your place.
  const level = sheet ? `sheet:${sheet}` : selectedId != null ? "reader" : "main";
  const paneKey = `${view}|${blogKey}|${collectionId}|${xAccountId}`;
  const mainScrollY = useRef(0);
  const levelRef = useRef(level);
  const prevScreen = useRef({ pane: paneKey, level, item: selectedId });
  useEffect(() => {
    const onScroll = () => {
      if (levelRef.current === "main") mainScrollY.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useLayoutEffect(() => {
    const prev = prevScreen.current;
    prevScreen.current = { pane: paneKey, level, item: selectedId };
    levelRef.current = level;
    if (prev.pane === paneKey && prev.level === level && prev.item === selectedId) return;
    const backToMain = prev.level !== "main" && level === "main" && prev.pane === paneKey;
    window.scrollTo?.(0, backToMain ? mainScrollY.current : 0);
  }, [paneKey, level, selectedId]);

  const tab = tabOf(view);
  const feedUnread = feeds.reduce((n, f) => n + f.unread_count, 0);
  const tabs: { key: Tab; label: string; icon: IconName; badge?: number }[] = [
    { key: "today", label: "Today", icon: "paper" },
    { key: "feeds", label: "Feeds", icon: "rss", badge: feedUnread + xUnread },
    { key: "saved", label: "Saved", icon: "bookmark", badge: unreadCount },
    { key: "log", label: "Log", icon: "log" },
  ];
  const TITLES: Record<Tab, string> = { today: "Today", feeds: "Feeds", saved: "Saved", log: "Log" };

  const currentCollection = collections.find((c) => c.id === collectionId);
  const fresh = itemsKey === `${view}:${view === "feed" ? blogKey : ""}:${collectionId}`;

  let body: React.ReactNode = null;
  if (tab === "today") {
    body = (
      <Newspaper
        state={paper}
        edition={edition}
        loadingEdition={loadingEdition}
        onSelectEdition={onSelectEdition}
        onPrint={onPrintEdition}
        onSaveSchedule={onSavePaperSchedule}
        onOpenStory={onOpenStory}
      />
    );
  } else if (tab === "feeds") {
    body = (
      <>
        <SubTabs
          label="Feeds"
          value={view === "x" ? "x" : "feed"}
          onChange={(k) => (k === "x" ? onSelectX(xAccountId) : go("feed"))}
          tabs={[
            { key: "feed", label: "Blogs", count: feedUnread },
            ...(xStatus?.configured !== false || xAccounts.length ? [{ key: "x" as const, label: "People", count: xUnread }] : []),
          ]}
        />
        {view === "feed" ? (
          <>
            {feeds.length > 0 && (
              <BlogFilterBar
                feeds={feeds}
                selected={blogIds}
                onOpen={() => setSheet("pick-blogs")}
                onShowAll={() => setBlogIds([])}
              />
            )}
            <Rows
              items={fresh ? items : []}
              loaded={loaded && fresh}
              selectedId={selectedId}
              onOpen={openItem}
              showSource={blogIds.length !== 1}
              groupBy={(i) => i.published_at ?? i.publish_date ?? i.date_saved}
              empty={
                feeds.length === 0 ? (
                  <>
                    <p className="empty-title">Follow a few blogs.</p>
                    <p className="empty-sub">New posts land here, newest first, grouped by day.</p>
                    <button className="btn btn-primary" onClick={() => setSheet("manage-blogs")}>Add blogs</button>
                  </>
                ) : (
                  <>
                    <p className="empty-title">Nothing new here.</p>
                    <p className="empty-sub">New posts appear as your blogs publish.</p>
                  </>
                )
              }
            />
          </>
        ) : (
          <>
            {xAccounts.length > 1 && (
              <Chips
                label="Filter by person"
                value={xAccountId}
                onChange={(id) => onSelectX(id)}
                options={[
                  { key: null, label: "Everyone", count: xUnread },
                  ...xAccounts.map((a) => ({ key: a.id, label: a.name ?? `@${a.handle}`, count: a.unread_count })),
                ]}
              />
            )}
            <XStream
              posts={xPosts}
              account={xAccounts.find((a) => a.id === xAccountId) ?? null}
              status={xStatus}
              loaded={loaded}
              error={error}
              grouping={xGrouping}
              onGroupingChange={onGroupingChange}
              onMark={onMarkX}
              onAddTag={onAddXTag}
              onRemoveTag={onRemoveXTag}
              onSetTheme={onSetXTheme}
              onAddHighlight={onAddXHighlight}
              onRemoveHighlight={onRemoveXHighlight}
              onRefresh={onRefreshX}
            />
          </>
        )}
      </>
    );
  } else if (tab === "saved") {
    body = (
      <>
        <SubTabs
          label="Saved"
          value={view as "unread" | "all" | "bookmarks"}
          onChange={(k) => (k === "bookmarks" ? onSelectBookmarks() : go(k))}
          tabs={[
            { key: "unread", label: "To read", count: unreadCount },
            { key: "all", label: "All", count: savedTotal },
            { key: "bookmarks", label: "Bookmarks" },
          ]}
        />
        {view === "bookmarks" ? (
          <BookmarksList
            bookmarks={bookmarks}
            loaded={loaded}
            onDelete={onDeleteBookmark}
            onAddTag={onAddBookmarkTag}
            onRemoveTag={onRemoveBookmarkTag}
          />
        ) : (
          <Rows
            items={fresh ? items : []}
            loaded={loaded && fresh}
            selectedId={selectedId}
            onOpen={openItem}
            onDelete={onDelete}
            groupBy={view === "all" ? (i) => i.date_saved : undefined}
            empty={
              view === "unread" ? (
                <>
                  <p className="empty-title">You're all caught up.</p>
                  <p className="empty-sub">Pages you save for later wait here until you read them.</p>
                </>
              ) : (
                <>
                  <p className="empty-title">Nothing saved yet.</p>
                  <p className="empty-sub">Save a page with “Save a page” above, and read it when you have time.</p>
                </>
              )
            }
          />
        )}
      </>
    );
  } else {
    body = (
      <>
        <SubTabs
          label="Log"
          value={view === "collection" ? "collections" : (view as "log" | "highlights" | "collections")}
          onChange={(k) => (k === "highlights" ? onSelectHighlights() : go(k))}
          tabs={[
            { key: "log", label: "Reading" },
            { key: "highlights", label: "Highlights", count: highlightsArchive.length },
            { key: "collections", label: "Collections" },
          ]}
        />
        {view === "log" ? (
          <LogView entries={logEntries} loaded={loaded} onOpen={openItem} />
        ) : view === "highlights" ? (
          <HighlightsList
            highlights={highlightsArchive}
            loaded={loaded}
            selectedItemId={selectedId}
            onOpen={openItem}
            onRemove={onRemoveHighlight}
          />
        ) : view === "collections" ? (
          collections.length === 0 ? (
            <div className="empty">
              <p className="empty-title">No collections yet.</p>
              <p className="empty-sub">Search for a topic and save the results as a collection, or add an article to one while reading.</p>
            </div>
          ) : (
            <ul className="rows">
              {collections.map((c) => (
                <li key={c.id} className="row">
                  <button className="row-open" onClick={() => onSelectCollection(c.id)}>
                    <span className="row-main">
                      <span className="row-title">{c.name}</span>
                      <span className="row-meta">
                        {c.item_count} {c.item_count === 1 ? "source" : "sources"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <>
            <div className="sub-head">
              <button className="btn btn-ghost" onClick={() => go("collections")}>
                ← Collections
              </button>
              <h2 className="h4">{currentCollection?.name ?? collectionName}</h2>
              {collectionId != null && (
                <ManageAction
                  label="Delete"
                  title={`Delete “${collectionName}”?`}
                  body="The collection goes away; the articles in it stay in your library."
                  confirmLabel="Delete"
                  onConfirm={() => onDeleteCollection(collectionId)}
                />
              )}
            </div>
            <Rows
              items={fresh ? items : []}
              loaded={loaded && fresh}
              selectedId={selectedId}
              onOpen={openItem}
              deleteLabel="Remove"
              onDelete={(id) => collectionId != null && onRemoveFromCollection(collectionId, id)}
              empty={
                <>
                  <p className="empty-title">No sources yet.</p>
                  <p className="empty-sub">Open an article and use “Add to collection” to gather sources here.</p>
                </>
              }
            />
          </>
        )}
      </>
    );
  }

  return (
    <div className={`app tab-${tab}${selectedId != null ? " reading" : ""}${sheet ? " sheet-open" : ""}`}>
      <nav className="tabbar" aria-label="Sections">
        <span className="tabbar-brand title-brand">Trove</span>
        {tabs.map((tb) => (
          <button
            key={tb.key}
            className={`tabbar-item ${tab === tb.key ? "on" : ""}`}
            aria-current={tab === tb.key ? "page" : undefined}
            onClick={() => onSelectTab(tb.key)}
          >
            <Icon name={tb.icon} size={22} />
            <span className="tabbar-label">{tb.label}</span>
            {tb.badge ? <span className="tabbar-badge" aria-label={`${tb.badge} unread`}>{tb.badge > 99 ? "99+" : tb.badge}</span> : null}
          </button>
        ))}
      </nav>

      <main className="main">
        <header className="topbar">
          <h1 className="topbar-title">{TITLES[tab]}</h1>
          <div className="topbar-actions">
            {tab === "saved" && <Capture onCapture={onCapture} />}
            {tab === "feeds" && (
              <button className="btn btn-ghost topbar-manage"
                onClick={() => setSheet(view === "x" ? "manage-people" : "manage-blogs")}>
                <Icon name="sliders" size={16} />
                {view === "x" ? "Manage people" : "Manage blogs"}
              </button>
            )}
            <button className="btn-icon-plain" onClick={onSearch} aria-label="Search">
              <Icon name="search" />
            </button>
          </div>
        </header>
        {notice && <div className="banner notice">{notice}</div>}
        {error && tab !== "feeds" && <div className="banner banner-error">{error}</div>}
        <div className="main-body">{body}</div>
      </main>

      {sheet === "search" && (
        <Sheet title="Search" onClose={() => { setSheet(null); setLensQuery(""); }}>
          <SearchPanel
            query={lensQuery}
            onQuery={setLensQuery}
            results={lensResults}
            onOpen={openItem}
            onSaveAsCollection={onSaveCollection}
            onDiscover={onSelectDiscover}
            focusTick={lensFocusTick}
          />
        </Sheet>
      )}
      {sheet === "discover" && (
        <Sheet title="Discover" onClose={() => setSheet(null)}>
          <Discover
            state={discover}
            notice={discoverNotice}
            onStart={onStartDiscover}
            onFollow={onFollowSuggestion}
            onDismiss={onDismissSuggestion}
          />
        </Sheet>
      )}
      {(sheet === "manage-blogs" || sheet === "manage-people") && (
        <Sheet title={sheet === "manage-blogs" ? "Manage blogs" : "Manage people"} onClose={() => setSheet(null)}>
          <ManageSources
            kind={sheet === "manage-blogs" ? "blogs" : "people"}
            feeds={feeds}
            xAccounts={xAccounts}
            onAddFeed={onAddFeed}
            onDeleteFeed={onDeleteFeed}
            onFollowX={onFollowX}
            onUnfollowX={onUnfollowX}
            onDiscover={onSelectDiscover}
          />
        </Sheet>
      )}
      {sheet === "pick-blogs" && (
        <Sheet title="Choose blogs" onClose={() => setSheet(null)}>
          <BlogPicker
            feeds={feeds}
            selected={blogIds}
            onDone={(ids) => {
              setBlogIds(ids);
              setSheet(null);
            }}
            onManage={() => setSheet("manage-blogs")}
          />
        </Sheet>
      )}

      {selectedId != null && (
        <Reader
          item={selected}
          highlightTopics={matchedTopics}
          collections={collections}
          onMarkUnread={onMarkUnread}
          onRetry={onRetry}
          onBack={onBack}
          onSave={onSave}
          onAddHighlight={onAddHighlight}
          onRemoveHighlight={onRemoveHighlight}
        />
      )}
    </div>
  );
}
