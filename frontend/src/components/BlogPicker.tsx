import { useMemo, useState } from "react";
import type { Feed } from "../types";
import { Icon } from "./icons";

const name = (f: Feed) => f.title ?? f.url;

/** The line above the blog stream that says which blogs you're reading. */
export function BlogFilterBar({ feeds, selected, onOpen, onShowAll }: {
  feeds: Feed[];
  selected: number[];
  onOpen: () => void;
  onShowAll: () => void;
}) {
  const chosen = feeds.filter((f) => selected.includes(f.id));
  const all = chosen.length === 0;
  const unread = (all ? feeds : chosen).reduce((n, f) => n + f.unread_count, 0);
  const label = all
    ? "All blogs"
    : chosen.length === 1
      ? name(chosen[0])
      : `${chosen.length} blogs`;
  const detail = all ? `${feeds.length} ${feeds.length === 1 ? "blog" : "blogs"}` : chosen.length > 1 ? chosen.map(name).join(", ") : null;

  return (
    <div className="blog-filter">
      <button className="blog-filter-open" onClick={onOpen} aria-label={`Showing ${label}. Choose blogs`}>
        <span className="blog-filter-text">
          <span className="blog-filter-label">
            {label}
            {unread > 0 && <span className="blog-filter-count">{unread} new</span>}
          </span>
          {detail && <span className="blog-filter-detail">{detail}</span>}
        </span>
        <span className="blog-filter-action">Choose</span>
      </button>
      {!all && (
        <button className="btn btn-ghost btn-sm" onClick={onShowAll}>
          Show all
        </button>
      )}
    </div>
  );
}

/** Pick one or more blogs to read; none picked means all of them. */
export function BlogPicker({ feeds, selected, onDone, onManage }: {
  feeds: Feed[];
  selected: number[];
  onDone: (ids: number[]) => void;
  onManage: () => void;
}) {
  const [draft, setDraft] = useState<number[]>(selected.filter((id) => feeds.some((f) => f.id === id)));
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();

  const sorted = useMemo(
    () =>
      [...feeds]
        .filter((f) => !q || name(f).toLowerCase().includes(q))
        .sort(
          (a, b) =>
            Number(b.unread_count > 0) - Number(a.unread_count > 0) ||
            name(a).localeCompare(name(b), undefined, { sensitivity: "base" })
        ),
    [feeds, q]
  );
  const toggle = (id: number) => setDraft((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));
  const totalUnread = feeds.reduce((n, f) => n + f.unread_count, 0);

  return (
    <div className="picker">
      <div className="picker-top">
        {feeds.length > 8 && (
          <input className="input" value={filter} onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a blog" aria-label="Find a blog" autoComplete="off" />
        )}
      </div>
      <ul className="picker-list" aria-label="Blogs">
        {!q && (
          <li>
            <label className={`picker-row picker-all ${draft.length === 0 ? "on" : ""}`}>
              <input type="radio" name="blog-scope" checked={draft.length === 0} onChange={() => setDraft([])} />
              <span className="picker-name">All blogs</span>
              {totalUnread > 0 && <span className="picker-count">{totalUnread}</span>}
            </label>
          </li>
        )}
        {sorted.map((f) => (
          <li key={f.id}>
            <label className={`picker-row ${draft.includes(f.id) ? "on" : ""}`}>
              <input type="checkbox" checked={draft.includes(f.id)} onChange={() => toggle(f.id)} />
              <span className="picker-name">{name(f)}</span>
              {f.unread_count > 0 && <span className="picker-count">{f.unread_count}</span>}
            </label>
          </li>
        ))}
        {sorted.length === 0 && <li className="manage-empty">No blogs match “{filter.trim()}”.</li>}
      </ul>
      <div className="picker-foot">
        <button className="btn btn-ghost" onClick={onManage}>
          <Icon name="sliders" size={16} /> Manage blogs
        </button>
        <button className="btn btn-primary" onClick={() => onDone(draft)}>
          {draft.length === 0 ? "Show all blogs" : draft.length === 1 ? "Show 1 blog" : `Show ${draft.length} blogs`}
        </button>
      </div>
    </div>
  );
}
