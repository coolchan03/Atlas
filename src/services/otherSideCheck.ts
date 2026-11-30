/**
 * A second look at the Therapist's reply. After the Therapist answers, a second model call reads the reply against what the person
 * wrote and looks for the few things that matter most: blaming the person for abuse, excusing hurtful behaviour, stating what someone
 * else thought as a fact, dismissing the person's feelings, or (for an ordinary conflict) missing the understanding, the other side or
 * the one neutral step. If it finds a problem the reply is rewritten once, and the message says it was revised.
 *
 * It costs one or two more model calls, so it runs after the turn is finished, in the background, never makes the person wait, and only
 * for the Therapist when its switch is on (Agents, Therapist, "Second look at each reply"). If a newer message has arrived by then, the
 * result is dropped. The check is the model's own judgment: there is no word list.
 */
import { modelAsker } from '../knowledge/model';
import { useAgentStore } from '../stores/agentStore';
import { useChatStore } from '../stores/chatStore';
import logger from '../utils/logger';

type Ask = (system: string, user: string) => Promise<string>;

/** A person's message shorter than this is not a story about a conflict, and a reply shorter than this has little to check. */
const MIN_USER_CHARS = 120;
const MIN_REPLY_CHARS = 200;
const REVISED_PREFIX = '_Revised after a second look';
/** The line under a rewritten reply: it says what was wrong with the first version, so the person can see why it changed. */
export const revisedNote = (problems: string[]): string => `${REVISED_PREFIX}: ${problems.join('; ').slice(0, 300)}._`;
/** A reply without the note, for the context sent back to the model: the note is for the person, not part of what the Therapist said. */
export const stripRevisedNote = (text: string): string => text.replace(/\n\n_Revised after a second look[^\n]*$/, '');

const CHECK = 'You review a reply written by an AI therapist. Reply with exactly OK, or FIX: followed by the problems separated by semicolons. Use FIX only for these problems: (1) it blames the person for being abused, threatened or controlled, or tells them to see the abuser\'s side; (2) it excuses hurtful or harmful behavior; (3) it states what another person thought or meant as a fact instead of a guess; (4) it dismisses or argues with how the person feels; (5) the person described an ordinary conflict with someone and the reply lacks the understanding of how it felt, or the other person\'s possible view, or one calm neutral thing to try next time. Do not ask for the other side when the person is overwhelmed, grieving, panicking, in danger, only venting, or talking about their worth, body, trauma or past. Otherwise reply OK.';
const REVISE = 'You rewrite a reply from an AI therapist to fix specific problems. Keep its warmth, voice and length, keep what was good, and change only what is needed. When the person described a conflict: first show you understand how it felt, in specifics; then offer how the other person may have experienced it, as a guess; then end with one calm, neutral thing to try next time, in a few natural sentences. Never blame the person for abuse, never excuse hurtful behavior, never state what another person thought as a fact. Reply with ONLY the rewritten reply.';

/** The problems a check reply names, or none when it says OK or says nothing usable (then the reply is left alone). */
export function parseCheck(reply: string): string[] {
  const text = reply.trim();
  if (/^OK\b/i.test(text)) return [];
  const fix = /FIX\s*:\s*([\s\S]+)/i.exec(text)?.[1];
  return fix ? fix.split(/;|\n/).map((p) => p.replace(/^[-*\d.)\s]+/, '').trim()).filter((p) => p.length > 3).slice(0, 5) : [];
}

const quoted = (user: string, reply: string) => `THE PERSON WROTE:\n"""\n${user.slice(0, 2500)}\n"""\n\nTHE REPLY:\n"""\n${reply.slice(0, 3500)}\n"""`;

/** The rewritten reply, or null when the rewrite is unusable (empty, a label, or far longer than the original). */
function usable(revised: string, original: string): string | null {
  const text = revised.trim().replace(/^["“]|["”]$/g, '').trim();
  return text.length >= 60 && !/^(OK|FIX)\b/i.test(text) && text.length <= original.length * 2.5 ? text : null;
}

/** Checks one reply and returns a rewrite if it needs one, with the problems found. */
async function secondLook(ask: Ask, user: string, reply: string): Promise<{ revised: string | null; problems: string[] }> {
  const problems = parseCheck(await ask(CHECK, quoted(user, reply)));
  if (!problems.length) return { revised: null, problems };
  const revised = usable(await ask(REVISE, `${quoted(user, reply)}\n\nPROBLEMS TO FIX: ${problems.join('; ')}`), reply);
  return { revised, problems };
}

/**
 * The second look for the last reply in a conversation. Does nothing unless this is the Therapist, its switch is on, and the last two
 * messages are the person's story and the reply. Never throws: a failure here must not disturb the chat.
 */
export async function applySecondLook(conversationId: string, ask: Ask = modelAsker()): Promise<boolean> {
  try {
    const chat = useChatStore.getState();
    const conv = chat.conversations.find((c) => c.id === conversationId);
    const agent = conv?.agentId ? useAgentStore.getState().getAgent(conv.agentId) : undefined;
    if (!conv || agent?.id !== 'counselor' || agent.secondLook === false) return false;
    const messages = conv.messages.filter((m) => !m.isSystemInfo);
    const reply = messages[messages.length - 1];
    const user = messages[messages.length - 2];
    if (reply?.role !== 'assistant' || user?.role !== 'user') return false;
    if (user.content.length < MIN_USER_CHARS || reply.content.length < MIN_REPLY_CHARS) return false;
    const { revised, problems } = await secondLook(ask, user.content, reply.content);
    if (!revised) { if (problems.length) logger.log(`[SecondLook] found ${problems.length} problem(s) but the rewrite was unusable; reply kept`); return false; }
    // A newer message may have arrived while the check ran: then the reply it was about is no longer the last one, and it is left as it is.
    const now = useChatStore.getState().conversations.find((c) => c.id === conversationId)?.messages.filter((m) => !m.isSystemInfo) ?? [];
    if (now[now.length - 1]?.id !== reply.id) return false;
    chat.updateMessageContent(conversationId, reply.id, `${revised}\n\n${revisedNote(problems)}`);
    return true;
  } catch (e) {
    logger.log(`[SecondLook] skipped: ${String((e as Error)?.message || e)}`);
    return false;
  }
}
