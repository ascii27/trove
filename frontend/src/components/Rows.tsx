import { useState, type ReactNode } from "react";
import type { ItemSummary } from "../types";
import { Icon } from "./icons";

/** "2026-11-28T09:00:00" / "2026-11-28 09:00:00" / "2026-11-28" → Date (UTC). */
export function parseTs(ts: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return new Date(ts + "T12:00:00Z");
  const iso = ts.includes("T") ? ts : ts.replace(" ", "T");
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z");
}

/** Today / Yesterday / Wednesday 26 November. */
export function dayLabel(d: Date, now = new Date()): string {
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Group items into day sections, keeping their order. */
export function groupByDay<T>(items: T[], when: (i: T) => string | null | undefined): { label: string; items: T[] }[] {
  const out: { label: string; items: T[] }[] = [];
  for (const i of items) {
    const ts = when(i);
    const label = ts ? dayLabel(parseTs(ts)) : "Undated";
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(i);
    else out.push({ label, items: [i] });
  }
  return out;
}

/** A list thumbnail that quietly disappears if the picture won't load. */
export function Thumb({ src, className = "row-thumb" }: { src?: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return null;
  // The wrapper stretches to the row's height; the picture fills it.
  return (
    <span className={className} aria-hidden="true">
      <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
        onError={() => setFailed(src)} />
    </span>
  );
}

function snippet(i: ItemSummary): ReactNode {
  if (i.extraction_status === "failed") return <span className="row-snippet failed">Couldn't extract this page. Open it to retry.</span>;
  if (i.extraction_status === "pending" || i.extraction_status === "extracting")
    return <span className="row-snippet muted">Extracting the article…</span>;
  if (i.summary) return <span className="row-snippet">{i.summary}</span>;
  return null;
}

interface Props {
  items: ItemSummary[];
  selectedId?: number | null;
  onOpen: (id: number) => void;
  /** Shows a trash button with an inline confirm. */
  onDelete?: (id: number) => void;
  deleteLabel?: string;
  /** Group into day sections by this timestamp. */
  groupBy?: (i: ItemSummary) => string | null | undefined;
  showSource?: boolean;
  empty?: ReactNode;
  loaded?: boolean;
}

export function Rows({ items, selectedId, onOpen, onDelete, deleteLabel = "Delete", groupBy, showSource = true, empty, loaded = true }: Props) {
  const [confirmId, setConfirmId] = useState<number | null>(null);

  if (loaded && items.length === 0) return <div className="empty">{empty}</div>;

  const row = (i: ItemSummary) => (
    <li key={i.id} className={`row ${i.read_state === "read" ? "read" : ""} ${selectedId === i.id ? "selected" : ""}`}>
      <button className="row-open" onClick={() => onOpen(i.id)} aria-label={i.title ?? "Untitled item"}>
        <span className="row-mark" aria-hidden="true" />
        <Thumb src={i.image_url} />
        <span className="row-main">
          {showSource && i.source && <span className="row-kicker">{i.source}</span>}
          <span className="row-title">{i.title ?? i.original_url}</span>
          {snippet(i)}
          <span className="row-meta">
            {i.reading_minutes ? <span>{i.reading_minutes} min</span> : null}
          </span>
        </span>
      </button>
      {onDelete && (
        <div className="row-actions">
          {confirmId === i.id ? (
            <>
              <button className="btn btn-primary btn-sm" onClick={() => { onDelete(i.id); setConfirmId(null); }}>
                {deleteLabel}
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => setConfirmId(null)}>
                Cancel
              </button>
            </>
          ) : (
            <button className="row-delete" aria-label={`${deleteLabel} ${i.title ?? "item"}`} onClick={() => setConfirmId(i.id)}>
              <Icon name="trash" size={16} />
            </button>
          )}
        </div>
      )}
    </li>
  );

  if (!groupBy) return <ul className="rows">{items.map(row)}</ul>;
  return (
    <div className="day-groups">
      {groupByDay(items, groupBy).map((g) => (
        <section key={g.label} className="day-group" aria-label={g.label}>
          <h3 className="day-head">{g.label}</h3>
          <ul className="rows">{g.items.map(row)}</ul>
        </section>
      ))}
    </div>
  );
}

/** A horizontally scrolling row of filter chips. */
export function Chips<K extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { key: K | null; label: string; count?: number }[];
  value: K | null;
  onChange: (k: K | null) => void;
  label: string;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.key)} className={`chip ${value === o.key ? "on" : ""}`} aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}>
          {o.label}
          {o.count ? <span className="chip-count">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Equal-width sub-tabs under a screen title. */
export function SubTabs<K extends string>({ tabs, value, onChange, label }: {
  tabs: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <div className="subtabs" role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} className={`subtab ${value === t.key ? "on" : ""}`}
          onClick={() => onChange(t.key)}>
          {t.label}
          {t.count ? <span className="subtab-count">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
