export type ReadState = "unread" | "reading" | "read" | "archived";
export type Lane = "saved" | "feed";
export type ExtractionStatus = "pending" | "extracting" | "extracted" | "partial" | "failed" | "deferred";
export type EnrichmentStatus = "pending" | "enriching" | "done" | "failed" | "deferred";

export interface ItemSummary {
  id: number;
  lane: Lane;
  feed_id: number | null;
  title: string | null;
  author: string | null;
  source: string | null;
  publish_date: string | null;
  word_count: number | null;
  reading_minutes: number | null;
  original_url: string;
  date_saved: string;
  read_state: ReadState;
  extraction_status: ExtractionStatus;
  enrichment_status: EnrichmentStatus;
  summary: string | null;
  category: string | null;
  source_type: "primary" | "secondary" | "analysis" | null;
  error_message: string | null;
  matched_topics?: string[]; // present only on lens results
  published_at?: string | null;
  image_url?: string | null;
  logged_at?: string | null; // set when you add it to your reading log
  log_note?: string | null;
}

/** An item in your reading log. */
export interface LogEntry extends ItemSummary {
  topics: string[];
  highlight_count: number;
}

export interface Feed {
  id: number;
  url: string;
  site_url: string | null;
  title: string | null;
  last_polled_at: string | null;
  last_error: string | null;
  unread_count: number;
}

export interface Highlight {
  id: number;
  quote: string;
  start_offset: number;
  end_offset: number;
  created_at: string;
}

/** A highlight plus its source item, for the global archive view. */
export interface HighlightArchiveEntry extends Highlight {
  item_id: number;
  title: string | null;
  original_url: string;
}

export interface ItemFull extends ItemSummary {
  content_text: string | null;
  topics: string[];
  claims: string[];
  collection_ids: number[];
  highlights: Highlight[];
}

export interface Collection {
  id: number;
  name: string;
  query: string | null;
  item_count: number;
}

/** A URL kept as a bookmark (lane='bookmark') — never read in Trove. */
export interface Bookmark {
  id: number;
  title: string | null;
  source: string | null;
  original_url: string;
  date_saved: string;
  publish_date: string | null;
  favicon_url: string | null;
  image_url?: string | null;
  summary: string | null;
  topics: string[];
  extraction_status: ExtractionStatus;
  enrichment_status: EnrichmentStatus;
}

/** True while a bookmark's metadata/AI is still being fetched — drives polling. */
export function bookmarkPending(b: Bookmark): boolean {
  const ex = b.extraction_status;
  if (ex === "pending" || ex === "extracting") return true;
  return b.enrichment_status === "pending" || b.enrichment_status === "enriching";
}

/** True while an item is actively being fetched/extracted/enriched — drives polling.
 * 'deferred' feed items are idle (they fetch and enrich on open), so they don't poll. */
export function isPending(i: ItemSummary): boolean {
  const ex = i.extraction_status;
  if (ex === "deferred") return false;
  const en = i.enrichment_status;
  const extracting = ex === "pending" || ex === "extracting";
  const enriching = ex !== "failed" && (en === "pending" || en === "enriching");
  return extracting || enriching;
}

/** An X (Twitter) account you follow. */
export interface XAccount {
  id: number;
  handle: string;
  name: string | null;
  avatar_url: string | null;
  last_polled_at: string | null;
  last_error: string | null;
  unread_count: number;
}

/** One X post — or an author's self-thread stitched into a single post. */
export interface XPost {
  id: number;
  x_account_id: number | null;
  post_id: string;
  thread_len: number | null;
  theme: string | null;
  title: string | null;
  author: string | null;
  handle: string | null;
  avatar_url: string | null;
  original_url: string;
  published_at: string | null;
  date_saved: string;
  read_state: ReadState;
  content_text: string | null;
  topics: string[];
  highlights: Highlight[];
}

export interface XStatus {
  configured: boolean;
  mode: "api" | "bridge" | null;
  message: string | null;
}

/** A blog or X account Discover suggests following. */
export interface Suggestion {
  id: number;
  run_id: number | null;
  kind: "blog" | "x";
  name: string;
  url: string | null;
  feed_url: string | null;
  handle: string | null;
  description: string | null;
  reason: string | null;
  topics: string[];
  status: "new" | "followed" | "dismissed";
  created_at: string;
}

export type DiscoverKinds = "all" | "blogs" | "x";

export interface DiscoverRun {
  id: number;
  context: string | null;
  kinds: DiscoverKinds;
  status: "running" | "done" | "failed";
  error: string | null;
  found: number; // new suggestions this run added
  proposed: number | null; // what Claude suggested (null on runs before this was tracked)
  passed: number | null; // what survived the feed/handle checks
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: string; // UTC, "YYYY-MM-DD HH:MM:SS"
  finished_at: string | null;
}

export interface DiscoverState {
  run: DiscoverRun | null;
  runs: DiscoverRun[]; // newest first
  suggestions: Suggestion[];
  profile: { topics: string[]; feed_count: number; x_count: number; collections: string[] };
  x_configured: boolean;
}

/** One story as printed in an edition (a self-contained snapshot). */
export interface PaperStory {
  item_id: number;
  lane: "feed" | "x" | "saved";
  headline: string;
  summary: string;
  original_title: string | null;
  source: string | null;
  author: string | null;
  url: string;
  image: string | null;
  published_at: string | null;
  text?: string; // X posts: the post itself
}

export interface PaperLayout {
  editors_note: string;
  lead: PaperStory | null;
  sections: { name: string; stories: PaperStory[] }[];
  from_x: PaperStory[];
  from_shelf: PaperStory[];
  source_count: number;
}

export interface EditionSummary {
  id: number;
  number: number | null;
  status: "running" | "done" | "failed";
  trigger: "manual" | "schedule";
  error: string | null;
  window_start: string;
  story_count: number | null;
  created_at: string; // UTC "YYYY-MM-DD HH:MM:SS"
  finished_at: string | null;
}

export interface Edition extends EditionSummary {
  layout: PaperLayout | null;
}

export type PaperSchedule = "off" | "daily" | "weekdays" | "weekends";

export interface PaperSettings {
  schedule: PaperSchedule;
  hour: number;
  tz: string;
  last_scheduled: string | null;
}

export interface PaperState {
  editions: EditionSummary[]; // newest first
  running: EditionSummary | null;
  latest_id: number | null;
  settings: PaperSettings;
}
