import { registerToolLoopRunner } from './toolLoopRegistry';
import { ensureSingleSystemMessage, finalizeModelRequest } from './promptComposer';
import { agentModeOffered } from '../platform/agentScope';
import { logIgnored } from '../utils/logIgnored';
/* eslint-disable max-lines */
/** Tool-calling generation loop. Extracted to keep generationService.ts under the max-lines limit. */
import { llmService } from './llm';
import type { StreamToken } from './llm';
import { liteRTService } from './litert';
import { useChatStore, useRemoteServerStore, useAppStore } from '../stores';
import { Message } from '../types';
import { getToolsAsOpenAISchema, executeToolCall } from './tools';
import { createLoopGuard } from './toolLoopGuard';
import { createCostBrake } from './runCostBrake';
import { AVAILABLE_TOOLS } from './tools/registry';
import { toolCallSchemaProblem } from './tools/toolSchema';
import { withIdleTimeout } from '../utils/withTimeout';
import { fileClaimNote } from './fileClaim';
import type { ToolCall, ToolResult } from './tools/types';
import { normalizeToolResult, toolErrorResult, toolResultModelContent } from './tools/toolResult';
import { classifyToolOutcome, completionClaimNote, createFailureRetryGuard, type FailureRetryGuard, type ToolOutcomeKind } from './tools/toolFailure';
import { modelInputImageUris, modelInputAudioUris } from './modelMedia';
import { getToolExtensions } from './tools/extensions';
import { Platform } from 'react-native';
import { selectRelevantTools } from './litertToolSelector';
import { isMcpEnabled } from './mcpContextBoost';
import { selectToolsByEmbedding } from './toolEmbeddingRouter';
import { providerRegistry } from './providers';
import { getActiveEngineService, isRemoteTextModelActive } from './engines';
import { generateRemoteWithToolsFallback } from './remoteFallback';
import logger from '../utils/logger';
import { diagnosticChatError, isSessionOnlyChat } from './tools/chatPrivacy';
import { parseGemmaNativeToolCalls, parseToolCallsFromText } from './toolCallParsing';
import { LIBRARY_TOOL_IDS } from './researchLibrary/tools';
import { buildDateContext, buildExactTimeNote, nowParts } from './toolLoopTime';
import { runGatedTool } from './tools/toolGate';
import { noteGenerationToolStep } from './generationCheckpoint';
import { runHooks, blockedToolMessage } from '../extensions/hookRunner';
import { asChatTool } from './backgroundWork';
import { preApproveToolCalls } from './tools/toolBatchApproval';
import * as live from './progress/liveProgress';
import { describeToolCall, describeToolResult } from './progress/toolLines';
import { formatStreamActivity } from './progress/streamActivity';
import { startTurn } from './tools/fetchedText';
import { beginRunAuthorization } from './tools/runAuthorization';
import { writableRootsFor } from './tools/writableRoots';
import { trackToolAbort } from './tools/killSwitch';
import { waitWhilePaused } from '../workcenter/replyControl';
import { goalBackoffRemaining, goalBudgetReason, goalContinueMessage, MAX_GOAL_ROUNDS } from '../goals/goal';
import { getActiveGoal, getGoal, stopGoalAtLimit, useGoalStore } from '../goals/goalStore';
import { managedPlanNote, preflightAgentRequest, preflightGoalArgs, type AgentPreflight } from '../goals/agentPreflight';
import { executionLedger } from '../execution';
import { activateChatJob, activeJobIdFor, beginChatExecution, checkpointGoalRound, ensureGoalExecution, finishChatExecution, retireChatJob, runRecordedToolCall, updateGoalExecution } from '../execution/chatExecution';
import { currentBackgroundNote } from '../execution/background';
import { hydrateOutputStash } from './tools/outputStash';
import { budgetForTier, type ModelTier } from './tools/modelToolBudget';
import { recordModelTaskOutcome } from './modelPerformance';
import { beginWindowsLiveRun, endWindowsLiveRun, markWindowsLiveRunUnavailable, runWindowsLiveTool } from '../windowsAgent/liveRun';
export { parseToolCallsFromText };
const MAX_TOOL_ITERATIONS = 3;
const MAX_TOTAL_TOOL_CALLS = 5;
const RESEARCH_TOOL_ITERATIONS = 6;
const RESEARCH_TOTAL_TOOL_CALLS = 12;
// A coding chat works in a loop: plan, write, run the tests, read the error, fix, run again. Three rounds cannot finish one
// pass of that, so a chat that has the coding tool gets a longer budget. The loop guard (same call repeated) and the cost brake
// (token budget) still stop a run that goes nowhere. On the phone each round re-reads the whole context, so the budget is smaller.
const CODING_TOOL_ITERATIONS = { remote: 24, local: 10 };
const CODING_TOTAL_TOOL_CALLS = { remote: 40, local: 16 };
// Agent mode handles longer multi-step work: give it more rounds and calls than an ordinary chat, still bounded.
const AGENT_MODE_ITERATIONS = { remote: 12, local: 6 };
const AGENT_MODE_TOTAL_TOOL_CALLS = { remote: 24, local: 12 };
// Working the Windows screen takes a look before every action, so one form or job application runs to dozens of calls.
const PC_AGENT_ITERATIONS = { remote: 100, local: 60 };
const PC_AGENT_TOTAL_TOOL_CALLS = { remote: 200, local: 100 };
const PC_AGENT_TOKEN_BUDGET = 2_000_000;

/** How many rounds and tool calls one turn may take. Pure, so the budget is tested without a model. */
export function toolBudgetFor(enabledToolIds: string[], remote: boolean, agentMode = false): { iterations: number; calls: number } {
  if (enabledToolIds.includes('coding_task')) {
    const where = remote ? 'remote' : 'local';
    return { iterations: CODING_TOOL_ITERATIONS[where], calls: CODING_TOTAL_TOOL_CALLS[where] };
  }
  if (agentMode) {
    const where = remote ? 'remote' : 'local';
    if (enabledToolIds.includes('screen_look')) return { iterations: PC_AGENT_ITERATIONS[where], calls: PC_AGENT_TOTAL_TOOL_CALLS[where] };
    return { iterations: AGENT_MODE_ITERATIONS[where], calls: AGENT_MODE_TOTAL_TOOL_CALLS[where] };
  }
  if (enabledToolIds.some((id) => (LIBRARY_TOOL_IDS as readonly string[]).includes(id))) return { iterations: RESEARCH_TOOL_ITERATIONS, calls: RESEARCH_TOTAL_TOOL_CALLS };
  return { iterations: MAX_TOOL_ITERATIONS, calls: MAX_TOTAL_TOOL_CALLS };
}

/** Working the Windows screen reads far more per run than a chat does, so it gets a larger spending cap. */
const costBrakeFor = (ctx: ToolLoopContext) => createCostBrake(ctx.enabledToolIds?.includes('screen_look') && isAgentModeChat(ctx.conversationId) ? PC_AGENT_TOKEN_BUDGET : undefined);

/** True when this chat has Agent mode on. A missing store or chat counts as off. */
function isAgentModeChat(chatId: string | undefined): boolean {
  if (!chatId) return false;
  try {
    const conv = useChatStore.getState().conversations.find((c) => c.id === chatId);
    return conv?.agentMode === true && agentModeOffered();
  } catch { return false; }
}

/** Runs the deterministic capability and planning preflight for an Agent Mode chat (candidate audit L04). */
function agentPreflightFor(ctx: ToolLoopContext): AgentPreflight | null {
  if (ctx.modelTier === 'tiny' || ctx.modelTier === 'small') return null;
  if (!ctx.conversationId || !isAgentModeChat(ctx.conversationId)) return null;
  try {
    let hasGoal = false;
    let remote = false;
    try { hasGoal = !!getGoal(ctx.conversationId); } catch { /* goal store not ready */ }
    try { remote = isUsingRemote(ctx.forceRemote) || !!ctx.modelTarget; } catch { /* engine state not ready */ }
    return preflightAgentRequest({
      text: getLastUserQuery(ctx.messages), agentMode: true, hasGoal,
      enabledTools: ctx.enabledToolIds, platform: Platform.OS, remote,
      consentApproved: ctx.agentConsentApproved === true,
    });
  } catch { return null; }
}

/** Prepares a goal-backed managed run for a clear multi-step Agent Mode request. Returns the preflight for this turn. */
function prepareAgentRun(ctx: ToolLoopContext): AgentPreflight | null {
  const preflight = agentPreflightFor(ctx);
  if (!preflight?.shouldManage || !ctx.conversationId) return preflight;
  try {
    const result = useGoalStore.getState().run(ctx.conversationId, preflightGoalArgs(preflight));
    if (result.goal) {
      live.note(ctx.conversationId, `Managed plan ready with ${preflight.plan.length} steps. Budget: ${preflight.maxRounds} rounds and ${preflight.maxToolCalls} tool calls.`);
    }
  } catch { /* keep the ordinary Agent Mode loop if the goal store is not ready */ }
  return preflight;
}

