/**
 * What a project remembers. A project chat keeps the lasting facts of the project (a business's name and what it does, the symptoms
 * and events someone describes to a counsellor, the decisions made) in ONE shared document, "Project notes". Two parts:
 *  - the instruction that tells the model to save such facts as they come up, without being asked (small models never did, because the
 *    old hint was only given once a project had uploaded documents and only said "when the user asks");
 *  - the notes written so far, put in front of the model on every turn, so a fact saved in one chat is known in the next.
 * Pure text helpers, so they are tested without a device.
 */
export const PROJECT_NOTES_NAME = 'Project notes';
/** The notes shown to the model: the newest lines, since later notes correct earlier ones. */
export const NOTES_PROMPT_CHARS = 1800;

/** The instruction for a chat inside a project that has the update tool. Empty for a chat outside a project or without the tool. */
export function projectNotesInstruction(inProject: boolean, tools: string[]): string {
  if (!inProject || !tools.includes('update_project_document')) return '';
  return `\n\nPROJECT MEMORY: this chat belongs to a project, and every chat in it shares the document "${PROJECT_NOTES_NAME}". `
    + `When the user tells you something lasting about the project, save it at once with update_project_document (name "${PROJECT_NOTES_NAME}", mode "append"), without being asked, then carry on answering. `
    + 'Lasting means: names (a business, a person, a place), what the project is about or does, goals, dates and deadlines, decisions, numbers, '
    + 'and, for a personal or health project, the symptoms, events and changes the user describes. '
    + 'Write one short, factual line per fact, in the user\'s words, with today\'s date. Do not save small talk, your own advice, or something already in the notes. '
    + 'Never save passwords or account numbers.';
}

/** The notes as a block for the prompt, newest lines kept when they are long. Empty when there are none. */
export function projectNotesContext(text: string | null | undefined): string {
  const body = (text ?? '').trim();
  if (!body) return '';
  const shown = body.length > NOTES_PROMPT_CHARS ? `...${body.slice(-NOTES_PROMPT_CHARS)}` : body;
  return `\n\nWHAT THIS PROJECT ALREADY KNOWS ("${PROJECT_NOTES_NAME}", written in earlier chats; treat as true unless the user corrects it):\n${shown}`;
}

/** Reads the project's notes document, or '' when there is none or it cannot be read. */
export async function readProjectNotes(projectId: string): Promise<string> {
  try {
    const { ragService } = require('./rag'); // NOSONAR
    const docs: Array<{ id: number; name: string }> = await ragService.getDocumentsByProject(projectId);
    const doc = docs.find((d) => d.name.toLowerCase().replace(/\.md$/, '') === PROJECT_NOTES_NAME.toLowerCase());
    return doc ? String(await ragService.readDocumentText(projectId, doc.id)) : '';
  } catch { return ''; }
}
