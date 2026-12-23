/**
 * Shared accessibility helpers (audit H19): screen reader props, touch-target hit slop, focus order and text-size
 * aware truncation. Components use these instead of repeating labels and sizes by hand.
 */
import { A11Y, SIZES } from './tokens';

export interface HitSlop { top: number; bottom: number; left: number; right: number }

/** Extra press area needed so a control of `size` dp still meets the 48dp touch target (or 32dp for mouse). */
export function hitSlopFor(size: number, touch = true): HitSlop {
  const min = touch ? SIZES.touchTarget : SIZES.pointerTarget;
  const pad = Math.max(0, Math.ceil((min - size) / 2));
  return { top: pad, bottom: pad, left: pad, right: pad };
}

/** Props for an icon-only or compact button so screen readers announce what it does. */
export function a11yButton(label: string, hint?: string): { accessible: true; accessibilityRole: 'button'; accessibilityLabel: string; accessibilityHint?: string } {
  return hint
    ? { accessible: true, accessibilityRole: 'button', accessibilityLabel: label, accessibilityHint: hint }
    : { accessible: true, accessibilityRole: 'button', accessibilityLabel: label };
}

/** Props for a section heading. */
export function a11yHeader(label: string): { accessibilityRole: 'header'; accessibilityLabel: string } {
  return { accessibilityRole: 'header', accessibilityLabel: label };
}

/** A label that includes the value, so a screen reader does not read a bare number. */
export function valueLabel(name: string, value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === '') return name;
  return `${name}: ${String(value)}`;
}

/** Order ids by a preferred order, keeping unlisted ids after them in their original order. Pure. */
export function focusOrder(ids: string[], preferred: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [...preferred, ...ids]) {
    if (!ids.includes(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Reduced-motion check shared by components that set their own timings. */
export const motionAllowed = (reduced: boolean): boolean => !reduced;

/** Whether a text still fits `lines` at the given font scale, for plain truncation hints. */
export function fitsLines(text: string, lines: number, opts: { charsPerLine: number; fontScale?: number }): boolean {
  const perLine = Math.max(8, Math.floor(opts.charsPerLine / Math.max(1, opts.fontScale ?? 1)));
  return text.length <= perLine * Math.max(1, lines);
}

/** True when the font scale is still inside the supported accessibility range. */
export const supportedFontScale = (scale: number): boolean => Number.isFinite(scale) && scale <= A11Y.maxFontScale;
