/**
 * Evidence and stage diagnostics for a bank statement read (audit C08, C10, H23, H31).
 * Every statement gets a deterministic checksum, a verification record against the source balances and an
 * exceptions list. Stage timings and safe error text are kept so a first-use PDF failure can be traced
 * without logging account numbers or amounts. Pure apart from the "last run" holder used for diagnostics.
 */
import { sha256 } from 'js-sha256';
import type { StatementResult } from './processStatement';

export interface StatementStage {
  stage: string;
  ok: boolean;
  ms: number;
  detail?: string;
}

export interface StatementRunLog {
  fileName: string;
  startedAt: number;
  stages: StatementStage[];
}

export interface StatementEvidence {
  fileName: string;
  checksum: string;
  verified: boolean;
  checkStatus: StatementResult['check']['status'];
  transactions: number;
  openingCents?: number;
  closingCents?: number;
  netCents: number;
  inCents: number;
  outCents: number;
  exceptions: string[];
  reviewNotes: string[];
  generatedAt: number;
}

const MAX_DETAIL = 160;

/** A short, safe message for diagnostics. Never includes a stack or file contents. */
export function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_DETAIL) || 'unknown error';
}

export function createStatementRunLog(fileName: string): StatementRunLog {
  return { fileName, startedAt: Date.now(), stages: [] };
}

let lastRunLog: StatementRunLog | null = null;

export function setLastStatementRunLog(log: StatementRunLog): void {
  lastRunLog = log;
}

export function getLastStatementRunLog(): StatementRunLog | null {
  return lastRunLog;
}

/** Records one synchronous stage, its time and a safe error text, then rethrows the error unchanged. */
export function recordStage<T>(log: StatementRunLog | undefined, stage: string, work: () => T): T {
  const started = Date.now();
  try {
    const value = work();
    log?.stages.push({ stage, ok: true, ms: Date.now() - started });
    return value;
  } catch (error) {
    log?.stages.push({ stage, ok: false, ms: Date.now() - started, detail: safeErrorMessage(error) });
    throw error;
  }
}

/** Records one asynchronous stage, its time and a safe error text, then rethrows the error unchanged. */
export async function recordStageAsync<T>(log: StatementRunLog | undefined, stage: string, work: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    const value = await work();
    log?.stages.push({ stage, ok: true, ms: Date.now() - started });
    return value;
  } catch (error) {
    log?.stages.push({ stage, ok: false, ms: Date.now() - started, detail: safeErrorMessage(error) });
    throw error;
  }
}

/** A fixed fingerprint of the parsed statement: file name, page sources, period, balances and every row. */
export function statementChecksum(result: StatementResult, rawText = ''): string {
  const read = result.read;
  const lines = [
    result.fileName,
    rawText,
    read.pageSources.join(','),
    read.period ? `${read.period.start}..${read.period.end}` : '',
    String(read.openingCents ?? ''),
    String(read.closingCents ?? ''),
    String(read.account ?? ''),
    ...read.rows.map((row) => [row.n, row.date, row.description, row.cents, row.page, row.section ?? '', row.signFrom].join('|')),
  ];
  return sha256(lines.join('\n'));
}

function statementExceptions(result: StatementResult): string[] {
  const out: string[] = [];
  const { read, check } = result;
  if (!read.rows.length) out.push('No transactions were read from the statement.');
  if (check.status === 'off') out.push(check.headline, ...check.where.filter((line) => !out.includes(line)));
  if (check.status === 'unchecked') out.push(check.headline);
  if (read.unreadable.length) out.push(`${read.unreadable.length} dated line(s) had no amount that could be read.`);
  for (const section of read.sectionTotals) {
    if (section.statedCents !== section.rowsCents) out.push(`Section "${section.label}" on page ${section.page} does not add up to its printed total.`);
  }
  return [...new Set(out)];
}

