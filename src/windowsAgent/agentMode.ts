/**
 * Windows agent mode: turn an ordinary request into a scoped outcome, observe the active window, recheck after focus
 * changes or window movement, run one bounded step at a time and save a checkpoint after each step. Instructions in
 * documents and websites are untrusted data. Sending, deleting, overwriting, buying and publishing stay behind explicit
 * authorization. A resumed run inspects existing effects first and never replays a completed send or write.
 */
/* eslint-disable max-lines -- The bounded Windows run session owns scope checks, checkpoints, history and recovery together. */
export type AgentPhase = 'idle' | 'observing' | 'running' | 'paused' | 'awaiting-authorization' | 'completed' | 'failed' | 'cancelled';
export type AgentActionKind = 'read' | 'open' | 'focus' | 'create' | 'edit' | 'move' | 'delete' | 'overwrite' | 'send' | 'purchase' | 'publish';

export interface AgentScope {
  projectId?: string;
  folders: string[];
  files?: string[];
  applications?: string[];
  /** Explicit permissions for high-impact actions. All default to false. */
  allow?: Partial<Record<'delete' | 'overwrite' | 'send' | 'purchase' | 'publish', boolean>>;
}

export interface ObservedWindow {
  application: string;
  title: string;
  targetId: string;
  focused: boolean;
  bounds?: { x: number; y: number; width: number; height: number };
  ambiguous?: boolean;
  protectedSurface?: boolean;
}

export interface AgentStepRequest {
  kind: AgentActionKind;
  application: string;
  target: string;
  /** New path for a move. Both the source and the destination must be inside the authorized scope. */
  destination?: string;
  description: string;
  effectId?: string;
}

export interface AgentActivityEntry {
  at: number;
  step: number;
  action: AgentActionKind;
  target: string;
  status: 'done' | 'blocked' | 'paused' | 'failed' | 'authorized';
  detail: string;
}

export interface AgentCheckpoint {
  step: number;
  completedEffectIds: string[];
  artifacts: string[];
  lastWindow?: ObservedWindow;
}

export interface AgentRunState {
  runId: string;
  request: string;
  outcome: string;
  scope: AgentScope;
  phase: AgentPhase;
  step: number;
  /** Upper bound for this run. The next step is refused when the limit is reached. */
  maxSteps: number;
  checkpoint: AgentCheckpoint;
  window?: ObservedWindow;
  reason?: string;
  history: AgentActivityEntry[];
}

export interface ActionDecision {
  allowed: boolean;
  requiresAuthorization: boolean;
  reason: string;
}

const HIGH_IMPACT: readonly AgentActionKind[] = ['delete', 'overwrite', 'send', 'purchase', 'publish'];
const SECRET_TEXT = /\b(token|password|passphrase|api[_-]?key|secret)\b\s*[:=]\s*\S+/gi;

