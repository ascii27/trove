import { useMemo, useState } from "react";
import type { Feed, XAccount } from "../types";
import { AddFeed } from "./AddFeed";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./icons";

interface Props {
  /** Blogs and people are managed on separate screens. */
  kind: "blogs" | "people";
  feeds: Feed[];
  xAccounts: XAccount[];
  onAddFeed: (url: string) => Promise<void>;
  onDeleteFeed: (id: number) => Promise<void>;
  onFollowX: (handle: string) => Promise<void>;
  onUnfollowX: (id: number) => Promise<void>;
  onDiscover: () => void;
}

type Pending = { kind: "feed" | "x"; id: number; name: string };

/** Add and remove the blogs (or people) you follow — kept off the reading screens. */
export function ManageSources(p: Props) {
  const [filter, setFilter] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const q = filter.trim().toLowerCase();

  const feeds = useMemo(
    () =>
      p.feeds
        .filter((f) => !q || (f.title ?? f.url).toLowerCase().includes(q))
        .sort((a, b) =>
          (a.title ?? a.url).localeCompare(b.title ?? b.url, undefined, {
            sensitivity: "base",
          }),
        ),
    [p.feeds, q],
  );
  const people = useMemo(
    () =>
      p.xAccounts
        .filter(
          (a) => !q || `${a.name ?? ""} ${a.handle}`.toLowerCase().includes(q),
        )
        .sort((a, b) => (a.name ?? a.handle).localeCompare(b.name ?? b.handle)),
    [p.xAccounts, q],
  );

  return (
    <div className="manage">
      <button
        className="btn btn-secondary btn-block manage-discover"
        onClick={p.onDiscover}
      >
        <Icon name="compass" size={16} />{" "}
        {p.kind === "blogs" ? "Find new blogs" : "Find new people to follow"}
      </button>

      <div className="field manage-filter">
        <label htmlFor="manage-filter">Filter</label>
        <input
          id="manage-filter"
          className="input"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={p.kind === "blogs" ? "Blog name" : "Name or @handle"}
          autoComplete="off"
        />
      </div>

      {p.kind === "blogs" && (
        <section className="manage-section" aria-label="Blogs">
          <div className="manage-head">
            <h3 className="h6">Blogs · {p.feeds.length}</h3>
            <AddFeed onAddFeed={p.onAddFeed} />
          </div>
          <ul className="manage-list">
            {feeds.map((f) => (
              <li key={f.id} className="manage-row">
                <span className="manage-name">
                  {f.title ?? f.url}
                  {f.last_error && (
                    <span className="manage-warn" title={f.last_error}>
                      Last check failed
                    </span>
                  )}
                </span>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setPending({
                      kind: "feed",
                      id: f.id,
                      name: f.title ?? f.url,
                    })
                  }
                >
                  Unsubscribe
                </button>
              </li>
            ))}
            {feeds.length === 0 && (
              <li className="manage-empty">
                {p.feeds.length
                  ? "No blogs match."
                  : "Add a blog by its site or feed URL."}
              </li>
            )}
          </ul>
        </section>
      )}

      {p.kind === "people" && (
        <section className="manage-section" aria-label="People on X">
          <div className="manage-head">
            <h3 className="h6">People on X · {p.xAccounts.length}</h3>
            <AddFeed
              onAddFeed={p.onFollowX}
              openLabel="+ Follow"
              openAria="Follow someone on X"
              placeholder="@handle or profile link"
              submitLabel="Follow"
              busyLabel="Following…"
              inputType="text"
            />
          </div>
          <ul className="manage-list">
            {people.map((a) => (
              <li key={a.id} className="manage-row">
                <span className="manage-name">
                  {a.name ?? `@${a.handle}`}{" "}
                  <span className="text-muted">@{a.handle}</span>
                  {a.last_error && (
                    <span className="manage-warn" title={a.last_error}>
                      Last check failed
                    </span>
                  )}
                </span>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setPending({ kind: "x", id: a.id, name: `@${a.handle}` })
                  }
                >
                  Unfollow
                </button>
              </li>
            ))}
            {people.length === 0 && (
              <li className="manage-empty">
                {p.xAccounts.length
                  ? "No one matches."
                  : "Follow someone by their @handle."}
              </li>
            )}
          </ul>
        </section>
      )}

      {pending && (
        <ConfirmDialog
          title={
            pending.kind === "feed"
              ? `Unsubscribe from ${pending.name}?`
              : `Unfollow ${pending.name}?`
          }
          body={
            pending.kind === "feed"
              ? "Its unread posts leave Trove. Posts you've read, saved or highlighted stay."
              : "Their posts leave your stream. Posts you tagged or highlighted stay."
          }
          confirmLabel={pending.kind === "feed" ? "Unsubscribe" : "Unfollow"}
          onConfirm={async () => {
            if (pending.kind === "feed") await p.onDeleteFeed(pending.id);
            else await p.onUnfollowX(pending.id);
            setPending(null);
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
