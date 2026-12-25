/**
 * Finds a control's point from OCR pieces. Hosts return normalized boxes (0 to 1) of the screenshot,
 * so the point scales to the screenshot pixels the host tap primitive expects.
 */
import type { VisualPoint } from './browserVisual';

export interface VisualLine {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface VisualSize { width: number; height: number }

const MAX_LINES = 400;
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Lowercase words without accents, so "Café" matches "cafe" and punctuation does not block a match. */
export function visualWords(value: string): string[] {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Keep only finite, non-empty OCR pieces with boxes inside the screenshot. */
export function parseVisualLines(raw: unknown): VisualLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: VisualLine[] = [];
  for (const entry of raw.slice(0, MAX_LINES)) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const left = Number(item.left);
    const top = Number(item.top);
    const width = Number(item.width);
    const height = Number(item.height);
    if (!text || !Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(width) || !Number.isFinite(height)) continue;
    if (left < 0 || top < 0 || left > 1 || top > 1 || width <= 0 || height <= 0) continue;
    const right = clamp01(left + width);
    const bottom = clamp01(top + height);
    if (right <= left || bottom <= top) continue;
    lines.push({ text, left, top, width: right - left, height: bottom - top });
  }
  return lines;
}

/** Score how well a line matches the query words; null when at least one query word is missing. */
function scoreLine(text: string, wanted: string[], wantedText: string): number | null {
  const lineWords = visualWords(text);
  if (lineWords.length === 0) return null;
  const hasAll = wanted.every((word) => lineWords.some((candidate) => candidate === word || (word.length >= 3 && candidate.startsWith(word))));
  if (!hasAll) return null;
  if (text === wantedText) return 0;
  if (text.startsWith(`${wantedText} `)) return 1;
  if (` ${text} `.includes(` ${wantedText} `)) return 2;
  return 3 + Math.max(0, lineWords.length - wanted.length) * 0.05;
}

function isBetterCandidate(next: { score: number; length: number; line: VisualLine }, best: { score: number; length: number; line: VisualLine } | null): boolean {
  if (!best) return true;
  if (next.score !== best.score) return next.score < best.score;
  if (next.length !== best.length) return next.length < best.length;
  return next.line.top < best.line.top;
}

/**
 * Returns the center of the best OCR piece that contains every query word, in screenshot pixels.
 * Exact and prefix phrases win over longer lines; a query with no match returns null.
 */
export function matchVisualPoint(query: string, rawLines: unknown, size: VisualSize): VisualPoint | null {
  const width = Number(size?.width);
  const height = Number(size?.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const wanted = visualWords(query);
  if (wanted.length === 0) return null;
  const wantedText = wanted.join(' ');
  let best: { score: number; length: number; line: VisualLine } | null = null;

  for (const line of parseVisualLines(rawLines)) {
    const text = visualWords(line.text).join(' ');
    const score = scoreLine(text, wanted, wantedText);
    if (score === null) continue;
    const next = { score, length: text.length, line };
    if (isBetterCandidate(next, best)) best = next;
  }
  if (!best) return null;
  return {
    x: Math.min(width, Math.round(clamp01(best.line.left + best.line.width / 2) * width)),
    y: Math.min(height, Math.round(clamp01(best.line.top + best.line.height / 2) * height)),
  };
}
