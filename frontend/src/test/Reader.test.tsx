import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Reader } from "../components/Reader";
import { full } from "./factory";

describe("Reader", () => {
  it("prompts to select when nothing is open", () => {
    render(<Reader item={null} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />);
    expect(screen.getByText(/select something to read/i)).toBeInTheDocument();
  });

  it("renders the article, metadata, and a working Mark unread", async () => {
    const onMarkUnread = vi.fn();
    render(<Reader item={full({ read_state: "read" })} onMarkUnread={onMarkUnread} onRetry={vi.fn()} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/internal developer platform/i);
    expect(screen.getByText(/adoption is voluntary/i)).toBeInTheDocument(); // summary
    expect(screen.getByText("Analysis")).toBeInTheDocument(); // source-type pill
    expect(screen.getByText("Mandated platforms rot.")).toBeInTheDocument(); // claim
    expect(screen.getByText("platform engineering")).toBeInTheDocument(); // topic

    await userEvent.click(screen.getByRole("button", { name: /mark unread/i }));
    expect(onMarkUnread).toHaveBeenCalledWith(full().id);
  });

  it("shows the analyzing state while enrichment is pending", () => {
    render(
      <Reader
        item={full({ enrichment_status: "enriching", summary: null, topics: [], claims: [] })}
        onMarkUnread={vi.fn()}
        onRetry={vi.fn()} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()}
      />
    );
    expect(screen.getByText(/analyzing/i)).toBeInTheDocument();
  });

  it("shows the failed state with a retry that fires onRetry", async () => {
    const onRetry = vi.fn();
    render(
      <Reader
        item={full({ extraction_status: "failed", error_message: "Could not reach the page." })}
        onMarkUnread={vi.fn()}
        onRetry={onRetry} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()}
      />
    );
    expect(screen.getByText(/couldn't extract this page/i)).toBeInTheDocument();
    expect(screen.getByText(/could not reach the page/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /retry extraction/i }));
    expect(onRetry).toHaveBeenCalledWith(full().id);
  });

  it("flags a partial capture", () => {
    render(<Reader item={full({ extraction_status: "partial" })} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />);
    expect(screen.getByText(/looks partial/i)).toBeInTheDocument();
  });

  it("offers a back control that fires onBack (mobile navigation)", async () => {
    const onBack = vi.fn();
    render(<Reader item={full()} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={onBack} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /back to the list/i }));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows no back control when nothing is open", () => {
    render(<Reader item={null} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /back to the list/i })).not.toBeInTheDocument();
  });

  it("saves a feed post straight into the library when no collection is picked", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Reader item={full({ id: 3, lane: "feed", collection_ids: [] })} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()}
        onSave={onSave} highlightTopics={[]} collections={[{ id: 8, name: "AI research", query: "AI", item_count: 2 }]}
        onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />
    );
    // one save action; no separate log or collection buttons
    expect(screen.queryByRole("button", { name: /add to log|add to collection|save to library/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = screen.getByRole("dialog", { name: "Save to your library" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(3, { add: [], remove: [], newCollection: null });
  });

  it("saves into a picked collection and a new one in the same step", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Reader item={full({ id: 3, lane: "feed", collection_ids: [] })} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()}
        onSave={onSave} highlightTopics={[]} collections={[{ id: 8, name: "AI research", query: "AI", item_count: 2 }]}
        onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = screen.getByRole("dialog", { name: "Save to your library" });
    await userEvent.click(within(dialog).getByLabelText("AI research"));
    await userEvent.type(within(dialog).getByLabelText("New collection"), "Agents");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(3, { add: [8], remove: [], newCollection: "Agents" });
  });

  it("shows a saved article as saved and lets you change its collections", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <Reader item={full({ id: 5, lane: "saved", collection_ids: [8] })} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()}
        onSave={onSave} highlightTopics={[]} collections={[{ id: 8, name: "AI research", query: "AI", item_count: 2 }]}
        onAddHighlight={vi.fn()} onRemoveHighlight={vi.fn()} />
    );
    await userEvent.click(screen.getByRole("button", { name: "✓ Saved · 1 collection" }));
    const dialog = screen.getByRole("dialog", { name: "Saved in your library" });
    await userEvent.click(within(dialog).getByLabelText("AI research"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(onSave).toHaveBeenCalledWith(5, { add: [], remove: [8], newCollection: null });
  });

  // Render once to read the actual rendered text (whitespace and all), then
  // rerender with a highlight anchored to real offsets — mirroring capture.
  function renderWithHighlight(word: string, onRemoveHighlight = vi.fn()) {
    const utils = render(
      <Reader item={full()} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={onRemoveHighlight} />
    );
    const text = utils.container.querySelector(".prose")!.textContent!;
    const start = text.indexOf(word);
    const highlights = [{ id: 42, quote: word, start_offset: start, end_offset: start + word.length, created_at: "2026-07-14" }];
    utils.rerender(
      <Reader item={full({ highlights })} onMarkUnread={vi.fn()} onRetry={vi.fn()} onBack={vi.fn()} onSave={vi.fn()} highlightTopics={[]} collections={[]} onAddHighlight={vi.fn()} onRemoveHighlight={onRemoveHighlight} />
    );
    return utils;
  }

  it("repaints saved highlights in the article", () => {
    const { container } = renderWithHighlight("platform");
    const mark = container.querySelector("mark.hl");
    expect(mark).not.toBeNull();
    expect(mark).toHaveTextContent("platform");
    expect(mark?.getAttribute("data-hl-id")).toBe("42");
  });

  it("offers to remove a highlight when its mark is clicked", async () => {
    const onRemoveHighlight = vi.fn();
    const { container } = renderWithHighlight("platform", onRemoveHighlight);
    await userEvent.click(container.querySelector("mark.hl")!);
    await userEvent.click(screen.getByRole("button", { name: /remove highlight/i }));
    expect(onRemoveHighlight).toHaveBeenCalledWith(42);
  });
});
