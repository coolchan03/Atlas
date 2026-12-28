/**
 * Remembers image prompts the person approved in Improve prompt. The automatic image prompt
 * enhancement checks this once, so an approved preset wording is not rewritten a second time.
 * Kept in memory only and consumed on first use; it is never saved or logged.
 */
const applied = new Set<string>();
const MAX_APPLIED = 20;

function keyOf(text: string): string {
  return text.trim();
}

export function markAppliedImagePrompt(text: string): void {
  const key = keyOf(text);
  if (!key) return;
  if (applied.size >= MAX_APPLIED) {
    const oldest = applied.values().next().value;
    if (oldest !== undefined) applied.delete(oldest);
  }
  applied.add(key);
}

/** True once for the exact approved wording, then forgotten so a later new send can be enhanced again. */
export function consumeAppliedImagePrompt(text: string): boolean {
  return applied.delete(keyOf(text));
}

/** Forgets an approved wording when the draft changes before it is sent. */
export function forgetAppliedImagePrompt(text: string): void {
  applied.delete(keyOf(text));
}

export function clearAppliedImagePrompts(): void {
  applied.clear();
}
