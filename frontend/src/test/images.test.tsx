import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BookmarksList } from "../components/BookmarksList";
import { Reader } from "../components/Reader";
import { Rows } from "../components/Rows";
import { hasImages, renderMarkdown } from "../render";
import { bookmark, full, summary } from "./factory";

const readerProps = {
  onMarkUnread: vi.fn(), onRetry: vi.fn(), onBack: vi.fn(), onSave: vi.fn(),
  highlightTopics: [], collections: [], onAddHighlight: vi.fn(), onRemoveHighlight: vi.fn(),
};

describe("pictures", () => {
  it("shows a thumbnail in the list and hides it if it fails to load", () => {
    const { container } = render(<Rows items={[summary({ image_url: "https://ex.com/a.jpg" })]} onOpen={vi.fn()} />);
    const img = container.querySelector(".row-thumb img")!;
    expect(img).toHaveAttribute("src", "https://ex.com/a.jpg");
    // Sits before the text, on the left.
    expect(img.closest(".row-open")!.children[1]).toHaveClass("row-thumb");
    fireEvent.error(img);
    expect(container.querySelector(".row-thumb")).toBeNull();
  });

  it("shows no thumbnail when the item has no picture", () => {
    const { container } = render(<Rows items={[summary({ image_url: null })]} onOpen={vi.fn()} />);
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows bookmark thumbnails", () => {
    const { container } = render(
      <BookmarksList bookmarks={[bookmark({ image_url: "https://ex.com/b.jpg" })]} loaded onDelete={vi.fn()} onAddTag={vi.fn()} onRemoveTag={vi.fn()} />
    );
    expect(container.querySelector(".bm-thumb img")).toHaveAttribute("src", "https://ex.com/b.jpg");
  });

  it("renders article pictures lazily without a referrer", () => {
    const html = renderMarkdown("Text\n\n![A diagram](https://ex.com/d.jpg)");
    expect(html).toContain('src="https://ex.com/d.jpg"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('referrerpolicy="no-referrer"');
    expect(hasImages("![x](https://ex.com/d.jpg)")).toBe(true);
    expect(hasImages("[link](https://ex.com)")).toBe(false);
  });

  it("leads with the item's picture when the article has none of its own", () => {
    const { container } = render(<Reader item={full({ image_url: "https://ex.com/og.jpg", content_text: "Just text." })} {...readerProps} />);
    expect(container.querySelector(".lead-image img")).toHaveAttribute("src", "https://ex.com/og.jpg");
  });

  it("skips the lead picture when the article carries its own", () => {
    const { container } = render(
      <Reader item={full({ image_url: "https://ex.com/og.jpg", content_text: "Text\n\n![d](https://ex.com/d.jpg)" })} {...readerProps} />
    );
    expect(container.querySelector(".lead-image")).toBeNull();
    expect(container.querySelector(".prose img")).toHaveAttribute("src", "https://ex.com/d.jpg");
  });
});
