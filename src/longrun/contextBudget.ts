/**
 * Bounded context, token and work budgets for a long run (audit AG-017).
 *
 * A long run reads many documents in one job. Its prompts must stay within the model's context even when the
 * run has hundreds of documents, and a small model must not be handed a closing prompt built from every full
 * summary. This module keeps short checkpoints that cite durable artifacts (the document path, the unit result
 * id and the shared ledger step), bounds the closing-pass material with an explicit note about left-out
 * checkpoints, caps the milestone list and counts prompt tokens (estimated from characters, never presented as
 * tokenizer output) and relative work units (one per model call, not battery mAh). Pure: tests drive it directly.
 */
import type {
  LongArtifactCitation, LongContextCheckpoint, LongContextState, LongJob, LongMilestone, LongRunLimits, LongUnit, UnitResult,
} from './types';

export const MAX_CONTEXT_CHECKPOINTS = 24;
export const MAX_MILESTONES = 60;
export const MAX_OMITTED_CITATIONS = 200;
export const CHARS_PER_TOKEN_ESTIMATE = 4;
/** Safety limits for one run. They are relative budgets, not a battery measurement. */
export const DEFAULT_LONG_RUN_LIMITS: LongRunLimits = Object.freeze({
  tokenBudget: 300_000,
  energyUnits: 300,
  maxModelCalls: 300,
});

export function estimateTokens(chars: number): number {
  return Math.ceil(Math.max(0, Number.isFinite(chars) ? chars : 0) / CHARS_PER_TOKEN_ESTIMATE);
}

/** Starts or continues the bounded context state of a run. Existing usage carries over across a pause. */
export function initialContextState(existing?: LongContextState, limits?: Partial<LongRunLimits>): LongContextState {
  const merged: LongRunLimits = { ...DEFAULT_LONG_RUN_LIMITS, ...(existing?.limits ?? {}), ...(limits ?? {}) };
  return {
    checkpoints: [...(existing?.checkpoints ?? [])],
    omittedCheckpoints: existing?.omittedCheckpoints ?? 0,
    omittedCitations: [...(existing?.omittedCitations ?? [])],
    ...(existing?.omittedCitationsTruncated ? { omittedCitationsTruncated: existing.omittedCitationsTruncated } : {}),
    milestones: [...(existing?.milestones ?? [])],
    ...(existing?.omittedMilestones ? { omittedMilestones: existing.omittedMilestones } : {}),
    usage: {
      modelCalls: existing?.usage?.modelCalls ?? 0,
      promptChars: existing?.usage?.promptChars ?? 0,
      completionChars: existing?.usage?.completionChars ?? 0,
      estimatedTokens: existing?.usage?.estimatedTokens ?? 0,
      energyUnits: existing?.usage?.energyUnits ?? 0,
    },
    limits: merged,
  };
}

export interface BudgetCharge {
  ok: boolean;
  context: LongContextState;
  reason?: string;
}

/** Charges one model call before it starts. Refuses the call when the run would exceed a budget. */
export function chargeModelCall(context: LongContextState, promptChars: number): BudgetCharge {
  const { limits, usage } = context;
  const promptTokens = estimateTokens(promptChars);
  const next = {
    modelCalls: usage.modelCalls + 1,
    energyUnits: usage.energyUnits + 1,
    promptChars: usage.promptChars + Math.max(0, promptChars),
    completionChars: usage.completionChars,
    estimatedTokens: usage.estimatedTokens + promptTokens,
  };
  if (next.modelCalls > limits.maxModelCalls) {
    return { ok: false, context, reason: `Paused: this run reached its budget of ${limits.maxModelCalls} model calls. Finished documents are saved. Start a new run for the remaining documents.` };
  }
  if (next.energyUnits > limits.energyUnits) {
    return { ok: false, context, reason: `Paused: this run reached its work budget of ${limits.energyUnits} units. Finished documents are saved. Start a new run for the remaining documents.` };
  }
  if (next.estimatedTokens > limits.tokenBudget) {
    return { ok: false, context, reason: `Paused: this run reached its context budget of about ${limits.tokenBudget} tokens (estimated from characters). Finished documents are saved. Start a new run for the remaining documents.` };
  }
  return { ok: true, context: { ...context, usage: next } };
}

