import { useEffect, type ReactNode } from "react";
import { Icon } from "./icons";

/** A full-screen layer with its own title bar — search, discover, manage sources. */
export function Sheet({ title, onClose, children, actions }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header className="sheet-bar">
        <button className="btn-icon-plain" onClick={onClose} aria-label={`Close ${title.toLowerCase()}`}>
          <Icon name="close" />
        </button>
        <h2 className="sheet-title">{title}</h2>
        <div className="sheet-actions">{actions}</div>
      </header>
      <div className="sheet-body">{children}</div>
    </div>
  );
}
