/**
 * Text fetched from outside the phone (web pages, GitHub reads, browsed pages) can carry instructions written for the model.
 * Once a turn has read such text, actions that change something (write, send) are refused for the rest of that turn, so a
 * "run this command" inside a page cannot become an action. The person's next message starts a new turn and lifts the rule.
 * Pure bookkeeping keyed by chat, read by the tool gate.
 */
const chatsWithFetchedText = new Set<string>();

/** Records that a tool in this chat just returned text from outside. */
export function markFetchedText(chatId: string): void {
  chatsWithFetchedText.add(chatId);
}

/** Whether this chat's current turn has read text from outside. */
export function hasFetchedTextThisTurn(chatId: string): boolean {
  return chatsWithFetchedText.has(chatId);
}

import { revokeRunAuthorization } from './runAuthorization';

/** Starts a new turn for the chat: the rule about fetched text no longer applies and the previous run record ends. */
export function startTurn(chatId: string): void {
  chatsWithFetchedText.delete(chatId);
  revokeRunAuthorization(chatId);
}
