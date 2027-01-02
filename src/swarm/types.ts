/** Shared types for the Atlas swarm runtime. Pure data only so checkpoints and snapshots can be serialized. */

export type SwarmTaskStatus = 'queued' | 'running' | 'blocked' | 'failed' | 'done' | 'cancelled';
export type SwarmRunStatus = 'idle' | 'running' | 'paused' | 'done' | 'failed' | 'stopped';

export interface SwarmUsage {
  tokens: number;
  costUsd: number;
  toolCalls: number;
  wallMs: number;
}

export type SwarmUsageEstimate = Partial<SwarmUsage>;
export type SwarmBudget = SwarmUsage;

export interface SwarmLimits {
  maxWorkers: number;
  maxDepth: number;
  maxTasks: number;
  taskTimeoutMs: number;
}

export interface SwarmRetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface SwarmTask {
  id: string;
  title?: string;
  prompt?: string;
  agentId?: string;
  dependsOn?: string[];
  input?: unknown;
  timeoutMs?: number;
  retries?: number;
  estimatedUsage?: SwarmUsageEstimate;
}

export interface SwarmAgentSpec {
  id: string;
  name: string;
  prompt: string;
  model?: string;
  allowedTools?: string[];
  /** Root agents are depth 0; spawned children add one level. */
  depth?: number;
  parentId?: string;
}

export interface SwarmAgentState {
  id: string;
  name: string;
  prompt: string;
  model?: string;
  allowedTools: string[];
  depth: number;
  parentId?: string;
  createdAt: number;
}

export interface SwarmRunConfig {
  runId?: string;
  tasks: SwarmTask[];
  agents?: SwarmAgentSpec[];
  defaultAgent?: Partial<SwarmAgentSpec>;
  limits?: Partial<SwarmLimits>;
  budget?: Partial<SwarmBudget>;
  retries?: Partial<SwarmRetryConfig>;
  defaultModel?: string;
  defaultTools?: string[];
}

export interface ResolvedSwarmConfig {
  runId: string;
  tasks: SwarmTask[];
  agents: SwarmAgentSpec[];
  defaultAgent: { id: string; name: string; prompt: string; model?: string; allowedTools: string[] };
  limits: SwarmLimits;
  budget: SwarmBudget;
  retries: SwarmRetryConfig;
}

export interface SwarmTaskState {
  id: string;
  title: string;
  prompt: string;
  agentId: string;
  dependsOn: string[];
  input?: unknown;
  status: SwarmTaskStatus;
  attempts: number;
  maxAttempts: number;
  errors: string[];
  error?: string;
  result?: unknown;
  startedAt?: number;
  finishedAt?: number;
  nextRetryAt?: number;
  timeoutMs: number;
  estimatedUsage: SwarmUsage;
}

export interface SwarmWorkerState {
  id: string;
  index: number;
  status: 'idle' | 'running';
  taskId?: string;
  startedAt?: number;
}

export interface SwarmMemoryWrite {
  namespace: string;
  key: string;
  value: unknown;
}

export interface SwarmMemoryProvenance {
  agentId: string;
  taskId: string;
  at: number;
}

export interface SwarmMemoryEntry {
  namespace: string;
  key: string;
  value: unknown;
  ownerId: string;
  taskId: string;
  provenance: SwarmMemoryProvenance;
  updatedAt: number;
}

export interface SwarmLogEntry {
  seq: number;
  at: number;
  level: 'info' | 'warn' | 'error';
  message: string;
  taskId?: string;
  agentId?: string;
}

export interface SwarmEvent {
  seq: number;
  at: number;
  type: string;
  taskId?: string;
  agentId?: string;
  workerId?: string;
  message?: string;
  data?: Record<string, unknown>;
}

export interface SwarmBudgetSnapshot {
  limits: SwarmBudget;
  used: SwarmUsage;
  remaining: SwarmUsage;
  exceeded?: string;
}

export interface SwarmCheckpointState {
  status: 'idle' | 'saving' | 'saved' | 'error';
  key?: string;
  savedAt?: number;
  error?: string;
}

export interface SwarmCheckpoint {
  schema: 'atlas.swarm.checkpoint.v1';
  runId: string;
  savedAt: number;
  status: SwarmRunStatus;
  paused: boolean;
  config: ResolvedSwarmConfig;
  agents: SwarmAgentState[];
  tasks: SwarmTaskState[];
  blackboard: SwarmMemoryEntry[];
  budgetUsed: SwarmUsage;
  logs: SwarmLogEntry[];
  counters: { agent: number; log: number; event: number };
  startedAt?: number;
  finishedAt?: number;
}

export interface SwarmSnapshot {
  runId: string;
  status: SwarmRunStatus;
  paused: boolean;
  config: ResolvedSwarmConfig;
  agents: SwarmAgentState[];
  tasks: SwarmTaskState[];
  workers: SwarmWorkerState[];
  budget: SwarmBudgetSnapshot;
  progress: { completed: number; total: number; percent: number };
  memory: { entries: number; namespaces: string[] };
  logs: SwarmLogEntry[];
  events: SwarmEvent[];
  checkpoint: SwarmCheckpointState;
  startedAt?: number;
  finishedAt?: number;
  error?: string;
}

export interface SwarmTaskCounts {
  queued: number;
  running: number;
  blocked: number;
  failed: number;
  done: number;
  cancelled: number;
}

export interface SwarmRunSummary {
  runId: string;
  status: SwarmRunStatus;
  tasks: SwarmTaskCounts;
  budget: SwarmBudgetSnapshot;
  durationMs: number;
  error?: string;
}

export interface SwarmCheckpointStorage {
  save(key: string, value: string): Promise<void>;
  load(key: string): Promise<string | null>;
  remove?(key: string): Promise<void>;
}

export interface SwarmToolRunner {
  run(toolName: string, args: unknown, context: { signal: AbortSignal; agent: SwarmAgentState; task: SwarmTaskState }): Promise<unknown>;
}

export interface SwarmExecutorContext {
  runId: string;
  task: SwarmTaskState;
  agent: SwarmAgentState;
  attempt: number;
  signal: AbortSignal;
  now: () => number;
  log: (message: string, level?: SwarmLogEntry['level']) => void;
  recordUsage: (usage: SwarmUsageEstimate) => void;
  callTool: (toolName: string, args?: unknown) => Promise<unknown>;
  readMemory: (namespace: string, key: string) => SwarmMemoryEntry | undefined;
  writeMemory: (namespace: string, key: string, value: unknown) => SwarmMemoryEntry;
  spawnAgent: (spec: SwarmAgentSpec) => SwarmAgentState;
}

export interface SwarmTaskResult {
  output?: unknown;
  /** Alias kept for executors that call their return value a result. */
  result?: unknown;
  usage?: SwarmUsageEstimate;
  memoryWrites?: SwarmMemoryWrite[];
  spawnAgents?: SwarmAgentSpec[];
}

export interface SwarmExecutor {
  execute(task: SwarmTaskState, context: SwarmExecutorContext): Promise<SwarmTaskResult | void>;
}

export interface SwarmRuntimeOptions {
  storage?: SwarmCheckpointStorage;
  checkpointKey?: string;
  tools?: SwarmToolRunner;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}
