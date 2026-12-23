/**
 * Per-agent preferred model (audit AG08). An agent can name the model it wants. This module works out whether that
 * model is a downloaded local model or a model on a connected remote server, applies it when the agent is picked,
 * and records a plain fallback message when the model is not available so the person sees why another model answers.
 *
 * Teams and roles: call applyAgentModel(agentId) before each member or step turn, and read
 * useAgentModelFallbacks.getState().fallbacks[agentId] to show a fallback notice.
 */
import { create } from 'zustand';
import type { Agent } from '../stores/agentStore';
import { routeSharedModel } from '../services/shared';

export interface LocalModelLike { id: string; name?: string }
export interface RemoteServerLike { id: string; name?: string }
export interface RemoteModelLike { id: string; name?: string }

export interface ModelWorld {
  localModels: LocalModelLike[];
  currentLocalModelId: string | null;
  activeRemoteModelId: string | null;
  servers: RemoteServerLike[];
  discoveredModels: Record<string, RemoteModelLike[]>;
}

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

type AgentModelRef = Pick<Agent, 'id' | 'name' | 'modelId'>;

interface AgentModelDeps {
  world?: ModelWorld;
  setLocal?: (modelId: string) => void;
  setRemote?: (serverId: string, modelId: string) => Promise<void> | void;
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

/** The live local and remote model lists, read safely when stores are not ready. */
export function currentModelWorld(): ModelWorld {
  let localModels: LocalModelLike[] = [];
  let currentLocalModelId: string | null = null;
  try {
    const app = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState();
    localModels = app.downloadedModels.map((m: LocalModelLike) => ({ id: m.id, name: m.name }));
    currentLocalModelId = app.activeModelId;
  } catch { /* no app store yet */ }
  let activeRemoteModelId: string | null = null;
  let servers: RemoteServerLike[] = [];
  let discoveredModels: Record<string, RemoteModelLike[]> = {};
  try {
    const remote = (require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore')).useRemoteServerStore.getState();
    activeRemoteModelId = remote.activeRemoteTextModelId;
    servers = remote.servers.map((s: RemoteServerLike) => ({ id: s.id, name: s.name }));
    discoveredModels = remote.discoveredModels as Record<string, RemoteModelLike[]>;
  } catch { /* no remote store yet */ }
  return { localModels, currentLocalModelId, activeRemoteModelId, servers, discoveredModels };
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
  const app = require('../stores/appStore') as typeof import('../stores/appStore');
  const remote = require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore');
  if (remote.useRemoteServerStore.getState().activeRemoteTextModelId) remote.useRemoteServerStore.getState().setActiveRemoteTextModelId(null);
  app.useAppStore.getState().setActiveModelId(modelId);
  // Existing app wiring loads the chosen local model in the background (hookRegistry: agent.modelChosen).
  try { require('../bootstrap/hookRegistry').callHook(require('../bootstrap/hookRegistry').HOOKS.agentModelChosen, modelId); } catch { /* hook registry not loaded */ }
}

async function liveSetRemote(serverId: string, modelId: string): Promise<void> {
  const manager = require('../services/remoteServerManager') as typeof import('../services/remoteServerManager');
  await manager.remoteServerManager.setActiveRemoteTextModel(serverId, modelId);
}

/** Resolve an agent object from an id (live store) or accept the object itself. */
function agentRef(agentOrId: string | AgentModelRef, agents?: Agent[]): AgentModelRef | undefined {
  if (typeof agentOrId !== 'string') return agentOrId;
  if (agents) return agents.find((a) => a.id === agentOrId);
  try {
    const live = (require('../stores/agentStore') as typeof import('../stores/agentStore')).useAgentStore.getState();
    return live.agents.find((a) => a.id === agentOrId) ?? live.archivedAgents?.[agentOrId];
  } catch { return undefined; }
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
export function agentModelPlan(agentOrId: string | AgentModelRef, world: ModelWorld = currentModelWorld(), agents?: Agent[]): AgentModelPlan | null {
  const agent = agentRef(agentOrId, agents);
  return agent ? planAgentModel(agent, world) : null;
}

/** The fallback notice for an agent, or null when its preferred model is in use or it has none. */
export function agentModelFallback(agentId: string): string | null {
  return useAgentModelFallbacks.getState().fallbacks[agentId] ?? null;
}