/** Adds the managed plan guidance as a system note without changing the visible chat or the person's message. */
function withManagedPlan(messages: Message[], preflight: AgentPreflight | null): Message[] {
  const note = preflight ? managedPlanNote(preflight) : '';
  if (!note) return messages;
  const message: Message = { id: `managed-plan-${Date.now()}`, role: 'system', content: note, timestamp: Date.now() };
  const sysIndex = messages.findIndex((item) => item.role === 'system');
  if (sysIndex < 0) return [message, ...messages];
  return [...messages.slice(0, sysIndex + 1), message, ...messages.slice(sysIndex + 1)];
}
// On-device: above this many tools, run a fast routing pass to pick the relevant ones
// before generating (small models can't fit many schemas in context). Tunable.
const TOOL_SELECTION_THRESHOLD = 5;
// MCP enabled: how many MCP/ext tools the hybrid router keeps for the prompt.
// Small enough to keep prefill fast, large enough to cover a multi-step request.
const MCP_TOOL_ROUTE_TOPK = 12;
// LiteRT runs the tool loop natively (automaticToolCalling), so the JS caps above don't
// apply to it. Bound the native loop here instead: once a single response exceeds this many
// tool calls we stop executing them and tell the model to answer, which prevents the KV cache
// from overflowing the (small, ~4096) context window mid-turn → degenerate output / crash.
const MAX_LITERT_TOOL_CALLS = 3;
/**
 * A coding chat needs more than 3 calls in one answer (read, write, check, test), so it gets more. Its tool results are short
 * (the coding tool reports counts and the first failing line, not whole files), which keeps the native context in bounds.
 */
const MAX_LITERT_CODING_TOOL_CALLS = 8;
const CODING_TOOL = /^(coding_task|coding_tasks|debug_code|search_code|run_shell)$/;
export const liteRTToolCallLimit = (enabledToolIds: string[]): number =>
  (enabledToolIds.some((id) => CODING_TOOL.test(id)) ? MAX_LITERT_CODING_TOOL_CALLS : MAX_LITERT_TOOL_CALLS);
type StreamChunk = string | StreamToken;
interface ToolLoopCallbacks {
  onToolCallStart?: (name: string, args: Record<string, any>) => void;
  onToolCallComplete?: (name: string, result: ToolResult) => void;
  onFirstToken?: () => void;
}
export interface ToolLoopContext {
  conversationId: string;
  messages: Message[];
  enabledToolIds: string[];
  projectId?: string;
  callbacks?: ToolLoopCallbacks;
  isAborted: () => boolean;
  onThinkingDone: () => void;
  onStream?: (data: StreamChunk) => void;
  onStreamReset?: () => void;
  onFinalResponse: (content: string) => void;
  /** Reports the tool names sent to the model this turn (built-in + routed MCP/ext). */
  onToolsRouted?: (names: string[]) => void;
  forceRemote?: boolean;
  /** Explicit remote server and model for this turn, so parallel workers do not share one global selection. */
  modelTarget?: { serverId: string; modelId: string };
  /** True after the person pressed Start run in the separate background or cost consent prompt. */
  agentConsentApproved?: boolean;
  /** W04 local model size tier; tiny and small models get fewer tools and no full Agent Mode. */
  modelTier?: ModelTier;
}
function normalizeStreamChunk(data: StreamChunk): StreamToken {
  return typeof data === 'string' ? { content: data } : data;
}
function getLastUserQuery(messages: Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--)
    if (messages[i].role === 'user' && messages[i].content.trim()) return messages[i].content.trim();
  return '';
}
/**
 * The single defensive seam every tool execution funnels through. A tool that THROWS
 * (e.g. an MCP server that's down or disconnected) must NOT crash the turn; an empty
 * result must NOT be mistaken for success. We normalize EVERY outcome to a typed
 * ToolResult via the toolResult contract, so both the JS loop and the LiteRT native
 * handler behave identically: success/empty/error all become a typed result whose
 * model-facing string (toolResultModelContent) explicitly states failure/empty.
 */
/** A tool that has not answered by now is stopped and reported to the model as a failure, so the turn can go on. */
export const TOOL_TIMEOUT_MS = 3 * 60 * 1000;
/** Tools that legitimately run for minutes (they search and read many pages, or make media). */
// Coding tools write, review and test in one call, and a shell command can be a full build or test run.
const LONG_TOOL = /research|podcast|image|video|download|sync|backup|steps|coding|debug|shell|delegate/i;
export const toolTimeoutFor = (name: string): number => (LONG_TOOL.test(name) ? 10 * 60 * 1000 : TOOL_TIMEOUT_MS);

/** Read on first use, not at module load: the tool registry can load after this module through an import cycle. */
let builtInToolIds: Set<string> | undefined;
const isBuiltInTool = (name: string): boolean => (builtInToolIds ??= new Set(AVAILABLE_TOOLS.map((t) => t.id))).has(name);

/** One tool call in this turn, kept for the "Why this answer" receipt. */
export interface ToolReceiptEntry { name: string; status: 'ok' | 'error' | 'empty'; summary: string }
const RECEIPT_MAX = 20;
const RECEIPT_SUMMARY_CHARS = 160;
let turnReceipt: ToolReceiptEntry[] = [];
let turnOutcomes: ToolOutcomeKind[] = [];
/** Clears the receipt for a new turn. */
export const resetToolReceipt = (): void => { turnReceipt = []; turnOutcomes = []; };
/** Outcome classes of this turn's tools, kept apart from the compact receipt so old receipt shapes stay stable. */
export const toolOutcomesThisTurn = (): ToolOutcomeKind[] => turnOutcomes;
/** The tool calls of the current turn, in the order they ran. */
export const toolReceiptThisTurn = (): ToolReceiptEntry[] => turnReceipt;

function receiptSummary(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > RECEIPT_SUMMARY_CHARS ? `${one.slice(0, RECEIPT_SUMMARY_CHARS - 1)}\u2026` : one;
}

/** Short plain-language record of one tool call: status plus a short summary, never the full output. */
export function receiptForResult(name: string, result: Pick<ToolResult, 'status' | 'error' | 'content'>): ToolReceiptEntry {
  const content = String(result.content ?? '').trim();
  const status = result.status ?? (result.error ? 'error' : content ? 'ok' : 'empty');
  if (status === 'error') return { name, status, summary: receiptSummary(result.error || 'It stopped with an error.') || 'It stopped with an error.' };
  if (status === 'empty') return { name, status, summary: 'Nothing came back.' };
  return { name, status, summary: receiptSummary(content) || 'Done.' };
}

/** Adds one tool result to this turn's receipt, in order, up to the cap. */
export function recordToolReceipt(name: string, result: Pick<ToolResult, 'status' | 'error' | 'content' | 'outcome' | 'verified'>): void {
  turnOutcomes = [...turnOutcomes.slice(-49), classifyToolOutcome(name, result)];
  if (turnReceipt.length >= RECEIPT_MAX) return;
  turnReceipt = [...turnReceipt, receiptForResult(name, result)];
}

const screenLeaseUsed = new Set<string>();
const screenTaskId = (chatId: string): string => `chat:${chatId}`;

async function endScreenLease(chatId: string, cancelled: boolean): Promise<void> {
  if (!screenLeaseUsed.delete(chatId)) return;
  try {
    const screen = require('../windowsHost/screenTools') as typeof import('../windowsHost/screenTools');
    const context = { taskId: screenTaskId(chatId) };
    if (cancelled) await screen.cancelScreenLease(context);
    else await screen.releaseScreenLease(context);
  } catch { /* desktop screen bridge is absent off Windows */ }
}

async function runToolCallSafely(tc: ToolCall, enabledToolIds: string[] | undefined, chatId: string): Promise<ToolResult> {
  const exts = getToolExtensions();
  const chatProjectId = tc.context?.projectId ?? useChatStore.getState().conversations?.find(c => c.id === chatId)?.projectId;
  tc.context = { ...tc.context, conversationId: chatId, taskId: screenTaskId(chatId), ...(chatProjectId ? { projectId: chatProjectId } : {}) }; // so a tool can tell which chat and task it runs in
  const ext = exts.find(e => e.canHandle(tc.name, tc.context));
  const start = Date.now();
  if (tc.name.startsWith('screen_')) screenLeaseUsed.add(chatId);
  // Authorization at the execution boundary: a built-in tool the model asks for that is not enabled for this chat is refused,
  // even if the model invented the call (the tool list sent to the model is only a hint, not the permission).
  const compactModel = (tc.context as { modelTier?: ModelTier } | undefined)?.modelTier === 'tiny'
    || (tc.context as { modelTier?: ModelTier } | undefined)?.modelTier === 'small';
  if (enabledToolIds && !enabledToolIds.includes(tc.name) && (isBuiltInTool(tc.name) || compactModel)) {
    logger.warn(`[ToolLoop] refused "${tc.name}": not enabled for this chat`);
    return toolErrorResult(tc, new Error(`The "${tc.name}" tool is not enabled for this chat, so it was not run.`), start);
  }
  // A tool name that matches no built-in tool and no connected server tool is never run and never asks the person.
  if (!ext && !isBuiltInTool(tc.name)) {
    logger.warn(`[ToolLoop] refused "${tc.name}": unknown tool`);
    return toolErrorResult(tc, new Error(`The "${tc.name}" tool does not exist. Use only the tools offered in this chat.`), start);
  }
  // Arguments that do not match the tool's parameters are not run; the model is told what is wrong so it can call again.
  const schemaProblem = ext ? null : toolCallSchemaProblem(tc);
  if (schemaProblem) {
    logger.warn(`[ToolLoop] refused "${tc.name}": arguments do not match its schema`);
    return toolErrorResult(tc, new Error(`The "${tc.name}" tool was not run: ${schemaProblem}. Call it again with arguments that match its parameters.`), start);
  }
  // Saved hooks run before the tool: a pre_tool_call hook that exits with an error blocks the call. Hooks never throw.
  const hookPayload = { tool: tc.name, arguments: (tc.arguments ?? {}) as Record<string, unknown>, conversationId: chatId };
  const beforeHook = await runHooks('pre_tool_call', hookPayload);
  if (beforeHook.blocked) return toolErrorResult(tc, new Error(blockedToolMessage(beforeHook, tc.name)), start);
  const controller = new AbortController();
  const untrack = trackToolAbort(controller);
  try {
    tc.signal = controller.signal;
    if (tc.signal.aborted) await endScreenLease(chatId, true);
    // Pause holds the reply between tool steps; Stop aborts the signal and ends the wait (audit E06).
    await waitWhilePaused(chatId, tc.signal);
    // Saved before the tool runs: a native crash or process kill leaves the unfinished tool step on record.
    await noteGenerationToolStep({ chatId, tool: tc.name });
    const limit = toolTimeoutFor(tc.name);
    // A long coding or shell call keeps going while its live steps and files keep changing; it stops when it stops moving.
    // The chat reply is paused and waits for this tool, so a tool that needs the model itself runs its call beside the waiting reply.
    const raw = await asChatTool(() => runGatedTool(tc, chatId, (gate) => withIdleTimeout(runWindowsLiveTool(tc, chatId, { perform: () => Promise.resolve(ext ? ext.execute(tc) : executeToolCall(tc)), approvedByPerson: gate.approvedByPerson }), limit, {
      what: `The "${tc.name}" tool`, onTimeout: () => controller.abort(), progress: () => live.progressMark(chatId), maxMs: limit * 3,
    })));
    const result = normalizeToolResult(tc, raw);
    await runHooks('post_tool_call', { tool: tc.name, ok: result.status === 'ok', conversationId: chatId });
    return result;
  } catch (err) {
    logger.error(`[ToolLoop] tool "${tc.name}" threw — surfacing as a typed error result`, diagnosticChatError(chatId, err));
    await runHooks('post_tool_call', { tool: tc.name, ok: false, conversationId: chatId });
    return toolErrorResult(tc, err, start);
  } finally {
    untrack();
    if (controller.signal.aborted) await endScreenLease(chatId, true);
  }
}

