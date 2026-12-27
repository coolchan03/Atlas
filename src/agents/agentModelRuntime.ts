/** Runtime hooks for agent model selection, registered by the stores that own the live state. */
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
export interface AgentModelRef { id: string; name: string; modelId?: string }
export interface AgentModelRuntime {
  world(): ModelWorld;
  findAgent(id: string): AgentModelRef | undefined;
  setLocal(modelId: string): void;
  setRemote(serverId: string, modelId: string): Promise<void> | void;
}
let runtime: AgentModelRuntime | undefined;
export function registerAgentModelRuntime(next: AgentModelRuntime | undefined): void { runtime = next; }
export function getAgentModelRuntime(): AgentModelRuntime | undefined { return runtime; }
