/**
 * Local performance profiles: pick the best stable generation settings for one device and model.
 * A profile is invalid once its engine version changes. A person override always wins.
 */
export interface ProfileTrial { configId: string; tokensPerSec: number; samples: number[] }
export interface LocalProfile {
  key: string; deviceId: string; modelId: string; engineVersion: string;
  configId: string; median: number; worst: number; savedAt: number; overridden?: boolean;
}
export const MIN_TRIALS = 3;
export const MAX_SPREAD = 0.25;

export function profileKey(deviceId: string, modelId: string, engineVersion: string): string {
  return `${deviceId}|${modelId}|${engineVersion}`;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function chooseStableProfile(input: {
  deviceId: string; modelId: string; engineVersion: string; trials: ProfileTrial[];
  overrideConfigId?: string; now?: number;
}): LocalProfile | null {
  if (input.trials.length < MIN_TRIALS) return null;
  const ranked = input.trials.map((trial) => {
    const samples = trial.samples.filter((n) => Number.isFinite(n) && n > 0);
    const med = median(samples);
    const spread = med > 0 && samples.length ? (Math.max(...samples) - Math.min(...samples)) / med : 1;
    return { trial, median: med, worst: samples.length ? Math.min(...samples) : 0, spread };
  }).filter((x) => x.median > 0 && x.spread <= MAX_SPREAD)
    .sort((a, b) => b.median - a.median || b.worst - a.worst);
  if (!ranked.length) return null;
  const chosen = input.overrideConfigId ? ranked.find((x) => x.trial.configId === input.overrideConfigId) : ranked[0];
  if (!chosen) return null;
  return {
    key: profileKey(input.deviceId, input.modelId, input.engineVersion),
    deviceId: input.deviceId, modelId: input.modelId, engineVersion: input.engineVersion,
    configId: chosen.trial.configId, median: chosen.median, worst: chosen.worst,
    savedAt: input.now ?? Date.now(), ...(input.overrideConfigId ? { overridden: true } : {}),
  };
}

// eslint-disable-next-line max-params -- key parts of the profile identity.
export function profileIsCurrent(profile: LocalProfile, deviceId: string, modelId: string, engineVersion: string): boolean {
  return profile.key === profileKey(deviceId, modelId, engineVersion)
    && profile.deviceId === deviceId && profile.modelId === modelId && profile.engineVersion === engineVersion;
}

// eslint-disable-next-line max-params -- filters by device, model and engine.
export function profilesForDevice(profiles: LocalProfile[], deviceId: string, modelId: string, engineVersion: string): LocalProfile[] {
  return profiles.filter((p) => profileIsCurrent(p, deviceId, modelId, engineVersion));
}