/** Runs one tool call under the durable ledger and adds its outcome to this turn's receipt. */
async function executeToolCallSafely(tc: ToolCall, enabledToolIds: string[] | undefined, chatId: string): Promise<ToolResult> {
  const result = await runRecordedToolCall(tc, chatId, () => runToolCallSafely(tc, enabledToolIds, chatId));
  recordToolReceipt(tc.name, result);
  try { if (getActiveGoal(chatId)) useGoalStore.getState().countToolCall(chatId); } catch { /* goal store not available */ }
  return result;
}

/** The text the person sees for this round: the final response, or what streamed before it. */
const shownText = (response: string | undefined, streamed: string | undefined): string => response || streamed || '';

/** The reason a round must stop before its tools run, or '' when it may go on. */
interface RunBrakes {
  loopGuard: ReturnType<typeof createLoopGuard>;
  costBrake: ReturnType<typeof createCostBrake>;
  retryGuard: FailureRetryGuard;
}
function checkRound(brakes: RunBrakes, calls: import('./tools/types').ToolCall[], modelText: string): string {
  const { loopGuard, costBrake } = brakes;
  const verdict = loopGuard.check(calls.map(tc => ({ name: tc.name, arguments: tc.arguments })));
  if (!verdict.ok) return verdict.reason;
  const spend = costBrake.record(`${modelText}${JSON.stringify(calls.map(tc => tc.arguments))}`);
  return spend.ok ? '' : spend.reason;
}

/** Checks the round's brakes, then runs its tools and counts their results. Returns the stop reason, or '' when the run may go on. */
async function runRound(ctx: ToolLoopContext, round: { calls: import('./tools/types').ToolCall[]; modelText: string; messages: Message[]; brakes: RunBrakes }): Promise<string> {
  const refused = checkRound(round.brakes, round.calls, round.modelText);
  if (refused) return refused;
  const before = round.messages.length;
  await executeToolCalls(ctx, { calls: round.calls, loopMessages: round.messages, brakes: round.brakes });
  // Tool results are what the next model call reads, so they count against the run too.
  const spend = round.brakes.costBrake.record(round.messages.slice(before).map(m => String(m.content ?? '')).join('\n'));
  return spend.ok ? '' : spend.reason;
}

/** Ends a tool loop with a plain reason in the chat. The loop is not interrupted, so the chat stays usable. */
function stopRun(ctx: ToolLoopContext, reason: string): { interrupted: false } {
  const chatStore = useChatStore.getState();
  live.note(ctx.conversationId, `Stopped: ${reason.split('\n')[0].slice(0, 200)}`);
  chatStore.addMessage(ctx.conversationId, { role: 'assistant', content: reason });
  chatStore.setIsThinking(false);
  return { interrupted: false };
}

async function executeToolCalls(ctx: ToolLoopContext, round: { calls: import('./tools/types').ToolCall[]; loopMessages: Message[]; brakes: RunBrakes }): Promise<void> {
  const { calls: toolCalls, loopMessages, brakes } = round;
  const chatStore = useChatStore.getState();
  const userMessage = getLastUserQuery(loopMessages);
  for (const tc of toolCalls) {
    tc.context = { ...tc.context, ...(ctx.projectId ? { projectId: ctx.projectId } : {}), conversationId: ctx.conversationId, taskId: screenTaskId(ctx.conversationId), userMessage, modelTier: ctx.modelTier } as typeof tc.context;
  }
  // Several tool calls in one reply get one approval prompt, and a call the person's own message asked for runs without one.
  const batchController = new AbortController();
  const untrackBatch = trackToolAbort(batchController);
  try { await preApproveToolCalls(toolCalls, ctx.conversationId, batchController.signal); } finally { untrackBatch(); }
  for (const tc of toolCalls) {
    if (ctx.isAborted()) break;
    // Small models often call web_search with empty args — use user's message as fallback
    if (tc.name === 'web_search' && (!tc.arguments.query || typeof tc.arguments.query !== 'string' || !tc.arguments.query.trim())) {
      const fallbackQuery = getLastUserQuery(loopMessages);
      if (fallbackQuery) {
        tc.arguments = { ...tc.arguments, query: fallbackQuery };
      }
    }
    ctx.callbacks?.onToolCallStart?.(tc.name, tc.arguments);
    const stepId = live.startStep(ctx.conversationId, describeToolCall(tc.name, tc.arguments));
    // Cap retries of the same failing call (audit AG-012): a third identical attempt is refused before the tool runs.
    const retryStop = brakes.retryGuard.check(tc);
    let result: ToolResult;
    if (retryStop) {
      result = toolErrorResult(tc, new Error(retryStop), Date.now());
      result.outcome = 'failed';
      recordToolReceipt(tc.name, result);
    } else {
      result = await executeToolCallSafely(tc, ctx.enabledToolIds, ctx.conversationId);
      brakes.retryGuard.record(tc, classifyToolOutcome(tc.name, result));
    }
    live.endStep(ctx.conversationId, stepId, describeToolResult(tc.name, tc.arguments, result));
    ctx.callbacks?.onToolCallComplete?.(tc.name, result);
    const toolResultMsg: Message = {
      id: `tool-result-${Date.now()}-${tc.id || tc.name}`, role: 'tool',
      content: toolResultModelContent(result), timestamp: Date.now(),
      toolCallId: tc.id, toolName: tc.name, generationTimeMs: result.durationMs,
      // A tool picture (the screen screenshot) goes to the model for this turn only.
      ...(result.attachments?.length ? { attachments: result.attachments } : {}),
    };
    loopMessages.push(toolResultMsg);
    // Saved history keeps the text only, so old screenshots are not sent again on later turns.
    chatStore.addMessage(ctx.conversationId, { ...toolResultMsg, attachments: undefined });
  }
}
const MAX_LLM_RETRIES = 4;
const RETRY_BACKOFF_MS = 1000;
const CONTEXT_RELEASE_PAUSE_MS = 500;
function isNonRetryableError(msg: string): boolean {
  return msg.includes('No model loaded') || msg.includes('aborted') || msg.includes('Remote provider')
    // Vulkan has no tool calling; retrying cannot change that.
    || msg.includes('Tools are not available on the Vulkan')
    // A native decode/evaluation failure (llama_decode: failed to decode, ret=-1 →
    // "Failed to evaluate chunks", or an invalid-token abort) is FATAL and DETERMINISTIC: the
    // context/inputs that failed the decode will fail identically on every retry. Retrying it only
    // burns ~26s per attempt × 4 attempts of silent spinner (B13: "the vision thing failed and I
    // didn't get an error") before finally surfacing. Break immediately so the error reaches the
    // user and the loading state clears at once.
    || /failed to decode|evaluate chunks|invalid token/i.test(msg);
}
/** Call remote LLM provider with tools. Key rotation and backup servers run inside the fallback runner: a grammar
 *  rejection retries once without tools on the same server; a bad key or down server moves to the next key or server;
 *  and a stream that already showed words is never retried. */