function statementReviewNotes(result: StatementResult): string[] {
  const notes: string[] = [...result.notes, ...result.check.notes];
  const guessedSigns = result.read.rows.filter((row) => row.signFrom === 'none' || row.signFrom === 'words').length;
  if (guessedSigns) notes.push(`${guessedSigns} transaction sign(s) are guesses and need a person's review.`);
  const picturePages = result.read.pageSources.filter((source) => source !== 'text').length;
  if (picturePages) notes.push(`${picturePages} page(s) were read from a picture; check their amounts against the original.`);
  return [...new Set(notes)];
}

/** Builds the verification record shown to the person and saved beside the CSV. */
export function statementEvidence(result: StatementResult, options: { rawText?: string; now?: number } = {}): StatementEvidence {
  const exceptions = statementExceptions(result);
  return {
    fileName: result.fileName,
    checksum: statementChecksum(result, options.rawText ?? ''),
    verified: result.check.status === 'ties' && exceptions.length === 0,
    checkStatus: result.check.status,
    transactions: result.read.rows.length,
    openingCents: result.read.openingCents,
    closingCents: result.read.closingCents,
    netCents: result.check.netCents,
    inCents: result.check.inCents,
    outCents: result.check.outCents,
    exceptions,
    reviewNotes: statementReviewNotes(result),
    generatedAt: options.now ?? Date.now(),
  };
}

const money = (cents: number): string => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;

/** Plain-text summary of the checksum, balance check and exceptions. */
export function formatStatementEvidence(evidence: StatementEvidence): string {
  const state = evidence.verified ? 'verified against the source balances' : `not verified (check: ${evidence.checkStatus})`;
  const lines = [
    `Checksum: ${evidence.checksum.slice(0, 16)}`,
    `Verification: ${state}; ${evidence.transactions} transaction(s), opening ${evidence.openingCents === undefined ? 'not found' : money(evidence.openingCents)}, closing ${evidence.closingCents === undefined ? 'not found' : money(evidence.closingCents)}, net ${money(evidence.netCents)}.`,
  ];
  if (evidence.exceptions.length) lines.push(`Exceptions (${evidence.exceptions.length}):`, ...evidence.exceptions.slice(0, 6).map((line) => `- ${line}`));
  if (evidence.reviewNotes.length) lines.push(`Review notes: ${evidence.reviewNotes.slice(0, 4).join(' ')}`);
  return lines.join('\n');
}

/** One line per stage for support and tests; shows where a first-use read stopped. */
export function formatStatementStages(log: StatementRunLog | null): string {
  if (!log) return 'No statement read has run in this session.';
  const rows = log.stages.map((stage) => `${stage.ok ? 'ok' : 'FAILED'} ${stage.stage} (${stage.ms} ms)${stage.detail ? `: ${stage.detail}` : ''}`);
  return [`Statement read for "${log.fileName}":`, ...rows].join('\n');
}

/** JSON for the saved evidence file: checksum, checks, exceptions and per-row source evidence. */
export function statementEvidenceJson(result: StatementResult, evidence: StatementEvidence): string {
  return `${JSON.stringify({
    fileName: result.fileName,
    checksum: evidence.checksum,
    generatedAt: evidence.generatedAt,
    verified: evidence.verified,
    checkStatus: evidence.checkStatus,
    sourceTotals: {
      openingCents: evidence.openingCents ?? null,
      closingCents: evidence.closingCents ?? null,
      netCents: evidence.netCents,
      inCents: evidence.inCents,
      outCents: evidence.outCents,
    },
    exceptions: evidence.exceptions,
    reviewNotes: evidence.reviewNotes,
    transactions: result.read.rows.map((row) => ({
      n: row.n, date: row.date, description: row.description, cents: row.cents, page: row.page,
      section: row.section ?? null, signFrom: row.signFrom, balanceCents: row.balanceCents ?? null,
    })),
  }, null, 2)}\n`;
}
