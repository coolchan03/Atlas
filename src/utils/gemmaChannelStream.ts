/**
 * Incremental splitter for the validated Gemma 4 reasoning channel format:
 *   <|channel>thought\n[reasoning]<channel|>[answer]
 * Tokens can arrive split at any point across stream chunks. This parser holds back only suffixes that
 * could be one of the two Gemma control delimiters, and emits text outside them as content and text
 * inside them as reasoning. It never strips any other angle-bracket text: `<channel>`, `<div>`, code
 * fences and ordinary markup pass through unchanged.
 */
import { maxPartialTagSuffix } from './messageContent';

export const GEMMA_THOUGHT_OPEN = '<|channel>thought';
export const GEMMA_THOUGHT_CLOSE = '<channel|>';

export interface ChannelChunk {
  content: string;
  reasoning: string;
}

export class GemmaChannelStreamParser {
  private pending = '';
  private inThought = false;
  private dropLeadingNewline = false;

  /** Feeds one streamed chunk and returns the clean content and reasoning it completed. */
  push(chunk: string): ChannelChunk {
    if (!chunk) return { content: '', reasoning: '' };
    this.pending += chunk;
    return this.flushReady(false);
  }

  /** Says the stream ended: releases any held-back partial tag as plain content (or reasoning when inside a thought). */
  flush(): ChannelChunk {
    const out = this.flushReady(true);
    if (this.pending) {
      if (this.inThought) out.reasoning += this.pending;
      else out.content += this.pending;
      this.pending = '';
    }
    return out;
  }

  /** True while inside an opened thought channel whose closer has not arrived yet. */
  isInThought(): boolean { return this.inThought; }

  private flushReady(final: boolean): ChannelChunk {
    let content = '';
    let reasoning = '';
    while (this.pending.length > 0) {
      if (this.inThought) {
        const closeIdx = this.pending.indexOf(GEMMA_THOUGHT_CLOSE);
        if (closeIdx === -1) {
          const hold = final ? 0 : maxPartialTagSuffix(this.pending, [GEMMA_THOUGHT_CLOSE]);
          const emit = this.pending.slice(0, this.pending.length - hold);
          reasoning += this.takeReasoning(emit);
          this.pending = hold ? this.pending.slice(this.pending.length - hold) : '';
          break;
        }
        reasoning += this.takeReasoning(this.pending.slice(0, closeIdx));
        this.pending = this.pending.slice(closeIdx + GEMMA_THOUGHT_CLOSE.length);
        this.inThought = false;
        this.dropLeadingNewline = false;
      } else {
        const openIdx = this.pending.indexOf(GEMMA_THOUGHT_OPEN);
        if (openIdx === -1) {
          const hold = final ? 0 : maxPartialTagSuffix(this.pending, [GEMMA_THOUGHT_OPEN]);
          content += this.pending.slice(0, this.pending.length - hold);
          this.pending = hold ? this.pending.slice(this.pending.length - hold) : '';
          break;
        }
        content += this.pending.slice(0, openIdx);
        this.pending = this.pending.slice(openIdx + GEMMA_THOUGHT_OPEN.length);
        this.inThought = true;
        this.dropLeadingNewline = true;
      }
    }
    return { content, reasoning };
  }

  /** Drops the single newline that follows the opener, matching the complete-string parser. */
  private takeReasoning(text: string): string {
    let out = text;
    if (this.dropLeadingNewline && out.length > 0) {
      this.dropLeadingNewline = false;
      if (out.startsWith('\n')) out = out.slice(1);
      else if (out.startsWith('\r\n')) out = out.slice(2);
    }
    return out;
  }
}

/** Complete-string helper: splits raw Gemma channel text into content and reasoning. Pure. */
export function splitGemmaChannels(text: string): { content: string; reasoning: string } {
  const parser = new GemmaChannelStreamParser();
  const first = parser.push(text);
  const rest = parser.flush();
  return { content: first.content + rest.content, reasoning: first.reasoning + rest.reasoning };
}
