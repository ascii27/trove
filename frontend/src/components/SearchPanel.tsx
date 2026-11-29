import { useState } from "react";
import type { ItemSummary } from "../types";
import { LensBar } from "./LensBar";
import { Rows } from "./Rows";
import { Icon } from "./icons";

/** "Save as collection" for an active search. */
function SaveAsCollection({ defaultName, onSave }: { defaultName: string; onSave: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button className="btn btn-secondary btn-sm" onClick={() => { setName(defaultName); setOpen(true); }}>
        Save as collection
      </button>
    );
  }
  return (
    <form
      className="inline-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        try {
          await onSave(name.trim());
          setOpen(false);
        } finally {
          setBusy(false);
        }
      }}
    >
      <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Collection name" />
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  );
}

interface Props {
  query: string;
  onQuery: (q: string) => void;
  results: { items: ItemSummary[]; saved_count: number; feed_count: number } | null;
  onOpen: (id: number) => void;
  onSaveAsCollection: (name: string) => Promise<void>;
  onDiscover: () => void;
  focusTick: number;
}

export function SearchPanel({ query, onQuery, results, onOpen, onSaveAsCollection, onDiscover, focusTick }: Props) {
  const q = query.trim();
  return (
    <div className="search">
      <LensBar value={query} onChange={onQuery} focusTick={focusTick} />
      {!q ? (
        <div className="search-idle">
          <p className="text-muted">Search everything you've saved and everything your feeds brought in, by topic or keyword.</p>
          <button className="btn btn-secondary" onClick={onDiscover}>
            <Icon name="compass" size={16} /> Find new blogs and people
          </button>
        </div>
      ) : results == null ? (
        <p className="text-muted search-status">Searching…</p>
      ) : (
        <>
          <div className="search-summary">
            <span>
              {results.items.length} results · {results.saved_count} saved, {results.feed_count} from feeds
            </span>
            {results.items.length > 0 && <SaveAsCollection defaultName={q} onSave={onSaveAsCollection} />}
          </div>
          <Rows
            items={results.items}
            onOpen={onOpen}
            empty={
              <>
                <p className="empty-title">Nothing matches “{q}”.</p>
                <p className="empty-sub">Try a broader interest, or look for new sources instead.</p>
              </>
            }
          />
        </>
      )}
    </div>
  );
}
