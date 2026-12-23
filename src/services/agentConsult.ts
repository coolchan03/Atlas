/**
 * One agent asking another. The Assistant can put a question to the specialist who knows the subject (Home Chef, Accountant,
 * Repair Helper...) and pass the answer on. Code picks the specialist, not the model, and the person is asked first, every time.
 *
 * What crosses over is one way and small: the specialist sees only the question, never the chat so far and never another
 * agent's memories. It answers in a single turn with its own prompt and lessons, with no tools, so a consulted agent cannot ask
 * a third agent (one hop at most, no loops).
 */
import { agentPromptWithLessons, useAgentStore, type Agent } from '../stores/agentStore';
import { askModel } from '../study/engine';
import { confirm } from '../atlasTools/deviceTools';

/** Characters that are never consulted whatever their setting: they are people to talk to, not sources of answers. */
const NEVER = new Set(['counselor']);

/** Extra words that point at a built-in specialist, beyond its own name and description (a chef is asked about roasting, not only "dinner"). */
const HINTS: Record<string, RegExp> = {
  atlas: /\b(first aid|bleed\w*|wound|burns|fracture|broken bone|choking|cpr|snake ?bite|hypothermia|heat ?stroke|dehydrat\w*|survival|purify|shelter|campfire|lost in|wilderness|emergency)\b/i,
  'home-chef': /\b(recipe|cook|cooking|bake|baking|roast|fry|boil|simmer|grill|dinner|lunch|breakfast|meal|ingredient|ingredients|oven|stove|marinade|sauce|dough|vegan|vegetarian|gluten|substitut\w*|chef)\b/i,
  accountant: /\b(tax|taxes|deduct\w*|invoice|receipt|bookkeep\w*|ledger|budget|expense|expenses|bank statement|balance sheet|payroll|depreciation|accounting|accountant|audit)\b/i,
  'repair-helper': /\b(repair|leak\w*|faucet|outlet|wiring|appliance|washer|dryer|furnace|hinge|drywall|clog\w*|won'?t (start|turn on)|stopped working)\b/i,
  'paperwork-reader': /\b(paperwork|contract|lease|clause|fine print|bill explained|explain this document)\b/i,
};

/** Everyday words that say nothing about a specialist's subject: sharing only these does not make a message fit an agent. */
const EVERYDAY = new Set(('about after again against also always another around because been before being between both cannot could did does done down during each even ever every first from further have having here into just know like made make many maybe more most much must need only other over really same should some something still such take tell than that their them then there these they thing think this those through under until very want well were what when where which while will with within without would your yours able going gonna okay yeah please help thanks thank dont didnt im ive youre thats whats lets').split(' '));
const words = (t: string): string[] => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !EVERYDAY.has(w));

/** Agents that ship with Atlas. A built-in one is matched by its topic hints only; its description is too general to match words against. */
const BUILT_IN = new Set(['atlas', 'field-id', 'phone-assistant', 'writer', 'counselor', 'accountant', 'repair-helper', 'home-chef', 'paperwork-reader', 'friend', 'jock-boyfriend', 'girlfriend', 'mentor']);

/** The agents that may be asked, leaving out the one that is asking. */
export function consultable(agents: Agent[], askerId?: string | null): Agent[] {
  return agents.filter((a) => a.id !== askerId && !NEVER.has(a.id) && a.kind !== 'pal' && a.consultable !== false && !(BUILT_IN.has(a.id) && !HINTS[a.id]) && a.systemPrompt.trim().length > 0);
}

/** How well an agent fits a question. Built-in agents: their topic hints. Agents the person made: subject words shared with the name, description and skills (two or more, everyday words do not count). */
function fit(question: string, a: Agent): number {
  const hint = HINTS[a.id];
  if (hint) return (question.match(new RegExp(hint.source, 'gi')) ?? []).length * 3;
  if (BUILT_IN.has(a.id)) return 0;
  const mine = new Set(words(`${a.name} ${a.description} ${(a.skills ?? []).join(' ')}`));
  const shared = words(question).filter((w) => mine.has(w)).length;
  return shared >= 2 ? shared : 0;
}

