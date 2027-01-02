/**
 * Live Windows Agent Mode runs. The chat tool loop and the work-through-steps path start one AgentRunSession per
 * Windows agent turn, check each PC tool call before it reaches the approval prompt, and record each step,
 * observation and checkpoint. A fresh turn after a pause or restart carries forward the completed effect ids so a
 * finished send, move or write is never repeated. Safe repeats (a click, a key, a shell command) stay allowed, while
 * a stopped or failed run never restarts itself on a look.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { currentTarget } from '../platform/featureSupport';
import { useChatStore } from '../stores/chatStore';
import { writableRootsFor } from '../services/tools/writableRoots';
import type { ToolCall, ToolResult } from '../services/tools/types';
import { lastObservedWindow, type ScreenSessionContext } from '../windowsHost/screenTools';
import { AgentRunSession, authorizeAgentAction, snapshotAgentRun, type AgentRunState, type AgentScope, type AgentStepRequest } from './agentMode';

const STORAGE_PREFIX = 'atlas-windows-live-run:';
const MAX_SAVED_AGE_MS = 24 * 60 * 60 * 1000;
const LIVE_MAX_STEPS = 200;
const SCREEN_ACTION = /^screen_(launch|focus|window|click|type|key|scroll|drag|clipboard)$/;
const OBSERVE_TOOL = /^screen_(look|wait)$/;
const WINDOW_CHANGING_ACTION = new Set(['screen_launch', 'screen_focus', 'screen_window']);
const FILE_TOOLS = new Set(['move_file', 'copy_file', 'create_folder']);
const HIGH_IMPACT_TOOL = /^(?:email$|github_(?:create|comment|merge|post|close|reopen|review|push|delete|write|upload|publish|open_pr|run_workflow|pull)|delete_|remove_)/;

interface LiveRun { session: AgentRunSession; observed: boolean; expectWindowChange: boolean }
interface SavedRun { state: AgentRunState; savedAt: number }
interface StepPlan { observe?: boolean; screenAction?: boolean; step?: AgentStepRequest; effectId?: string; artifact?: string; repeatable?: boolean }

const activeRuns = new Map<string, LiveRun>();
/** Chats whose session could not start this turn: PC tools stay refused instead of failing open. */
const unavailableRuns = new Map<string, string>();

/** Test helper: forget live runs and their saved snapshots. */
export async function resetWindowsLiveRunsForTests(): Promise<void> {
  activeRuns.clear();
  unavailableRuns.clear();
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(STORAGE_PREFIX)));
  } catch { /* storage is absent in some tests */ }
}

/** Marks a chat whose run session could not start, so PC tools are refused with this plain reason. */
export function markWindowsLiveRunUnavailable(chatId: string, reason: string): void {
  unavailableRuns.set(chatId, reason);
}

function stableValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj).sort().map((key) => `${key}:${stableValue(obj[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? '');
}
function oneLine(value: unknown, max = 220): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
const isError = (result: ToolResult | undefined): boolean => !!result && (result.status === 'error' || !!result.error);
const screenContext = (chatId: string): ScreenSessionContext => ({ taskId: `chat:${chatId}`, sessionId: chatId });

function cleanRoots(chatId: string, projectId?: string): string[] {
  const roots = writableRootsFor(projectId);
  if (roots.length) return roots;
  try {
    const { useWorkFolder } = require('../coding/workFolder') as typeof import('../coding/workFolder');
    const folder = useWorkFolder.getState().folder.trim();
    if (folder) return [folder];
  } catch { /* work folder store not ready */ }
  return [];
}

async function saveRun(chatId: string, run: LiveRun): Promise<void> {
  try {
    const saved: SavedRun = { state: snapshotAgentRun(run.session), savedAt: Date.now() };
    await AsyncStorage.setItem(`${STORAGE_PREFIX}${chatId}`, JSON.stringify(saved));
  } catch { /* persistence must not break the turn */ }
}

/** A saved unfinished run (paused, awaiting authorization, failed or live in another process) for this chat. */
async function loadSavedRun(chatId: string): Promise<AgentRunState | null> {
  try {
    const raw = await AsyncStorage.getItem(`${STORAGE_PREFIX}${chatId}`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as SavedRun;
    if (!saved?.state || Date.now() - Number(saved.savedAt || 0) > MAX_SAVED_AGE_MS) return null;
    const phase = saved.state.phase;
    if (phase === 'completed' || phase === 'cancelled') return null;
    return saved.state;
  } catch { return null; }
}

/**
 * Starts the Windows run for this turn. A paused, failed or restarted run is never resumed in place: the new turn
 * gets a fresh run with a fresh step budget, and the completed effect ids and artifacts carry over so finished work
 * (a sent email, a moved file, a shell command) is not repeated. Does nothing on other builds.
 */
export async function beginWindowsLiveRun(input: { chatId: string; request: string; projectId?: string }): Promise<void> {
  if (currentTarget() !== 'windows' || !isWindowsAgentChat(input.chatId)) return;
  if (activeRuns.has(input.chatId)) return;
  const request = oneLine(input.request, 400);
  if (!request) return;
  const saved = await loadSavedRun(input.chatId);
  const scope: AgentScope = { projectId: input.projectId, folders: cleanRoots(input.chatId, input.projectId), openScope: true };
  const session = AgentRunSession.start({
    runId: `live-${input.chatId}-${Date.now()}`, request, scope, maxSteps: LIVE_MAX_STEPS,
  });
  if (saved) {
    const prior = saved.checkpoint;
    session.state = {
      ...session.state,
      checkpoint: {
        ...session.state.checkpoint,
        completedEffectIds: [...new Set(prior?.completedEffectIds ?? [])],
        artifacts: [...new Set(prior?.artifacts ?? [])],
      },
    };
  }
  if (session.state.phase === 'observing') session.resumeAfterInspection();
  const run: LiveRun = { session, observed: false, expectWindowChange: false };
  activeRuns.set(input.chatId, run);
  unavailableRuns.delete(input.chatId);
  await saveRun(input.chatId, run);
}

/**
 * Ends the chat turn's run. A stop pauses the run; a pause, failure or waiting-for-authorization state is kept as it
 * is (never overwritten with completed); an unfinished ordinary turn pauses; only a healthy running turn completes.
 */
export async function endWindowsLiveRun(chatId: string, status: { interrupted?: boolean; incomplete?: boolean } = {}): Promise<void> {
  const run = activeRuns.get(chatId);
  if (!run) return;
  const phase = run.session.state.phase;
  if (status.interrupted) {
    if (phase !== 'completed' && phase !== 'cancelled' && phase !== 'failed' && phase !== 'awaiting-authorization') run.session.pause('Stopped by the person.');
  } else if (phase === 'paused' || phase === 'awaiting-authorization' || phase === 'failed' || phase === 'cancelled' || phase === 'completed') {
    // Keep the real run state; a finished answer must not turn a pause or a failure into "completed".
  } else if (status.incomplete) {
    run.session.pause('The turn stopped before the run finished.');
  } else {
    run.session.finish('The turn ended.');
  }
  await saveRun(chatId, run);
  activeRuns.delete(chatId);
}

function agentApp(run: LiveRun): string {
  return run.session.state.window?.application || 'Windows';
}

function screenTarget(call: ToolCall): string {
  const args = call.arguments ?? {};
  const bits = Object.entries(args)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${oneLine(typeof value === 'string' ? value : stableValue(value), 60)}`);
  return `${call.name}${bits.length ? ` ${bits.join(' ')}` : ''}`;
}

