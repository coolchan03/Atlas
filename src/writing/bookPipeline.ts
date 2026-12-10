/**
 * The book pipeline: the stages a book goes through, in order, with each stage's status kept per
 * project. A stage cannot start until every stage before it is done, so drafts never begin before
 * the outline is settled. Pure: the store (bookPipelineStore.ts) holds the state; this decides moves.
 */

export const BOOK_STAGES = [
  'outline',
  'briefs',
  'drafts',
  'continuity',
  'revision',
  'timeline',
] as const;

export type BookStage = (typeof BOOK_STAGES)[number];
export type StageStatus = 'todo' | 'doing' | 'done';
export type BookPipeline = Record<BookStage, StageStatus>;

export type StageMove =
  | { ok: true; pipeline: BookPipeline }
  | { ok: false; reason: string };

export const emptyPipeline = (): BookPipeline =>
  Object.fromEntries(BOOK_STAGES.map((s) => [s, 'todo'])) as BookPipeline;

/** The stage that must be finished before `stage` can start, or null for the first stage. */
export const previousStage = (stage: BookStage): BookStage | null => {
  const i = BOOK_STAGES.indexOf(stage);
  return i > 0 ? BOOK_STAGES[i - 1] : null;
};

/** Every stage before `stage` must be done. Refused with the first one that is not. */
const blocker = (pipeline: BookPipeline, stage: BookStage): string | null => {
  const unfinished = BOOK_STAGES.slice(0, BOOK_STAGES.indexOf(stage)).find((s) => pipeline[s] !== 'done');
  return unfinished ? `${stage} cannot start until ${unfinished} is done` : null;
};

/** Marks a stage as in progress. Refused while an earlier stage is not done, or the stage is already started. */
export function startStage(pipeline: BookPipeline, stage: BookStage): StageMove {
  const why = blocker(pipeline, stage);
  if (why) return { ok: false, reason: why };
  if (pipeline[stage] !== 'todo') return { ok: false, reason: `${stage} is already ${pipeline[stage]}` };
  return { ok: true, pipeline: { ...pipeline, [stage]: 'doing' } };
}

/** Marks a stage as done. Only a stage that is in progress can finish. */
export function finishStage(pipeline: BookPipeline, stage: BookStage): StageMove {
  if (pipeline[stage] !== 'doing') return { ok: false, reason: `${stage} is not in progress` };
  return { ok: true, pipeline: { ...pipeline, [stage]: 'done' } };
}

/** The first stage that is not done yet, or null when the whole book is through. */
export const nextStage = (pipeline: BookPipeline): BookStage | null =>
  BOOK_STAGES.find((s) => pipeline[s] !== 'done') ?? null;