/** The best specialist for a question, or none when nobody fits clearly. A name the model gave is trusted when it matches an agent. */
export function pickSpecialist(question: string, named: string | undefined, agents: Agent[]): Agent | undefined {
  const want = (named ?? '').trim().toLowerCase();
  const byName = want ? agents.find((a) => a.name.toLowerCase() === want || a.id === want || (want.length >= 4 && a.name.toLowerCase().split(/\s+/).includes(want))) : undefined;
  if (byName) return byName;
  const ranked = agents.map((a) => ({ a, score: fit(question, a) })).filter((x) => x.score > 0).sort((x, y) => y.score - x.score);
  return ranked[0]?.a;
}

/** Whether a message is about something one of the specialists handles: only then is the consult tool worth offering. */
export function specialistRelevant(message: string): boolean {
  const { agents, activeAgentId } = useAgentStore.getState();
  return consultable(agents, activeAgentId).some((a) => fit(message, a) > 0);
}

/** The roster the model sees in the tool's description: who can be asked and what they are for. Called from the tool registry. @public */
export function specialistRoster(): string {
  const { agents, activeAgentId } = useAgentStore.getState();
  return consultable(agents, activeAgentId).map((a) => `${a.name} (${a.description})`).join('; ');
}

const NO_FIT = 'No other agent fits this question, so answer it yourself.';

export interface ConsultArgs {
  question?: unknown;
  agent?: unknown;
  stay?: unknown;
  /** 'quick' (default): one hop, no tools, only the question. 'research': a consented scoped job with sources. */
  mode?: unknown;
  /** Scoped sources for research mode: strings or { name, text } objects. Project knowledge is searched when omitted. */
  sources?: unknown;
  budgetChars?: unknown;
  network?: unknown;
}

export interface ConsultSource { name: string; text: string; kind: 'project-document' | 'provided' }

const RESEARCH_DEFAULT_BUDGET = 8000;
const RESEARCH_MAX_SOURCES = 6;
const RESEARCH_MIN_BUDGET = 500;
const RESEARCH_MAX_BUDGET = 30000;

function clampBudget(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return RESEARCH_DEFAULT_BUDGET;
  return Math.max(RESEARCH_MIN_BUDGET, Math.min(RESEARCH_MAX_BUDGET, Math.floor(n)));
}

/** Normalize raw sources and cut them to the job's character budget. Pure, so every limit is testable. */
export function fitSourcesToBudget(raw: Array<string | { name?: unknown; text?: unknown; kind?: unknown }>, budgetChars = RESEARCH_DEFAULT_BUDGET): { sources: ConsultSource[]; charsUsed: number; truncated: boolean } {
  const sources: ConsultSource[] = [];
  let left = clampBudget(budgetChars);
  let truncated = false;
  for (const item of raw) {
    if (sources.length >= RESEARCH_MAX_SOURCES || left <= 0) { truncated = true; break; }
    const name = typeof item === 'string' ? `Source ${sources.length + 1}` : String(item?.name ?? `Source ${sources.length + 1}`);
    const text = (typeof item === 'string' ? item : String(item?.text ?? '')).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const cut = text.length > left;
    const marker = ' [cut to fit the source budget]';
    const fitting = cut ? Math.max(0, left - marker.length) : text.length;
    if (cut) truncated = true;
    if (fitting <= 0) { truncated = true; break; }
    const kept = text.slice(0, fitting).trimEnd();
    const finalText = cut ? `${kept}${marker}` : kept;
    sources.push({ name, text: finalText, kind: typeof item === 'string' || item.kind !== 'project-document' ? 'provided' : 'project-document' });
    left -= finalText.length;
  }
  const charsUsed = sources.reduce((sum, s) => sum + s.text.length, 0);
  return { sources, charsUsed, truncated };
}

/** Retrieve scoped project knowledge for the asking chat (never private chats). */
async function projectSources(projectId: string | null | undefined, question: string): Promise<Array<{ name: string; text: string; kind: string }>> {
  if (!projectId) return [];
  try {
    const { ragService } = require('./rag') as typeof import('./rag');
    const result = await ragService.searchProject(projectId, question);
    return result.chunks.map((chunk: { name: string; content: string; position?: number }) => {
      const part = typeof chunk.position === 'number' ? ` (part ${chunk.position + 1})` : '';
      return { name: `${chunk.name}${part}`, text: chunk.content, kind: 'project-document' };
    });
  } catch { return []; }
}