function screenPlan(call: ToolCall, run: LiveRun): StepPlan {
  const args = call.arguments ?? {};
  const isWindow = call.name === 'screen_focus' || call.name === 'screen_window';
  let kind: AgentStepRequest['kind'] = 'edit';
  if (call.name === 'screen_launch') kind = 'open';
  else if (isWindow) kind = 'focus';
  else if (call.name === 'screen_clipboard' && String(args.action || '') === 'get') kind = 'read';
  const target = screenTarget(call);
  return {
    screenAction: true,
    // Screen clicks, keys and scrolling are safe to repeat on purpose (for example Next twice). Each one still needs a
    // fresh look; only send/write/move effects are locked against replay.
    repeatable: true,
    effectId: `screen:${call.name}:${stableValue(args)}`,
    step: { kind, application: agentApp(run), target, description: oneLine(target), surface: 'screen' },
  };
}

function filePlan(call: ToolCall): StepPlan {
  const args = call.arguments ?? {};
  const from = oneLine(args.from), to = oneLine(args.to), path = oneLine(args.path);
  if (call.name === 'move_file') {
    return { step: { kind: 'move', application: 'Files', target: from, destination: to, description: `Move ${from} to ${to}`, surface: 'file' }, effectId: `move:${stableValue([from, to])}` };
  }
  if (call.name === 'copy_file') {
    // Both the source and the destination must sit inside the authorized folders.
    return { step: { kind: 'create', application: 'Files', target: from, destination: to, description: `Copy ${from} to ${to}`, surface: 'file' }, effectId: `copy:${stableValue([from, to])}` };
  }
  return { step: { kind: 'create', application: 'Files', target: path, description: `Make folder ${path}`, surface: 'file' }, effectId: `mkdir:${stableValue(path)}` };
}

function mailPlan(call: ToolCall, run: LiveRun): StepPlan {
  const args = call.arguments ?? {};
  const action = String(args.action || '').toLowerCase();
  const highImpact = action === 'send' || action === 'reply';
  const target = oneLine(highImpact ? `to ${args.to ?? ''} subject ${args.subject ?? ''}` : `mail ${action || 'list'}`);
  return {
    step: { kind: highImpact ? 'send' : 'read', application: 'Mail', target, description: `${highImpact ? 'Send email' : 'Read mail'} ${target}`, surface: 'other' },
    effectId: highImpact ? `mail:${stableValue({ action, to: args.to, cc: args.cc, subject: args.subject, body: args.body })}` : `mail:${call.id || Date.now()}:${run.session.state.step}`,
  };
}

function otherPlan(call: ToolCall, run: LiveRun): StepPlan | null {
  const args = call.arguments ?? {};
  const path = oneLine(args.path), command = oneLine(args.command);
  if (call.name === 'run_shell') return { repeatable: true, step: { kind: 'edit', application: 'PowerShell', target: command, description: `Run ${command}`, surface: 'other' }, effectId: `shell:${stableValue(command)}` };
  if (call.name === 'open_in_vscode') return { repeatable: true, step: { kind: 'open', application: 'VS Code', target: path, description: `Open ${path} in VS Code`, surface: 'other' }, effectId: `vscode:${stableValue({ path, line: args.line ?? '' })}` };
  if (call.name === 'email') return mailPlan(call, run);
  if (!HIGH_IMPACT_TOOL.test(call.name)) return null;
  return {
    step: { kind: /publish|upload/.test(call.name) ? 'publish' : 'edit', application: 'Atlas', target: screenTarget(call), description: `${call.name} ${oneLine(stableValue(args), 160)}`, surface: 'other' },
    effectId: `${call.name}:${stableValue(args)}`,
  };
}

/** True for a tool the live Windows run owns (screen, files, shell, mail, VS Code and high-impact tools). */
export function isWindowsRunTool(name: string): boolean {
  return OBSERVE_TOOL.test(name) || SCREEN_ACTION.test(name) || FILE_TOOLS.has(name)
    || name === 'run_shell' || name === 'open_in_vscode' || name === 'email' || HIGH_IMPACT_TOOL.test(name);
}

/** Maps a Windows PC tool call to a session step. Non-PC tools return null and are handled by the usual gate. */
export function planWindowsToolStep(call: ToolCall, run: LiveRun): StepPlan | null {
  if (OBSERVE_TOOL.test(call.name)) return { observe: true };
  if (SCREEN_ACTION.test(call.name)) return screenPlan(call, run);
  if (FILE_TOOLS.has(call.name)) return filePlan(call);
  return otherPlan(call, run);
}

