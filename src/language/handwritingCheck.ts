/**
 * Handwriting check for non-Latin scripts, by OCR only: the person writes a character, OCR reads it, and this says whether the
 * reading is the character asked for. Stroke order is not checked. The comparison is on Unicode-normalised text with spaces and
 * invisible joiners removed, so a reading that differs only in form or spacing still counts. Pure.
 */

export type HandwritingVerdict = 'match' | 'mismatch' | 'unclear';

export interface HandwritingResult {
  verdict: HandwritingVerdict;
  /** What OCR read, normalised. Empty when nothing was read. */
  read: string;
}

const INVISIBLE = /[\s­​-‍⁠﻿]+/gu;

/** NFC form with spaces and zero-width characters removed. */
export function normaliseChar(text: string): string {
  return text.normalize('NFC').replace(INVISIBLE, '');
}

export function checkHandwriting(target: string, ocrText: string): HandwritingResult {
  const want = normaliseChar(target);
  const read = normaliseChar(ocrText);
  if (!want) return { verdict: 'unclear', read };
  if (!read) return { verdict: 'unclear', read };
  return { verdict: read === want ? 'match' : 'mismatch', read };
}