export interface ScopedPromptInput { specialistPrompt: string; question: string; sources: ConsultSource[]; budgetChars: number }

/** Prompt for a scoped specialist job: only the question and the approved sources, no unrelated memories. Pure. */
export function buildScopedConsultPrompt({ specialistPrompt, question, sources, budgetChars }: ScopedPromptInput): { system: string; user: string } {
  const plural = sources.length === 1 ? '' : 's';
  const rules = `\n\nSCOPED CONSULT JOB: You are asked one question by another agent. You receive ONLY the question and the scoped sources below (${sources.length} source${plural}, up to ${budgetChars} characters). You get no other chat history, no personal memories and no tools. Answer from the question and these sources, cite each source by its number, and say plainly what the sources do not cover.`;
  const body = sources.length
    ? sources.map((s, i) => `[${i + 1}] ${s.name}:\n${s.text}`).join('\n\n')
    : 'No scoped sources were provided.';
  return {
    system: `${specialistPrompt}${rules}`,
    user: `Question: ${question}\n\nScoped sources:\n${body}`,
  };
}

function rawSourcesFor(args: ConsultArgs, projectRaw: Array<{ name?: unknown; text?: unknown; kind?: unknown }>): Array<string | { name?: unknown; text?: unknown; kind?: unknown }> {
  const list: Array<string | { name?: unknown; text?: unknown; kind?: unknown }> = [...projectRaw];
  if (Array.isArray(args.sources)) list.push(...(args.sources as Array<string | { name?: unknown; text?: unknown }>));
  return list;
}

interface ConsentTextInput { specialistName: string; question: string; fitted: ReturnType<typeof fitSourcesToBudget>; budgetChars: number; networkNote: string }

function scopedConsentText({ specialistName, question, fitted, budgetChars, networkNote }: ConsentTextInput): string {
  const names = fitted.sources.map((s) => s.name).join(', ') || 'none';
  const label = fitted.sources.length === 1 ? 'source' : 'sources';
  return `The assistant wants ${specialistName} to answer:\n\n"${question.slice(0, 400)}"\n\nScoped job: sees only this question and ${fitted.sources.length} ${label} (${names}), up to ${budgetChars} characters. No unrelated memories.${networkNote}`;
}

export interface ScopedConsultDeps {
  confirmChoice?: (title: string, message: string, ok: string) => Promise<boolean>;
  ask?: (system: string, user: string) => Promise<string>;
  projectId?: string | null;
  agents?: Agent[];
  activeAgentId?: string | null;
  projectSources?: Array<{ name: string; text: string; kind?: string }>;
}

/** A consented specialist job with scoped sources, a character budget and no unrelated memories (audit AG07/AG18). */
export async function runScopedConsult(args: ConsultArgs, signal?: AbortSignal, deps: ScopedConsultDeps = {}): Promise<string> {
  const question = String(args.question ?? '').trim();
  if (!question) throw new Error('Missing required parameter: question');
  const live = useAgentStore.getState();
  const agents = deps.agents ?? live.agents;
  const asker = deps.activeAgentId !== undefined ? deps.activeAgentId : live.activeAgentId;
  const specialist = pickSpecialist(question, typeof args.agent === 'string' ? args.agent : undefined, consultable(agents, asker));
  if (!specialist) return NO_FIT;
  const chatStore = require('../stores').useChatStore.getState();
  const askingChat = chatStore.activeConversationId;
  const chat = chatStore.conversations.find((c: { id: string }) => c.id === askingChat);
  const projectId = deps.projectId !== undefined ? deps.projectId : (chat?.isPrivate ? null : chat?.projectId ?? null);
  const budgetChars = clampBudget(args.budgetChars);
  const projectRaw = deps.projectSources ?? await projectSources(projectId, question);
  const fitted = fitSourcesToBudget(rawSourcesFor(args, projectRaw), budgetChars);
  const networkNote = args.network === true ? ' Network access: asked for, but this one-turn job has no network tool.' : ' Network access: none.';
  const askPerson = deps.confirmChoice ?? confirm;
  const ok = await askPerson(
    `Ask ${specialist.name} to research?`,
    scopedConsentText({ specialistName: specialist.name, question, fitted, budgetChars, networkNote }),
    'Research',
  );
  if (signal?.aborted) throw new Error('The question was cancelled before it was asked.');
  if (!ok) return `The user did not want to ask ${specialist.name}. Answer it yourself and do not offer again.`;
  if (!fitted.sources.length) return `${specialist.name} had no scoped sources to research for this question. Ask for the needed document or add it to the project first.`;
  const prompt = buildScopedConsultPrompt({ specialistPrompt: agentPromptWithLessons(specialist, [], question), question, sources: fitted.sources, budgetChars });
  const sourceNames = fitted.sources.map((s) => s.name).join(', ');
  const ask = deps.ask ?? ((system: string, user: string) => askModel(system, user));
  const reply = (await ask(prompt.system, prompt.user)).trim();
  if (signal?.aborted) throw new Error('The question was cancelled before the answer came back.');
  if (!reply) return `${specialist.name} did not answer. Answer it yourself.`;
  const truncatedNote = fitted.truncated ? ' Some source text was cut to fit the budget.' : '';
  return `Asked ${specialist.name} to research scoped sources (${fitted.sources.length}: ${sourceNames}; ${fitted.charsUsed} characters used of ${budgetChars}).${truncatedNote}\n\nTheir answer:\n${reply}\n\nGive this to the user as ${specialist.name}'s answer with the source numbers. Keep numbers, amounts and safety steps exactly as written.`;
}