/**
 * True when this call is a high-impact Windows step that still needs the person's explicit yes for this run (the
 * run scope has not allowed it). The chat gate forces a real prompt for it, even if the chat already allows the tool.
 */
export function windowsLiveNeedsPersonApproval(call: ToolCall, chatId: string | undefined): boolean {
  const run = chatId ? activeRuns.get(chatId) : undefined;
  const plan = run ? planWindowsToolStep(call, run) : null;
  if (!run || !plan?.step) return false;
  const decision = authorizeAgentAction(plan.step, run.session.state.scope);
  return !decision.allowed && decision.requiresAuthorization;
}

function finishRefusal(run: LiveRun, step: string): string | undefined {
  const state = run.session.state;
  if (state.phase === 'completed' || state.phase === 'cancelled') return `The Windows run is ${state.phase}, so the ${step} was not run.`;
  if (state.phase === 'failed') return state.reason ? `The Windows run failed, so the ${step} was not run: ${state.reason}` : `The Windows run failed, so the ${step} was not run.`;
  if (state.step >= (state.maxSteps ?? LIVE_MAX_STEPS)) {
    return `The run reached its limit of ${state.maxSteps ?? LIVE_MAX_STEPS} steps. Inspect the result so far, then start a new run for more.`;
  }
  return undefined;
}

function phaseRefusal(run: LiveRun, plan: StepPlan, decision: ReturnType<typeof authorizeAgentAction>): string | undefined {
  const state = run.session.state;
  if (state.phase === 'paused' || state.phase === 'awaiting-authorization' || state.phase === 'failed') {
    return state.reason || `The Windows run is ${state.phase}. Resume it before continuing.`;
  }
  if (decision.requiresAuthorization) return undefined;
  if (state.phase === 'observing' && !plan.screenAction) return 'Look at the active window before the first step.';
  return undefined;
}

function unavailableRefusal(call: ToolCall, chatId: string | undefined): string | undefined {
  const unavailable = chatId ? unavailableRuns.get(chatId) : undefined;
  return unavailable && isWindowsRunTool(call.name) ? unavailable : undefined;
}

function observeRefusal(run: LiveRun): string | undefined {
  const terminal = finishRefusal(run, 'look');
  if (terminal) return terminal;
  const state = run.session.state;
  if (state.phase !== 'paused' && state.phase !== 'awaiting-authorization') return undefined;
  return state.reason || `The Windows run is ${state.phase}. Resume it before looking again.`;
}

/** Refuses a PC tool call before the approval prompt when the live run forbids it. Returns a plain reason or undefined. */
export function windowsLiveToolRefusal(call: ToolCall, chatId: string | undefined): string | undefined {
  const run = chatId ? activeRuns.get(chatId) : undefined;
  if (!run) return unavailableRefusal(call, chatId);
  const plan = planWindowsToolStep(call, run);
  if (!plan) return undefined;
  if (plan.observe) return observeRefusal(run);
  if (!plan.step) return undefined;
  const terminal = finishRefusal(run, 'step');
  if (terminal) return terminal;
  if (plan.screenAction && !run.observed) return 'Look at the screen with screen_look before using screen actions. The last look is used up after every action.';
  const decision = authorizeAgentAction(plan.step, run.session.state.scope);
  if (!decision.allowed && !decision.requiresAuthorization) return decision.reason;
  const phase = phaseRefusal(run, plan, decision);
  if (phase) return phase;
  const done = !plan.repeatable && plan.effectId && run.session.state.checkpoint.completedEffectIds.includes(plan.effectId);
  return done ? 'This step already finished before the pause. It was not repeated.' : undefined;
}