async function callRemoteLLMWithTools(
  messages: Message[], tools: any[],
  opts?: { onStream?: (data: StreamToken) => void; disableThinking?: boolean; conversationId?: string; modelTarget?: { serverId: string; modelId: string } },
): Promise<{ fullResponse: string; toolCalls: ToolCall[] }> {
  const activeServerId = opts?.modelTarget?.serverId ?? useRemoteServerStore.getState().activeServerId;
  if (!activeServerId) throw new Error('No remote provider active');
  const provider = providerRegistry.getProvider(activeServerId);
  if (!provider) throw new Error('Remote provider not found');
  const settings = useAppStore.getState().settings;
  let outputSeen = false;
  const onStream = opts?.onStream ? (data: StreamToken) => { outputSeen = true; opts.onStream?.(data); } : undefined;
  return generateRemoteWithToolsFallback({
    provider, messages, tools,
    thinkingRequested: !opts?.disableThinking && settings.thinkingEnabled,
    onStream,
    conversationId: opts?.conversationId,
    hasOutput: () => outputSeen,
    ...(opts?.modelTarget ? { target: opts.modelTarget } : {}),
  });
}

async function callLocalWithRetry(
  messages: Message[],
  tools: any[],
  onStream?: (data: StreamToken) => void,
): Promise<{ fullResponse: string; toolCalls: ToolCall[]; interrupted?: boolean }> {
  let lastError: any;
  for (let attempt = 0; attempt < MAX_LLM_RETRIES; attempt++) {
    try {
      return await llmService.generateResponseWithTools(messages, { tools, onStream });
    } catch (e: any) {
      lastError = e;
      const msg = e?.message || String(e) || '';
      if (isNonRetryableError(msg) || attempt >= MAX_LLM_RETRIES - 1) break;
      await llmService.stopGeneration().catch(logIgnored('llmService.stopGeneration()'));
      await new Promise<void>(resolve => setTimeout(resolve, (attempt + 1) * RETRY_BACKOFF_MS));
    }
  }
  throw new Error(lastError?.message || String(lastError) || 'Unknown LLM error after tool execution');
}

/** Is the active text engine LiteRT? Delegates to the engines.ts owner (getActiveEngineService) so
 *  "which engine is active" is defined ONCE — never re-derived from the store here. Loaded-readiness is a
 *  separate concern the caller (checkProviderReadiness) already gates before the loop runs. */
function isLiteRTActive(): boolean {
  return getActiveEngineService() === liteRTService;
}

/** True when generation is served by a remote provider (no on-device native context). Delegates to the
 *  engines.ts owner (isRemoteTextModelActive) — the single source for the activeServer+hasProvider+!localLoaded
 *  rule — plus the explicit caller override. */
function isUsingRemote(forceRemote?: boolean): boolean {
  return forceRemote || isRemoteTextModelActive();
}

/** On first iteration: last user message. On tool-result iterations: formatted tool results. */
function buildLiteRTSendText(messages: Message[]): string {
  const toolResults: Message[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'tool') toolResults.unshift(messages[i]);
    else break;
  }
  if (toolResults.length > 0) {
    const parts = toolResults.map(m => `${m.toolName || 'tool'}: ${m.content}`);
    return `Tool results:\n${parts.join('\n\n')}\n\nPlease continue based on these results.`;
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') {
      const c = messages[i].content;
      return typeof c === 'string' ? c : '';
    }
  }
  return '';
}

export function buildLiteRTHistory(messages: Message[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) { if (messages[i].role === 'user') { lastUserIdx = i; break; } }
  if (lastUserIdx <= 0) return [];
  return messages.slice(0, lastUserIdx)
    .filter(m => (m.role === 'user' || m.role === 'assistant') && m.content)
    .map(m => ({ role: m.role as 'user' | 'assistant', content: typeof m.content === 'string' ? m.content : '' }))
    .filter(h => h.content.trim() !== '');
}

/** Records the tool results a LiteRT native turn produced, so an empty final answer can
 *  still surface the fetched data instead of discarding it (Q5). */
interface LiteRTToolOutcome { results: string[] }

function buildLiteRTToolCallHandler(ctx: ToolLoopContext, conversationId: string, outcome?: LiteRTToolOutcome) {
  // Per-turn counter: this closure is rebuilt once per generation, so it resets each new
  // message and the native loop reuses it for every tool call within the turn.
  let toolCallCount = 0;
  const limit = liteRTToolCallLimit(ctx.enabledToolIds);
  return async (name: string, args: Record<string, unknown>): Promise<string> => {
    if (ctx.isAborted()) return 'Aborted';
    toolCallCount++;
    if (toolCallCount > limit) {
      live.note(conversationId, `Stopped calling tools after ${limit} in one answer, so the model answers with what it has.`);
      return `Tool call limit reached (${limit} per response). Do not call any more tools. Answer now using the information you already have.`;
    }
    const userMessage = getLastUserQuery(ctx.messages);
    // Small models often call web_search with empty args — use the person's message as the query, as the JS loop does.
    const callArgs = name === 'web_search' && (!args.query || typeof args.query !== 'string' || !args.query.trim()) && userMessage.trim()
      ? { ...args, query: userMessage } : args;
    ctx.callbacks?.onToolCallStart?.(name, callArgs as Record<string, any>);
    const stepId = live.startStep(conversationId, describeToolCall(name, callArgs));
    const toolCall: ToolCall = {
      id: `native-tc-${Date.now()}`, name, arguments: callArgs as Record<string, any>,
      context: { ...(ctx.projectId ? { projectId: ctx.projectId } : {}), conversationId, userMessage },
    };
    // Route EVERY outcome through the same contract as the JS loop: a throw becomes a
    // typed error result (it never crashes the native turn), and the string handed to
    // the model (toolResultModelContent) is never empty — a failure/empty is stated
    // explicitly rather than sent as "" or a bare "Error: ...", so the model can't
    // mistake it for a successful answer.
    const result = await executeToolCallSafely(toolCall, ctx.enabledToolIds, ctx.conversationId);
    live.endStep(conversationId, stepId, describeToolResult(name, callArgs, result));
    ctx.callbacks?.onToolCallComplete?.(name, result);
    const resultContent = toolResultModelContent(result);
    const toolCallMsg: Message = { id: `tc-${Date.now()}-${name}`, role: 'assistant', content: '',
      toolCalls: [{ id: toolCall.id, name, arguments: JSON.stringify(toolCall.arguments) }], timestamp: Date.now() };
    const toolResultMsg: Message = { id: `tr-${Date.now()}-${name}`, role: 'tool', content: resultContent,
      toolCallId: toolCall.id, toolName: name, timestamp: Date.now() };
    useChatStore.getState().addMessage(conversationId, toolCallMsg);
    useChatStore.getState().addMessage(conversationId, toolResultMsg);
    if (result.status === 'ok') outcome?.results.push(resultContent);
    return resultContent;
  };
}

async function callLiteRTForLoop(
  conversationId: string,
  messages: Message[],
  opts: { tools: any[]; onStream?: (data: StreamToken) => void; ctx?: ToolLoopContext },
): Promise<{ fullResponse: string; toolCalls: ToolCall[] }> {
  const { tools, onStream, ctx } = opts;
  const safeMessages = finalizeModelRequest(messages, { provider: 'litert', tools: tools.length }).messages;
  const systemMsg = safeMessages.find(m => m.role === 'system');
  const systemPrompt = typeof systemMsg?.content === 'string' ? systemMsg.content : '';
  const text = buildLiteRTSendText(safeMessages);
  const history = buildLiteRTHistory(safeMessages);
  const lastUser = [...safeMessages].reverse().find(m => m.role === 'user');
  // Route media through the SAME seam the non-tool path uses (generationServiceHelpers),
  // not an inline re-derivation. modelInputAudioUris is transcript-only ([]), so a voice
  // note's stale audio path never reaches native (Q17: the tool-loop's own filter sent
  // the .wav → "File does not exist" crash). One media rule, both paths.
  const imageUris = modelInputImageUris(lastUser?.attachments);
  const audioUris = modelInputAudioUris(lastUser?.attachments);
  const liteRTSettings = useAppStore.getState().settings;
  const samplerConfig = {
    temperature: liteRTSettings.liteRTTemperature,
    topK: 40,
    topP: liteRTSettings.liteRTTopP,
  };
  // An audio- or image-only turn carries no text — generate from the media alone.
  if (!text && !imageUris?.length && !audioUris?.length) {
    return { fullResponse: '', toolCalls: [] };
  }
  await liteRTService.prepareConversation(conversationId, systemPrompt, { samplerConfig, tools, history });
  const outcome: LiteRTToolOutcome = { results: [] };
  const onToolCall = ctx ? buildLiteRTToolCallHandler(ctx, conversationId, outcome) : undefined;
  const handlers = {
    onToken: (token: string) => onStream?.({ content: token }),
    onReasoning: (token: string) => onStream?.({ reasoningContent: token }),
  };
  try {
    const fullResponse = await liteRTService.generateRaw(text, { imageUris, audioUris }, { ...handlers, onToolCall });
    // Native SDK handles all tool→model cycles internally; toolCalls always empty here.
    // If the model ran a tool but then produced NO final answer, surface the fetched
    // data instead of discarding it (the user would otherwise see a blank / "(No
    // response)" turn — Q5). The tool result is the honest answer the model failed to
    // phrase; better a visible result than a dead end.
    if (!fullResponse.trim() && outcome.results.length > 0) {
      return { fullResponse: outcome.results.join('\n\n'), toolCalls: [] };
    }
    return { fullResponse, toolCalls: [] };
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    // The litertlm native FC parser hard-fails (Status Code 3) when a small model emits
    // a malformed tool call. Rather than surface a raw "Generation Error", retry once
    // WITHOUT tools so the user still gets a text answer instead of a crashed turn.
    if (!/parse (tool|FC) calls|Status Code: 3/i.test(msg)) throw e;
    logger.warn('[ToolLoop] LiteRT tool-call parse failed; retrying without tools', diagnosticChatError(conversationId, new Error(msg)));
    await liteRTService.prepareConversation(conversationId, systemPrompt, { samplerConfig, tools: [], history });
    const fullResponse = await liteRTService.generateRaw(text, { imageUris, audioUris }, handlers);
    return { fullResponse, toolCalls: [] };
  }
}

