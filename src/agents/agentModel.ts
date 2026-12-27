/**
 * Per-agent preferred model (audit AG08). An agent can name the model it wants. This module works out whether that
 * model is a downloaded local model or a model on a connected remote server, applies it when the agent is picked,
 * and records a plain fallback message when the model is not available so the person sees why another model answers.
 *
 * Teams and roles: call applyAgentModel(agentId) before each member or step turn, and read
 * useAgentModelFallbacks.getState().fallbacks[agentId] to show a fallback notice.
 */
import { create } from 'zustand';
import { routeSharedModel } from '../services/shared';
import { getAgentModelRuntime, type AgentModelRef, type ModelWorld } from './agentModelRuntime';
export type { AgentModelRef, LocalModelLike, ModelWorld, RemoteModelLike, RemoteServerLike } from './agentModelRuntime';

export interface AgentModelPlan {
  agentId: string;
  agentName: string;
  preferredModelId: string | null;
  kind: 'none' | 'local' | 'remote' | 'missing';
  available: boolean;
  remoteServerId: string | null;
  /** Set when the preferred model cannot be used; the current model stays selected. */
  fallbackMessage: string | null;
}

interface AgentModelDeps {
  world?: ModelWorld;
  setLocal?: (modelId: string) => void;
  setRemote?: (serverId: string, modelId: string) => Promise<void> | void;
  /** When the caller routes remote models per turn, remote plans skip the global queue and global selection. */
  concurrentRemote?: boolean;
}

const fallbackStore = () => create<{ fallbacks: Record<string, string>; setFallback: (agentId: string, message: string) => void; clearFallback: (agentId: string) => void }>()((set) => ({
  fallbacks: {},
  setFallback: (agentId, message) => set((s) => (s.fallbacks[agentId] === message ? s : { fallbacks: { ...s.fallbacks, [agentId]: message } })),
  clearFallback: (agentId) => set((s) => {
    if (!(agentId in s.fallbacks)) return s;
    const next = { ...s.fallbacks };
    delete next[agentId];
    return { fallbacks: next };
  }),
}));

/** Non-persisted fallback notices keyed by agent id. */
export const useAgentModelFallbacks = fallbackStore();

/** The live local and remote model lists, read through the registered runtime when stores are ready. */
export function currentModelWorld(): ModelWorld {
  try {
    const runtime = getAgentModelRuntime();
    if (runtime) return runtime.world();
  } catch { /* no runtime yet */ }
  return { localModels: [], currentLocalModelId: null, activeRemoteModelId: null, servers: [], discoveredModels: {} };
}

/** Find the remote server that lists this model id, if any. */
function findRemoteServer(world: ModelWorld, modelId: string): string | null {
  for (const [serverId, models] of Object.entries(world.discoveredModels)) {
    if (models.some((m) => m.id === modelId)) return serverId;
  }
  return null;
}

/** Pure: what would happen if this agent were picked now. */
export function planAgentModel(agent: AgentModelRef, world: ModelWorld): AgentModelPlan {
  const base = { agentId: agent.id, agentName: agent.name, preferredModelId: agent.modelId ?? null, remoteServerId: null };
  if (!agent.modelId) {
    return { ...base, kind: 'none', available: true, fallbackMessage: null };
  }
  // One shared model-route rule for chat, teams, roles and scheduled runs (audit H30).
  const route = routeSharedModel({
    preferredModelId: agent.modelId,
    localModelIds: world.localModels.map((m) => m.id),
    remoteModelIds: Object.values(world.discoveredModels).flatMap((models) => models.map((m) => m.id)),
  });
  if (route.kind === 'preferred-local') {
    return { ...base, kind: 'local', available: true, fallbackMessage: null };
  }
  const serverId = route.kind === 'preferred-remote' ? findRemoteServer(world, agent.modelId) : null;
  if (serverId) {
    return { ...base, kind: 'remote', available: true, remoteServerId: serverId, fallbackMessage: null };
  }
  const current = world.activeRemoteModelId
    ? `the remote model "${world.activeRemoteModelId}"`
    : world.currentLocalModelId ? `the current model "${world.currentLocalModelId}"` : 'the current model';
  return {
    ...base, kind: 'missing', available: false,
    fallbackMessage: `The preferred model "${agent.modelId}" for ${agent.name} is not downloaded and is not on a connected server. ${current} is used instead.`,
  };
}

function setFallbackFor(agentId: string, message: string | null): void {
  const store = useAgentModelFallbacks.getState();
  if (message) store.setFallback(agentId, message);
  else store.clearFallback(agentId);
}

function liveSetLocal(modelId: string): void {
  const runtime = getAgentModelRuntime();
  if (!runtime) throw new Error('Agent model runtime is not ready.');
  runtime.setLocal(modelId);
}

async function liveSetRemote(serverId: string, modelId: string): Promise<void> {
  const runtime = getAgentModelRuntime();
  if (!runtime) throw new Error('Agent model runtime is not ready.');
  await runtime.setRemote(serverId, modelId);
}

