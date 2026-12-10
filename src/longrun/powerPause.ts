/** Pure pressure policy: a missing or invalid reading is not proof of a low battery. */
export function powerPauseReason(input: { enabled: boolean; battery: number | null; charging: boolean; threshold: number; hot: boolean }): string | undefined {
  if (!input.enabled) return undefined;
  if (input.hot) return 'Paused because the device is hot. Resume when it has cooled.';
  if (!input.charging && input.battery !== null && Number.isFinite(input.battery) && input.battery >= 0 && input.battery <= input.threshold) {
    return 'Paused at the battery limit. Connect power before resuming.';
  }
  return undefined;
}
export function currentPowerPause(enabled: boolean | undefined): string | undefined {
  if (!enabled) return undefined;
  const power = require('../atlasTools/lowPowerState').useLowPower.getState();
  const hot = require('../atlasTools/thermalState').thermalHot();
  return powerPauseReason({ enabled: true, battery: power.battery, charging: power.charging, threshold: power.threshold, hot });
}
