import { useMemo, useState } from "react";
import type { LogEntry } from "../types";
import { Chips, groupByDay } from "./Rows";
import { Icon } from "./icons";

interface Props {
  entries: LogEntry[];
  loaded: boolean;
  onOpen: (id: number) => void;
}

/** Markdown list of what's shown, for pasting into a note, post or email. */
export function logAsMarkdown(entries: LogEntry[]): string {
  return groupByDay(entries, (e) => e.logged_at)
    .map(
      (g) =>
        `**${g.label}**\n` +
        g.items
          .map((e) => {
            const src = e.source ? ` — ${e.source}` : "";
            const note = e.log_note ? `\n  ${e.log_note}` : "";
            return `- [${e.title ?? e.original_url}](${e.original_url})${src}${note}`;
          })
          .join("\n")
    )
    .join("\n\n");
}

export function LogView({ entries, loaded, onOpen }: Props) {
  const [topic, setTopic] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const topics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) for (const t of e.topics) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24);
  }, [entries]);

  const shown = topic ? entries.filter((e) => e.topics.includes(topic)) : entries;

  if (loaded && entries.length === 0) {
    return (
      <div className="empty">
        <p className="empty-title">Nothing read yet.</p>
        <p className="empty-sub">Every blog post and saved article you open lands here, by day. Mark one unread to take it back out.</p>
      </div>
    );
  }

  return (
    <div className="log">
      <div className="log-tools">
        <span className="log-count">
          {shown.length} {shown.length === 1 ? "piece" : "pieces"}
          {topic ? ` on ${topic}` : ""}
        </span>
        <button
          className="btn btn-secondary btn-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(logAsMarkdown(shown));
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* clipboard blocked */
            }
          }}
        >
          <Icon name={copied ? "check" : "copy"} size={14} />
          {copied ? "Copied" : "Copy list"}
        </button>
      </div>
      {topics.length > 0 && (
        <Chips
          label="Filter by topic"
          value={topic}
          onChange={setTopic}
          options={[{ key: null, label: "All topics" }, ...topics.map(([t, n]) => ({ key: t, label: t, count: n }))]}
        />
      )}
      {groupByDay(shown, (e) => e.logged_at).map((g) => (
        <section key={g.label} className="day-group" aria-label={g.label}>
          <h3 className="day-head">{g.label}</h3>
          <ul className="rows">
            {g.items.map((e) => (
              <li key={e.id} className="row log-entry">
                <button className="row-open" onClick={() => onOpen(e.id)} aria-label={e.title ?? "Untitled item"}>
                  <span className="row-main">
                    {e.source && <span className="row-kicker">{e.source}</span>}
                    <span className="row-title">{e.title ?? e.original_url}</span>
                    {e.log_note && <span className="log-note">{e.log_note}</span>}
                    <span className="row-meta">
                      {e.highlight_count > 0 && (
                        <span>
                          {e.highlight_count} {e.highlight_count === 1 ? "highlight" : "highlights"}
                        </span>
                      )}
                      {e.topics.slice(0, 3).map((t) => (
                        <span key={t} className="row-topic">{t}</span>
                      ))}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
