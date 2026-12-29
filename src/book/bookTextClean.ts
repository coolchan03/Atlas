/**
 * Removes model reasoning wrappers that can leak into saved book text: paired or unclosed
 * <think>/<analysis>/<reasoning> blocks, stray closing tags, and a leading "thinking:" label.
 * Legitimate prose is left alone. Shared by book generation, storage and every export format.
 */
const TAG_BLOCK = /<(think|analysis|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const UNCLOSED_TAG_BLOCK = /<(think|analysis|reasoning)\b[^>]*>[\s\S]*$/gi;
const STRAY_CLOSE_TAG = /<\/(?:think|analysis|reasoning)\s*>/gi;
const BRACKET_BLOCK = /\[(think|analysis|reasoning)\]([\s\S]*?)\[\/\1\]/gi;
const LEADING_LABEL = /^\s*(?:assistant\s*:\s*)?(?:thinking|reasoning)\s*:\s*/i;

/** Cleans model wrappers while keeping the real text and its line breaks. */
export function stripThinkingRemnants(value: string): string {
  let text = String(value ?? '');
  if (!text) return '';
  text = text.replace(TAG_BLOCK, '');
  text = text.replace(BRACKET_BLOCK, '');
  text = text.replace(STRAY_CLOSE_TAG, '');
  // An opening wrapper that never closed is still reasoning, so everything after it is removed.
  text = text.replace(UNCLOSED_TAG_BLOCK, '');
  // A reasoning label at the very start is a model artifact, not story prose.
  text = text.replace(LEADING_LABEL, '');
  return text.replace(/\r\n?/g, '\n').trim();
}

/** True when the text has no visible content after reasoning wrappers are removed. */
export function isBlankAfterCleaning(value: string): boolean {
  return !stripThinkingRemnants(value).trim();
}
