/**
 * Receipt image reading stage. A text parser (parseReceipt) is not OCR: it cannot read a photo. This module
 * defines the boundary for a real OCR or vision step, checks whether one is available, and turns its text
 * into receipt fields with a confidence score, traceable evidence and review warnings. When no reader is
 * available the call fails with a concrete message instead of pretending the image was read. Pure except
 * for the injected adapter, so tests use a fake adapter and need no camera or model.
 */
import { parseReceipt } from '../../accounting/receiptParse';

export interface ReceiptImageInput {
  base64?: string;
  uri?: string;
  mimeType?: string;
  fileName?: string;
}

export interface ReceiptReaderOutput {
  text: string;
  /** Whole-document confidence from 0 to 1, when the reader reports it. */
  confidence?: number;
  /** Optional per-line confidence for low-confidence review. */
  lines?: Array<{ text: string; confidence?: number }>;
}

/** One OCR or vision backend (for example a local vision model or an OCR engine). */
export interface ReceiptReader {
  id: string;
  name: string;
  /** True when the engine is installed and can run now. May be async. */
  available: () => boolean | Promise<boolean>;
  read: (input: ReceiptImageInput) => Promise<ReceiptReaderOutput>;
}

export interface ReceiptEvidence {
  readerId: string;
  readerName: string;
  rawText: string;
  lowConfidenceLines: string[];
}

export interface ReceiptExtraction {
  status: 'read' | 'needs-review';
  vendor?: string;
  date?: string;
  totalCents?: number;
  taxCents?: number;
  currency: string;
  category?: string;
  missing: string[];
  confidence: number;
  lowConfidence: boolean;
  warnings: string[];
  evidence: ReceiptEvidence;
}

export const LOW_CONFIDENCE_THRESHOLD = 0.75;

let activeReader: ReceiptReader | null = null;

/** Sets the OCR or vision reader for this session (null removes it). */
export function setReceiptReader(reader: ReceiptReader | null): void {
  activeReader = reader;
}

export function getReceiptReader(): ReceiptReader | null {
  return activeReader;
}

/** The currency printed in receipt text, or USD when no clear symbol or code is present. Pure. */
export function receiptCurrency(text: string): string {
  if (/\b(?:GBP|£)\b|£/.test(text)) return 'GBP';
  if (/€|\bEUR\b/.test(text)) return 'EUR';
  if (/\bCAD\b/.test(text)) return 'CAD';
  if (/\bAUD\b/.test(text)) return 'AUD';
  if (/\b(?:INR|₹)\b|₹/.test(text)) return 'INR';
  return 'USD';
}

const inputProblem = (input: ReceiptImageInput): string | null => {
  if (!input || typeof input !== 'object') return 'No receipt image was given.';
  if (!input.base64 && !input.uri) return 'No receipt image was given: supply an image file or image data.';
  if (input.base64 && !/^[A-Za-z0-9+/=\s]+$/.test(input.base64.slice(0, 200))) return 'The receipt image data is not valid base64.';
  return null;
};

function launcherProblem(reader: ReceiptReader | null, available: boolean): string | null {
  if (!reader) {
    return 'No receipt image reader (OCR or vision model) is available on this device. A text parser cannot read a photo. Ask the person to paste the printed receipt text, or turn on a vision model first; do not guess text from the image.';
  }
  if (!available) return `The receipt image reader "${reader.name}" is not available right now. Ask the person to paste the printed receipt text instead; do not guess text from the image.`;
  return null;
}

function confidenceOf(reader: ReceiptReader, output: ReceiptReaderOutput): number {
  if (typeof output.confidence === 'number' && Number.isFinite(output.confidence)) {
    return Math.min(1, Math.max(0, output.confidence));
  }
  return reader.id ? 0.6 : 0.5;
}

function lowConfidenceLinesOf(output: ReceiptReaderOutput, threshold: number): string[] {
  return (output.lines ?? [])
    .filter((line) => typeof line.confidence === 'number' && line.confidence < threshold && line.text.trim())
    .map((line) => line.text.trim());
}

function reviewWarnings(args: { missing: string[]; lowConfidenceLines: string[]; lowConfidence: boolean }): string[] {
  const warnings: string[] = [];
  if (args.lowConfidence) warnings.push(`The reader was not confident (below ${Math.round(LOW_CONFIDENCE_THRESHOLD * 100)}%). Check every field against the receipt image.`);
  if (args.lowConfidenceLines.length) warnings.push(`Low-confidence text: ${args.lowConfidenceLines.slice(0, 3).join(' | ')}`);
  if (args.missing.length) warnings.push(`Not found in the image text: ${args.missing.join(', ')}. Ask the person or re-scan; never guess these fields.`);
  return warnings;
}

/**
 * Reads a receipt image with a real OCR or vision reader, then parses the text with the same deterministic
 * parser used for typed receipts. Returns missing fields, confidence and warnings so low-confidence results
 * always get a human review. Never fabricates text when no reader is available.
 */
export async function extractReceiptFromImage(
  input: ReceiptImageInput,
  options: { reader?: ReceiptReader; minConfidence?: number } = {},
): Promise<ReceiptExtraction> {
  const problem = inputProblem(input);
  if (problem) throw new Error(problem);
  const reader = options.reader ?? activeReader;
  const available = reader ? await Promise.resolve(reader.available()) : false;
  const launch = launcherProblem(reader, available);
  if (launch || !reader) throw new Error(launch ?? 'No receipt image reader is available.');
  const output = await reader.read(input);
  const text = String(output?.text ?? '').trim();
  if (!text) throw new Error(`The receipt image reader "${reader.name}" returned no text. The image may be unclear; try a sharper photo or paste the receipt text.`);
  const threshold = options.minConfidence ?? LOW_CONFIDENCE_THRESHOLD;
  const confidence = confidenceOf(reader, output);
  const parsed = parseReceipt(text);
  const lowConfidenceLines = lowConfidenceLinesOf(output, threshold);
  const lowConfidence = confidence < threshold;
  const warnings = reviewWarnings({ missing: parsed.missing, lowConfidenceLines, lowConfidence });
  return {
    status: lowConfidence || warnings.length ? 'needs-review' : 'read',
    vendor: parsed.vendor, date: parsed.date, totalCents: parsed.totalCents, taxCents: parsed.taxCents,
    currency: receiptCurrency(text), category: parsed.category, missing: parsed.missing,
    confidence, lowConfidence, warnings,
    evidence: { readerId: reader.id, readerName: reader.name, rawText: text, lowConfidenceLines },
  };
}

/** Plain-text summary for the model, with the evidence and review warnings kept separate from the parsed fields. */
export function formatReceiptExtraction(result: ReceiptExtraction): string {
  const money = (cents?: number) => (cents === undefined ? 'not found' : `${result.currency} ${(cents / 100).toFixed(2)}`);
  const lines = [
    `Status: ${result.status === 'needs-review' ? 'NEEDS REVIEW' : 'read'}`,
    `Vendor: ${result.vendor ?? 'not found'}`,
    `Date: ${result.date ?? 'not found'}`,
    `Total: ${money(result.totalCents)}`,
    `Tax: ${money(result.taxCents)}`,
    `Category: ${result.category ?? 'not guessed'}`,
    `Confidence: ${Math.round(result.confidence * 100)}% (${result.evidence.readerName})`,
  ];
  if (result.missing.length) lines.push(`Missing: ${result.missing.join(', ')}.`);
  if (result.warnings.length) lines.push(`Review warnings: ${result.warnings.join(' ')}`);
  lines.push('Check these fields against the receipt image before using them.');
  return lines.join('\n');
}
