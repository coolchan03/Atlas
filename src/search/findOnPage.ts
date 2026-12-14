import { create } from 'zustand';

/**
 * "Find on page" for a setting opened from search: the screen opens, a bar says which setting to look for, and on Windows the
 * setting itself is scrolled into view and outlined for a moment. Phones show the bar only.
 */
interface FindOnPageState {
  text: string | null;
  at: number;
  show: (text: string) => void;
  clear: () => void;
}

export const useFindOnPage = create<FindOnPageState>()((set) => ({
  text: null,
  at: 0,
  show: (text) => set({ text, at: Date.now() }),
  clear: () => set({ text: null }),
}));

interface DomNode { textContent: string | null; parentElement?: DomElement | null; nextNode?: () => DomNode | null }
interface DomElement { scrollIntoView?: (o: object) => void; style?: Record<string, string>; getClientRects?: () => { length: number } }
interface DomLike { body?: unknown; createTreeWalker?: (root: unknown, what: number) => { nextNode: () => DomNode | null } }

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** The visible element whose own text is the setting's words (exact first, then one that starts with them). */
export function findElement(text: string, doc: DomLike | undefined = (globalThis as { document?: DomLike }).document): DomElement | null {
  if (!doc?.createTreeWalker || !doc.body) return null;
  const want = norm(text);
  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  let starts: DomElement | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || (el.getClientRects && !el.getClientRects().length)) continue;
    const t = norm(node.textContent ?? '');
    if (t === want) return el;
    if (!starts && t.startsWith(want)) starts = el;
  }
  return starts;
}

/** Scrolls the setting into view and outlines it for two seconds. False when it is not on the page (yet). */
export function highlightOnPage(text: string, doc?: DomLike): boolean {
  const el = findElement(text, doc);
  if (!el) return false;
  el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  if (el.style) {
    const before = el.style.outline ?? '';
    el.style.outline = '2px solid currentColor';
    setTimeout(() => { if (el.style) el.style.outline = before; }, 2000);
  }
  return true;
}
