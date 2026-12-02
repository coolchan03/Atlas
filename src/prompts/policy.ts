export interface SavedPrompt { id: string; title: string; text: string; updatedAt: number }
export interface PromptDraft { id?: string; title: string; text: string }
export const MAX_PROMPTS = 100;
export const MAX_PROMPT_TITLE = 80;
export const MAX_PROMPT_TEXT = 8000;
export function validatedPrompt(draft: PromptDraft): Pick<SavedPrompt, 'title' | 'text'> {
  const title = draft.title.trim(), text = draft.text.trim();
  if (!title || !text) throw new Error('Enter a title and prompt.');
  if (title.length > MAX_PROMPT_TITLE || text.length > MAX_PROMPT_TEXT) throw new Error('The title or prompt is too long.');
  return { title, text };
}
function validItem(value: unknown): value is SavedPrompt {
  if (!value || typeof value !== 'object') return false;
  const p = value as SavedPrompt;
  return typeof p.id === 'string' && !!p.id && typeof p.title === 'string' && !!p.title.trim() && p.title.length <= MAX_PROMPT_TITLE
    && typeof p.text === 'string' && !!p.text.trim() && p.text.length <= MAX_PROMPT_TEXT && Number.isFinite(p.updatedAt);
}
export function normalizePrompts(value: unknown): SavedPrompt[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, SavedPrompt>();
  for (const p of value) {
    if (validItem(p) && (!byId.has(p.id) || byId.get(p.id)!.updatedAt < p.updatedAt)) byId.set(p.id, p);
  }
  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)).slice(0, MAX_PROMPTS);
}
export function insertSavedPrompt(draft: string, prompt: string): string {
  return draft.trim() ? `${draft.trimEnd()}\n\n${prompt}` : prompt;
}
export const STARTER_PROMPTS: readonly SavedPrompt[] = [
  { id: 'builtin:verify', title: 'Verify this answer', text: 'Check the previous answer against the supplied evidence. Identify unsupported claims, calculation errors, assumptions, and what needs verification. Do not invent sources.', updatedAt: 0 },
  { id: 'builtin:accounting', title: 'Review accounting records', text: 'Review the supplied accounting records for classification errors, missing information, reconciliation differences, and unusual balances. Show the evidence and suggested corrections separately. Ask before changing the books.', updatedAt: 0 },
  { id: 'builtin:explain', title: 'Teach me step by step', text: 'Explain the topic using simple language, a worked example, common mistakes, and a short practice question. Check the answer before moving on.', updatedAt: 0 },
  { id: 'builtin:compare', title: 'Compare options', text: 'Compare the options using consistent criteria. Explain tradeoffs, costs, risks, uncertainties, and the evidence for each conclusion.', updatedAt: 0 },
  { id: 'builtin:summary', title: 'Source-grounded summary', text: 'Summarize the supplied material. Preserve important definitions, dates, rules, exceptions, and source references. Distinguish source facts from your own inference.', updatedAt: 0 },
];
