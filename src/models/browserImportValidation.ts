/**
 * MODEL-05 · Checks before a browser-downloaded file is imported.
 * Pure rules for duplicate transfers, free space, format, size, published checksum,
 * HTML sign-in pages and shard/companion completeness.
 */
import { formatBytes } from '../utils/formatBytes';
import type { DownloadSourceInfo, SourceRole } from './browserDownload';

const ACTIVE_STATUSES = new Set(['pending', 'running', 'retrying', 'waiting_for_network', 'processing']);

/** Stops a second transfer for the same file and only retries a failed one. */
export function canStartTransfer(existingStatus: string | undefined, intent: 'start' | 'retry'): { ok: boolean; message: string } {
  if (existingStatus && ACTIVE_STATUSES.has(existingStatus)) {
    return { ok: false, message: 'This file is already downloading. Wait for it, or cancel it first.' };
  }
  if (intent === 'start' && existingStatus === 'failed') {
    return { ok: false, message: 'This download failed. Use Retry, or Remove it before you start again.' };
  }
  if (intent === 'retry' && existingStatus && existingStatus !== 'failed') {
    return { ok: false, message: 'Only a failed download can be retried.' };
  }
  return { ok: true, message: '' };
}

export interface PickedFileFact {
  name: string;
  size?: number | null;
  headText?: string | null;
  sha256?: string | null;
}

export interface ImportExpectation {
  fileName?: string;
  /** Plain name used in an error when no exact file name applies. */
  label?: string;
  /** File extension without the dot (for example 'gguf'). */
  format?: string;
  sizeBytes?: number;
  sha256?: string;
  role?: SourceRole;
  /** True for a shard or companion: the picked file name must match exactly. */
  byName?: boolean;
  required?: boolean;
}

export type ImportIssueCode = 'format' | 'html' | 'size' | 'checksum' | 'shards' | 'dependency' | 'empty';

export interface ImportValidation {
  ok: boolean;
  code: 'ok' | ImportIssueCode;
  message: string;
  checksumChecked: boolean;
  sizeChecked: boolean;
}

