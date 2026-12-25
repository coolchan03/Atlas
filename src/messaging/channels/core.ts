/**
 * The rules every channel shares, with no network and no React:
 * - Only a chat on the allowlist is ever answered. Strangers get no reply at all.
 * - Answers are plain text from the model. No tools run from a channel, so a message there cannot read, change
 *   or send anything on the computer.
 * - Long answers are cut into parts the channel accepts, at a line break where possible.
 */
import type { ChannelId, ChannelMessage } from './types';
import { messageRequestsComputerTools, toolLimitationFor } from '../toolScope';

export { CHANNEL_TOOL_SCOPE } from '../toolScope';

export const CHANNEL_MAX_CHARS: Record<ChannelId, number> = {
  discord: 2000, slack: 3800, whatsapp: 4000, signal: 4000,
};

export const CHANNEL_LABEL: Record<ChannelId, string> = {
  discord: 'Discord', slack: 'Slack', whatsapp: 'WhatsApp', signal: 'Signal',
};

/** Phone numbers compare without spaces, dashes, brackets or a leading plus. Chat IDs compare trimmed. */
export function normalizeChatId(channel: ChannelId, raw: string): string {
  const value = String(raw ?? '').trim();
  if (channel === 'whatsapp' || channel === 'signal') return value.replace(/\D/g, '');
  return value;
}

/** True when this chat or number is on the allowlist. An empty allowlist answers nobody. */
export function isChatAllowed(channel: ChannelId, chatId: string, allowed: string[]): boolean {
  const wanted = normalizeChatId(channel, chatId);
  if (!wanted) return false;
  return allowed.some((entry) => normalizeChatId(channel, entry) === wanted);
}

/** The allowlist without blanks and repeats, in the channel's own form. */
export function cleanAllowlist(channel: ChannelId, allowed: string[]): string[] {
  const out: string[] = [];
  for (const raw of allowed) {
    const value = normalizeChatId(channel, raw);
    if (value && !out.includes(value)) out.push(value);
  }
  return out;
}

/** Cuts an answer into parts the channel accepts, at a newline or a space near the cut where possible. */
export function splitMessage(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text.trim() || '(empty answer)';
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut <= max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut <= max / 2) cut = max;
    const part = rest.slice(0, cut).trim();
    if (part) parts.push(part);
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts.length ? parts : ['(empty answer)'];
}

export type ChannelCommand = 'help' | 'status';

/** "/help", "/start", "/status" (a leading slash and letter case are ignored; an @bot suffix is allowed). */
export function parseCommand(text: string): ChannelCommand | null {
  const m = text.trim().match(/^\/(help|start|status)(?:@\w+)?\s*$/i);
  if (!m) return null;
  return m[1].toLowerCase() === 'status' ? 'status' : 'help';
}

export const HELP_TEXT: string[] = [
  'Send me a message and Atlantis answers it here, using the model on your computer.',
  '/status shows whether Atlantis is connected and answering.',
  'Answers from here are plain text: Atlantis does not use its tools for messages sent from a channel. No files, commands, web search, browser or calendar actions run from here.',
];

/** The precise limitation for a channel message that asks for computer tools. */
export function channelToolLimitation(channel: ChannelId): string {
  return toolLimitationFor(CHANNEL_LABEL[channel]);
}

/** What the person is told about approvals on a channel that can only carry plain text. */
export function approvalNoticeText(channel: ChannelId): string {
  return `When Atlantis asks for a yes (a command, a file write or a change), answer it in the app or on the computer. ${CHANNEL_LABEL[channel]} carries plain text only.`;
}

export function channelHelpText(channel: ChannelId): string {
  return [...HELP_TEXT, channelToolLimitation(channel), approvalNoticeText(channel)].join('\n');
}

export function channelStatusText(channel: ChannelId, state: { answer: boolean; status?: string }): string {
  const answering = state.answer ? 'Answering is on.' : 'Answering is turned off in Atlantis.';
  const note = state.status?.trim();
  return [`Atlantis on ${CHANNEL_LABEL[channel]}: ${answering}`, note].filter(Boolean).join(' ');
}

/** Remembers the last message IDs handled, so an overlap in a poll never answers a message twice. */
export interface SeenMessages {
  has(id: string): boolean;
  add(id: string): void;
  size(): number;
}

export function createSeen(limit = 500): SeenMessages {
  const ids = new Set<string>();
  return {
    has: (id) => ids.has(id),
    add: (id) => {
      ids.add(id);
      if (ids.size <= limit) return;
      const oldest = ids.values().next().value;
      if (oldest !== undefined) ids.delete(oldest);
    },
    size: () => ids.size,
  };
}

export interface ChannelHandlerDeps {
  channel: ChannelId;
  allowed: string[];
  answer: boolean;
  status: string;
  send: (chatId: string, text: string) => Promise<void>;
  ask: (text: string) => Promise<string>;
  keep: (question: string, answer: string) => void;
}

export type HandleResult = 'ignored' | 'replied' | 'answered';

async function replyCommand(msg: ChannelMessage, command: ChannelCommand, deps: ChannelHandlerDeps): Promise<HandleResult> {
  const text = command === 'help'
    ? channelHelpText(msg.channel)
    : channelStatusText(msg.channel, { answer: deps.answer, status: deps.status });
  await deps.send(msg.chatId, text);
  return 'replied';
}

async function answerMessage(msg: ChannelMessage, deps: ChannelHandlerDeps): Promise<HandleResult> {
  await deps.send(msg.chatId, 'Got it. Atlantis is writing an answer on your computer.');
  let answer: string;
  try {
    answer = await deps.ask(msg.text);
  } catch (e) {
    await deps.send(msg.chatId, `Atlantis could not answer: ${e instanceof Error ? e.message : String(e)}`);
    return 'replied';
  }
  for (const part of splitMessage(answer, CHANNEL_MAX_CHARS[msg.channel])) await deps.send(msg.chatId, part);
  deps.keep(msg.text, answer);
  return 'answered';
}

/** One inbound message: allowlist check, then a command or a plain model answer. Never throws for a bad message. */
export async function handleInboundMessage(msg: ChannelMessage, deps: ChannelHandlerDeps): Promise<HandleResult> {
  if (!isChatAllowed(msg.channel, msg.chatId, deps.allowed)) return 'ignored';
  const text = String(msg.text ?? '').trim();
  if (!text) {
    await deps.send(msg.chatId, 'I can only read text messages for now.');
    return 'replied';
  }
  const command = parseCommand(text);
  if (command) return replyCommand(msg, command, deps);
  if (!deps.answer) {
    await deps.send(msg.chatId, `Answering messages from ${CHANNEL_LABEL[msg.channel]} is turned off in Atlantis.`);
    return 'replied';
  }
  if (messageRequestsComputerTools(text)) {
    await deps.send(msg.chatId, channelToolLimitation(msg.channel));
    return 'replied';
  }
  return answerMessage({ ...msg, text }, deps);
}
