/* eslint-disable max-lines -- the runtime keeps scheduling, retries, budgets, checkpoints and events together so ordering stays predictable. */
/** Deterministic swarm orchestrator with a pluggable executor boundary. */
import { estimateOf, SwarmBudgetTracker } from './budget';
import { SwarmBlackboard } from './blackboard';
import {
  assertSwarmCheckpoint, loadSwarmCheckpoint, MemoryCheckpointStorage, serializableCheckpoint, SWARM_CHECKPOINT_SCHEMA,
} from './checkpoints';
import { cleanAgentState, resolveSwarmConfig, taskStateFor } from './config';
import {
  SwarmAbortError, SwarmBudgetError, SwarmConfigError, SwarmError, SwarmGraphError, SwarmMemoryError, SwarmPermissionError, SwarmTimeoutError,
} from './errors';
import { errorMessage, scrubSwarmText, scrubSwarmValue } from './redact';
import { defaultSleep, retryDelayMs } from './retry';
import { validateTaskGraph } from './taskGraph';
import type {
  ResolvedSwarmConfig, SwarmAgentSpec, SwarmAgentState, SwarmBudgetSnapshot, SwarmCheckpoint, SwarmCheckpointState,
  SwarmCheckpointStorage, SwarmEvent, SwarmExecutor, SwarmExecutorContext, SwarmLimits, SwarmLogEntry, SwarmMemoryEntry,
  SwarmRunConfig, SwarmRunStatus, SwarmRunSummary, SwarmRuntimeOptions, SwarmSnapshot,
  SwarmTask, SwarmTaskCounts, SwarmTaskResult, SwarmTaskState, SwarmTaskStatus, SwarmToolRunner, SwarmUsage, SwarmUsageEstimate,
  SwarmWorkerState,
} from './types';

const MAX_LOGS = 300;
const MAX_EVENTS = 200;

const TASK_STATUSES: readonly SwarmTaskStatus[] = ['queued', 'running', 'blocked', 'failed', 'done', 'cancelled'];
const TERMINAL_STATUSES: readonly SwarmTaskStatus[] = ['done', 'failed', 'blocked', 'cancelled'];
const MAX_TIMER_MS = 2_147_000_000;

/** A spawned child can never gain a tool its parent does not hold. */
function clampAllowedTools(requested: string[] | undefined, parentAllowed: string[]): string[] {
  const wanted = Array.isArray(requested) ? requested.map((tool) => String(tool).trim()).filter(Boolean) : [];
  const unique = Array.from(new Set(wanted));
  if (parentAllowed.includes('*')) return unique;
  return unique.filter((tool) => parentAllowed.includes(tool));
}

interface ActiveJob {
  taskId: string;
  workerId: string;
  stopController: AbortController;
  currentAttempt?: AbortController;
  promise: Promise<void>;
}

function copyAgent(agent: SwarmAgentState): SwarmAgentState {
  return { ...agent, allowedTools: [...agent.allowedTools] };
}

function copyTask(task: SwarmTaskState): SwarmTaskState {
  return {
    ...task,
    dependsOn: [...task.dependsOn],
    errors: [...task.errors],
    estimatedUsage: { ...task.estimatedUsage },
  };
}

function eventLevel(type: string): SwarmLogEntry['level'] {
  if (type.includes('failed') || type === 'budget-exceeded' || type === 'checkpoint-error') return 'error';
  if (type.includes('retry') || type.includes('blocked') || type.includes('paused') || type.includes('stopped') || type.includes('cancelled')) return 'warn';
  return 'info';
}

function assertAgentId(id: unknown): string {
  return cleanAgentState({ id: String(id ?? ''), name: '', prompt: 'placeholder', allowedTools: [] }, 0, 0).id;
}

function summaryCounts(tasks: Iterable<SwarmTaskState>): SwarmTaskCounts {
  const counts: SwarmTaskCounts = { queued: 0, running: 0, blocked: 0, failed: 0, done: 0, cancelled: 0 };
  for (const task of tasks) counts[task.status] += 1;
  return counts;
}

/** Waits for one executor attempt, rejecting on stop or per-worker timeout. Late executor work is ignored safely. */
function awaitAttempt(
  execution: Promise<SwarmTaskResult | void>,
  options: { signal: AbortSignal; timeoutMs: number; taskId: string; onTimeout: () => void },
): Promise<SwarmTaskResult | void> {
  const { signal, timeoutMs, taskId, onTimeout } = options;
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    };
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };
    const onAbort = () => finish(() => reject(new SwarmAbortError('Task stopped.')));
    if (signal.aborted) { reject(new SwarmAbortError('Task stopped.')); return; }
    signal.addEventListener('abort', onAbort, { once: true });
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        finish(() => reject(new SwarmTimeoutError(`Task "${taskId}" timed out after ${timeoutMs} ms.`)));
        onTimeout();
      }, timeoutMs);
    }
    execution.then((value) => finish(() => resolve(value)), (error) => finish(() => reject(error)));
  });
}

export class SwarmRuntime {
  readonly runId: string;
  readonly config: ResolvedSwarmConfig;
  private readonly executor: SwarmExecutor;
  private readonly toolRunner?: SwarmToolRunner;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  private readonly storage: SwarmCheckpointStorage;
  private readonly checkpointKey: string;
  private readonly agents = new Map<string, SwarmAgentState>();
  private tasks = new Map<string, SwarmTaskState>();
  private readonly blackboard = new SwarmBlackboard();
  private readonly workers: SwarmWorkerState[];
  private budget: SwarmBudgetTracker;
  private status: SwarmRunStatus = 'idle';
  private paused = false;
  private logs: SwarmLogEntry[] = [];
  private events: SwarmEvent[] = [];
  private seq = { agent: 0, log: 0, event: 0 };
  private checkpointState: SwarmCheckpointState = { status: 'idle' };
  private startedAt: number | undefined;
  private finishedAt: number | undefined;
  private runError: string | undefined;
  private stopReason: string | undefined;
  private haltReason: string | undefined;
  private aborted = false;
  private runningPromise: Promise<SwarmRunSummary> | undefined;
  private readonly listeners = new Set<(snapshot: SwarmSnapshot) => void>();
  private readonly active = new Map<string, ActiveJob>();
  private resumeWaiters: Array<() => void> = [];
  private wallTimer: ReturnType<typeof setTimeout> | undefined;
  private wallDeadline: number | undefined;