const TOOL_BEHAVIOR_GUIDANCE = '\n\nMake good use of the tools available to you. If you are uncertain or lack current information, use the appropriate tool rather than guessing. Never refuse or say you cannot help when a tool is available. For multiple distinct items, make a separate tool call for each. Call tools silently - do not announce them first. To find or look up content, prefer a general search tool (e.g. a tool whose name contains "search" or "fetch") before specialized query tools. If a tool returns an error, try a different tool that could accomplish the task before giving up.';

/** Tools that need precise time-of-day to resolve relative phrases like "in half an hour". */
const TIME_SENSITIVE_TOOL_IDS = ['create_calendar_event', 'read_calendar_events'];

function augmentSystemPromptForTools(
  messages: Message[],
  enabledToolIds: string[] = [],
  options: { nativeToolCalling?: boolean; chatId?: string; projectId?: string } = {},
): Message[] {
  const { nativeToolCalling = false, chatId, projectId } = options;
  const sysIdx = messages.findIndex(m => m.role === 'system');
  if (sysIdx === -1) {
    logger.log(`[ToolLoop] augmentSystemPrompt: NO system message - date NOT injected (enabledToolIds=[${enabledToolIds.join(',')}])`);
    return messages;
  }
  const sys = messages[sysIdx];
  const existing = typeof sys.content === 'string' ? sys.content : '';
  // Extension text hints (e.g. MCP's "call tools using <mcp_tool_call>{…}") only make
  // sense when the model has NO native tool calling. With native tool calling the model
  // is already given the tools structurally; adding the text hint makes it emit a hybrid
  // format that neither llama.cpp nor our parsers recognise — breaking BOTH MCP and
  // built-in tool calls. So skip the hint whenever native tool calling is available.
  const blockMcp = isSessionOnlyChat(chatId);
  const extHints = nativeToolCalling
    ? ''
    : getToolExtensions().filter(e => !(blockMcp && e.id === 'mcp')).map(e => e.getSystemPromptHint({ conversationId: chatId, projectId })).filter(Boolean).join('');
  // Snapshot the current time ONCE so the system-prompt date and the exact-time note
  // can never disagree across a midnight/second rollover (both read the same snapshot).
  const parts = nowParts();
  // System prompt gets only the STABLE date (changes once a day) + tool guidance, so the
  // system+tools prefix stays cacheable turn-to-turn.
  const updatedSys = { ...sys, content: existing + TOOL_BEHAVIOR_GUIDANCE + buildDateContext(parts) + extHints };
  const out = [...messages.slice(0, sysIdx), updatedSys, ...messages.slice(sysIdx + 1)];

  // For time-sensitive (calendar) tools, append the EXACT time to the latest user
  // message instead of the system prefix — keeps the big prefix cacheable while still
  // giving the model sub-day precision.
  const precise = enabledToolIds.some(id => TIME_SENSITIVE_TOOL_IDS.includes(id));
  let exactTimeAppended = false;
  if (precise) {
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].role === 'user' && typeof out[i].content === 'string') {
        out[i] = { ...out[i], content: (out[i].content as string) + buildExactTimeNote(parts) };
        exactTimeAppended = true;
        break;
      }
    }
  }
  logger.log(
    `[ToolLoop] augmentSystemPrompt: enabledToolIds=[${enabledToolIds.join(',')}] ` +
      `timeSensitive(precise)=${precise} nativeToolCalling=${nativeToolCalling} ` +
      `dateInSystem=true exactTimeOnLatestUser=${exactTimeAppended}`,
  );
  return out;
}

interface CallLLMOptions { onStream?: (data: StreamToken) => void; forceRemote?: boolean; disableThinking?: boolean; conversationId?: string; ctx?: ToolLoopContext; }

/** Call LLM with retry+backoff for transient native context errors. */
async function callLLMWithRetry(
  messages: Message[],
  tools: any[],
  { onStream, forceRemote, disableThinking, conversationId, ctx }: CallLLMOptions = {},
): Promise<{ fullResponse: string; toolCalls: ToolCall[]; interrupted?: boolean }> {
  // A paused reply waits here before the next model call, so Pause really holds the turn (audit E06).
  await waitWhilePaused(ctx?.conversationId ?? conversationId);
  // Append tool-use behavioral guidance to the system prompt when tools are present.
  // Only covers the "when and how" — schemas are injected separately by each engine.
  // Also append extension system-prompt hints so the model knows about extension tools.
  // We shallow-copy messages to avoid mutating the caller's array.
  const exts = getToolExtensions();
  const extCount = exts.reduce((n, e) => n + e.enabledToolCount(), 0);
  const useRemote = isUsingRemote(forceRemote) || !!ctx?.modelTarget;
  // LiteRT (OpenApiTool), remote providers, and llama with a Jinja tool template all do
  // native tool calling — the text hint must be suppressed for them (see augmentSystemPromptForTools).
  const nativeToolCalling = (isLiteRTActive() && !!conversationId) || useRemote || llmService.supportsToolCalling();
  logger.log(
    `[ToolLoop] preLLM: tools=${tools.length} extCount=${extCount} ` +
      `enabledToolIds=[${(ctx?.enabledToolIds ?? []).join(',')}] ` +
      `willAugment=${tools.length > 0 || extCount > 0} liteRT=${isLiteRTActive()} useRemote=${useRemote} nativeToolCalling=${nativeToolCalling}`,
  );
  const singleSystemMessages = ensureSingleSystemMessage(messages).messages;
  const augmentedMessages = (tools.length > 0 || extCount > 0)
    ? augmentSystemPromptForTools(singleSystemMessages, ctx?.enabledToolIds, { nativeToolCalling, chatId: ctx?.conversationId ?? conversationId, projectId: ctx?.projectId })
    : singleSystemMessages;

  if (isLiteRTActive() && conversationId) {
    return callLiteRTForLoop(conversationId, augmentedMessages, { tools, onStream, ctx });
  }
  if (useRemote) {
    try { return await callRemoteLLMWithTools(augmentedMessages, tools, { onStream, disableThinking, conversationId: ctx?.conversationId ?? conversationId, modelTarget: ctx?.modelTarget }); }
    catch (e: any) { throw new Error(e?.message || String(e) || 'Remote LLM error'); }
  }
  return callLocalWithRetry(augmentedMessages, tools, onStream);
}

/** Detect if text contains any tool call pattern (various model formats). */
function containsToolCallMarkup(text: string): boolean {
  return text.includes('<tool_call>') ||
    text.includes('<invoke') ||
    /\w+:tool_call/.test(text) ||
    text.includes('<function_call>');
}

/** If no structured tool calls, try parsing tool-call markup (<tool_call>, <invoke>, namespaced
 *  wrappers, <function_call>) or Gemma's native format from text. Also collects tool calls from
 *  any registered extensions and strips their syntax from display text. */
function resolveToolCalls(fullResponse: string, toolCalls: ToolCall[]) {
  let effectiveToolCalls: ToolCall[] = toolCalls.length > 0 ? [...toolCalls] : [];
  let displayResponse = fullResponse;

  if (effectiveToolCalls.length === 0) {
    if (fullResponse.includes('<|tool_call>') || fullResponse.includes('<tool_call:')) {
      const parsed = parseGemmaNativeToolCalls(fullResponse);
      if (parsed.toolCalls.length > 0) {
        // FALLBACK FIRED: native tool_calls were empty but raw Gemma markup was present, so we
        // hand-parsed. With reasoning_format:'auto' this should stop happening once llama.cpp parses
        // Gemma natively — if this never logs on-device, the hand-parser is safe to delete (Step 5).
        logger.log(`[ToolLoop][GEMMA-FALLBACK] hand-parsed ${parsed.toolCalls.length} tool call(s) from raw markup — native tool_calls were empty`);
        effectiveToolCalls = parsed.toolCalls;
        displayResponse = parsed.cleanText;
      }
    } else if (containsToolCallMarkup(fullResponse)) {
      const parsed = parseToolCallsFromText(fullResponse);
      if (parsed.toolCalls.length > 0) {
        effectiveToolCalls = parsed.toolCalls;
        displayResponse = parsed.cleanText;
      }
    }
  }

  // Parse extension tool calls and strip their syntax from the visible text
  for (const ext of getToolExtensions()) {
    const extCalls = ext.parseToolCalls(displayResponse);
    if (extCalls.length > 0) {
      effectiveToolCalls.push(...extCalls);
    }
    displayResponse = ext.stripFromVisibleText(displayResponse);
  }

  return { effectiveToolCalls, displayResponse };
}

interface ToolLoopState {
  firstTokenFired: boolean; thinkingDoneFired: boolean;
  streamedContent: string; reasoningContent: string;
}

