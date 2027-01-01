/** Resolves and validates swarm configuration before any worker starts. */
import { DEFAULT_SWARM_BUDGET, estimateOf, resolveSwarmBudget } from './budget';
import { SwarmConfigError } from './errors';
import { DEFAULT_RETRY_CONFIG, maxAttemptsFor } from './retry';
import { validateTaskGraph } from './taskGraph';
import type {
  ResolvedSwarmConfig, SwarmAgentSpec, SwarmAgentState, SwarmLimits, SwarmRetryConfig, SwarmRunConfig, SwarmTask, SwarmTaskState,
} from './types';

export const DEFAULT_SWARM_LIMITS: SwarmLimits = { maxWorkers: 2, maxDepth: 4, maxTasks: 200, taskTimeoutMs: 10 * 60 * 1000 };
const ID_PATTERN = /^[A-Za-z0-9_.:-]+$/;
let fallbackRunCounter = 0;

export function cleanSwarmId(value: unknown, label: string, max = 120): string {
  const id = typeof value === 'string' ? value.trim() : '';
  if (!id || id.length > max || !ID_PATTERN.test(id)) throw new SwarmConfigError(`Invalid ${label}. Use letters, digits, dot, colon, dash or underscore.`);
  return id;
}

export function cleanAgentState(spec: SwarmAgentSpec, depth: number, at: number): SwarmAgentState {
  const id = cleanSwarmId(spec?.id, 'agent id');
  const prompt = typeof spec?.prompt === 'string' ? spec.prompt.trim() : '';
  if (!prompt) throw new SwarmConfigError(`Agent "${id}" needs a prompt.`);
  if (!Number.isFinite(depth) || depth < 0) throw new SwarmConfigError(`Agent "${id}" has an invalid depth.`);
  const tools = Array.isArray(spec.allowedTools) ? Array.from(new Set(spec.allowedTools.map((tool) => String(tool).trim()).filter(Boolean))) : [];
  return {
    id,
    name: (typeof spec.name === 'string' && spec.name.trim()) || id,
    prompt,
    ...(typeof spec.model === 'string' && spec.model.trim() ? { model: spec.model.trim() } : {}),
    allowedTools: tools,
    depth,
    ...(typeof spec.parentId === 'string' && spec.parentId.trim() ? { parentId: spec.parentId.trim() } : {}),
    createdAt: at,
  };
}

export function normalizeSwarmTask(task: SwarmTask, defaultAgentId: string): SwarmTask {
  if (!task || typeof task !== 'object') throw new SwarmConfigError('Each task must be an object.');
  const id = cleanSwarmId(task.id, 'task id');
  if (task.dependsOn !== undefined && !Array.isArray(task.dependsOn)) throw new SwarmConfigError(`Task "${id}" has an invalid dependency list.`);
  if (task.timeoutMs !== undefined && (!Number.isFinite(task.timeoutMs) || task.timeoutMs <= 0)) throw new SwarmConfigError(`Task "${id}" has an invalid timeout.`);
  if (task.retries !== undefined && (!Number.isFinite(task.retries) || task.retries < 0 || !Number.isInteger(task.retries))) throw new SwarmConfigError(`Task "${id}" has an invalid retry count.`);
  const agentId = typeof task.agentId === 'string' && task.agentId.trim() ? cleanSwarmId(task.agentId, 'task agent id') : defaultAgentId;
  return {
    ...task,
    id,
    title: (typeof task.title === 'string' && task.title.trim()) || id,
    prompt: typeof task.prompt === 'string' ? task.prompt : '',
    agentId,
    dependsOn: Array.from(new Set(task.dependsOn ?? [])),
    estimatedUsage: estimateOf(task.estimatedUsage),
  };
}

export interface TaskStateInput {
  task: SwarmTask;
  defaultAgentId: string;
  retries: SwarmRetryConfig;
  timeoutMs: number;
}

export function taskStateFor({ task, defaultAgentId, retries, timeoutMs }: TaskStateInput): SwarmTaskState {
  const normalized = normalizeSwarmTask(task, defaultAgentId);
  return {
    id: normalized.id,
    title: normalized.title ?? normalized.id,
    prompt: normalized.prompt ?? '',
    agentId: normalized.agentId ?? defaultAgentId,
    dependsOn: normalized.dependsOn ?? [],
    ...(normalized.input !== undefined ? { input: normalized.input } : {}),
    status: 'queued',
    attempts: 0,
    maxAttempts: maxAttemptsFor(normalized.retries, retries),
    errors: [],
    timeoutMs: normalized.timeoutMs ?? timeoutMs,
    estimatedUsage: estimateOf(normalized.estimatedUsage),
  };
}

