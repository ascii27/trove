import { useState } from "react";
import type { Collection, ItemFull } from "../types";

export interface SaveChoice {
  /** Collections to add the item to / take it out of. */
  add: number[];
  remove: number[];
  /** A new collection to create with this item in it. */
  newCollection: string | null;
}

/**
 * The one save action in the reader. Saving always puts the article in your
 * library; adding it to a collection is an optional extra in the same step.
 * Once saved, the button opens the same sheet to change its collections.
 */
export function SaveButton({ item, collections, onSave }: {
  item: ItemFull;
  collections: Collection[];
  onSave: (id: number, choice: SaveChoice) => Promise<void>;
}) {
  const saved = item.lane === "saved";
  const member = item.collection_ids;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number[]>(member);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const start = () => {
    setPicked(member);
    setNewName("");
    setOpen(true);
  };
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const inCount = member.length;

  return (
    <>
      <button className={`btn ${saved ? "btn-secondary save-on" : "btn-primary"}`} onClick={start}>
        {saved ? (inCount ? `✓ Saved · ${inCount} ${inCount === 1 ? "collection" : "collections"}` : "✓ Saved") : "Save"}
      </button>
      {open && (
        <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <form
            className="dialog save-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-title"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await onSave(item.id, {
                  add: picked.filter((id) => !member.includes(id)),
                  remove: member.filter((id) => !picked.includes(id)),
                  newCollection: newName.trim() || null,
                });
                setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="dialog-title" id="save-title">
              {saved ? "Saved in your library" : "Save to your library"}
            </div>
            <div className="dialog-body">
              <p className="save-ask">Add it to a collection too? This is optional.</p>
              {collections.length > 0 && (
                <ul className="save-list" aria-label="Collections">
                  {collections.map((c) => (
                    <li key={c.id}>
                      <label className={`picker-row ${picked.includes(c.id) ? "on" : ""}`}>
                        <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />
                        <span className="picker-name">{c.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <div className="field save-new">
                <label htmlFor="save-new">New collection</label>
                <input id="save-new" className="input" value={newName} onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name it, or leave blank" autoComplete="off" />
              </div>
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Saving…" : saved ? "Done" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
