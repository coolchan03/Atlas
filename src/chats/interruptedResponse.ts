import type { Message } from '../types';

/** A finished assistant answer that can be continued without throwing away what is already shown. */
export function canContinueAssistantMessage(message: Pick<Message, 'role' | 'content'>, isStreaming = false): boolean {
  return !isStreaming && message.role === 'assistant' && !!(message.content ?? '').trim();
}

/** Prompt for Continue. The original answer stays in the chat; only the missing tail is requested. */
export function continuationInstruction(): string {
  return 'Continue your last answer from exactly where it stopped. Do not repeat text that is already shown. Keep the same format and finish the answer.';
}
