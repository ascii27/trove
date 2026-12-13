import DOMPurify from "dompurify";
import { marked } from "marked";

marked.setOptions({ gfm: true, breaks: false });

// Article pictures load lazily and without a Referer, since many sites refuse
// hotlinked images that carry a foreign one.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "IMG") {
    node.setAttribute("loading", "lazy");
    node.setAttribute("decoding", "async");
    node.setAttribute("referrerpolicy", "no-referrer");
  }
});

/** True when the Markdown already carries a picture of its own. */
export function hasImages(md: string | null | undefined): boolean {
  return /!\[[^\]]*\]\(/.test(md ?? "");
}

/** Render extracted Markdown to sanitized HTML for the reader. */
export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { async: false }) as string;
  return DOMPurify.sanitize(html);
}
