/**
 * Picks one control out of the matches a page returns for a word search, so tools can press or fill
 * something by its visible words instead of needing a numbered read first. Pure: no WebView, no store.
 * An exact label that occurs once wins; if more than one control fits, nothing is picked and the
 * caller lists the matches for browse_click / browse_type.
 */
import type { PageElement, PageElementKind } from './pageSnapshot';

/** Control kinds that browse_click_text may press. */
export const CLICK_TEXT_KINDS: readonly PageElementKind[] = ['link', 'button', 'menuitem', 'tab', 'choice'];

/** Control kinds that browse_fill may type into. Password and payment fields stay guarded by the type path. */
export const FILL_KINDS: readonly PageElementKind[] = ['field'];

const normalize = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Reads an optional kind parameter. Throws a plain message for an unknown kind. Pure. */
export function parseKind(value: unknown, allowed: readonly PageElementKind[]): PageElementKind | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const kind = value.trim().toLowerCase() as PageElementKind;
  if (!allowed.includes(kind)) throw new Error(`kind must be one of: ${allowed.join(', ')}.`);
  return kind;
}

export type ControlPick =
  | { kind: 'none' }
  | { kind: 'one'; el: PageElement }
  | { kind: 'many'; matches: PageElement[] };

/**
 * Chooses a single control from matches already filtered to the wanted words.
 * A single exact label wins; otherwise a single start-of-label match wins; a lone match wins.
 * Anything else stays ambiguous so the model picks a number with browse_click or browse_type.
 */
export function pickControl(matches: readonly PageElement[], query: string): ControlPick {
  if (!matches.length) return { kind: 'none' };
  const want = normalize(query);
  const exact = matches.filter((el) => normalize(el.label) === want);
  if (exact.length === 1) return { kind: 'one', el: exact[0] };
  if (exact.length === 0) {
    const starts = matches.filter((el) => normalize(el.label).startsWith(want));
    if (starts.length === 1) return { kind: 'one', el: starts[0] };
    if (matches.length === 1) return { kind: 'one', el: matches[0] };
  }
  return { kind: 'many', matches: [...matches] };
}

/** One line per match for the ambiguity reply, capped so a reply stays short. Pure. */
export function matchLines(matches: readonly PageElement[]): string {
  return matches.slice(0, 8).map((el) => `[${el.id}] ${el.kind}: ${el.label || '(no label)'}`).join('\n');
}

/** Plain reply when more than one control fits; it names the number to use next. Pure. */
export function ambiguousReply(query: string, matches: readonly PageElement[], opts: { what: string; total: number; nextTool: string }): string {
  const more = opts.total > matches.length ? `\n(${opts.total} in all; narrow it with more words or kind.)` : '';
  return `More than one ${opts.what} matches "${query}". Use ${opts.nextTool} with the number of the one you want:\n${matchLines(matches)}${more}`;
}