/** Resolve an agent object from an id (live store) or accept the object itself. */
function agentRef(agentOrId: string | AgentModelRef, agents?: AgentModelRef[]): AgentModelRef | undefined {
  if (typeof agentOrId !== 'string') return agentOrId;
  if (agents) return agents.find((a) => a.id === agentOrId);
  try { return getAgentModelRuntime()?.findAgent(agentOrId); } catch { return undefined; }
}

/** Apply the agent's preferred model (or record why it cannot be applied). */
export async function applyAgentModel(agentOrId: string | AgentModelRef, deps: AgentModelDeps = {}): Promise<AgentModelPlan | null> {
  const agent = agentRef(agentOrId);
  if (!agent) return null;
  const world = deps.world ?? currentModelWorld();
  const plan = planAgentModel(agent, world);
  if (plan.kind === 'none' || plan.kind === 'missing') {
    setFallbackFor(agent.id, plan.fallbackMessage);
    return plan;
  }
  if (plan.kind === 'local') {
    try {
      if (deps.setLocal) deps.setLocal(plan.preferredModelId!);
      else liveSetLocal(plan.preferredModelId!);
      setFallbackFor(agent.id, null);
    } catch (error) {
      setFallbackFor(agent.id, `The preferred model "${plan.preferredModelId}" for ${agent.name} could not be selected: ${error instanceof Error ? error.message : String(error)}`);
    }
    return plan;
  }
  try {
    const run = deps.setRemote ?? liveSetRemote;
    await run(plan.remoteServerId!, plan.preferredModelId!);
    setFallbackFor(agent.id, null);
  } catch (error) {
    setFallbackFor(agent.id, `The preferred remote model "${plan.preferredModelId}" for ${agent.name} could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
  }
  return plan;
}

/** Plan only (pure against the given world), for Teams, roles and tests. */
export function agentModelPlan(agentOrId: string | AgentModelRef, world: ModelWorld = currentModelWorld(), agents?: AgentModelRef[]): AgentModelPlan | null {
  const agent = agentRef(agentOrId, agents);
  return agent ? planAgentModel(agent, world) : null;
}

/** The fallback notice for an agent, or null when its preferred model is in use or it has none. */
export function agentModelFallback(agentId: string): string | null {
  return useAgentModelFallbacks.getState().fallbacks[agentId] ?? null;
}

/**
 * The engine/model target a member turn would use (audit N03). Local inference is one shared engine and all model
 * selection is process-wide, so turns with different targets must not overlap.
 */
export function modelTargetKey(agentOrId?: string | AgentModelRef, world: ModelWorld = currentModelWorld(), agents?: AgentModelRef[]): string {
  if (agentOrId) {
    const plan = agentModelPlan(agentOrId, world, agents);
    if (plan?.kind === 'local') return `local:${plan.preferredModelId}`;
    if (plan?.kind === 'remote') return `remote:${plan.remoteServerId}:${plan.preferredModelId}`;
    if (plan?.kind === 'missing') return 'fallback';
  }
  if (world.activeRemoteModelId) return `remote-active:${world.activeRemoteModelId}`;
  return `local:${world.currentLocalModelId ?? 'current'}`;
}

/** True when two explicit remote model targets can run at the same time: each turn routes its own server and model. */
export function targetsCanRunTogether(a: string, b: string): boolean {
  // "remote:<server>:<model>" is explicit per-turn routing. Local engines and the global "remote-active" selection stay serialized.
  return a.startsWith('remote:') && b.startsWith('remote:');
}

let modelTurnQueue: Promise<unknown> = Promise.resolve();

/** Runs one model turn after all earlier model turns finish. Every target shares this queue because selection is global. */
export function serializeModelTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = modelTurnQueue.then(work, work);
  modelTurnQueue = next.then(() => undefined, () => undefined);
  return next;
}

/**
 * Freezes an agent's model for one turn (audit N03): local plans and shared global selections run inside one serialized
 * lease. With concurrentRemote, a remote plan is handed to the caller for per-turn routing and does not touch the global
 * selection, so two remote workers with different models run at the same time (audit F09).
 */
export async function withFrozenAgentModel<T>(
  agentOrId: string | AgentModelRef | undefined,
  work: (plan: AgentModelPlan | null) => Promise<T>,
  deps: AgentModelDeps = {},
): Promise<T> {
  const world = deps.world ?? currentModelWorld();
  const agent = agentOrId ? agentRef(agentOrId) : undefined;
  const prePlan = agent ? planAgentModel(agent, world) : null;
  const concurrent = !!deps.concurrentRemote && prePlan?.kind === 'remote';
  const run = async (): Promise<T> => {
    if (!agent) return work(null);
    if (concurrent && prePlan) {
      setFallbackFor(agent.id, null);
      return work(prePlan);
    }
    const plan = await applyAgentModel(agent, { ...deps, world });
    return work(plan);
  };
  return concurrent ? run() : serializeModelTurn(run);
}