/** Charges the reply characters after a model call finishes. */
export function chargeCompletion(context: LongContextState, replyChars: number): LongContextState {
  const chars = Math.max(0, replyChars);
  return {
    ...context,
    usage: {
      ...context.usage,
      completionChars: context.usage.completionChars + chars,
      estimatedTokens: context.usage.estimatedTokens + estimateTokens(chars),
    },
  };
}

/** Keeps the newest milestones, with a count of older ones that were dropped from the record. */
export function addMilestone(context: LongContextState, milestone: LongMilestone): LongContextState {
  const milestones = [...context.milestones, milestone];
  let omitted = context.omittedMilestones ?? 0;
  while (milestones.length > MAX_MILESTONES) {
    milestones.shift();
    omitted += 1;
  }
  return { ...context, milestones, ...(omitted ? { omittedMilestones: omitted } : {}) };
}

function summaryForBudget(summary: string, limit: number): { summary: string; truncated: boolean } {
  const clean = summary.trim();
  if (clean.length <= limit) return { summary: clean, truncated: false };
  const marker = ' … [shortened for context budget; full result kept in the run record]';
  const room = Math.max(20, limit - marker.length);
  return { summary: `${clean.slice(0, room).trimEnd()}${marker}`, truncated: true };
}

/** Builds a short checkpoint for one finished unit, citing the durable result, ledger step and document path. */
export function checkpointForUnit(input: { jobId: string; unit: LongUnit; result: UnitResult; budget: number; now: number }): LongContextCheckpoint | null {
  const { jobId, unit, result, budget, now } = input;
  if (!result.summary) return null;
  const limit = Math.max(160, Math.min(1200, Math.floor(budget * 0.45)));
  const clipped = summaryForBudget(result.summary, limit);
  const citations: LongArtifactCitation[] = [
    { kind: 'result', id: `${jobId}:unit:${unit.id}`, label: `Result for ${unit.name}`, location: `longrun:${jobId}#unit:${unit.id}` },
    { kind: 'document', id: unit.id, label: unit.name, ...(unit.path ? { location: unit.path } : {}) },
  ];
  return {
    id: `cp:${unit.id}`,
    unitId: unit.id,
    createdAt: now,
    summary: clipped.summary,
    ...(clipped.truncated ? { truncated: true } : {}),
    citations,
  };
}

/** Adds one checkpoint and drops the oldest ones beyond the cap, keeping their citations for the closing note. */
export function appendContextCheckpoint(context: LongContextState, checkpoint: LongContextCheckpoint): LongContextState {
  const checkpoints = [...context.checkpoints, checkpoint];
  let omitted = context.omittedCheckpoints;
  const omittedCitations = [...context.omittedCitations];
  let omittedCitationsTruncated = context.omittedCitationsTruncated ?? 0;
  while (checkpoints.length > MAX_CONTEXT_CHECKPOINTS) {
    const dropped = checkpoints.shift();
    if (!dropped) break;
    omitted += 1;
    const citation = dropped.citations.find((c) => c.kind === 'result') ?? dropped.citations[0];
    if (!citation) continue;
    if (omittedCitations.length < MAX_OMITTED_CITATIONS) omittedCitations.push(citation);
    else omittedCitationsTruncated += 1;
  }
  return {
    ...context,
    checkpoints,
    omittedCheckpoints: omitted,
    omittedCitations,
    ...(omittedCitationsTruncated ? { omittedCitationsTruncated } : {}),
  };
}

/** Formats one checkpoint as a prompt entry with its durable citations. */
export function formatCheckpointEntry(checkpoint: LongContextCheckpoint): string {
  const unit = checkpoint.citations.find((c) => c.kind === 'document');
  const result = checkpoint.citations.find((c) => c.kind === 'result');
  const parts = [
    result ? `result ${result.id}` : '',
    result?.location ? `ledger step ${result.location.split('#').pop() ?? result.location}` : '',
    unit?.location ? `file ${unit.location}` : '',
  ].filter(Boolean);
  return `[${unit?.label ?? checkpoint.unitId}${parts.length ? ` | ${parts.join(' | ')}` : ''}]\n${checkpoint.summary}`;
}

export interface ClosingContext {
  material: string;
  included: number;
  omitted: number;
  truncated: boolean;
}

function checkpointEntryForJob(job: LongJob, checkpoint: LongContextCheckpoint): string {
  const result = job.results[checkpoint.unitId];
  const scopeNote = result && result.instructionUsed !== undefined && result.instructionUsed !== job.instruction
    ? `\nResult produced under earlier instructions: ${result.instructionUsed}` : '';
  return `${formatCheckpointEntry(checkpoint)}${scopeNote}`;
}