function resolveLimits(input: Partial<SwarmLimits> | undefined): SwarmLimits {
  const limits: SwarmLimits = { ...DEFAULT_SWARM_LIMITS, ...(input ?? {}) };
  if (!Number.isInteger(limits.maxWorkers) || limits.maxWorkers < 1) throw new SwarmConfigError('maxWorkers must be at least 1.');
  if (!Number.isInteger(limits.maxDepth) || limits.maxDepth < 0) throw new SwarmConfigError('maxDepth must be a non-negative whole number.');
  if (!Number.isInteger(limits.maxTasks) || limits.maxTasks < 1) throw new SwarmConfigError('maxTasks must be at least 1.');
  if (!Number.isFinite(limits.taskTimeoutMs) || limits.taskTimeoutMs <= 0) throw new SwarmConfigError('taskTimeoutMs must be positive.');
  return limits;
}

function resolveRetries(input: Partial<SwarmRetryConfig> | undefined): SwarmRetryConfig {
  const retries: SwarmRetryConfig = { ...DEFAULT_RETRY_CONFIG, ...(input ?? {}) };
  if (!Number.isInteger(retries.maxRetries) || retries.maxRetries < 0) throw new SwarmConfigError('maxRetries must be a non-negative whole number.');
  if (!Number.isFinite(retries.baseDelayMs) || retries.baseDelayMs < 0) throw new SwarmConfigError('baseDelayMs must be zero or more.');
  if (!Number.isFinite(retries.maxDelayMs) || retries.maxDelayMs < 0) throw new SwarmConfigError('maxDelayMs must be zero or more.');
  return retries;
}

function defaultAgentFor(config: SwarmRunConfig, defaultId: string) {
  const model = config.defaultAgent?.model ?? config.defaultModel;
  return {
    id: defaultId,
    name: (config.defaultAgent?.name ?? 'Lead').trim() || 'Lead',
    prompt: (config.defaultAgent?.prompt ?? 'Complete the assigned task.').trim() || 'Complete the assigned task.',
    ...(model ? { model } : {}),
    allowedTools: Array.from(new Set(config.defaultAgent?.allowedTools ?? config.defaultTools ?? [])),
  };
}

function resolveAgents({ config, defaultAgent, limits, at }: {
  config: SwarmRunConfig; defaultAgent: ReturnType<typeof defaultAgentFor>; limits: SwarmLimits; at: number;
}): SwarmAgentSpec[] {
  const agents: SwarmAgentSpec[] = [];
  const seen = new Set<string>();
  for (const spec of config.agents ?? []) {
    const id = cleanSwarmId(spec?.id, 'agent id');
    if (seen.has(id)) throw new SwarmConfigError(`Agent id "${id}" is used more than once.`);
    const depth = spec.depth ?? 0;
    if (!Number.isInteger(depth) || depth < 0 || depth > limits.maxDepth) throw new SwarmConfigError(`Agent "${id}" has depth ${depth}, above maxDepth ${limits.maxDepth}.`);
    cleanAgentState(spec, depth, at);
    seen.add(id);
    agents.push({ ...spec, id, depth, allowedTools: spec.allowedTools ?? [] });
  }
  if (!seen.has(defaultAgent.id)) {
    const spec = { ...defaultAgent, depth: 0 };
    cleanAgentState(spec, 0, at);
    agents.unshift(spec);
  }
  return agents;
}

export function resolveSwarmConfig(config: SwarmRunConfig, at = Date.now()): ResolvedSwarmConfig {
  if (!config || typeof config !== 'object') throw new SwarmConfigError('Swarm configuration is missing.');
  if (!Array.isArray(config.tasks)) throw new SwarmConfigError('Swarm tasks must be a list.');
  validateTaskGraph(config.tasks);
  const limits = resolveLimits(config.limits);
  if (config.tasks.length > limits.maxTasks) throw new SwarmConfigError(`Task count ${config.tasks.length} exceeds maxTasks ${limits.maxTasks}.`);
  const budget = resolveSwarmBudget({ ...DEFAULT_SWARM_BUDGET, ...(config.budget ?? {}) });
  const retries = resolveRetries(config.retries);
  const defaultId = cleanSwarmId(config.defaultAgent?.id ?? 'default', 'default agent id');
  const defaultAgent = defaultAgentFor(config, defaultId);
  const agents = resolveAgents({ config, defaultAgent, limits, at });
  const tasks = config.tasks.map((task) => normalizeSwarmTask(task, defaultId));
  const runId = cleanSwarmId(config.runId ?? `swarm-${at}-${++fallbackRunCounter}`, 'run id');
  return { runId, tasks, agents, defaultAgent, limits, budget, retries };
}
