/**
 * Source attachments for workflow inputs (audit finding 15). Sources are kept separate from typed instructions,
 * several can be added together (for example a resume, a job posting and a note), and each keeps its own name.
 * Pure helpers so the screen and the run builder share the same bounded rules.
 */
export type WorkflowSourceKind = 'file' | 'shared' | 'recording';

export interface WorkflowSource {
  id: string;
  kind: WorkflowSourceKind;
  name: string;
  text: string;
}

/** The most sources one job can hold at the same time. */
export const MAX_WORKFLOW_SOURCES = 6;
/** The longest single source, matching the file picker limit. */
export const MAX_WORKFLOW_SOURCE_CHARS = 60000;
/** The combined source limit, so one job cannot grow without bound. */
export const MAX_WORKFLOW_TOTAL_CHARS = 180000;

/** Adds one source to the list. Throws a plain message when the source is empty or would exceed a limit. */
export function addWorkflowSource(sources: readonly WorkflowSource[], source: WorkflowSource): WorkflowSource[] {
  const text = source.text.trim();
  if (!text) throw new Error('No readable text was found in this source.');
  if (text.length > MAX_WORKFLOW_SOURCE_CHARS) {
    throw new Error(`This source is longer than ${MAX_WORKFLOW_SOURCE_CHARS.toLocaleString('en-US')} characters. Select a smaller file or split it.`);
  }
  if (sources.length >= MAX_WORKFLOW_SOURCES) {
    throw new Error(`You can add up to ${MAX_WORKFLOW_SOURCES} sources to one job. Remove one first.`);
  }
  const total = sources.reduce((sum, item) => sum + item.text.trim().length, 0) + text.length;
  if (total > MAX_WORKFLOW_TOTAL_CHARS) {
    throw new Error(`The sources together are longer than ${MAX_WORKFLOW_TOTAL_CHARS.toLocaleString('en-US')} characters. Remove one or use smaller files.`);
  }
  return [...sources, { ...source, name: source.name.trim() || 'Source', text }];
}

/** Removes the source with this id. Other sources and the typed instructions stay. */
export function removeWorkflowSource(sources: readonly WorkflowSource[], id: string): WorkflowSource[] {
  return sources.filter((source) => source.id !== id);
}

/** Characters the person provided: typed instructions plus every source. Used for the minimum input check. */
export function workflowInputChars(instructions: string, sources: readonly WorkflowSource[]): number {
  return instructions.trim().length + sources.reduce((sum, source) => sum + source.text.trim().length, 0);
}

/**
 * The text a workflow starts from. Typed instructions stay first and separate. One source with no typed
 * instructions is passed as-is so parser jobs (a bank statement or an invoice) read the document directly.
 */
export function composeWorkflowInput(instructions: string, sources: readonly WorkflowSource[]): string {
  const typed = instructions.trim();
  if (!sources.length) return typed;
  if (!typed && sources.length === 1) return sources[0].text.trim();
  const parts: string[] = [];
  if (typed) parts.push(`INSTRUCTIONS:\n${typed}`);
  parts.push(sources.map((source, index) => `SOURCE ${index + 1} (${source.name}, ${source.kind}):\n${source.text.trim()}`).join('\n\n'));
  return parts.join('\n\n');
}