function fittingEntries(job: LongJob, checkpoints: LongContextCheckpoint[], cap: number): string[] {
  const entries: string[] = [];
  let used = 0;
  for (const checkpoint of checkpoints) {
    const entry = checkpointEntryForJob(job, checkpoint);
    if (used > 0 && used + entry.length + 2 > cap) break;
    const clipped = entry.length > cap ? `${entry.slice(0, Math.max(80, cap - 3))}…` : entry;
    entries.push(clipped);
    used += clipped.length + 2;
  }
  return entries;
}

function closingBudgetNote(leftOut: number, total: number, omittedNames: string[]): string {
  const shown = omittedNames.slice(0, 12).join(', ');
  const more = omittedNames.length > 12 ? ` and ${omittedNames.length - 12} more` : '';
  const hiddenCount = leftOut - omittedNames.length;
  const extra = hiddenCount > 0 ? ` (${hiddenCount} more not listed)` : '';
  const shownPart = shown ? ` Omitted: ${shown}${more}.` : '';
  return `Context budget note: ${leftOut} of ${total} document checkpoints were left out of this closing pass to fit the model context.${shownPart}${extra} Their full results stay in the run record and the shared execution ledger, so this pass must not be treated as covering them.`;
}

function fallbackCheckpoints(job: LongJob, budget: number): LongContextCheckpoint[] {
  return job.units.flatMap((unit) => {
    const result = job.results[unit.id];
    if (!result?.summary) return [];
    const checkpoint = checkpointForUnit({ jobId: job.id, unit, result, budget, now: job.updatedAt ?? 0 });
    return checkpoint ? [checkpoint] : [];
  });
}

/**
 * Builds the closing-pass material from bounded checkpoints. The total stays near the prompt budget. When
 * checkpoints do not fit (or older checkpoints were already dropped), the note names the omitted documents so
 * a partial closing pass is never shown as complete.
 */
export function boundedClosingContext(job: LongJob, budget: number): ClosingContext {
  const stored = job.context?.checkpoints ?? [];
  const checkpoints = stored.length ? stored : fallbackCheckpoints(job, budget);
  if (!checkpoints.length) return { material: '', included: 0, omitted: 0, truncated: false };
  const omittedFromArchive = stored.length ? (job.context?.omittedCheckpoints ?? 0) : 0;
  const archivedNames = stored.length ? (job.context?.omittedCitations ?? []).map((c) => c.label) : [];
  const archivedTruncated = job.context?.omittedCitationsTruncated ?? 0;
  const total = checkpoints.length + omittedFromArchive + archivedTruncated;
  const cap = Math.max(500, Math.min(Math.floor(budget * 6), 24_000));
  const entries = fittingEntries(job, checkpoints, cap);
  const leftOut = checkpoints.length - entries.length + omittedFromArchive + archivedTruncated;
  if (leftOut <= 0) return { material: entries.join('\n\n'), included: entries.length, omitted: 0, truncated: false };
  const omittedNames = [
    ...archivedNames,
    ...checkpoints.slice(entries.length).map((c) => c.citations.find((x) => x.kind === 'document')?.label ?? c.unitId),
  ].filter(Boolean);
  return {
    material: `${closingBudgetNote(leftOut, total, omittedNames)}\n\n${entries.join('\n\n')}`,
    included: entries.length,
    omitted: leftOut,
    truncated: true,
  };
}

/** One plain line for screens and progress messages. Never presents estimated tokens as measured ones. */
export function budgetSummaryLine(job: LongJob): string | null {
  const context = job.context;
  if (!context) return null;
  const { usage, limits } = context;
  const checkpoints = context.checkpoints.length;
  const older = context.omittedCheckpoints + (context.omittedCitationsTruncated ?? 0);
  return `Context budget: ${usage.modelCalls}/${limits.maxModelCalls} model calls, ~${usage.estimatedTokens}/${limits.tokenBudget} tokens (estimated from characters), ${usage.energyUnits}/${limits.energyUnits} work units. ${checkpoints} checkpoint${checkpoints === 1 ? '' : 's'} kept${older ? `, ${older} older left out of prompts` : ''}.`;
}

/** The newest human-readable milestone, or null when the run has none. */
export function latestMilestone(job: LongJob): LongMilestone | null {
  const milestones = job.context?.milestones ?? [];
  return milestones.length ? milestones[milestones.length - 1] : null;
}
