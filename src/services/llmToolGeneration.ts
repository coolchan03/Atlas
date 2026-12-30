/**
 * Tool-aware LLM generation helper.
 * Extracted to keep llm.ts under the max-lines limit.
 */

import { useAppStore } from '../stores/appStore';
import { recordLlamaTimings } from '../atlasTools/speedHooks';
import type { Message } from '../types';
import type { ToolCall } from './tools/types';
import { recordGenerationStats, buildCompletionParams, buildThinkingCompletionParams, safeCompletion, isTruncatedResult, getStreamingDelta, nextStreamedContent, restoreCutStart } from './llmHelpers';
import type { StreamToken } from './llmStreamTypes';
import logger from '../utils/logger';
import { noteReplyToken, resetReplyProgress } from './progress/replyProgress';
import { TOOL_CALL_OPENERS, TOOL_CALL_CLOSERS, maxPartialTagSuffix, parseModelOutput } from '../utils/messageContent';
import { GemmaChannelStreamParser } from '../utils/gemmaChannelStream';
import { LocalOutputStreamSanitizer, sanitizeLocalReasoning, sanitizeLocalStreamText, type LocalSanitizerOptions } from './llmOutputSanitizer';

/** Tool loops still parse  thinking and <tool_call> markup themselves; only chat-template leaks are removed here. */
const STREAM_SANITIZE_OPTIONS: LocalSanitizerOptions = { preserveThinkTags: true, preserveToolTags: true };

type ToolStreamCallback = (data: StreamToken) => void;
type ToolCompleteCallback = (fullResponse: string, reasoningContent: string) => void;

/**
 * Suppresses Gemma 4's native tool call tokens from the visible text stream.
 * Gemma 4 wraps tool calls in <|tool_call>...<tool_call|> (and the colon form
 * <tool_call:NAME…, closed by <tool_call|> or </tool_call>) — llama.rn parses the
 * structured call fine, but the raw tokens still flow through data.token. This filter
 * buffers the stream and drops everything inside those tags.
 *
 * The opener/closer set is the SHARED grammar (TOOL_CALL_OPENERS/CLOSERS in messageContent)
 * that the stored-content stripper also uses — so the live filter and the stripper cannot
 * disagree about which formats are tool markup (DR7). Exported for direct testing.
 */
export class ToolCallTokenFilter {
  private inBlock = false;
  private buffer = '';

  process(token: string): string {
    this.buffer += token;
    return this.flush();
  }

  private flush(): string {
    let output = '';

    while (this.buffer.length > 0) {
      if (this.inBlock) {
        // Inside a tool block: end it at the NEAREST closer of any form.
        const closeIdx = this.earliestIndex(TOOL_CALL_CLOSERS);
        if (closeIdx === -1) {
          const partial = maxPartialTagSuffix(this.buffer, TOOL_CALL_CLOSERS);
          this.buffer = partial > 0 ? this.buffer.slice(this.buffer.length - partial) : '';
          break;
        }
        this.buffer = this.buffer.slice(closeIdx + this.matchedLengthAt(TOOL_CALL_CLOSERS, closeIdx));
        this.inBlock = false;
      } else {
        // Outside: enter a block at the EARLIEST opener of any form.
        const openIdx = this.earliestIndex(TOOL_CALL_OPENERS);
        if (openIdx === -1) {
          const partial = maxPartialTagSuffix(this.buffer, TOOL_CALL_OPENERS);
          if (partial > 0) {
            output += this.buffer.slice(0, this.buffer.length - partial);
            this.buffer = this.buffer.slice(this.buffer.length - partial);
          } else {
            output += this.buffer;
            this.buffer = '';
          }
          break;
        }
        output += this.buffer.slice(0, openIdx);
        this.buffer = this.buffer.slice(openIdx + this.matchedLengthAt(TOOL_CALL_OPENERS, openIdx));
        this.inBlock = true;
      }
    }

    return output;
  }

  /** Earliest index at which ANY of the tags occurs in the buffer, or -1. */
  private earliestIndex(tags: string[]): number {
    let best = -1;
    for (const tag of tags) {
      const idx = this.buffer.indexOf(tag);
      if (idx !== -1 && (best === -1 || idx < best)) best = idx;
    }
    return best;
  }

