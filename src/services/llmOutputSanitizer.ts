/**
 * Final safety net for local model output.
 *
 * Some local runtimes return raw chat-template tokens instead of parsed content. Gemma can leak
 * `<channel>`, `<|channel>` or `<channel|>` markers and Qwen can leak `<|channel|>` / `<|message|>`
 * markers or `thinking` tags. The parsers in messageContent split valid reasoning blocks; this module
 * removes stray control markers from both streamed and completed text without touching ordinary
 * HTML or code. Callers that still need ` thinking` or `<tool_call>` markup for their own parser can
 * preserve those tags with the options below.
 */
import { parseModelOutput, stripControlTokens } from '../utils/messageContent';

export interface LocalSanitizerOptions {
  /** Keep ` thinking` / `</think>` tags for the chat parser that builds the thinking block. */
  preserveThinkTags?: boolean;
  /** Keep tool-call markup for the tool loop parser that extracts and strips it. */
  preserveToolTags?: boolean;
}

const CHANNEL_MARKER = String.raw`<\s*\|?\s*channel\s*\|?\s*>`;
const MESSAGE_MARKER = String.raw`<\s*\|\s*message\s*\|\s*>`;
const OTHER_BASE = String.raw`<\s*turn\s*\|\s*>|<\s*\|\s*">`;
const OTHER_TOOL = String.raw`<\s*tool_call\s*:?|<tool_call\|>`;

/** A channel marker plus its optional channel name and `<|message|>` separator. */
const CHANNEL_SEQUENCE = new RegExp(
  String.raw`${CHANNEL_MARKER}(?:[ \t]*(thought|analysis|final)[ \t]*)?(?:${MESSAGE_MARKER}[ \t]*\n?)?`,
  'gi',
);

function namedTokenPattern(preserveToolTags: boolean): string {
  const tool = preserveToolTags ? '' : '|tool_call|tool_response';
  return String.raw`<\s*\|\s*(?:im_start|im_end|end|eot_id|begin_of_text|start_header_id|end_header_id|turn${tool})\s*\|\s*>`;
}

function simpleTagsPattern(preserveThinkTags: boolean, preserveToolTags: boolean): string {
  const tool = preserveToolTags ? '' : '|tool_response|tool_call';
  const think = preserveThinkTags ? '' : '|think';
  return String.raw`<\s*start_of_turn\s*>\s*(?:system|user|model|assistant|tool)?\s*\n?|<\s*\/?\s*(?:start_of_turn|end_of_turn${tool}${think}|s)\s*>`;
}

function buildExtraPattern(options: LocalSanitizerOptions): RegExp {
  const preserveThink = options.preserveThinkTags === true;
  const preserveTool = options.preserveToolTags === true;
  const parts = [
    MESSAGE_MARKER,
    namedTokenPattern(preserveTool),
    simpleTagsPattern(preserveThink, preserveTool),
    preserveTool ? OTHER_BASE : `${OTHER_BASE}|${OTHER_TOOL}`,
  ];
  return new RegExp(parts.join('|'), 'gi');
}

function buildHoldMarkers(options: LocalSanitizerOptions): string[] {
  const markers = [
    '<|channel|>', '<|channel>', '<channel|>', '<channel>', '<|message|>',
    '<|im_start|>', '<|im_end|>', '<|end|>', '<|eot_id|>', '<|begin_of_text|>',
    '<|start_header_id|>', '<|end_header_id|>', '<|turn>', '<turn|>',
    '<start_of_turn>', '</start_of_turn>', '<end_of_turn>', '</end_of_turn>',
    '</s>', '<s>', '<|">',
  ];
  if (!options.preserveThinkTags) markers.push('<think>', '</think>');
  if (!options.preserveToolTags) {
    markers.push('<|tool_call>', '<|tool_response>', '</tool_response>', '<tool_call>', '</tool_call>', '<tool_call:', '<tool_call|>');
  }
  return markers;
}

const MAX_HOLD = 32;

function removeControlMarkers(text: string, options: LocalSanitizerOptions = {}, patterns?: RegExp[]): string {
  if (!text) return '';
  const all = patterns ?? [CHANNEL_SEQUENCE, buildExtraPattern(options)];
  let result = text;
  for (const pattern of all) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, '');
  }
  return result;
}

/** Remove stray chat-template control markers from text. Pure. */
export function stripLocalControlMarkers(text: string, options: LocalSanitizerOptions = {}): string {
  if (!text) return '';
  return removeControlMarkers(text, options).replace(/[ \t]+\n/g, '\n').trim();
}

/** Remove control markers from streaming text without trimming ordinary spacing. Pure. */
export function sanitizeLocalStreamText(text: string, options: LocalSanitizerOptions = {}): string {
  return removeControlMarkers(text, options);
}

/** Clean visible answer text from a local model: no reasoning blocks and no leaked control tags. */
export function sanitizeLocalAnswer(text: string): string {
  if (!text) return '';
  const parsed = parseModelOutput(text);
  const answer = stripControlTokens(parsed.answer ?? '');
  return stripLocalControlMarkers(answer);
}

/** Clean a reasoning string without removing its content or leading/trailing spaces. */
export function sanitizeLocalReasoning(text: string): string {
  return text ? removeControlMarkers(text) : '';
}

