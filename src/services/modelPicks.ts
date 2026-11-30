/**
 * The model chooses its own tools and skills for each message, from a short menu, instead of the person switching them on per chat.
 * A chat starts with none. For a message, the tools it could need are found cheaply first (relevantTools.ts); when that is more than
 * MAX_ACTIVE_TOOLS the model itself is shown the menu and picks. A small model reads a handful of tools well and a long list badly, so five
 * is the limit; if the model names more than that, the person is asked once per chat whether to allow them. Skills work the same way: the
 * menu is the few installed skills that share words with the message, and the model picks the ones that fit.
 * The model call is a short routing question that never enters the chat. Nothing is asked of a remote server's model (it takes them all).
 */
import { Alert } from 'react-native';
import { selectRelevantTools, type ToolSelectGenerate } from './litertToolSelector';
import { AVAILABLE_TOOLS } from './tools/registry';
import type { Skill } from '../skills/skillsStore';
import logger from '../utils/logger';

export const MAX_ACTIVE_TOOLS = 5;

export interface PickDeps {
  /** The routing call. `undefined` uses the LiteRT default; `null` means there is no local model to ask (remote or none), so nobody is asked. */
  generate: ToolSelectGenerate | undefined | null;
  /** Asks the person to allow more tools than the limit. */
  confirmMore?: (names: string[]) => Promise<boolean>;
  /** The person already allowed more than the limit in this chat. */
  allowMore?: boolean;
}

const asMenu = (items: Array<{ name: string; description: string }>) => items.map((i) => ({ function: { name: i.name, description: i.description } }));

/** The tools to send: the candidates when they fit, else the model's choice (the first MAX when it cannot be read), more only if the person allows. */
export async function pickTools(message: string, candidates: string[], deps: PickDeps): Promise<string[]> {
  if (candidates.length <= MAX_ACTIVE_TOOLS || deps.generate === null) return candidates;
  const menu = asMenu(candidates.map((id) => ({ name: id, description: AVAILABLE_TOOLS.find((t) => t.id === id)?.description ?? '' })));
  let chosen: string[] | null = null;
  try { chosen = await selectRelevantTools(message, menu, deps.generate); } catch (e) { logger.warn(`[PICK] choosing tools failed: ${String(e)}`); }
  if (!chosen || !chosen.length) return chosen ? [] : candidates.slice(0, MAX_ACTIVE_TOOLS); // "none" is an answer; an unreadable reply falls back to the first few
  if (chosen.length <= MAX_ACTIVE_TOOLS || deps.allowMore) return chosen;
  const extra = chosen.slice(MAX_ACTIVE_TOOLS);
  const ok = deps.confirmMore ? await deps.confirmMore(extra) : false;
  return ok ? chosen : chosen.slice(0, MAX_ACTIVE_TOOLS);
}

/** The skills the model picks from a short menu, or null when the menu is too small to need a choice or the reply cannot be read. */
export async function pickSkillNames(message: string, menu: Skill[], deps: PickDeps): Promise<string[] | null> {
  if (menu.length < 2 || deps.generate === null) return null;
  try { return await selectRelevantTools(message, asMenu(menu.map((s) => ({ name: s.name, description: s.description }))), deps.generate); }
  catch (e) { logger.warn(`[PICK] choosing skills failed: ${String(e)}`); return null; }
}

const allowedMore = new Set<string>();
/** Whether the person already allowed more than the limit in this chat. */
export const moreAllowed = (conversationId: string): boolean => allowedMore.has(conversationId);

/** The question to the person, once per chat: the model needs more tools than the limit. */
export function confirmMoreTools(conversationId: string): (names: string[]) => Promise<boolean> {
  return (names) => new Promise((resolve) => {
    const label = names.map((n) => AVAILABLE_TOOLS.find((t) => t.id === n)?.displayName ?? n).join(', ');
    Alert.alert('Allow more tools?', `The AI works best with ${MAX_ACTIVE_TOOLS} tools at a time, and wants ${names.length} more for this: ${label}. More tools can make a small model less accurate.`, [
      { text: `Keep to ${MAX_ACTIVE_TOOLS}`, style: 'cancel', onPress: () => resolve(false) },
      { text: 'Allow', onPress: () => { allowedMore.add(conversationId); resolve(true); } },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