  /** Length of whichever tag actually matches at idx (closers/openers can overlap in prefix). */
  private matchedLengthAt(tags: string[], idx: number): number {
    let len = 0;
    for (const tag of tags) {
      if (this.buffer.startsWith(tag, idx) && tag.length > len) len = tag.length;
    }
    return len;
  }
}

/**
 * Parse a tool call's `arguments` JSON string into an object, tolerating the smart/curly quotes some
 * local models emit as string delimiters. Plain JSON.parse rejects `{"expression":"7 * 7"}` (curly
 * double quotes) → args became `{}` → the tool got an EMPTY call → schema validation failed → the
 * model retried the same call in a loop until it happened to emit straight quotes (device 2026-07-15).
 * We try strict JSON first (unchanged for the common case), then retry once with curly double quotes
 * normalized to straight. Zero-IO; exercised through generateWithToolsImpl in tests.
 */
function parseToolArguments(raw: string): Record<string, unknown> {
  const tryParse = (s: string): Record<string, unknown> | undefined => {
    try {
      const v = JSON.parse(s || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  };
  // Normalize only the JSON string DELIMITERS (curly → straight double quotes); leave content alone.
  return tryParse(raw) ?? tryParse(raw.replace(/[“”]/g, '"')) ?? {};
}

function parseToolCall(tc: any): ToolCall {
  const fn = tc.function || {};
  let args = fn.arguments || {};
  if (typeof args === 'string') {
    args = parseToolArguments(args);
  }
  return { id: tc.id, name: fn.name || '', arguments: args };
}

export interface ToolGenerationDeps {
  context: any;
  isGenerating: boolean;
  isThinkingEnabled: boolean;
  isGemma4Model: boolean;
  disableCtxShift: boolean;
  /** The context window in use, so an automatic reply length can follow it. */
  contextLength?: number;
  /** The loaded model's file path, for its recommended sampling defaults. */
  modelPath?: string | null;
  manageContextWindow: (messages: Message[], extraReserve?: number) => Promise<Message[]>;
  convertToOAIMessages: (messages: Message[]) => any[];
  setPerformanceStats: (stats: any) => void;
  setIsGenerating: (v: boolean) => void;
}

interface ToolStreamState {
  active: boolean;
  firstReceived: boolean;
  firstTokenMs: number;
  tokenCount: number;
  fullResponse: string;
  fullReasoning: string;
  rawSoFar: string;
  reasoningSoFar: string;
  toolCalls: ToolCall[];
  filter: ToolCallTokenFilter | null;
  channels: GemmaChannelStreamParser | null;
  sanitizer: LocalOutputStreamSanitizer;
}

function pushVisibleContent(state: ToolStreamState, text: string, onStream?: ToolStreamCallback): void {
  const filtered = state.filter ? state.filter.process(text) : text;
  const visible = state.sanitizer.push(filtered);
  state.fullResponse += visible;
  if (visible) onStream?.({ content: visible });
}

function handleToolStreamData(args: { data: any; state: ToolStreamState; startTime: number; onStream?: ToolStreamCallback }): void {
  const { data, state, startTime, onStream } = args;
  if (!state.active) return;
  if (data.tool_calls) for (const tc of data.tool_calls) state.toolCalls.push(parseToolCall(tc));
  if (!data.token) return;
  if (!state.firstReceived) { state.firstReceived = true; state.firstTokenMs = Date.now() - startTime; }
  state.tokenCount++;
  noteReplyToken(data.token);
  // Consume the SAME structured fields the runtime returns as the plain path does: with
  // reasoning_format=auto llama separates the reasoning into reasoning_content and the clean answer
  // into content. When the runtime hands over raw channel tokens instead, our parser splits them so
  // the thinking block renders and no <|channel> delimiter leaks into the answer.
  const rawNext = nextStreamedContent(data, state.rawSoFar);
  const rawPiece = getStreamingDelta(rawNext, state.rawSoFar);
  if (rawPiece) state.rawSoFar += rawPiece;
  let contentPiece = rawPiece;
  let parsedReasoning = '';
  if (rawPiece && state.channels) {
    const split = state.channels.push(rawPiece);
    contentPiece = split.content || undefined;
    parsedReasoning = split.reasoning;
  }
  const reasoningPiece = getStreamingDelta(data.reasoning_content || undefined, state.reasoningSoFar);
  if (reasoningPiece) state.reasoningSoFar += reasoningPiece;
  const newReasoning = sanitizeLocalReasoning((reasoningPiece ?? '') + parsedReasoning);
  if (newReasoning) { state.fullReasoning += newReasoning; onStream?.({ reasoningContent: newReasoning }); }
  if (contentPiece) pushVisibleContent(state, contentPiece, onStream);
}

function flushToolStream(state: ToolStreamState, onStream?: ToolStreamCallback): void {
  if (state.channels) {
    const tail = state.channels.flush();
    if (tail.reasoning) {
      const reasoning = sanitizeLocalReasoning(tail.reasoning);
      if (reasoning) { state.fullReasoning += reasoning; onStream?.({ reasoningContent: reasoning }); }
    }
    if (tail.content) pushVisibleContent(state, tail.content, onStream);
  }
  const tail = state.sanitizer.flushAll();
  if (tail) { state.fullResponse += tail; onStream?.({ content: tail }); }
}

/** Fallback and reconciliation after the native call returns. Never returns raw Gemma channel text to the UI. */
function reconcileToolResult(args: { cr: any; state: ToolStreamState; isGemma: boolean }): void {
  const { cr, state, isGemma } = args;
  // If streaming didn't capture tokens, fall back to the runtime's parsed content. For Gemma 4, if the
  // only text available is the raw combined form, split the validated channel delimiters and strip tool
  // markup; cr.text is never used verbatim.
  if (!state.fullResponse) {
    const nativeReasoning = typeof cr?.reasoning_content === 'string' && cr.reasoning_content ? cr.reasoning_content : state.fullReasoning || undefined;
    const raw = (typeof cr?.content === 'string' && cr.content) || (typeof cr?.text === 'string' && cr.text) || '';
    if (isGemma) {
      const parsed = parseModelOutput(raw, nativeReasoning);
      state.fullResponse = sanitizeLocalStreamText(parsed.answer, STREAM_SANITIZE_OPTIONS);
      if (parsed.reasoning) state.fullReasoning = sanitizeLocalReasoning(parsed.reasoning);
      else if (raw) state.fullReasoning = sanitizeLocalReasoning(nativeReasoning ?? '');
    } else {
      state.fullResponse = sanitizeLocalStreamText(raw, STREAM_SANITIZE_OPTIONS);
    }
    state.tokenCount = cr?.tokens_predicted || state.tokenCount;
    logger.log(`[LLM-Tools] Using completionResult.content as response (${state.fullResponse.length} chars)`);
  }
  // The streamed text can lack the first letters or words when the parser revised what was already shown.
  // Skip a raw combined Gemma string here: it still carries the channel delimiters.
  if (typeof cr?.content === 'string' && !(isGemma && /<\|channel>thought|<channel\|>/i.test(cr.content))) {
    state.fullResponse = restoreCutStart(state.fullResponse, sanitizeLocalStreamText(cr.content, STREAM_SANITIZE_OPTIONS));
  }
  state.fullResponse = sanitizeLocalStreamText(state.fullResponse, STREAM_SANITIZE_OPTIONS);
  // Prefer completionResult tool_calls over streamed ones — streaming may deliver partial tool calls
  // (name only, no arguments) while the final result contains the complete tool call data.
  const resultToolCalls = cr?.tool_calls;
  if (resultToolCalls?.length) {
    state.toolCalls.length = 0;
    for (const tc of resultToolCalls) state.toolCalls.push(parseToolCall(tc));
    logger.log(`[LLM-Tools] Using ${state.toolCalls.length} tool call(s) from completionResult`);
  }
}

export async function generateWithToolsImpl(
  deps: ToolGenerationDeps,
  messages: Message[],
  options: { tools: any[]; onStream?: ToolStreamCallback; onComplete?: ToolCompleteCallback },
): Promise<{ fullResponse: string; toolCalls: ToolCall[]; interrupted?: boolean }> {
  if (!deps.context) throw new Error('No model loaded');
  if (deps.isGenerating) throw new Error('Generation already in progress');
  deps.setIsGenerating(true);
  resetReplyProgress();
  const state: ToolStreamState = {
    active: true, firstReceived: false, firstTokenMs: 0, tokenCount: 0,
    fullResponse: '', fullReasoning: '', rawSoFar: '', reasoningSoFar: '', toolCalls: [],
    // Gemma 4 emits <|tool_call>...<tool_call|> tokens in the stream; filter them out. It may also
    // return its reasoning channel raw; split only the validated <|channel>thought ... <channel|>
    // delimiters, including tags split across chunks.
    filter: deps.isGemma4Model ? new ToolCallTokenFilter() : null,
    channels: deps.isGemma4Model ? new GemmaChannelStreamParser() : null,
    sanitizer: new LocalOutputStreamSanitizer(STREAM_SANITIZE_OPTIONS),
  };
  try {
    // Reserve context space for tool schemas (~100 tokens per tool)
    const managed = await deps.manageContextWindow(messages, options.tools.length * 100);
    const oaiMessages = deps.convertToOAIMessages(managed);
    const { settings } = useAppStore.getState();
    const startTime = Date.now();
    const completionParams = {
      messages: oaiMessages,
      ...buildCompletionParams(settings, { disableCtxShift: deps.disableCtxShift, modelPath: deps.modelPath, contextLength: deps.contextLength }),
      tools: options.tools,
      tool_choice: 'auto',
      ...buildThinkingCompletionParams(deps.isThinkingEnabled, deps.isGemma4Model),
    };
    logger.log('[LLM-Tools] Starting completion');
    const completionResult: any = await safeCompletion(deps.context, () => deps.context.completion(completionParams as any, (data: any) => {
      handleToolStreamData({ data, state, startTime, onStream: options.onStream });
    }), {
      label: 'generateWithTools',
      modelFile: deps.modelPath ?? undefined,
      contextLength: deps.contextLength,
    });
    flushToolStream(state, options.onStream);
    const cr = completionResult;
    logger.log(`[LLM-Tools] Completion done: streamed=${state.tokenCount} tokens, responseChars=${state.fullResponse.length}`);
    logger.log(`[LLM-Tools] Result: predicted=${cr?.tokens_predicted}, evaluated=${cr?.tokens_evaluated}, context_full=${cr?.context_full}, stopped_eos=${cr?.stopped_eos}`);
    reconcileToolResult({ cr, state, isGemma: deps.isGemma4Model });
    // The reasoning the user sees: prefer the runtime's parsed reasoning_content, else what streamed.
    const rawReasoning = (typeof cr?.reasoning_content === 'string' && cr.reasoning_content) || state.fullReasoning;
    const finalReasoning = sanitizeLocalReasoning(rawReasoning);
    deps.setPerformanceStats({
      ...recordGenerationStats(startTime, state.firstTokenMs, state.tokenCount),
      // Flag a reply cut off at the n_predict cap so the UI can show it (B15) — but NOT a user stop
      // (interrupted), which also has stopped_eos:false. Single verdict shared with the plain path.
      lastTruncated: isTruncatedResult(cr),
    });
    recordLlamaTimings(cr, state.firstTokenMs > 0 ? { ttftMs: state.firstTokenMs } : undefined);
    state.active = false;
    deps.setIsGenerating(false);
    if (cr?.context_full) {
      logger.log('[LLM-Tools] Context full detected — signalling for compaction');
      throw new Error('Context is full');
    }
    options.onComplete?.(state.fullResponse, finalReasoning);
    // Surface a native interrupt (user stop landing mid-completion) to the caller — the tool
    // loop must treat it as a STOPPED turn, never as a normal empty result (which re-ran a
    // full no-tools generation after the stop: the zombie that held the engine and made every
    // next send fail 'LLM service busy', and whose empty output painted the wrong
    // "No response / incompatible backend" card).
    return { fullResponse: state.fullResponse, toolCalls: state.toolCalls, interrupted: cr?.interrupted === true };
  } catch (error) {
    state.active = false;
    deps.setIsGenerating(false);
    throw error;
  }
}