/** Length of the longest suffix of `text` that could still become a known control tag. */
export function partialControlMarkerLength(text: string, holdMarkers: readonly string[] = buildHoldMarkers({})): number {
  const lastOpen = text.lastIndexOf('<');
  if (lastOpen === -1) return 0;
  const suffix = text.slice(lastOpen);
  if (suffix.length > MAX_HOLD) return 0;
  const lower = suffix.toLowerCase();
  return holdMarkers.some((marker) => marker.toLowerCase().startsWith(lower)) ? suffix.length : 0;
}

function completeMarkerAt(text: string, from: number, patterns: RegExp[]): { length: number; channel: boolean } | null {
  for (let index = 0; index < patterns.length; index += 1) {
    const pattern = patterns[index];
    pattern.lastIndex = from;
    const match = pattern.exec(text);
    if (match && match.index === from) return { length: match[0].length, channel: index === 0 };
  }
  return null;
}

/** True when the stream buffer could still grow into a channel label or `<|message|>` marker. */
function holdChannelTail(buffer: string, final: boolean): boolean {
  if (final) return false;
  const trimmed = buffer.replace(/^[ \t]*/, '');
  if (!trimmed) return buffer.length < MAX_HOLD;
  const lower = trimmed.toLowerCase();
  if (['thought', 'analysis', 'final'].some((label) => label.startsWith(lower))) return true;
  if (lower.startsWith('<')) {
    const message = '<|message|>';
    if (message.startsWith(lower.replace(/\s+/g, ''))) return true;
  }
  return false;
}

/** Consumes the optional channel label and `<|message|>` marker after a channel opener. */
function consumeChannelLabel(buffer: string): { buffer: string; waiting: boolean } {
  const ws = /^[ \t]*/.exec(buffer)?.[0].length ?? 0;
  const afterWs = buffer.slice(ws);
  if (!afterWs) return { buffer, waiting: true };
  const label = /^(thought|analysis|final)\b/i.exec(afterWs);
  if (label) {
    let rest = afterWs.slice(label[0].length);
    const gap = /^[ \t]*/.exec(rest)?.[0].length ?? 0;
    rest = rest.slice(gap);
    const marker = /^<\s*\|\s*message\s*\|\s*>[ \t]*\n?/i.exec(rest);
    if (marker) return { buffer: rest.slice(marker[0].length), waiting: false };
    if (rest.startsWith('<') && /^<\s*\|\s*message\s*\|\s*>$/i.test(rest)) {
      return { buffer: rest, waiting: true };
    }
    return { buffer: afterWs.slice(label[0].length), waiting: false };
  }
  const marker = /^<\s*\|\s*message\s*\|\s*>[ \t]*\n?/i.exec(afterWs);
  if (marker) return { buffer: afterWs.slice(marker[0].length), waiting: false };
  if (afterWs.startsWith('<') && /^<\s*\|\s*message\s*\|\s*>$/i.test(afterWs)) {
    return { buffer: afterWs, waiting: true };
  }
  // Anything else is normal text after a stray channel tag: keep it, drop the tag.
  return { buffer, waiting: false };
}

/**
 * Incremental sanitizer for streamed local text. It holds back only a trailing suffix that could be
 * the start of a control tag, so normal HTML such as `<b>` and comparisons such as `a < b` pass
 * through intact when they resolve.
 */
export class LocalOutputStreamSanitizer {
  private buffer = '';
  private pendingChannelLabel = false;
  private readonly patterns: RegExp[];
  private readonly holdMarkers: string[];

  constructor(options: LocalSanitizerOptions = {}) {
    this.patterns = [CHANNEL_SEQUENCE, buildExtraPattern(options)];
    this.holdMarkers = buildHoldMarkers(options);
  }

  push(chunk: string): string {
    if (!chunk) return '';
    this.buffer += chunk;
    return this.flush(false);
  }

  flushAll(): string {
    return this.flush(true);
  }

  private flush(final: boolean): string {
    let output = '';
    while (this.buffer.length > 0) {
      if (this.pendingChannelLabel) {
        if (!final && holdChannelTail(this.buffer, final)) break;
        const next = consumeChannelLabel(this.buffer);
        if (next.waiting) {
          if (final) {
            // At end of stream a dangling partial marker is dropped instead of shown as a tag.
            this.buffer = '';
            this.pendingChannelLabel = false;
          }
          break;
        }
        this.buffer = next.buffer;
        this.pendingChannelLabel = false;
        continue;
      }
      const open = this.buffer.indexOf('<');
      if (open === -1) {
        output += this.buffer;
        this.buffer = '';
        break;
      }
      if (open > 0) {
        output += this.buffer.slice(0, open);
        this.buffer = this.buffer.slice(open);
      }
      const marker = completeMarkerAt(this.buffer, 0, this.patterns);
      if (marker) {
        this.buffer = this.buffer.slice(marker.length);
        if (marker.channel) this.pendingChannelLabel = true;
        continue;
      }
      const suffix = partialControlMarkerLength(this.buffer, this.holdMarkers);
      if (suffix > 0) {
        if (final) {
          // A dangling prefix of a control tag is not useful text; release ordinary `<` only.
          if (this.buffer === '<' || !/^<\s*\|/.test(this.buffer)) output += this.buffer;
          this.buffer = '';
        } else if (suffix < this.buffer.length) {
          output += this.buffer.slice(0, this.buffer.length - suffix);
          this.buffer = this.buffer.slice(this.buffer.length - suffix);
        }
        break;
      }
      // This '<' cannot start a control tag: emit it and continue with the rest.
      output += this.buffer[0];
      this.buffer = this.buffer.slice(1);
    }
    return output;
  }
}