function buildStreamHandler(ctx: ToolLoopContext, state: ToolLoopState): ((data: StreamChunk) => void) | undefined {
  if (!ctx.onStream) return undefined;
  let lastReport = 0;
  return (data: StreamChunk) => {
    if (ctx.isAborted()) return;
    const chunk = normalizeStreamChunk(data);
    // Only fire onThinkingDone when the first *content* token arrives — reasoning
    // tokens mean the model is still thinking, so keep isThinking=true until then.
    if (chunk.content && !state.firstTokenFired) {
      state.firstTokenFired = true;
      state.thinkingDoneFired = true;
      ctx.onThinkingDone();
      ctx.callbacks?.onFirstToken?.();
      live.setPhase(ctx.conversationId, 'Writing');
      lastReport = 0;
    }
    if (chunk.content) state.streamedContent += chunk.content;
    if (chunk.reasoningContent) state.reasoningContent += chunk.reasoningContent;
    if (chunk.content || chunk.reasoningContent) {
      const now = Date.now();
      if (!lastReport || now - lastReport >= 400) {
        lastReport = now;
        live.setPhaseDetail(ctx.conversationId, formatStreamActivity(state.streamedContent.length, state.reasoningContent.length));
      }
    }
    ctx.onStream!(data);
  };
}

let taskOutcomeSequence = 0;

/** Records one real task outcome for AG-023; only turns with tool results count, verified results only as success. */
function recordTurnTaskOutcome(ctx: ToolLoopContext, outcomes: string[]): void {
  try {
    if (!outcomes.length) return;
    const modelId = useAppStore.getState()?.activeModelId;
    recordModelTaskOutcome({
      taskId: `chat:${ctx.conversationId ?? 'local'}:${Date.now().toString(36)}:${taskOutcomeSequence += 1}`,
      ok: outcomes.every((outcome) => outcome === 'verified'),
      ...(modelId ? { modelId } : {}),
    });
  } catch { /* measuring never brakes a reply */ }
}

function emitFinalResponse(ctx: ToolLoopContext, state: ToolLoopState, reply: { text: string; messages: Message[] }): void {
  const displayResponse = reply.text;
  // The model may claim it saved a file it never wrote; say so in the reply itself.
  const finalOutcomes = toolOutcomesThisTurn();
  recordTurnTaskOutcome(ctx, finalOutcomes);
  const outcomeNote = completionClaimNote(displayResponse, finalOutcomes.map((outcome) => ({ outcome })));
  const note = fileClaimNote(displayResponse, reply.messages) + outcomeNote;
  if (!state.streamedContent) {
    if (!state.thinkingDoneFired) {
      ctx.onThinkingDone();
      ctx.callbacks?.onFirstToken?.();
    }
    ctx.onFinalResponse((displayResponse || '_(No response)_') + note);
  } else if (note) {
    useChatStore.getState().appendToStreamingMessage(note);
  }
}

/** Force a final text-only generation (no tools) when iteration/call caps are hit. */
async function forceFinalTextResponse(ctx: ToolLoopContext, state: ToolLoopState, loopMessages: Message[]): Promise<void> {
  state.streamedContent = '';
  state.reasoningContent = '';
  state.firstTokenFired = false;
  const forcedOnStream = buildStreamHandler(ctx, state);
  const { fullResponse: forcedResponse } = await callLLMWithRetry(loopMessages, [], { onStream: forcedOnStream, forceRemote: ctx.forceRemote, disableThinking: true, conversationId: ctx.conversationId, ctx });
  emitFinalResponse(ctx, state, { text: forcedResponse, messages: loopMessages });
}

/**
 * On-device two-pass tool routing. Built-in tools (few, tiny) are ALWAYS kept; the
 * routing pass only decides which of the many MCP/ext tools to include, so a small
 * model isn't handed every schema. The small model rarely emits the literal "none",
 * so the rule is simply: router names MCP tools → include those; names nothing
 * usable → keep built-in only (do NOT dump all MCP tools). A thrown error (genuine
 * failure) still falls back to everything so a real request is never stranded.
 *
 * LiteRT (Android) routes via its native session; llama routes ONLY on iOS (Metal
 * makes the extra prefill cheap — on Android llama it caused high TTFT). Remote
 * models keep the full set. Routing never enters chat/context.
 */
async function selectEffectiveSchemas(ctx: ToolLoopContext, builtInSchemas: any[], extSchemas: any[]): Promise<any[]> {
  // Compact local models never receive external/MCP catalogs; built-ins already respect the small tool budget.
  if (ctx.modelTier === 'tiny' || ctx.modelTier === 'small') return builtInSchemas;
  const all = [...builtInSchemas, ...extSchemas];
  const litertActive = isLiteRTActive();
  const llamaIosNative = !litertActive && Platform.OS === 'ios' && llmService.supportsToolCalling();
  const usingRemote = isUsingRemote();

  // MCP enabled on-device: route the many MCP/ext tools down with the embedding model
  // BEFORE generating, so the big model only prefills the relevant handful instead of
  // every schema (the time-to-first-token killer). Works on Android llama too, since
  // it runs on the tiny MiniLM context, not the main model. Built-in tools always stay.
  if (!usingRemote && isMcpEnabled() && extSchemas.length > 0 && all.length > TOOL_SELECTION_THRESHOLD) {
    try {
      const selected = await selectToolsByEmbedding(getLastUserQuery(ctx.messages), extSchemas, MCP_TOOL_ROUTE_TOPK);
      const filteredExt = extSchemas.filter(s => selected.includes(s.function.name));
      return [...builtInSchemas, ...filteredExt];
    } catch {
      logger.warn('[ToolLoop] embedding tool routing failed; using all tools');
      return all;
    }
  }

  const shouldRoute = !usingRemote && (litertActive || llamaIosNative) && extSchemas.length > 0 && all.length > TOOL_SELECTION_THRESHOLD;
  if (!shouldRoute) return all;

  // LiteRT routes on a throwaway native session (default); llama via a capped completion.
  const generate = litertActive ? undefined : (s: string, u: string) => llmService.generateToolSelection(s, u);
  try {
    // Route over the MCP/ext tools only — built-in tools are always kept.
    const selected = await selectRelevantTools(getLastUserQuery(ctx.messages), extSchemas, generate);
    if (!selected || selected.length === 0) {
      // No MCP tool named (router said "none" OR just didn't name one) → built-in only.
      return builtInSchemas;
    }
    const filteredExt = extSchemas.filter(s => selected.includes(s.function.name));
    return [...builtInSchemas, ...filteredExt];
  } catch {
    logger.warn('[ToolLoop] tool selection failed; using all tools');
    return all;
  }
}

/** Stops an unfinished goal when the loop hits its round or tool-call cap, so the chat does not claim it is still running. */
function stopUnfinishedGoal(chatId: string): void {
  if (!getActiveGoal(chatId)) return;
  stopGoalAtLimit(chatId, 'Stopped at the limit of automatic rounds before the goal was reached. Nothing else could be tried.');
  live.note(chatId, 'Goal stopped: the round limit was reached before the goal was done.');
}

/**
 * Goal mode: when the model gives a plain answer while a goal is active, add a nudge and run another round. Returns true when
 * the loop must continue. The model ends the goal with the goal tool (complete with proof, or blocked with a real reason).
 */
interface GoalTurn {
  ctx: ToolLoopContext;
  loopMessages: Message[];
  state: ToolLoopState;
  iteration: number;
  chatStore: ReturnType<typeof useChatStore.getState>;
  answer: string;
}

/** When a goal closed, record an independent proof check and copy the result and evidence into its ledger job. */
async function settleFinishedGoal(chatId: string): Promise<void> {
  const finished = getGoal(chatId);
  if (!finished) return;
  if (finished.status === 'done' && !finished.verification) {
    const proof = (finished.note ?? '').trim();
    const ok = proof.length >= 8;
    const checked = useGoalStore.getState().verify(chatId, { verifiedBy: 'goal proof check', ok, note: ok ? 'Goal closed with recorded proof.' : 'Goal closed without enough proof.' });
    await updateGoalExecution(chatId, checked ?? finished);
    return;
  }
  await updateGoalExecution(chatId, finished);
}

/** One automatic goal round: checks the budget, saves a checkpoint, counts the round and injects the nudge. */
async function continueGoalRound(input: GoalTurn & { chatId: string }): Promise<boolean> {
  const { ctx, chatId, loopMessages, state, iteration, chatStore, answer } = input;
  const goal = getActiveGoal(chatId);
  if (!goal) return false;
  const wait = goalBackoffRemaining(goal);
  if (wait > 0) {
    live.note(chatId, `Goal is waiting ${Math.ceil(wait / 1000)} seconds before the next round. Continue the goal when ready.`);
    return false;
  }
  const limit = goalBudgetReason(goal);
  if (limit) {
    stopGoalAtLimit(chatId, limit);
    live.note(chatId, `Goal stopped: ${limit}`);
    const stopped = getGoal(chatId);
    if (stopped) await updateGoalExecution(chatId, stopped);
    return false;
  }
  useGoalStore.getState().countRound(chatId);
  const counted = getActiveGoal(chatId);
  if (!counted) { await settleFinishedGoal(chatId); return false; }
  await checkpointGoalRound(chatId, counted, answer);
  if (state.streamedContent) { ctx.onStreamReset?.(); chatStore.setStreamingMessage(''); }
  loopMessages.push({ id: `goal-answer-${Date.now()}-${iteration}`, role: 'assistant', content: answer, timestamp: Date.now() });
  loopMessages.push({ id: `goal-nudge-${Date.now()}-${iteration}`, role: 'user', content: goalContinueMessage(counted), timestamp: Date.now() });
  state.streamedContent = '';
  state.reasoningContent = '';
  state.firstTokenFired = false;
  live.note(chatId, `Goal not done yet. Continuing (round ${counted.rounds} of ${counted.budget?.maxRounds ?? MAX_GOAL_ROUNDS}).`);
  await updateGoalExecution(chatId, counted);
  return true;
}

