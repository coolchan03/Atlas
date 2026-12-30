/** What every slash command is made of. */
import { stripControlTokens } from '../utils/messageContent';
import type { Conversation } from '../types';

export type CommandResult =
  | { note: string | Promise<string> }
  | { send: string }
  | { draft: string };

export interface Command { name: string; hint: string; run: (arg: string, chat: Conversation | undefined) => CommandResult }

/** The messages people and the assistant wrote, without system notes or control tokens. */
export const spoken = (chat?: Conversation) => (chat?.messages ?? [])
  .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.isSystemInfo)
  .map((m) => ({ role: m.role, text: stripControlTokens(m.content).trim() }))
  .filter((m) => m.text);

export const withChat = (chat: Conversation | undefined, act: (c: Conversation) => CommandResult): CommandResult =>
  (chat ? act(chat) : { note: 'Send a message first.' });
