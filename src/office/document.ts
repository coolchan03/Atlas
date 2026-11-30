/**
 * Documents the AI writes and edits in plain markdown: headings, paragraphs, bullet lists. Edits are done by code on whole sections, so a
 * small model that is asked to "change the budget section" cannot lose the rest of the document by rewriting all of it.
 */
export const MAX_DOC_CHARS = 200_000;

export interface Heading { level: number; title: string; line: number }

/** The headings in order, ignoring lines inside code fences. */
export function outline(text: string): Heading[] {
  const out: Heading[] = [];
  let fenced = false;
  text.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const m = !fenced && /^(#{1,6})\s+(.*\S)\s*$/.exec(line);
    if (m) out.push({ level: m[1].length, title: m[2], line: i });
  });
  return out;
}

const sameTitle = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Adds text at the end, separated by a blank line. */
export function appendText(text: string, more: string): string {
  return `${text.replace(/\s+$/, '')}${text.trim() ? '\n\n' : ''}${more.trim()}\n`;
}

/** Replaces the body of the section under a heading (keeping the heading; the section ends at the next heading of the same or higher level). */
export function replaceSection(text: string, heading: string, body: string): { text: string } | { error: string } {
  const heads = outline(text);
  const at = heads.findIndex((h) => sameTitle(h.title, heading));
  if (at < 0) return { error: `There is no heading "${heading}". The headings are: ${heads.map((h) => h.title).join('; ') || '(none)'}.` };
  const lines = text.split('\n');
  const end = heads.slice(at + 1).find((h) => h.level <= heads[at].level)?.line ?? lines.length;
  const next = [...lines.slice(0, heads[at].line + 1), '', body.trim(), '', ...lines.slice(end)].join('\n').replace(/\n{3,}/g, '\n\n');
  return { text: `${next.replace(/\s+$/, '')}\n` };
}

/** Replaces every occurrence of some text; says how many were changed (none is an error, so a wrong guess is noticed). */
export function replaceText(text: string, find: string, replacement: string): { text: string; count: number } | { error: string } {
  if (!find) return { error: 'Say which text to find.' };
  const parts = text.split(find);
  if (parts.length === 1) return { error: `"${find.slice(0, 60)}" is not in the document.` };
  return { text: parts.join(replacement), count: parts.length - 1 };
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s: string): string => escapeHtml(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>').replace(/`([^`]+)`/g, '<code>$1</code>');

/** A small, safe conversion to HTML (every character from the document is escaped first). */
export function toHtml(text: string, title: string): string {
  const out: string[] = [];
  let [list, para] = [false, [] as string[]];
  const closeList = (): void => { if (list) { out.push('</ul>'); list = false; } };
  const closePara = (): void => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    const item = /^[-*+]\s+(.*)$|^\d+[.)]\s+(.*)$/.exec(line);
    if (!line) { closePara(); closeList(); continue; }
    if (h) { closePara(); closeList(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    if (item) { closePara(); if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(item[1] ?? item[2])}</li>`); continue; }
    closeList(); para.push(line);
  }
  closePara(); closeList();
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${out.join('\n')}</body></html>`;
}