async function keepGoingForGoal(input: GoalTurn): Promise<boolean> {
  const { ctx } = input;
  const chatId = ctx.conversationId;
  const goal = getActiveGoal(chatId);
  if (!goal) { await settleFinishedGoal(chatId); return false; }
  if (ctx.isAborted()) return false;
  // A goal set during this turn gets its own ledger job; a later round reuses that job and keeps its receipts.
  const goalJob = await ensureGoalExecution(chatId, goal, currentBackgroundNote());
  if (goalJob) {
    const current = activeJobIdFor(chatId);
    if (current && current !== goalJob) { await retireChatJob(current, 'Turn continued as goal job.'); activateChatJob(chatId, goalJob); }
    await updateGoalExecution(chatId, goal, goalJob);
  }
  return continueGoalRound({ ...input, chatId });
}

/** Opens the turn's ledger job (a goal job when a goal is active, otherwise a chat job). Never blocks the turn. */
async function beginConversationExecution(ctx: ToolLoopContext): Promise<string | undefined> {
  if (!ctx.conversationId) return undefined;
  try {
    const background = currentBackgroundNote();
    const goal = getActiveGoal(ctx.conversationId);
    if (goal) return await ensureGoalExecution(ctx.conversationId, goal, background);
    const raw = getLastUserQuery(ctx.messages);
    return await beginChatExecution({
      chatId: ctx.conversationId, kind: 'chat', title: raw ? `Chat: ${raw.slice(0, 60)}` : 'Chat turn', background,
      ...(ctx.projectId ? { projectId: ctx.projectId } : {}),
    });
  } catch { return undefined; }
}

/** Closes the turn's ledger job with truthful status and keeps a paused goal's job paused with its checkpoint. */
async function finishConversationExecution(input: { ctx: ToolLoopContext; fallbackJobId?: string; outcome: ToolLoopOutcome; failed?: boolean }): Promise<void> {
  const { ctx, fallbackJobId, outcome, failed } = input;
  try {
    const chatId = ctx.conversationId;
    const jobId = activeJobIdFor(chatId) ?? fallbackJobId;
    if (!jobId) return;
    const goal = getGoal(chatId);
    if (jobId.startsWith('goal:') && goal) {
      await updateGoalExecution(chatId, goal, jobId);
      if (goal.status === 'active') {
        await executionLedger.updateJob(jobId, {
          status: 'paused', activity: undefined,
          note: outcome.interrupted || ctx.isAborted() ? 'Stopped before the goal finished. Resume to carry on.' : failed ? 'The turn failed before the goal finished. Resume to try again.' : 'Waiting for the next round.',
        });
      }
      return;
    }
    const status = failed ? 'failed' : outcome.blockedReason ? 'blocked' : outcome.interrupted || ctx.isAborted() || outcome.budgetLimited ? 'paused' : 'done';
    const note = outcome.blockedReason
      ?? (outcome.budgetLimited ? 'Stopped at the tool budget. Saved work is kept. Resume the task or ask to continue.'
        : status === 'paused' ? 'Stopped before this turn finished; saved work is kept.' : status === 'failed' ? 'The turn ended with an error.' : undefined);
    await finishChatExecution(chatId, jobId, { status, ...(note ? { note } : {}) });
  } catch { /* ledger failures must not break the turn */ }
}

/** The round and tool-call limits for an ordinary turn. An active goal adds its rounds in the loop. */
function loopLimits(ctx: ToolLoopContext): { maxIterations: number; maxToolCalls: number } {
  if (ctx.modelTier === 'tiny') return { maxIterations: 2, maxToolCalls: 2 };
  if (ctx.modelTier === 'small') return { maxIterations: budgetForTier('small').maxCalls, maxToolCalls: budgetForTier('small').maxCalls };
  const budget = toolBudgetFor(ctx.enabledToolIds, isUsingRemote(ctx.forceRemote) || !!ctx.modelTarget, isAgentModeChat(ctx.conversationId));
  return { maxIterations: budget.iterations, maxToolCalls: budget.calls };
}

/** Adds the goal rounds once when a goal is active, so a turn with no goal keeps its ordinary budget. */
function admitGoalRoom(ctx: ToolLoopContext, limits: { maxIterations: number; maxToolCalls: number }, added: boolean): { maxIterations: number; maxToolCalls: number; added: boolean } {
  const goal = ctx.conversationId ? getActiveGoal(ctx.conversationId) : null;
  if (added || !ctx.enabledToolIds.includes('goal') || !goal) return { ...limits, added };
  // The user-controlled goal budget (default 12 rounds) decides how many rounds the loop may add; HARD_CAP keeps runaway loops out.
  const rounds = Math.min(goal.budget?.maxRounds ?? MAX_GOAL_ROUNDS, 200);
  return { maxIterations: limits.maxIterations + rounds, maxToolCalls: limits.maxToolCalls + rounds * 4, added: true };
}

/** Empty response with tools: retries once without tools (some models choke on tool schemas). Returns true when it answered. */
async function answerEmptyWithoutTools(empty: { ctx: ToolLoopContext; state: ToolLoopState; loopMessages: Message[]; displayResponse: string }): Promise<boolean> {
  const { ctx, state, loopMessages, displayResponse } = empty;
  if (state.streamedContent || displayResponse || ctx.isAborted()) return false;
  state.streamedContent = '';
  state.reasoningContent = '';
  state.firstTokenFired = false;
  const fallbackOnStream = buildStreamHandler(ctx, state);
  const { fullResponse: fallbackResp } = await callLLMWithRetry(
    loopMessages, [], { onStream: fallbackOnStream, forceRemote: ctx.forceRemote, disableThinking: true, conversationId: ctx.conversationId, ctx },
  );
  emitFinalResponse(ctx, state, { text: fallbackResp, messages: loopMessages });
  return true;
}

/**
 * Run the tool-calling loop: call LLM → execute tools → re-inject results → repeat.
 * Returns when the model produces a final response with no tool calls.
 */
/** Outcome of a tool-loop turn. `interrupted` is PER-TURN truth (a user stop landed on this
 *  turn's completion) — callers must use it instead of the service's shared abort flag, which a
 *  CONCURRENT next turn resets (the race that painted 'No response' on a user-stopped turn). */
export interface ToolLoopOutcome { interrupted: boolean; budgetLimited?: boolean; blockedReason?: string }

export async function runToolLoop(ctx: ToolLoopContext): Promise<ToolLoopOutcome> {
  live.beginRun(ctx.conversationId);
  let outcome: ToolLoopOutcome = { interrupted: false };
  let jobId: string | undefined;
  let failed = false;
  // A flow (team member turn, role step) that already opened its shared ledger job owns that job: keep it and let
  // the flow set the final status (audit A01). An ordinary chat turn opens its own job below.
  const flowJobId = ctx.conversationId ? activeJobIdFor(ctx.conversationId) : undefined;
  try {
    // A shared flow job keeps its own goal and budget; ordinary chats run the deterministic Agent Mode preflight here.
    const preflight = flowJobId ? null : prepareAgentRun(ctx);
    jobId = flowJobId ?? await beginConversationExecution(ctx);
    // A recovered job may need a large result it stashed before the app closed; load its saved results first.
    await hydrateOutputStash(jobId ? { jobId } : {}).catch(() => 0);
    const blocked = preflightBlockedOutcome(ctx, preflight);
    if (blocked) { outcome = blocked; return outcome; }
    try {
      await beginWindowsLiveRun({ chatId: ctx.conversationId, request: getLastUserQuery(ctx.messages), projectId: ctx.projectId });
    } catch (error) {
      const detail = (error as Error)?.message || String(error);
      const reason = `The Windows agent run session could not start (${detail}), so PC tools are blocked for this turn.`;
      markWindowsLiveRunUnavailable(ctx.conversationId, reason);
      logger.warn(`[WindowsLiveRun] ${reason}`);
      live.note(ctx.conversationId, reason);
    }
    outcome = await runToolLoopSteps(ctx, preflight);
    return outcome;
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await endWindowsLiveRun(ctx.conversationId, {
        interrupted: outcome.interrupted || ctx.isAborted(),
        incomplete: !!outcome.budgetLimited || !!outcome.blockedReason || failed,
      });
    } catch (error) {
      logger.warn(`[WindowsLiveRun] could not close the run: ${(error as Error)?.message || String(error)}`);
    }
    await endScreenLease(ctx.conversationId, outcome.interrupted || ctx.isAborted());
    if (!flowJobId) await finishConversationExecution({ ctx, ...(jobId ? { fallbackJobId: jobId } : {}), outcome, failed });
    live.endRun(ctx.conversationId, { left: openPlanSteps(ctx.conversationId), ...(outcome.interrupted || ctx.isAborted() ? { stopped: 'You stopped it.' } : {}) });
  }
}

/** The steps of this chat's written plan that are not done yet, for the summary at the end of a run. */
function openPlanSteps(chatId: string): string[] {
  try {
    const plan = require('../plans/workPlan').usePlanStore.getState().plans[chatId] as import('../plans/workPlan').WorkPlan | undefined;
    return plan ? plan.steps.filter((x) => !x.done).map((x) => x.text) : [];
  } catch { return []; }
}