function noRunTool(call: ToolCall, chatId: string, perform: () => Promise<ToolResult>): Promise<ToolResult> {
  if (isWindowsRunTool(call.name) && currentTarget() === 'windows' && isWindowsAgentChat(chatId)) {
    throw new Error(unavailableRuns.get(chatId) || 'The Windows run session is not active, so this tool was not run. Start a new turn and try again.');
  }
  return perform();
}

async function observeLiveTool(run: LiveRun, chatId: string, perform: () => Promise<ToolResult>): Promise<ToolResult> {
  const state = run.session.state;
  if (state.phase !== 'observing' && state.phase !== 'running') {
    throw new Error(state.reason || `The Windows run is ${state.phase}. Resume it before looking again.`);
  }
  const result = await perform();
  if (!isError(result)) {
    const window = lastObservedWindow(screenContext(chatId));
    if (!window) {
      run.observed = true;
      run.expectWindowChange = false;
    } else {
      const check = run.session.observe(window, { acceptChange: run.expectWindowChange });
      run.observed = check.ok;
      if (check.ok) run.expectWindowChange = false;
      else if (typeof result.content === 'string') {
        result.content = `${result.content}\nRun note: ${check.reason || 'The Windows run paused after the window changed.'}`;
      }
    }
  }
  await saveRun(chatId, run);
  return result;
}

interface StepRunInput {
  run: LiveRun; chatId: string; call: ToolCall; plan: StepPlan;
  perform: () => Promise<ToolResult>; approvedByPerson: boolean;
}

async function runLiveStep(input: StepRunInput): Promise<ToolResult> {
  const { run, chatId, call, plan, perform, approvedByPerson } = input;
  const step = plan.step as AgentStepRequest;
  if (plan.effectId) step.effectId = plan.effectId;
  let output: ToolResult | undefined;
  let performed = false;
  const stepResult = await run.session.runStep(step, async () => {
    performed = true;
    output = await perform();
    if (isError(output)) throw new Error(output?.error || output?.content || 'The tool failed.');
    return { detail: oneLine(output?.content, 240), ...(plan.artifact ? { artifact: plan.artifact } : {}), ...(plan.effectId ? { effectId: plan.effectId } : {}) };
  }, { approvedByPerson, allowRepeat: plan.repeatable === true });
  if (!stepResult.ok) {
    if (plan.screenAction) run.observed = false;
    if (!performed || !output) throw new Error(stepResult.reason || 'The Windows run blocked this step.');
    // A tool failure is reported to the model as usual; the run stays usable for the next attempt.
    if (run.session.state.phase === 'failed') run.session.resumeAfterInspection({});
    await saveRun(chatId, run);
    return output;
  }
  if (plan.screenAction) {
    run.observed = false;
    if (!isError(output) && WINDOW_CHANGING_ACTION.has(call.name)) run.expectWindowChange = true;
  }
  await saveRun(chatId, run);
  return output as ToolResult;
}

export interface WindowsToolRun {
  perform: () => Promise<ToolResult>;
  /** True only when the approval gate asked the person for this call and they said yes. */
  approvedByPerson?: boolean;
}

/**
 * Runs a PC tool call inside the live run session. The approval gate has already allowed the call; `options` carries
 * whether the person really answered a prompt for it, so high-impact steps never count a pre-approved tool as a yes.
 */
export async function runWindowsLiveTool(call: ToolCall, chatId: string, options: WindowsToolRun): Promise<ToolResult> {
  const run = activeRuns.get(chatId);
  if (!run) return noRunTool(call, chatId, options.perform);
  const plan = planWindowsToolStep(call, run);
  if (!plan) return options.perform();
  if (plan.observe) return observeLiveTool(run, chatId, options.perform);
  return runLiveStep({ run, chatId, call, plan, perform: options.perform, approvedByPerson: options.approvedByPerson === true });
}

/** Calls a tool in a Windows agent chat. Exposed for tests to check the chat's agent mode. */
export function isWindowsAgentChat(chatId: string): boolean {
  try {
    const chat = useChatStore.getState().conversations.find((c) => c.id === chatId);
    return chat?.agentMode === true && currentTarget() === 'windows';
  } catch { return false; }
}