export function fileFormat(name: string): string {
  const clean = (name || '').split(/[?#]/)[0];
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : '';
}

export function looksLikeHtml(headText?: string | null): boolean {
  if (!headText) return false;
  const text = headText.replace(/^\uFEFF/, '').trimStart().toLowerCase();
  if (text.startsWith('<!doctype html') || text.startsWith('<html') || text.startsWith('<head') || text.startsWith('<body')) return true;
  if (text.startsWith('<?xml') && text.includes('<html')) return true;
  return /<(?:title|h1)[^>]*>[^<]*(sign in|log in|login|access denied|forbidden|not found|error 4\d\d)/i.test(text);
}

export function checkFreeSpace(availableBytes: number, neededBytes: number): { ok: boolean; message: string } {
  if (!Number.isFinite(neededBytes) || neededBytes <= 0) return { ok: true, message: '' };
  if (!Number.isFinite(availableBytes) || availableBytes >= neededBytes) return { ok: true, message: '' };
  const free = Math.max(0, Number.isFinite(availableBytes) ? availableBytes : 0);
  const short = neededBytes - free;
  return {
    ok: false,
    message: `Not enough free space. This file needs ${formatBytes(neededBytes)}; ${formatBytes(free)} is free. Free ${formatBytes(short)} or more and try again.`,
  };
}

export function expectationsForSource(source: DownloadSourceInfo, options: { byName?: boolean } = {}): ImportExpectation[] {
  if (source.shards && source.shards.length > 0) {
    return source.shards.map((shard) => ({
      fileName: shard.name,
      format: fileFormat(source.fileName) || 'gguf',
      sizeBytes: shard.sizeBytes,
      sha256: shard.sha256,
      role: 'shard' as const,
      byName: true,
      required: true,
    }));
  }
  return [{
    label: 'main model file',
    fileName: options.byName || source.role !== 'main' ? source.fileName : undefined,
    format: fileFormat(source.fileName) || undefined,
    sizeBytes: source.sizeBytes || undefined,
    sha256: source.sha256,
    role: source.role,
    byName: options.byName || source.role !== 'main',
    required: true,
  }];
}

export function expectationForCompanion(source: DownloadSourceInfo, required = true): ImportExpectation {
  return {
    fileName: source.fileName,
    format: fileFormat(source.fileName) || undefined,
    sizeBytes: source.sizeBytes || undefined,
    sha256: source.sha256,
    role: source.role,
    byName: true,
    required,
  };
}

function matchesFreeForm(expected: ImportExpectation, fact: PickedFileFact): boolean {
  if (expected.byName) return false;
  const wantedFormat = expected.format?.toLowerCase();
  const actualFormat = fileFormat(fact.name);
  if (wantedFormat && actualFormat !== wantedFormat) return false;
  if (expected.fileName && expected.fileName.toLowerCase() !== fact.name.toLowerCase()) return false;
  return true;
}

function assignExpectations(
  facts: PickedFileFact[],
  expectations: ImportExpectation[],
  assigned: Array<ImportExpectation | null>,
): Set<number> {
  const used = new Set<number>();
  // Named shards and companions match first, so a projector picked before the main file is not mistaken for it.
  facts.forEach((fact, index) => {
    const hit = expectations.findIndex((expected, i) => !used.has(i) && expected.byName && !!expected.fileName && expected.fileName.toLowerCase() === fact.name.toLowerCase());
    if (hit >= 0) { used.add(hit); assigned[index] = expectations[hit]; }
  });
  facts.forEach((fact, index) => {
    if (assigned[index]) return;
    const hit = expectations.findIndex((expected, i) => !used.has(i) && matchesFreeForm(expected, fact));
    if (hit >= 0) { used.add(hit); assigned[index] = expectations[hit]; }
  });
  // An unassigned pick still gets checked against a free-form main expectation, so a wrong format or size is named.
  facts.forEach((_fact, index) => {
    if (assigned[index]) return;
    const free = expectations.findIndex((expected, i) => !used.has(i) && !expected.byName && !expected.fileName);
    if (free >= 0) { used.add(free); assigned[index] = expectations[free]; }
  });
  return used;
}

function invalid(code: ImportIssueCode, message: string): ImportValidation {
  return { ok: false, code, message, checksumChecked: false, sizeChecked: false };
}

function validateOne(fact: PickedFileFact, expected: ImportExpectation | null, requireChecksum: boolean): ImportValidation | null {
  if (fact.size != null && fact.size <= 0) return invalid('empty', `${fact.name} is empty (0 bytes). Download it again.`);
  if (looksLikeHtml(fact.headText)) {
    return invalid('html', `${fact.name} is a web page, not a model file. Sign in on the publisher page, then download the file itself.`);
  }
  const wantedFormat = expected?.format?.toLowerCase();
  const actualFormat = fileFormat(fact.name);
  if (wantedFormat && actualFormat !== wantedFormat) {
    return invalid('format', `${fact.name} is not a .${wantedFormat} file. Pick the file you downloaded for this model.`);
  }
  if (expected?.sizeBytes && expected.sizeBytes > 0 && fact.size != null && fact.size !== expected.sizeBytes) {
    return invalid('size', `${fact.name} is ${formatBytes(fact.size)}; the published file is ${formatBytes(expected.sizeBytes)}. The download is incomplete or is the wrong file.`);
  }
  if (!expected?.sha256) return null;
  if (!fact.sha256) {
    return requireChecksum ? invalid('checksum', `Could not read ${fact.name} to check its published checksum. Move it to a local folder and pick it again.`) : null;
  }
  if (fact.sha256.toLowerCase() !== expected.sha256.toLowerCase()) {
    return invalid('checksum', `${fact.name} does not match the published checksum. Delete it and download it again.`);
  }
  return null;
}

/** Checks picked files against what the public source promised: format, size, checksum, HTML and companions. */
export function validatePickedBatch(
  facts: PickedFileFact[],
  expectations: ImportExpectation[],
  options: { requireChecksum?: boolean } = {},
): ImportValidation {
  if (facts.length === 0) return invalid('empty', 'No file was picked.');
  const assigned: Array<ImportExpectation | null> = facts.map(() => null);
  const used = assignExpectations(facts, expectations, assigned);
  const missing = expectations.filter((expected, index) => !used.has(index) && (expected.required ?? expected.byName ?? !!expected.fileName));
  if (missing.length > 0) {
    const names = missing.map((item) => item.fileName || item.label || item.format || 'needed file').join(', ');
    const shard = missing.some((item) => item.role === 'shard');
    return invalid(shard ? 'shards' : 'dependency', shard ? `The download is missing part(s): ${names}.` : `Missing needed file: ${names}.`);
  }
  let checksumChecked = false;
  let sizeChecked = false;
  for (let i = 0; i < facts.length; i++) {
    const expected = assigned[i];
    const issue = validateOne(facts[i], expected, !!options.requireChecksum);
    if (issue) return issue;
    if (expected?.sizeBytes && facts[i].size != null) sizeChecked = true;
    if (expected?.sha256 && facts[i].sha256) checksumChecked = true;
  }
  return { ok: true, code: 'ok', message: 'File checks passed.', checksumChecked, sizeChecked };
}