/** The tool: choose the specialist, ask the person, ask the specialist, hand the answer back with where it came from. */
export async function consultSpecialist(args: ConsultArgs, signal?: AbortSignal): Promise<string> {
  if (args.mode === 'research' || args.mode === 'scoped') return runScopedConsult(args, signal);
  const question = String(args.question ?? '').trim();
  if (!question) throw new Error('Missing required parameter: question');
  const { agents, activeAgentId } = useAgentStore.getState();
  // The chat that asked, read now: the dialog and the specialist can take minutes, and the person may open another chat meanwhile.
  const askingChat: string | null = require('../stores').useChatStore.getState().activeConversationId;
  const specialist = pickSpecialist(question, typeof args.agent === 'string' ? args.agent : undefined, consultable(agents, activeAgentId));
  if (!specialist) return NO_FIT;
  // "hand off" moves the rest of the chat to the specialist; the default is a single question that leaves the chat where it is.
  const handoff = args.stay === false || String(args.stay).toLowerCase() === 'false';
  const ask = confirm(
    handoff ? `Continue with ${specialist.name}?` : `Ask ${specialist.name}?`,
    `The assistant wants to ask ${specialist.name}:\n\n"${question.slice(0, 400)}"\n\n${specialist.name} sees only this question${handoff ? ', then takes over this chat from your next message' : ', not the rest of your chat'}.`,
    handoff ? 'Continue' : 'Ask',
  );
  // The dialog cannot be dismissed by the signal itself, so a cancelled turn stops waiting on it here.
  const cancelled = new Promise<false>((resolve) => { if (signal?.aborted) resolve(false); else signal?.addEventListener('abort', () => resolve(false), { once: true }); });
  const ok = await Promise.race([ask, cancelled]);
  if (signal?.aborted) throw new Error('The question was cancelled before it was asked.');
  if (!ok) return `The user did not want to ask ${specialist.name}. Answer it yourself and do not offer again.`;
  if (signal?.aborted) throw new Error('The question was cancelled before it was asked.');
  const reply = (await askModel(agentPromptWithLessons(specialist), question)).trim();
  if (signal?.aborted) throw new Error('The question was cancelled before the answer came back.'); // nothing is changed for a turn that was cancelled
  if (!reply) return `${specialist.name} did not answer. Answer it yourself.`;
  let handedOver = '';
  if (handoff) {
    const { useChatStore } = require('../stores');
    const id: string | null = askingChat;
    if (id) { useChatStore.getState().setConversationAgent(id, specialist.id); handedOver = ` This chat now continues with ${specialist.name} from the next message: tell the user so in one sentence.`; }
  }
  return `Asked ${specialist.name}. Their answer:\n${reply}\n\nGive this to the user as ${specialist.name}'s answer. Keep numbers, amounts and safety steps exactly as written.${handedOver}`;
}
