/** Registry hook so LLM services read sampling overrides without importing the agent store. */
export interface AgentSamplingOverrides { temperature?: number; topP?: number; maxTokens?: number; repeatPenalty?: number }
let provider: (() => AgentSamplingOverrides) | undefined;
export function registerActiveAgentOverrides(fn: () => AgentSamplingOverrides): void { provider = fn; }
export function activeAgentOverrides(): AgentSamplingOverrides {
  try { return provider?.() ?? {}; } catch { return {}; }
}