/** Hides secrets and cuts long event text so activity history stays readable and safe. */
export function redactActivityText(value: string): string {
  return String(value ?? '').replace(SECRET_TEXT, '$1=[removed]').replace(/\s+/g, ' ').trim().slice(0, 240);
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function insideFolders(target: string, folders: readonly string[]): boolean {
  const clean = normalizePath(target);
  return folders.some((folder) => {
    const base = normalizePath(folder);
    return clean === base || clean.startsWith(`${base}/`);
  });
}

/** Resolves the requested outcome and names the missing applications or unsupported surfaces up front. */
export function resolveAgentOutcome(input: {
  request: string;
  scope: AgentScope;
  availableApplications?: readonly string[];
  supportedApplications?: readonly string[];
}): { ok: boolean; outcome: string; reason?: string } {
  const request = input.request.trim();
  if (!request) return { ok: false, outcome: '', reason: 'Type what you want to do on this computer.' };
  if (!input.scope.folders.length && !input.scope.files?.length && !input.scope.applications?.length) {
    return { ok: false, outcome: request, reason: 'Choose an authorized folder, file or app before the agent starts.' };
  }
  const wanted = input.scope.applications ?? [];
  const available = new Set((input.availableApplications ?? []).map((name) => name.toLowerCase()));
  const supported = new Set((input.supportedApplications ?? input.availableApplications ?? []).map((name) => name.toLowerCase()));
  const missing = wanted.find((name) => !available.has(name.toLowerCase()));
  if (missing) return { ok: false, outcome: request, reason: `The app ${missing} is not installed or not open. Install it or choose another app.` };
  const unsupported = wanted.find((name) => !supported.has(name.toLowerCase()));
  if (unsupported) return { ok: false, outcome: request, reason: `${unsupported} is a protected or unsupported surface. The agent will not control it.` };
  return { ok: true, outcome: request };
}

/** Rechecks the observed window after a focus change, dialog, scaling change or movement. Ambiguity pauses the run. */
export function recheckWindow(previous: ObservedWindow | undefined, next: ObservedWindow): { ok: boolean; reason?: string } {
  if (!next.focused) return { ok: false, reason: 'The target window lost focus. Bring it back, then continue.' };
  if (next.ambiguous) return { ok: false, reason: 'The target is ambiguous after the window changed. Choose the right window before continuing.' };
  if (next.protectedSurface) return { ok: false, reason: 'This surface is protected. The agent cannot control it.' };
  if (!previous) return { ok: true };
  const moved = previous.bounds && next.bounds && (previous.bounds.x !== next.bounds.x || previous.bounds.y !== next.bounds.y || previous.bounds.width !== next.bounds.width || previous.bounds.height !== next.bounds.height);
  if (previous.application !== next.application || previous.targetId !== next.targetId || moved) {
    return { ok: false, reason: 'The active window or its layout changed. The run paused so the target can be checked.' };
  }
  return { ok: true };
}

/** Checks one action against the authorized folders, apps and high-impact boundaries. */
export function authorizeAgentAction(action: AgentStepRequest, scope: AgentScope): ActionDecision {
  const apps = scope.applications ?? [];
  if (apps.length && !apps.some((app) => app.toLowerCase() === action.application.toLowerCase())) {
    return { allowed: false, requiresAuthorization: false, reason: `${action.application} is outside the authorized applications.` };
  }
  if (HIGH_IMPACT.includes(action.kind)) {
    if (!scope.allow?.[action.kind as 'delete' | 'overwrite' | 'send' | 'purchase' | 'publish']) {
      return { allowed: false, requiresAuthorization: true, reason: `${action.kind} needs your explicit permission for this run.` };
    }
  }
  const needsFolder = action.kind !== 'focus' && action.kind !== 'open';
  if (needsFolder && !scope.files?.some((file) => normalizePath(file) === normalizePath(action.target)) && !insideFolders(action.target, scope.folders)) {
    return { allowed: false, requiresAuthorization: false, reason: `The target ${action.target} is outside the authorized folders and files.` };
  }
  if (action.kind === 'move') {
    const destination = String(action.destination ?? '').trim();
    if (!destination) return { allowed: false, requiresAuthorization: false, reason: 'A move needs a destination path inside the authorized folders.' };
    const destinationAllowed = scope.files?.some((file) => normalizePath(file) === normalizePath(destination)) || insideFolders(destination, scope.folders);
    if (!destinationAllowed) return { allowed: false, requiresAuthorization: false, reason: `The destination ${destination} is outside the authorized folders and files.` };
    const from = normalizePath(action.target);
    const to = normalizePath(destination);
    if (to === from) return { allowed: false, requiresAuthorization: false, reason: 'The source and destination are the same path.' };
    if (to.startsWith(`${from}/`)) return { allowed: false, requiresAuthorization: false, reason: 'A folder cannot be moved inside itself.' };
  }
  return { allowed: true, requiresAuthorization: HIGH_IMPACT.includes(action.kind), reason: '' };
}

/** A saved run whose step and effect checkpoint can continue after a pause, focus change or restart. */
export class AgentRunSession {
  state: AgentRunState;

  constructor(state: AgentRunState) {
    this.state = { ...state, checkpoint: { ...state.checkpoint, completedEffectIds: [...state.checkpoint.completedEffectIds], artifacts: [...state.checkpoint.artifacts] }, history: [...state.history] };
  }

  static start(input: { runId: string; request: string; scope: AgentScope; availableApplications?: readonly string[]; supportedApplications?: readonly string[]; maxSteps?: number }): AgentRunSession {
    const resolved = resolveAgentOutcome(input);
    return new AgentRunSession({
      runId: input.runId, request: input.request, outcome: resolved.outcome, scope: input.scope,
      phase: resolved.ok ? 'observing' : 'failed', step: 0, maxSteps: Math.max(1, Math.min(50, Math.round(input.maxSteps ?? 20))),
      checkpoint: { step: 0, completedEffectIds: [], artifacts: [] },
      ...(resolved.reason ? { reason: resolved.reason } : {}), history: [],
    });
  }

  /** Checks the active window before any step. A changed or ambiguous window pauses the run, and a finished run stays finished. */
  observe(window: ObservedWindow): { ok: boolean; reason?: string } {
    if (this.state.phase === 'completed' || this.state.phase === 'cancelled') {
      return { ok: false, reason: `The run is ${this.state.phase} and cannot observe a new window.` };
    }
    const check = recheckWindow(this.state.window, window);
    this.state = { ...this.state, window, ...(check.ok ? { phase: 'running' as const, reason: undefined } : { phase: 'paused' as const, reason: check.reason }) };
    if (!check.ok) this.log({ step: 0, action: 'focus', target: `${window.application}: ${window.title}`, status: 'paused', detail: check.reason ?? '' });
    return check;
  }

  /** Runs exactly one bounded step, records its effect and saves a checkpoint. A completed effect is never repeated. */
  async runStep(step: AgentStepRequest, perform: () => Promise<{ detail: string; artifact?: string; effectId?: string }>): Promise<{ ok: boolean; reason?: string }> {
    if (this.state.phase === 'paused' || this.state.phase === 'awaiting-authorization') {
      return { ok: false, reason: this.state.reason || 'The run is paused. Inspect the window first.' };
    }
    if (this.state.phase !== 'running') {
      return { ok: false, reason: this.state.phase === 'observing' ? 'Look at the active window before the first step.' : `The run is ${this.state.phase} and cannot take a step.` };
    }
    if (this.state.step >= (this.state.maxSteps ?? 20)) {
      const reason = `The run reached its limit of ${this.state.maxSteps ?? 20} steps. Inspect the result so far, then start a new run for more.`;
      this.state = { ...this.state, phase: 'failed', reason };
      this.log({ step: this.state.step, action: step.kind, target: step.target, status: 'blocked', detail: reason });
      return { ok: false, reason };
    }
    const effectId = step.effectId ?? `${step.kind}:${normalizePath(step.target)}`;
    if (this.state.checkpoint.completedEffectIds.includes(effectId)) {
      const reason = 'This step already finished before the pause. It was not repeated.';
      this.log({ step: this.state.step + 1, action: step.kind, target: step.target, status: 'blocked', detail: reason });
      return { ok: false, reason };
    }
    const decision = authorizeAgentAction(step, this.state.scope);
    if (!decision.allowed) {
      const phase = decision.requiresAuthorization ? 'awaiting-authorization' : 'failed';
      this.state = { ...this.state, phase, reason: decision.reason };
      this.log({ step: this.state.step + 1, action: step.kind, target: step.target, status: 'blocked', detail: decision.reason });
      return { ok: false, reason: decision.reason };
    }
    try {
      const result = await perform();
      const nextStep = this.state.step + 1;
      const artifacts = result.artifact && !this.state.checkpoint.artifacts.includes(result.artifact)
        ? [...this.state.checkpoint.artifacts, result.artifact] : this.state.checkpoint.artifacts;
      this.state = {
        ...this.state,
        step: nextStep,
        checkpoint: {
          step: nextStep,
          completedEffectIds: [...this.state.checkpoint.completedEffectIds, effectId],
          artifacts,
          ...(this.state.window ? { lastWindow: this.state.window } : {}),
        },
        history: [...this.state.history, { at: Date.now(), step: nextStep, action: step.kind, target: redactActivityText(step.target), status: decision.requiresAuthorization ? 'authorized' : 'done', detail: redactActivityText(result.detail) }],
      };
      return { ok: true };
    } catch (error) {
      const message = (error as Error)?.message || String(error);
      this.log({ step: this.state.step + 1, action: step.kind, target: step.target, status: 'failed', detail: message });
      this.state = { ...this.state, phase: 'failed', reason: redactActivityText(message) };
      return { ok: false, reason: message };
    }
  }

  /** Pauses the run. The current step and checkpoint stay saved. */
  pause(reason = 'Paused by the person.'): void {
    if (this.state.phase === 'completed' || this.state.phase === 'cancelled') return;
    this.state = { ...this.state, phase: 'paused', reason };
  }

  /** Cancels the run. Finished artifacts stay; no new step runs. */
  cancel(reason = 'Cancelled by the person.'): void {
    this.state = { ...this.state, phase: 'cancelled', reason };
    this.log({ step: this.state.step, action: 'read', target: 'run', status: 'paused', detail: reason });
  }

  /** Resumes after inspection. Completed effects are kept, so a finished send or write is never replayed. */
  resumeAfterInspection(input: { window?: ObservedWindow; effectsSeen?: string[] } = {}): { ok: boolean; reason?: string } {
    if (this.state.phase === 'completed' || this.state.phase === 'cancelled') return { ok: false, reason: `The run is ${this.state.phase}.` };
    if (input.window) {
      // The person inspected the window after the pause, so accept the chosen window if it is focused, clear and not protected.
      const check = recheckWindow(undefined, input.window);
      if (!check.ok) { this.state = { ...this.state, phase: 'paused', window: input.window, reason: check.reason }; return { ok: false, reason: check.reason }; }
      this.state = { ...this.state, window: input.window };
    }
    const seen = input.effectsSeen ?? [];
    const completed = [...new Set([...this.state.checkpoint.completedEffectIds, ...seen])];
    this.state = { ...this.state, phase: 'running', reason: undefined, checkpoint: { ...this.state.checkpoint, completedEffectIds: completed } };
    return { ok: true };
  }

  /** Ends the run with the finished artifact or the remaining unresolved steps. */
  finish(summary: string): AgentRunState {
    const next = { ...this.state, phase: 'completed' as const, reason: undefined };
    next.history = [...next.history, { at: Date.now(), step: next.step, action: 'read', target: 'run', status: 'done', detail: redactActivityText(summary) }];
    this.state = next;
    return next;
  }

  private log(entry: { step: number; action: AgentActionKind; target: string; status: AgentActivityEntry['status']; detail: string }): void {
    this.state = {
      ...this.state,
      history: [...this.state.history, { at: Date.now(), step: entry.step, action: entry.action, target: redactActivityText(entry.target), status: entry.status, detail: redactActivityText(entry.detail) }],
    };
  }
}

/** A copy for saving in the agent store and showing in the activity list. */
export function snapshotAgentRun(session: AgentRunSession): AgentRunState {
  return JSON.parse(JSON.stringify(session.state)) as AgentRunState;
}

/** Restores a saved run after a restart. Completed effects stay recorded so nothing is sent twice. */
export function restoreAgentRun(saved: AgentRunState): AgentRunSession {
  return new AgentRunSession({ ...saved, maxSteps: saved.maxSteps ?? 20 });
}
