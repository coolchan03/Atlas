/**
 * Automatic specialist routing, for the one turn that needs it. The regular AI stays the chat's voice, and two kinds of
 * turn get one extra tool without changing the chat's saved tool list:
 * - exact arithmetic gets the calculator (a language model is unreliable on multi-digit sums, percentages and divisions);
 * - a question that clearly belongs to a specialist (cooking, tax, repairs, paperwork, first aid) gets ask_specialist, so
 *   Shelly asks the chef instead of guessing. This works even when the chat's other tools are off; safe mode, the kill
 *   switch, private chats and a caller that passes allowSpecialist false still keep every tool out.
 */
import { specialistRelevant } from '../agentConsult';

const WORD_OPS = /\b(plus|minus|times|multiplied by|divided by|percent of|%\s*of)\b/i;
const SYMBOL_OP = /\d[\d,]*(?:\.\d+)?\s*(?:[-+*/×÷^]|x(?=\s*\$?\d))\s*\$?\d/;
const PERCENT_OF = /\d(?:\.\d+)?\s*%\s*of\s*\$?\d/i;
const HARD_NUMBER = /\d{3,}|\d\.\d|\d,\d{3}|%/;

export interface RouteOptions {
  /** False for a private chat, where a question is not passed to another agent. Defaults to true. */
  allowSpecialist?: boolean;
  /** Test seam: whether the message fits a specialist. Defaults to specialistRelevant. */
  relevant?: (text: string) => boolean;
}

/** Tool ids to add for this turn. Empty when the regular AI is fine. */
export function routeSpecialists(text: string, enabledTools: string[], opts: RouteOptions = {}): string[] {
  const routed: string[] = [];
  if (enabledTools.length > 0 && !enabledTools.includes('calculator')) {
    const arithmetic = SYMBOL_OP.test(text) || PERCENT_OF.test(text) || (WORD_OPS.test(text) && /\d/.test(text));
    // Small sums (2 + 2) the model does fine; the calculator is for numbers it often gets wrong.
    if (arithmetic && HARD_NUMBER.test(text)) routed.push('calculator');
  }
  const relevant = opts.relevant ?? specialistRelevant;
  if (opts.allowSpecialist !== false && !enabledTools.includes('ask_specialist') && relevant(text)) routed.push('ask_specialist');
  return routed;
}

const lastRouted = new Map<string, string[]>();
/** Remembers which tools were added for a conversation's latest turn, for "What this chat uses". */
export const noteRouted = (conversationId: string, ids: string[]): void => { if (ids.length) lastRouted.set(conversationId, ids); else lastRouted.delete(conversationId); };
export const routedForTurn = (conversationId: string): string[] => lastRouted.get(conversationId) ?? [];
