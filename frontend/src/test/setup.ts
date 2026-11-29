import "@testing-library/jest-dom/vitest";

// jsdom has no scrolling; the shell restores scroll positions between screens.
window.scrollTo = () => {};

// A plain in-memory localStorage (this runtime's built-in one is incomplete).
const memory = new Map<string, string>();
Object.defineProperty(window, "localStorage", {
  configurable: true,
  value: {
    getItem: (k: string) => (memory.has(k) ? memory.get(k)! : null),
    setItem: (k: string, v: string) => void memory.set(k, String(v)),
    removeItem: (k: string) => void memory.delete(k),
    clear: () => memory.clear(),
    key: (i: number) => [...memory.keys()][i] ?? null,
    get length() {
      return memory.size;
    },
  },
});