/** Capability preflight failed: state the blocker and remedy without calling the model or pretending to run. */
function preflightBlockedOutcome(ctx: ToolLoopContext, preflight: AgentPreflight | null): ToolLoopOutcome | null {
  if (!preflight?.blocker) return null;
  live.setPhase(ctx.conversationId, 'Checking what this device can do');
  ctx.onThinkingDone();
  ctx.onFinalResponse(preflight.blocker);
  return { interrupted: false, blockedReason: preflight.blocker };
}

interface ToolCapInput { ctx: ToolLoopContext; state: ToolLoopState; loopMessages: Message[]; totalToolCalls: number }

/** At the tool cap, managed and Agent Mode runs keep saved work and ask for an honest partial report. */
async function stopAtBudget(input: ToolCapInput): Promise<ToolLoopOutcome | null> {
  const { ctx, state, loopMessages, totalToolCalls } = input;
  const compact = ctx.modelTier === 'tiny' || ctx.modelTier === 'small';
  if (!getActiveGoal(ctx.conversationId) && (!isAgentModeChat(ctx.conversationId) || compact)) return null;
  const budgetNote = `Stopped at the tool budget (${totalToolCalls} tool calls). The work so far is saved. Resume the task or ask to continue.`;
  if (getActiveGoal(ctx.conversationId)) {
    stopGoalAtLimit(ctx.conversationId, budgetNote);
    live.note(ctx.conversationId, `Goal stopped: ${budgetNote}`);
  } else {
    live.note(ctx.conversationId, budgetNote);
  }
  loopMessages.push({
    id: `budget-note-${Date.now()}`, role: 'user',
    content: 'TOOL BUDGET REACHED. Give a short partial report now: what is done, what is left, and which result files exist. Do not claim unfinished work is done.',
    timestamp: Date.now(),
  });
  await forceFinalTextResponse(ctx, state, loopMessages);
  return { interrupted: false, budgetLimited: true };
}

/** Ends a turn that reached its tool cap with the old ordinary behavior or the managed partial report. */
async function finishAtToolCap(input: ToolCapInput): Promise<ToolLoopOutcome> {
  const managed = await stopAtBudget(input);
  if (managed) return managed;
  const { ctx, state, loopMessages, totalToolCalls } = input;
  stopUnfinishedGoal(ctx.conversationId);
  live.note(ctx.conversationId, `Reached the most tool calls one answer may make (${totalToolCalls}), so the model now answers with what it found.`);
  await forceFinalTextResponse(ctx, state, loopMessages);
  return { interrupted: false };
}

function startToolLoopTurn(ctx: ToolLoopContext): void {
  startTurn(ctx.conversationId);
  // One structured record for this turn: the person's own message sets the allowed classes and roots (S1-02).
  beginRunAuthorization({
    chatId: ctx.conversationId,
    userMessage: getLastUserQuery(ctx.messages),
    roots: ctx.projectId ? writableRootsFor(ctx.projectId) : [],
  });
}

async function runToolLoopSteps(ctx: ToolLoopContext, preflight: AgentPreflight | null = null): Promise<ToolLoopOutcome> {
  startToolLoopTurn(ctx);
  resetToolReceipt();
  const chatStore = useChatStore.getState();
  const builtInSchemas = getToolsAsOpenAISchema(ctx.enabledToolIds);
  // Private and protected chats never see MCP tools, so their text cannot be sent to an outside tool server.
  const blockMcp = isSessionOnlyChat(ctx.conversationId);
  const extSchemas = getToolExtensions().filter(e => !(blockMcp && e.id === 'mcp')).flatMap(e => e.getOpenAISchemas?.({ conversationId: ctx.conversationId, projectId: ctx.projectId }) ?? []);

  const effectiveSchemas = await selectEffectiveSchemas(ctx, builtInSchemas, extSchemas);
  ctx.onToolsRouted?.(effectiveSchemas.map((s: any) => s?.function?.name).filter(Boolean));

  // Researching in a library and coding take many rounds; the tool results are bounded, so the loop may run longer than an ordinary turn.
  let { maxIterations, maxToolCalls } = loopLimits(ctx);
  let goalRoomAdded = false;
  const loopMessages = withManagedPlan([...ctx.messages], preflight);
  const brakes: RunBrakes = { loopGuard: createLoopGuard(), costBrake: costBrakeFor(ctx), retryGuard: createFailureRetryGuard() };
  let totalToolCalls = 0;
  const state: ToolLoopState = { firstTokenFired: false, thinkingDoneFired: false, streamedContent: '', reasoningContent: '' };
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    if (ctx.isAborted()) {
      break;
    }
    // Only an active goal adds rounds and tool calls; a turn with goal mode on but no goal keeps the ordinary budget.
    const room = admitGoalRoom(ctx, { maxIterations, maxToolCalls }, goalRoomAdded);
    maxIterations = room.maxIterations; maxToolCalls = room.maxToolCalls; goalRoomAdded = room.added;

    // Hit iteration or total-call cap — force one final text-only generation (no tools) with an honest partial report.
    if (iteration === maxIterations - 1 || totalToolCalls >= maxToolCalls) {
      return finishAtToolCap({ ctx, state, loopMessages, totalToolCalls });
    }

    state.streamedContent = '';
    state.reasoningContent = '';

    live.setPhase(ctx.conversationId, iteration === 0 ? 'Reading your message' : 'Reading what the last step found, and deciding what to do next');
    const onStream = buildStreamHandler(ctx, state);
    const { fullResponse, toolCalls, interrupted } = await callLLMWithRetry(loopMessages, effectiveSchemas, { onStream, forceRemote: ctx.forceRemote, conversationId: ctx.conversationId, ctx });

    // A user STOP landing mid-completion returns `interrupted` — the turn is OVER. Before this
    // guard, the interrupted (usually empty) result fell into the no-tools fallback below and
    // re-ran a FULL generation the user never asked for: a zombie that held the engine for
    // minutes (74s CPU prefill on-device) so every next send failed 'LLM service busy', and
    // whose empty output painted the wrong "No response / incompatible backend" card. Finalize
    // whatever streamed; issue NO further completions. When aborted, stopGeneration() owns the
    // partial-content cleanup — emit nothing here.
    if (interrupted || ctx.isAborted()) {
      // Streamed partial content is already in the store's streaming message: the aborted path is
      // finalized by stopGeneration(), the non-aborted path by generate()'s post-loop finalize.
      logger.log(`[ToolLoop] completion interrupted (aborted=${ctx.isAborted()}) — ending turn, no follow-up generation`);
      return { interrupted: true };
    }

    const { effectiveToolCalls, displayResponse } = resolveToolCalls(fullResponse, toolCalls);
    const cappedToolCalls = effectiveToolCalls.slice(0, maxToolCalls - totalToolCalls);
    totalToolCalls += cappedToolCalls.length;

    // No tool calls → model gave a final text response
    if (cappedToolCalls.length === 0) {
      if (await keepGoingForGoal({ ctx, loopMessages, state, iteration, chatStore, answer: displayResponse || state.streamedContent || '' })) continue;
      // Empty response with tools — retry once without tools (some models choke on tool schemas).
      // Never after an abort: this retry is a FULL generation, the exact zombie a stop must kill.
      if (await answerEmptyWithoutTools({ ctx, state, loopMessages, displayResponse })) return { interrupted: false };
      emitFinalResponse(ctx, state, { text: displayResponse, messages: loopMessages });
      return { interrupted: false };
    }

    // Execute the tool calls
    if (state.streamedContent) { ctx.onStreamReset?.(); chatStore.setStreamingMessage(''); }

    const assistantMsg: Message = {
      id: `tool-assist-${Date.now()}-${iteration}`, role: 'assistant',
      content: displayResponse || state.streamedContent || '', timestamp: Date.now(),
      // Persist this round's reasoning on the tool-call message so the chain-of-thought
      // that LED to the tool call survives in the transcript (OD14) — without it the
      // thinking visibly vanishes when the tool fires and only reappears on the final
      // answer, losing the pre-tool-call reasoning (a killer-demo feature). Each round's
      // thinking stays attached to its own message, so both rounds are kept.
      ...(state.reasoningContent.trim() ? { reasoningContent: state.reasoningContent.trim() } : {}),
      toolCalls: cappedToolCalls.map(tc => ({ id: tc.id, name: tc.name, arguments: JSON.stringify(tc.arguments) })),
    };
    loopMessages.push(assistantMsg);
    chatStore.addMessage(ctx.conversationId, assistantMsg);


    const stop = await runRound(ctx, { calls: cappedToolCalls, modelText: shownText(displayResponse, state.streamedContent), messages: loopMessages, brakes });
    if (stop) return stopRun(ctx, stop);

    chatStore.setIsThinking(true);
    // The pause exists to let an on-device llama context settle between the tool
    // result and the next prefill. Remote providers have no native context to
    // release, so skip the dead time there — it only inflated MCP latency per turn.
    if (!isUsingRemote(ctx.forceRemote) && !ctx.modelTarget) {
      await new Promise<void>(resolve => setTimeout(resolve, CONTEXT_RELEASE_PAUSE_MS));
    }
  }
  // Reached only via the top-of-iteration abort break or iteration exhaustion.
  return { interrupted: ctx.isAborted() };
}

registerToolLoopRunner(runToolLoop);
