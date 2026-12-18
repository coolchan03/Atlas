/**
 * The files each kind of agent project writes when it is created, and that its rules keep up to date as work goes on.
 * Pure: it returns the list and writes through an injected function, so the rules are tested without storage.
 *
 * A writing project gets a story bible (the basis for compaction, see `services/compactionRules`). A therapy project has
 * no story bible; it keeps its own rules file instead. A work project keeps a summary and a decision log.
 */

export type AgentStyle = 'writing' | 'therapy' | 'work' | 'business' | 'accounting' | 'research' | 'general';

export interface SetupFile { name: string; content: string }

/** The story bible's document name. Save and compaction both look it up by this name. */
export const STORY_BIBLE_NAME = 'Story bible.md';
export const STORY_BIBLE_TEMPLATE = '# Story bible\n\n## Characters\n\n## Places\n\n## Timeline\n\n## Rules of the world\n';
const STORY_BIBLE: SetupFile = { name: STORY_BIBLE_NAME, content: STORY_BIBLE_TEMPLATE };
const RUNNING_SUMMARY: SetupFile = { name: 'Running summary.md', content: '# Running summary\n' };
/** The whole book so far, one chapter after another. The writer adds each finished chapter here (update_project_document, append). */
const BOOK_SO_FAR: SetupFile = { name: 'Book so far.md', content: '# Book so far\n' };
const THERAPY_RULES: SetupFile = {
  name: 'Session rules.md',
  content: '# Session rules\n\n## What the person asked for\n\n## Limits\n',
};
const WORK_SUMMARY: SetupFile = { name: 'Summary.md', content: '# Summary\n' };
const DECISION_LOG: SetupFile = { name: 'Decision log.md', content: '# Decision log\n' };
const BUSINESS_OVERVIEW: SetupFile = { name: 'Business overview.md', content: '# Business overview\n\n## Goals and measures\n\n## Services and pricing\n\n## Ideal clients\n\n## Known constraints and assumptions\n\n## Open questions\n' };
const BUSINESS_DECISIONS: SetupFile = { name: 'Business decisions.md', content: '# Business decisions\n\nFor each decision, record the date, decision, reason, alternatives considered and when to review it.\n' };
const BUSINESS_ACTIONS: SetupFile = { name: 'Business actions.md', content: '# Business actions\n\n| Action | Owner | Due date | Status | Source or notes |\n|---|---|---|---|---|\n' };

const BOOKKEEPING_NOTES: SetupFile = { name: 'Bookkeeping notes.md', content: '# Bookkeeping notes\n\n## Accounts in use\n\n## Categorization rules (confirmed)\n\n## Reconciliations\n\n| Period | Account | Opening | Closing | Ties? | Notes |\n|---|---|---|---|---|---|\n\n## Open questions\n' };
const RESEARCH_NOTES: SetupFile = { name: 'Research notes.md', content: '# Research notes\n\n## Question\n\n## Scope\n\n## Findings and their sources\n\n## Open questions\n' };

const FILES_BY_STYLE: Record<AgentStyle, SetupFile[]> = {
  writing: [STORY_BIBLE, RUNNING_SUMMARY, BOOK_SO_FAR],
  therapy: [THERAPY_RULES],
  work: [WORK_SUMMARY, DECISION_LOG],
  business: [BUSINESS_OVERVIEW, BUSINESS_DECISIONS, BUSINESS_ACTIONS],
  accounting: [BOOKKEEPING_NOTES],
  research: [RESEARCH_NOTES],
  general: [],
};

/** The files a new project of this style starts with. A copy, so a caller cannot change the shared list. */
export function setupFilesFor(style: AgentStyle): SetupFile[] {
  return FILES_BY_STYLE[style].map((f) => ({ ...f }));
}

/** Writes each setup file in order through `write` and returns the names written. */
export async function writeSetupFiles(
  style: AgentStyle,
  write: (file: SetupFile) => Promise<void>,
): Promise<string[]> {
  const files = setupFilesFor(style);
  for (const file of files) await write(file);
  return files.map((f) => f.name);
}