  constructor(config: SwarmRunConfig, executor: SwarmExecutor, options: SwarmRuntimeOptions = {}) {
    if (!executor || typeof executor.execute !== 'function') throw new SwarmConfigError('Swarm runtime needs an executor.');
    this.now = options.now ?? (() => Date.now());
    this.config = resolveSwarmConfig(config, this.now());
    this.runId = this.config.runId;
    this.executor = executor;
    this.toolRunner = options.tools;
    this.sleep = options.sleep ?? defaultSleep;
    this.storage = options.storage ?? new MemoryCheckpointStorage();
    this.checkpointKey = options.checkpointKey ?? `atlas-swarm-${this.runId}`;
    this.budget = new SwarmBudgetTracker(this.config.budget, this.now);
    this.workers = Array.from({ length: this.config.limits.maxWorkers }, (_, index) => ({
      id: `worker-${index + 1}`, index, status: 'idle',
    }));
    for (const spec of this.config.agents) {
      const agent = cleanAgentState(spec, spec.depth ?? 0, this.now());
      this.agents.set(agent.id, agent);
    }
    for (const task of this.config.tasks) {
      this.tasks.set(task.id, taskStateFor({ task, defaultAgentId: this.config.defaultAgent.id, retries: this.config.retries, timeoutMs: this.config.limits.taskTimeoutMs }));
    }
  }

  getState(): SwarmSnapshot {
    const at = this.finishedAt ?? this.now();
    const budget = this.budget.snapshot(at);
    const taskList = [...this.tasks.values()];
    const completed = taskList.filter((task) => TERMINAL_STATUSES.includes(task.status)).length;
    const total = taskList.length;
    return {
      runId: this.runId,
      status: this.status,
      paused: this.paused,
      config: {
        ...this.config,
        tasks: this.config.tasks.map((task) => ({ ...task, dependsOn: [...(task.dependsOn ?? [])], estimatedUsage: { ...(task.estimatedUsage ?? {}) } })),
        agents: this.config.agents.map((agent) => ({ ...agent, allowedTools: [...(agent.allowedTools ?? [])] })),
        defaultAgent: { ...this.config.defaultAgent, allowedTools: [...this.config.defaultAgent.allowedTools] },
        limits: { ...this.config.limits },
        budget: { ...this.config.budget },
        retries: { ...this.config.retries },
      },
      agents: [...this.agents.values()].map(copyAgent),
      tasks: taskList.map(copyTask),
      workers: this.workers.map((worker) => ({ ...worker })),
      budget,
      progress: { completed, total, percent: total === 0 ? 0 : Math.round((completed / total) * 100) },
      memory: { entries: this.blackboard.size, namespaces: this.blackboard.namespaces() },
      logs: this.logs.map((entry) => ({ ...entry })),
      events: this.events.map((entry) => ({ ...entry, ...(entry.data ? { data: { ...entry.data } } : {}) })),
      checkpoint: { ...this.checkpointState },
      ...(this.startedAt !== undefined ? { startedAt: this.startedAt } : {}),
      ...(this.finishedAt !== undefined ? { finishedAt: this.finishedAt } : {}),
      ...(this.runError ? { error: this.runError } : {}),
    };
  }

