/** Per-role reasoning effort for Roundtable roles. A role without an entry runs with thinking off. */
import {
  THINKING_EFFORTS, resolveThinkingRequest, thinkingCapabilities, thinkingGenerationOptions,
  type ThinkingCapabilities, type ThinkingEffort, type ThinkingRequest, type ThinkingSetting,
} from '../learning/roleThinking';

export type RoundtableThinkingEffort = ThinkingEffort;
export type RoundtableThinkingMap = Record<string, RoundtableThinkingEffort>;
export type TurnThinking = 'off' | 'applied' | 'unsupported';

export const ROUNDTABLE_THINKING_EFFORTS = THINKING_EFFORTS;
export const EFFORT_LABEL: Record<RoundtableThinkingEffort, string> = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High' };

/** Token budget sent with each effort level when the loaded model supports native thinking. */
export const effortBudget = (effort: RoundtableThinkingEffort): number => (
  effort === 'low' ? 512 : effort === 'medium' ? 1024 : effort === 'high' ? 2048 : 0
);

export function normalizeRoleThinking(value: unknown): RoundtableThinkingMap {
  if (!value || typeof value !== 'object') return {};
  const out: RoundtableThinkingMap = {};
  for (const [roleId, effort] of Object.entries(value as Record<string, unknown>).slice(0, 32)) {
    if (roleId && typeof effort === 'string' && THINKING_EFFORTS.includes(effort as ThinkingEffort) && effort !== 'off') {
      out[roleId] = effort as RoundtableThinkingEffort;
    }
  }
  return out;
}

export function roleThinkingSetting(map: RoundtableThinkingMap | undefined, roleId: string | undefined): ThinkingSetting {
  const effort = (roleId && map?.[roleId]) || 'off';
  return { effort, budgetTokens: effortBudget(effort) };
}

/** Decide what one role sends and what the transcript should report. */
export function resolveRoleRequest(
  map: RoundtableThinkingMap | undefined, roleId: string | undefined,
  input: { engine?: string; supportsNative?: boolean },
): { request: ThinkingRequest; caps: ThinkingCapabilities; status: TurnThinking; options: ReturnType<typeof thinkingGenerationOptions> } {
  const caps = thinkingCapabilities(input);
  const request = resolveThinkingRequest(roleThinkingSetting(map, roleId), caps);
  return { request, caps, status: request.status, options: thinkingGenerationOptions(request) };
}
