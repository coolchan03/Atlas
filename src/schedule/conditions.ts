import { useLowPower } from '../atlasTools/lowPowerState';
import { useThermal } from '../atlasTools/thermalState';

export type RunCondition = 'any' | 'charging' | 'safe-power';
export interface ConditionState { charging: boolean; battery: number | null; threshold: number; hot: boolean }

export const CONDITION_LABEL: Record<RunCondition, string> = {
  any: 'Any power state',
  charging: 'Only while charging',
  'safe-power': 'Enough battery, not hot',
};

/** A deferred task remains due. It is neither completed nor failed. */
export function conditionBlock(condition: RunCondition | undefined, state: ConditionState): string | undefined {
  if (condition === undefined || condition === 'any') return undefined;
  if (condition === 'charging') return state.charging ? undefined : 'Waiting for charging.';
  if (condition !== 'safe-power') return 'Unknown run condition. Edit this task.';
  if (state.hot) return 'Waiting for the device to cool.';
  if (state.charging) return undefined;
  if (state.battery === null || !Number.isFinite(state.battery) || state.battery < 0 || state.battery > 100) return 'Waiting for a battery reading.';
  if (!Number.isFinite(state.threshold) || state.threshold < 0 || state.threshold > 100) return 'Waiting for valid battery settings.';
  return state.battery <= state.threshold ? 'Waiting for enough battery or charging.' : undefined;
}

export function currentConditionState(): ConditionState {
  const { battery, charging, threshold } = useLowPower.getState();
  return { battery, charging, threshold, hot: useThermal.getState().hot };
}