  subscribe(listener: (snapshot: SwarmSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => { this.listeners.delete(listener); };
  }

  /** Checks the graph and estimated budget before any executor runs. */
  async start(): Promise<SwarmRunSummary> {
    if (this.status === 'running' || this.status === 'paused') throw new SwarmError('Swarm run is already active.');
    if (this.runningPromise) return this.runningPromise;
    this.runError = undefined;
    this.haltReason = undefined;
    this.stopReason = undefined;
    this.aborted = false;
    try {
      validateTaskGraph(this.config.tasks);
      const finished = new Set([...this.tasks.values()].filter((task) => task.status !== 'queued').map((task) => task.id));
      this.budget.preflight(this.config.tasks, finished);
    } catch (error) {
      const message = errorMessage(error);
      this.status = 'failed';
      this.runError = message;
      this.finishedAt = this.now();
      this.addLog('error', `Preflight refused: ${message}`);
      this.addEvent('run-failed', { message: `Preflight refused: ${message}` });
      this.publish();
      throw error;
    }
    const now = this.now();
    this.startedAt = this.startedAt ?? now;
    const priorWallMs = this.budget.snapshot(now).used.wallMs;
    const remainingWallMs = Math.max(0, this.config.budget.wallMs - priorWallMs);
    this.wallDeadline = now + remainingWallMs;
    this.budget.markStarted(now);
    this.status = 'running';
    this.paused = false;
    this.addEvent('run-start', { message: `Swarm run ${this.runId} started.` });
    this.publish();
    this.scheduleWallTimer();
    this.runningPromise = this.executeLoop().catch((error) => {
      const message = errorMessage(error);
      this.clearWallTimer();
      this.wallDeadline = undefined;
      this.runError = message;
      if (this.status !== 'stopped') this.status = 'failed';
      this.finishedAt = this.now();
      this.addLog('error', `Swarm run failed: ${message}`);
      this.addEvent('run-failed', { message });
      this.publish();
      return this.summary();
    });
    return this.runningPromise;
  }

  pause(): void {
    if (this.status !== 'running') return;
    this.paused = true;
    this.status = 'paused';
    this.addEvent('run-paused', { message: 'Swarm run paused.' });
    this.publish();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.paused = false;
    this.status = 'running';
    this.wakeResumeWaiters();
    this.addEvent('run-resumed', { message: 'Swarm run resumed.' });
    this.publish();
  }

  /** Stops all queued and running work, aborts active workers, and waits for their promises to settle. */
  async stopAll(reason = 'Stopped by user.'): Promise<void> {
    if (this.status !== 'running' && this.status !== 'paused') return;
    this.clearWallTimer();
    this.wallDeadline = undefined;
    this.stopReason = reason;
    this.aborted = true;
    this.paused = false;
    for (const job of this.active.values()) {
      job.stopController.abort();
      job.currentAttempt?.abort();
    }
    for (const task of this.tasks.values()) {
      if (task.status === 'queued' || task.status === 'running') {
        task.status = 'cancelled';
        task.error = reason;
        task.finishedAt = this.now();
        task.nextRetryAt = undefined;
      }
    }
    for (const worker of this.workers) { worker.status = 'idle'; worker.taskId = undefined; worker.startedAt = undefined; }
    this.wakeResumeWaiters();
    this.status = 'stopped';
    this.finishedAt = this.now();
    this.addLog('warn', reason);
    this.addEvent('run-stopped', { message: reason });
    this.publish();
    await Promise.allSettled([...this.active.values()].map((job) => job.promise));
    this.publish();
  }

  private prepareAgent(spec: SwarmAgentSpec, parentId: string | undefined, stagedAgents?: Map<string, SwarmAgentState>): SwarmAgentState {
    const parent = parentId ? (stagedAgents?.get(parentId) ?? this.agents.get(parentId)) : undefined;
    if (parentId && !parent) throw new SwarmConfigError(`Parent agent "${parentId}" was not found.`);
    const id = assertAgentId(spec?.id);
    if (this.agents.has(id) || stagedAgents?.has(id)) throw new SwarmConfigError(`Agent "${id}" already exists.`);
    const depth = parent ? parent.depth + 1 : (Number.isInteger(spec.depth) ? spec.depth as number : 0);
    if (depth > this.config.limits.maxDepth) throw new SwarmConfigError(`Agent "${id}" would exceed maxDepth ${this.config.limits.maxDepth}.`);
    const allowedTools = parent ? clampAllowedTools(spec.allowedTools, parent.allowedTools) : (Array.isArray(spec.allowedTools) ? spec.allowedTools : []);
    return cleanAgentState({ ...spec, id, allowedTools, ...(parent ? { parentId: parent.id } : {}) }, depth, this.now());
  }

  private stageAgent(spec: SwarmAgentSpec, parentId: string | undefined, stagedAgents: Map<string, SwarmAgentState>): SwarmAgentState {
    const agent = this.prepareAgent(spec, parentId, stagedAgents);
    stagedAgents.set(agent.id, agent);
    return agent;
  }

  private commitAgents(stagedAgents: Map<string, SwarmAgentState>): void {
    for (const agent of stagedAgents.values()) {
      this.agents.set(agent.id, agent);
      this.seq.agent += 1;
      this.emit('agent-spawned', { agentId: agent.id, message: `Agent "${agent.id}" added at depth ${agent.depth}.`, data: { depth: agent.depth, parentId: agent.parentId ?? null } });
    }
  }

  private toolLimitFor(agent: SwarmAgentState, seen: Set<string>): string[] {
    if (!agent.parentId) return agent.allowedTools;
    if (seen.has(agent.id)) return [];
    const parent = this.agents.get(agent.parentId);
    if (!parent) return [];
    seen.add(agent.id);
    const allowed = clampAllowedTools(agent.allowedTools, this.toolLimitFor(parent, seen));
    seen.delete(agent.id);
    return allowed;
  }

  private reclampAgentTools(): void {
    for (const agent of this.agents.values()) agent.allowedTools = this.toolLimitFor(agent, new Set());
  }

  /** Adds or updates an agent at runtime. Children inherit the next depth, cannot exceed maxDepth, and only keep tools their parent allows. */
  spawnAgent(spec: SwarmAgentSpec, parentId?: string): SwarmAgentState {
    const agent = this.prepareAgent(spec, parentId);
    this.agents.set(agent.id, agent);
    this.seq.agent += 1;
    this.emit('agent-spawned', { agentId: agent.id, message: `Agent "${agent.id}" added at depth ${agent.depth}.`, data: { depth: agent.depth, parentId: agent.parentId ?? null } });
    return copyAgent(agent);
  }

  configureAgent(id: string, patch: Partial<Pick<SwarmAgentSpec, 'name' | 'prompt' | 'model' | 'allowedTools' | 'depth'>>): SwarmAgentState {
    const existing = this.agents.get(id);
    if (!existing) throw new SwarmConfigError(`Agent "${id}" was not found.`);
    const depth = patch.depth ?? existing.depth;
    if (!Number.isInteger(depth) || depth < 0 || depth > this.config.limits.maxDepth) throw new SwarmConfigError(`Agent "${id}" would exceed maxDepth ${this.config.limits.maxDepth}.`);
    let allowedTools = patch.allowedTools ?? existing.allowedTools;
    if (existing.parentId) {
      const parent = this.agents.get(existing.parentId);
      allowedTools = parent ? clampAllowedTools(allowedTools, parent.allowedTools) : [];
    }
    const next = cleanAgentState({ ...existing, ...patch, id, depth, allowedTools }, depth, existing.createdAt);
    this.agents.set(id, next);
    if (patch.allowedTools) this.reclampAgentTools();
    this.emit('agent-updated', { agentId: id, message: `Agent "${id}" updated.` });
    return copyAgent(this.agents.get(id) as SwarmAgentState);
  }

  /** Adds a task to an idle, running or paused run. It queues normally and follows worker limits and dependencies. */
  addTask(task: SwarmTask): SwarmTaskState {
    if (this.status === 'done' || this.status === 'failed' || this.status === 'stopped') {
      throw new SwarmConfigError(`Cannot add a task to a run that is ${this.status}.`);
    }
    if (this.tasks.size >= this.config.limits.maxTasks) throw new SwarmConfigError(`Task count exceeds maxTasks ${this.config.limits.maxTasks}.`);
    const taskState = taskStateFor({ task, defaultAgentId: this.config.defaultAgent.id, retries: this.config.retries, timeoutMs: this.config.limits.taskTimeoutMs });
    if (this.tasks.has(taskState.id)) throw new SwarmConfigError(`Task id "${taskState.id}" is already used.`);
    const graph: SwarmTask[] = [
      ...this.config.tasks.map((item) => ({ id: item.id, ...(item.dependsOn ? { dependsOn: [...item.dependsOn] } : {}) })),
      { id: taskState.id, ...(taskState.dependsOn.length ? { dependsOn: [...taskState.dependsOn] } : {}) },
    ];
    validateTaskGraph(graph);
    const normalized: SwarmTask = {
      ...task, id: taskState.id, title: taskState.title, prompt: taskState.prompt, agentId: taskState.agentId,
      dependsOn: [...taskState.dependsOn], estimatedUsage: { ...taskState.estimatedUsage },
      ...(task.input !== undefined ? { input: task.input } : {}),
      ...(task.timeoutMs !== undefined ? { timeoutMs: task.timeoutMs } : {}),
      ...(task.retries !== undefined ? { retries: task.retries } : {}),
    };
    this.config.tasks = [...this.config.tasks, normalized];
    this.tasks.set(taskState.id, taskState);
    this.emit('task-added', { taskId: taskState.id, agentId: taskState.agentId, message: `Task "${taskState.id}" added.` });
    return copyTask(taskState);
  }

  scheduleTask(task: SwarmTask): SwarmTaskState {
    return this.addTask(task);
  }

  /** Builds a serializable checkpoint and stores it. Logs, results and memory are scrubbed of secrets. */
  async saveCheckpoint(storage: SwarmCheckpointStorage = this.storage, key: string = this.checkpointKey): Promise<SwarmCheckpoint> {
    this.checkpointState = { status: 'saving', key };
    this.publish();
    try {
      const checkpoint = serializableCheckpoint(this.buildCheckpoint());
      await storage.save(key, JSON.stringify(checkpoint));
      this.checkpointState = { status: 'saved', key, savedAt: checkpoint.savedAt };
      this.addEvent('checkpoint-saved', { message: `Checkpoint saved as ${key}.`, data: { key } });
      this.publish();
      return checkpoint;
    } catch (error) {
      const message = errorMessage(error);
      this.checkpointState = { status: 'error', key, error: message };
      this.addLog('error', `Checkpoint failed: ${message}`);
      this.addEvent('checkpoint-error', { message: `Checkpoint failed: ${message}` });
      this.publish();
      throw error;
    }
  }

  static async loadCheckpoint(storage: SwarmCheckpointStorage, key: string): Promise<SwarmCheckpoint | null> {
    return loadSwarmCheckpoint(storage, key);
  }

  /** Loads a saved run from storage. It stays idle until start() is called. */
  static async restore(storage: SwarmCheckpointStorage, key: string, setup: { executor: SwarmExecutor; options?: SwarmRuntimeOptions }): Promise<SwarmRuntime | null> {
    const checkpoint = await loadSwarmCheckpoint(storage, key);
    if (!checkpoint) return null;
    const options = setup.options ?? {};
    return SwarmRuntime.fromCheckpoint(checkpoint, setup.executor, { ...options, checkpointKey: options.checkpointKey ?? key });
  }

  /** Rebuilds a runtime from a checkpoint. Done tasks are kept; an in-flight task is queued again. */
  static fromCheckpoint(checkpoint: SwarmCheckpoint, executor: SwarmExecutor, options: SwarmRuntimeOptions = {}): SwarmRuntime {
    const valid = assertSwarmCheckpoint(checkpoint);
    const at = options.now?.() ?? Date.now();
    const config = resolveSwarmConfig({ ...valid.config, runId: valid.runId }, at);
    const runtime = new SwarmRuntime({ ...valid.config, runId: valid.runId }, executor, options);
    runtime.applyCheckpoint(valid, config, options);
    return runtime;
  }

  private applyCheckpoint(checkpoint: SwarmCheckpoint, config: ResolvedSwarmConfig, options: SwarmRuntimeOptions): void {
    const at = options.now?.() ?? Date.now();
    this.agents.clear();
    for (const spec of config.agents) this.agents.set(spec.id, cleanAgentState(spec, spec.depth ?? 0, at));
    for (const saved of checkpoint.agents) {
      const id = assertAgentId(saved?.id);
      const depth = Number.isInteger(saved.depth) ? saved.depth : 0;
      if (depth < 0 || depth > config.limits.maxDepth) throw new SwarmConfigError(`Checkpoint agent "${id}" exceeds maxDepth ${config.limits.maxDepth}.`);
      this.agents.set(id, cleanAgentState({ ...saved, id, allowedTools: saved.allowedTools ?? [] }, depth, saved.createdAt ?? at));
    }
    const savedTasks = new Map(checkpoint.tasks.map((task) => [task.id, task]));
    this.tasks.clear();
    for (const task of config.tasks) {
      const base = taskStateFor({ task, defaultAgentId: config.defaultAgent.id, retries: config.retries, timeoutMs: config.limits.taskTimeoutMs });
      const saved = savedTasks.get(task.id);
      this.tasks.set(task.id, saved ? this.restoreTask(base, saved) : base);
    }
    this.reclampAgentTools();
    this.blackboard.restore(checkpoint.blackboard);
    this.budget = new SwarmBudgetTracker(config.budget, this.now, checkpoint.budgetUsed);
    this.logs = checkpoint.logs.slice(-MAX_LOGS).map((entry) => ({ ...entry, message: scrubSwarmText(entry.message) }));
    this.events = [];
    this.seq = {
      agent: Number.isInteger(checkpoint.counters?.agent) ? checkpoint.counters.agent : 0,
      log: Number.isInteger(checkpoint.counters?.log) ? checkpoint.counters.log : this.logs.length,
      event: Number.isInteger(checkpoint.counters?.event) ? checkpoint.counters.event : 0,
    };
    for (const worker of this.workers) { worker.status = 'idle'; worker.taskId = undefined; worker.startedAt = undefined; }
    this.startedAt = checkpoint.startedAt;
    this.finishedAt = undefined;
    this.status = 'idle';
    this.paused = false;
    this.runError = undefined;
    this.aborted = false;
    this.stopReason = undefined;
    this.haltReason = undefined;
    this.checkpointState = { status: 'saved', key: options.checkpointKey ?? `atlas-swarm-${this.runId}`, savedAt: checkpoint.savedAt };
    this.wallDeadline = undefined;
    this.clearWallTimer();
    this.addEvent('run-restored', { message: `Swarm run ${this.runId} restored from checkpoint.` });
    this.publish();
  }

  private restoreTask(base: SwarmTaskState, saved: SwarmTaskState): SwarmTaskState {
    const rawStatus = TASK_STATUSES.includes(saved.status) ? saved.status : 'queued';
    const status: SwarmTaskStatus = rawStatus === 'running' ? 'queued' : rawStatus;
    const rawAttempts = Number.isInteger(saved.attempts) ? Math.max(0, saved.attempts) : 0;
    const restored: SwarmTaskState = {
      ...base,
      agentId: typeof saved.agentId === 'string' && saved.agentId.trim() ? saved.agentId : base.agentId,
      status,
      attempts: rawStatus === 'running' ? Math.max(0, rawAttempts - 1) : rawAttempts,
      maxAttempts: Number.isInteger(saved.maxAttempts) && saved.maxAttempts >= 1 ? Math.min(10, saved.maxAttempts) : base.maxAttempts,
      errors: Array.isArray(saved.errors) ? saved.errors.map((entry) => scrubSwarmText(entry)) : [],
      timeoutMs: Number.isFinite(saved.timeoutMs) && saved.timeoutMs > 0 ? saved.timeoutMs : base.timeoutMs,
      estimatedUsage: estimateOf(saved.estimatedUsage ?? base.estimatedUsage),
      nextRetryAt: undefined,
    };
    if (status !== 'queued') {
      if (saved.startedAt !== undefined) restored.startedAt = saved.startedAt;
      if (saved.finishedAt !== undefined) restored.finishedAt = saved.finishedAt;
      if (saved.error) restored.error = scrubSwarmText(saved.error);
      if (saved.result !== undefined) restored.result = saved.result;
    }
    return restored;
  }

  private buildCheckpoint(): SwarmCheckpoint {
    const at = this.now();
    const tasks = [...this.tasks.values()].map((task) => {
      if (task.status !== 'running') return copyTask(task);
      // An in-flight attempt was not completed, so it will be attempted again after restore.
      return {
        ...copyTask(task), status: 'queued' as const, attempts: Math.max(0, task.attempts - 1),
        error: undefined, result: undefined, startedAt: undefined, finishedAt: undefined, nextRetryAt: undefined,
      };
    });
    return {
      schema: SWARM_CHECKPOINT_SCHEMA,
      runId: this.runId,
      savedAt: at,
      status: this.status,
      paused: this.paused,
      config: this.config,
      agents: [...this.agents.values()].map(copyAgent),
      tasks,
      blackboard: this.blackboard.list(),
      budgetUsed: this.budget.snapshot(at).used,
      logs: this.logs.map((entry) => ({ ...entry })),
      counters: { ...this.seq },
      ...(this.startedAt !== undefined ? { startedAt: this.startedAt } : {}),
      ...(this.finishedAt !== undefined ? { finishedAt: this.finishedAt } : {}),
    };
  }

  private async executeLoop(): Promise<SwarmRunSummary> {
    while (true) {
      if (this.aborted || this.haltReason) break;
      this.blockDependents();
      if (this.paused) {
        const hasWork = [...this.tasks.values()].some((task) => task.status === 'queued' || task.status === 'running');
        if (!hasWork) break;
        if (this.active.size === 0) { await this.waitForResume(); continue; }
        await this.waitForAnyActive();
        continue;
      }
      try {
        this.budget.check();
      } catch (error) {
        this.haltForBudget(error);
        break;
      }
      this.launchReadyTasks();
      if (this.haltReason) break;
      if (this.active.size === 0) break;
      await this.waitForAnyActive();
    }
    await Promise.allSettled([...this.active.values()].map((job) => job.promise));
    this.finishRun();
    return this.summary();
  }

  private launchReadyTasks(): void {
    while (this.active.size < this.config.limits.maxWorkers) {
      const worker = this.workers.find((item) => item.status === 'idle');
      if (!worker) return;
      const next = [...this.tasks.values()].find((task) =>
        task.status === 'queued' && task.dependsOn.every((dep) => this.tasks.get(dep)?.status === 'done'));
      if (!next) return;
      try {
        this.budget.check();
      } catch (error) {
        this.haltForBudget(error);
        return;
      }
      this.startTask(next, worker);
    }
  }

  private startTask(task: SwarmTaskState, worker: SwarmWorkerState): void {
    const now = this.now();
    const stopController = new AbortController();
    const job: ActiveJob = { taskId: task.id, workerId: worker.id, stopController, promise: Promise.resolve() };
    this.active.set(task.id, job);
    task.status = 'running';
    task.error = undefined;
    task.nextRetryAt = undefined;
    task.finishedAt = undefined;
    task.startedAt = task.startedAt ?? now;
    worker.status = 'running';
    worker.taskId = task.id;
    worker.startedAt = now;
    this.emit('task-start', { taskId: task.id, agentId: task.agentId, workerId: worker.id, message: `Task "${task.id}" started on ${worker.id}.` });
    const work = this.runTask(task, job);
    job.promise = work.finally(() => {
      this.active.delete(task.id);
      if (worker.taskId === task.id) { worker.status = 'idle'; worker.taskId = undefined; worker.startedAt = undefined; }
      this.publish();
    });
  }

  private async runTask(task: SwarmTaskState, job: ActiveJob): Promise<void> {
    for (let attempt = task.attempts + 1; attempt <= task.maxAttempts; attempt += 1) {
      if (this.aborted || this.stopReason) {
        if (task.status !== 'cancelled') this.markTerminal(task, 'cancelled', this.stopReason ?? 'Stopped.');
        return;
      }
      if (this.haltReason) {
        if (!TERMINAL_STATUSES.includes(task.status)) this.markTerminal(task, 'blocked', this.haltReason);
        return;
      }
      const agent = this.agents.get(task.agentId);
      if (!agent) { this.markTerminal(task, 'failed', `Agent "${task.agentId}" was not found.`); return; }
      task.attempts = attempt;
      task.status = 'running';
      task.error = undefined;
      this.emit('task-attempt', {
        taskId: task.id, agentId: agent.id, workerId: job.workerId,
        message: `Task "${task.id}" attempt ${attempt} of ${task.maxAttempts}.`, data: { attempt, maxAttempts: task.maxAttempts },
      });
      try {
        const output = await this.executeAttempt({ task, agent, job, attempt });
        task.result = output;
        this.markTerminal(task, 'done');
        return;
      } catch (error) {
        if (await this.handleAttemptFailure({ task, agent, job, attempt, error })) continue;
        return;
      }
    }
  }

  private failureStoppedEarly(task: SwarmTaskState, job: ActiveJob, error: unknown): boolean {
    const isAbort = error instanceof SwarmAbortError;
    if (this.aborted || this.stopReason) {
      if ((task.status as SwarmTaskStatus) !== 'cancelled') this.markTerminal(task, 'cancelled', this.stopReason ?? 'Stopped.');
      return true;
    }
    if (this.haltReason && (isAbort || job.stopController.signal.aborted)) {
      if (!TERMINAL_STATUSES.includes(task.status)) this.markTerminal(task, 'blocked', this.haltReason);
      return true;
    }
    return false;
  }

  private canRetryTask({ error, task, job, attempt }: {
    error: unknown; task: SwarmTaskState; job: ActiveJob; attempt: number;
  }): boolean {
    const nonRetryable = error instanceof SwarmPermissionError || error instanceof SwarmConfigError ||
      error instanceof SwarmMemoryError || error instanceof SwarmGraphError;
    return !nonRetryable && attempt < task.maxAttempts && !this.aborted && !this.haltReason && !job.stopController.signal.aborted;
  }

  private resumeAfterRetryWait(task: SwarmTaskState, job: ActiveJob): boolean {
    if (this.aborted || this.stopReason) {
      if ((task.status as SwarmTaskStatus) !== 'cancelled') this.markTerminal(task, 'cancelled', this.stopReason ?? 'Stopped.');
      return false;
    }
    if (this.haltReason) {
      if (!TERMINAL_STATUSES.includes(task.status)) this.markTerminal(task, 'blocked', this.haltReason);
      return false;
    }
    if (job.stopController.signal.aborted) {
      if (!TERMINAL_STATUSES.includes(task.status)) this.markTerminal(task, 'blocked', 'Task stopped.');
      return false;
    }
    task.nextRetryAt = undefined;
    return true;
  }

  /** Returns true only when the task should retry. */
  private async handleAttemptFailure({ task, agent, job, attempt, error }: {
    task: SwarmTaskState; agent: SwarmAgentState; job: ActiveJob; attempt: number; error: unknown;
  }): Promise<boolean> {
    if (this.failureStoppedEarly(task, job, error)) return false;
    const message = errorMessage(error);
    task.errors.push(message);
    task.error = message;
    if (error instanceof SwarmBudgetError) {
      this.markTerminal(task, 'failed', message);
      this.haltForBudget(error);
      return false;
    }
    if (!this.canRetryTask({ error, task, job, attempt })) { this.markTerminal(task, 'failed', message); return false; }
    const delay = retryDelayMs(attempt, this.config.retries);
    task.nextRetryAt = this.now() + delay;
    task.status = 'running';
    const suffix = delay > 0 ? ` Retrying in ${delay} ms.` : '';
    this.emit('task-retry', {
      taskId: task.id, agentId: agent.id, workerId: job.workerId,
      message: `Task "${task.id}" attempt ${attempt} failed: ${message}${suffix}.`,
      data: { attempt, nextAttempt: attempt + 1, delayMs: delay },
    });
    try {
      await this.sleep(delay, job.stopController.signal);
    } catch { /* stop or pause cancel wakes the retry wait */ }
    return this.resumeAfterRetryWait(task, job);
  }

  private async executeAttempt({ task, agent, job, attempt }: {
    task: SwarmTaskState; agent: SwarmAgentState; job: ActiveJob; attempt: number;
  }): Promise<unknown> {
    const attemptController = new AbortController();
    job.currentAttempt = attemptController;
    const onStop = () => attemptController.abort();
    if (job.stopController.signal.aborted) attemptController.abort();
    else job.stopController.signal.addEventListener('abort', onStop, { once: true });
    const timeoutMs = task.timeoutMs ?? this.config.limits.taskTimeoutMs;
    const stagedAgents = new Map<string, SwarmAgentState>();
    const stagedBoard = new SwarmBlackboard();
    stagedBoard.restore(this.blackboard.list());
    const stagedWrites: SwarmMemoryEntry[] = [];
    try {
      const context = this.makeContext({ task, agent, attempt, signal: attemptController.signal, stagedAgents, stagedBoard, stagedWrites });
      const execution = Promise.resolve().then(() => this.executor.execute(task, context));
      const result = await awaitAttempt(execution, {
        signal: attemptController.signal, timeoutMs, taskId: task.id,
        onTimeout: () => { if (!attemptController.signal.aborted) attemptController.abort(); },
      });
      if (result?.spawnAgents) {
        for (const spec of result.spawnAgents) this.stageAgent(spec, agent.id, stagedAgents);
      }
      if (result?.memoryWrites) {
        for (const write of result.memoryWrites) {
          stagedWrites.push(stagedBoard.write({ ...write, ownerId: agent.id, taskId: task.id, agentId: agent.id, at: this.now() }));
        }
      }
      if (result?.usage) this.recordUsage(result.usage);
      this.budget.check();
      this.commitStaged(stagedAgents, stagedBoard, stagedWrites);
      return result?.output !== undefined ? result.output : result?.result;
    } finally {
      job.stopController.signal.removeEventListener('abort', onStop);
      if (job.currentAttempt === attemptController) job.currentAttempt = undefined;
    }
  }

  private commitStaged(stagedAgents: Map<string, SwarmAgentState>, stagedBoard: SwarmBlackboard, stagedWrites: SwarmMemoryEntry[]): void {
    if (stagedAgents.size > 0) this.commitAgents(stagedAgents);
    if (stagedWrites.length === 0) return;
    this.blackboard.restore(stagedBoard.list());
    for (const entry of stagedWrites) {
      this.addEvent('memory-write', {
        taskId: entry.taskId, agentId: entry.ownerId, message: `Memory updated: ${entry.namespace}/${entry.key}.`,
        data: { namespace: entry.namespace, key: entry.key },
      });
    }
    this.publish();
  }

  private makeContext({ task, agent, attempt, signal, stagedAgents, stagedBoard, stagedWrites }: {
    task: SwarmTaskState; agent: SwarmAgentState; attempt: number; signal: AbortSignal;
    stagedAgents: Map<string, SwarmAgentState>; stagedBoard: SwarmBlackboard; stagedWrites: SwarmMemoryEntry[];
  }): SwarmExecutorContext {
    const assertActive = () => {
      if (signal.aborted) throw new SwarmAbortError('Task stopped.');
    };
    return {
      runId: this.runId,
      task,
      agent,
      attempt,
      signal,
      now: this.now,
      log: (message, level = 'info') => {
        if (signal.aborted) return;
        const clean = scrubSwarmText(message);
        this.addLog(level, clean, { taskId: task.id, agentId: agent.id });
        this.addEvent('log', { taskId: task.id, agentId: agent.id, message: clean });
        this.publish();
      },
      recordUsage: (usage) => { assertActive(); this.recordUsage(usage); },
      callTool: async (toolName, args) => {
        assertActive();
        const allowed = agent.allowedTools.includes('*') || agent.allowedTools.includes(toolName);
        if (!allowed) throw new SwarmPermissionError(`Agent "${agent.id}" is not allowed to use tool "${toolName}".`);
        if (!this.toolRunner) throw new SwarmPermissionError(`No tool runner is available for tool "${toolName}".`);
        this.recordUsage({ toolCalls: 1 });
        this.addLog('info', `Tool "${toolName}" called.`, { taskId: task.id, agentId: agent.id });
        this.publish();
        return this.toolRunner.run(toolName, args, { signal, agent, task });
      },
      readMemory: (namespace, key) => stagedBoard.read(namespace, key),
      writeMemory: (namespace, key, value) => {
        assertActive();
        const entry = stagedBoard.write({ namespace, key, value, ownerId: agent.id, taskId: task.id, agentId: agent.id, at: this.now() });
        stagedWrites.push(entry);
        return entry;
      },
      spawnAgent: (spec) => { assertActive(); return copyAgent(this.stageAgent(spec, agent.id, stagedAgents)); },
    };
  }

  private recordUsage(usage: SwarmUsageEstimate): void {
    let failure: unknown;
    try {
      this.budget.add(usage);
    } catch (error) { failure = error; }
    const snapshot = this.budget.snapshot(this.now());
    this.addEvent('budget-updated', {
      message: `Budget used: ${snapshot.used.tokens} tokens, ${snapshot.used.costUsd} cost, ${snapshot.used.toolCalls} tool calls.`,
      data: { tokens: snapshot.used.tokens, costUsd: snapshot.used.costUsd, toolCalls: snapshot.used.toolCalls, wallMs: snapshot.used.wallMs, exceeded: snapshot.exceeded ?? null },
    });
    this.publish();
    if (failure) throw failure;
  }

  private markTerminal(task: SwarmTaskState, status: SwarmTaskStatus, error?: string): void {
    task.status = status;
    task.error = error ? scrubSwarmText(error) : undefined;
    task.finishedAt = this.now();
    task.nextRetryAt = undefined;
    const message = status === 'done' ? `Task "${task.id}" finished.` : (task.error ?? `Task "${task.id}" ${status}.`);
    this.emit(`task-${status}`, { taskId: task.id, agentId: task.agentId, message });
  }

  private blockDependents(): void {
    let changed = true;
    while (changed) {
      changed = false;
      for (const task of this.tasks.values()) {
        if (task.status !== 'queued') continue;
        const failedDep = task.dependsOn.find((dep) => {
          const status = this.tasks.get(dep)?.status;
          return status === 'failed' || status === 'blocked' || status === 'cancelled';
        });
        if (!failedDep) continue;
        this.markTerminal(task, 'blocked', `Dependency "${failedDep}" did not finish.`);
        changed = true;
      }
    }
  }

  private haltForBudget(error: unknown): void {
    const message = errorMessage(error);
    if (this.haltReason) return;
    this.haltReason = message;
    this.budget.markExceeded(message);
    for (const task of this.tasks.values()) {
      if (task.status === 'queued') this.markTerminal(task, 'blocked', message);
    }
    for (const job of this.active.values()) {
      job.stopController.abort();
      job.currentAttempt?.abort();
    }
    this.wakeResumeWaiters();
    this.addLog('error', `Swarm run halted: ${message}`);
    this.addEvent('budget-exceeded', { message, data: { reason: message } });
    this.publish();
  }

  private clearWallTimer(): void {
    if (this.wallTimer !== undefined) {
      clearTimeout(this.wallTimer);
      this.wallTimer = undefined;
    }
  }

  private scheduleWallTimer(): void {
    this.clearWallTimer();
    if (this.wallDeadline === undefined) return;
    if (this.status !== 'running' && this.status !== 'paused') return;
    const remaining = this.wallDeadline - this.now();
    const delay = Math.max(0, Math.min(remaining, MAX_TIMER_MS));
    this.wallTimer = setTimeout(() => {
      this.wallTimer = undefined;
      if (this.wallDeadline === undefined) return;
      if (this.status !== 'running' && this.status !== 'paused') return;
      if (this.wallDeadline - this.now() > MAX_TIMER_MS) {
        this.scheduleWallTimer();
        return;
      }
      try {
        this.budget.check(Math.max(this.now(), this.wallDeadline) + 1);
      } catch (error) {
        if (error instanceof SwarmBudgetError) this.haltForBudget(error);
        return;
      }
      this.scheduleWallTimer();
    }, delay);
  }

  private finishRun(): void {
    this.clearWallTimer();
    this.wallDeadline = undefined;
    if (this.stopReason) {
      if (this.status !== 'stopped') { this.status = 'stopped'; this.finishedAt = this.now(); }
      this.publish();
      return;
    }
    const now = this.now();
    for (const task of this.tasks.values()) {
      if (task.status === 'queued' || task.status === 'running') {
        this.markTerminal(task, 'blocked', this.haltReason ?? 'Run ended before this task could start.');
      }
    }
    const failed = [...this.tasks.values()].find((task) => task.status === 'failed');
    const blocked = [...this.tasks.values()].some((task) => task.status === 'blocked');
    this.status = failed || blocked || this.haltReason ? 'failed' : 'done';
    this.paused = false;
    this.finishedAt = now;
    if (this.status === 'failed') {
      this.runError = this.haltReason ?? failed?.error ?? 'One or more tasks did not finish.';
      this.addLog('error', `Swarm run failed: ${this.runError}`);
      this.addEvent('run-failed', { message: this.runError });
    } else {
      this.addLog('info', `Swarm run ${this.runId} finished.`);
      this.addEvent('run-done', { message: `Swarm run ${this.runId} finished.` });
    }
    this.publish();
  }

  private async waitForAnyActive(): Promise<void> {
    const jobs = [...this.active.values()].map((job) => job.promise);
    if (jobs.length > 0) await Promise.race(jobs);
  }

  private waitForResume(): Promise<void> {
    return new Promise((resolve) => { this.resumeWaiters.push(resolve); });
  }

  private wakeResumeWaiters(): void {
    const waiters = this.resumeWaiters;
    this.resumeWaiters = [];
    for (const resolve of waiters) resolve();
  }

  private addLog(level: SwarmLogEntry['level'], message: string, meta: { taskId?: string; agentId?: string } = {}): void {
    this.seq.log += 1;
    this.logs.push({
      seq: this.seq.log, at: this.now(), level, message: scrubSwarmText(message),
      ...(meta.taskId ? { taskId: meta.taskId } : {}), ...(meta.agentId ? { agentId: meta.agentId } : {}),
    });
    if (this.logs.length > MAX_LOGS) this.logs = this.logs.slice(-MAX_LOGS);
  }

  private addEvent(type: string, info: { taskId?: string; agentId?: string; workerId?: string; message?: string; data?: Record<string, unknown> } = {}): void {
    this.seq.event += 1;
    const message = info.message ? scrubSwarmText(info.message) : undefined;
    const data = info.data ? scrubSwarmValue(info.data) as Record<string, unknown> : undefined;
    this.events.push({
      seq: this.seq.event, at: this.now(), type,
      ...(info.taskId ? { taskId: info.taskId } : {}),
      ...(info.agentId ? { agentId: info.agentId } : {}),
      ...(info.workerId ? { workerId: info.workerId } : {}),
      ...(message ? { message } : {}),
      ...(data ? { data } : {}),
    });
    if (this.events.length > MAX_EVENTS) this.events = this.events.slice(-MAX_EVENTS);
  }

  private emit(type: string, info: { taskId?: string; agentId?: string; workerId?: string; message?: string; data?: Record<string, unknown> } = {}): void {
    this.addEvent(type, info);
    if (info.message) this.addLog(eventLevel(type), info.message, { taskId: info.taskId, agentId: info.agentId });
    this.publish();
  }

  private publish(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.getState();
    for (const listener of [...this.listeners]) {
      try { listener(snapshot); } catch { /* a monitor listener must not break the run */ }
    }
  }

  private summary(): SwarmRunSummary {
    const at = this.finishedAt ?? this.now();
    const durationMs = Math.max(0, at - (this.startedAt ?? at));
    return {
      runId: this.runId,
      status: this.status,
      tasks: summaryCounts(this.tasks.values()),
      budget: this.budget.snapshot(at),
      durationMs,
      ...(this.runError ? { error: this.runError } : {}),
    };
  }
}

export function swarmBudgetSnapshot(limits: Partial<SwarmUsage> | undefined, used: SwarmUsageEstimate = {}): SwarmBudgetSnapshot {
  const tracker = new SwarmBudgetTracker(limits, () => 0, { ...used, wallMs: used.wallMs ?? 0, tokens: used.tokens ?? 0, costUsd: used.costUsd ?? 0, toolCalls: used.toolCalls ?? 0 });
  return tracker.snapshot(0);
}

export type { SwarmLimits };
