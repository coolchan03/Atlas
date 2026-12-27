/**
 * Durable store for measured performance traces (audit N21).
 *
 * Samples are validated before they are kept, capped to the newest 500, and saved with AsyncStorage. The dashboard
 * reads this store; when it is empty the dashboard says so instead of showing examples.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { validateSamples, type PerformanceSample } from './metrics';
import { samplesFromMeasuredTrace, type MeasuredTrace } from './traceSamples';

const STORAGE_KEY = 'atlas.performanceSamples.v1';
const MAX_SAMPLES = 500;

let samples: PerformanceSample[] = [];
let loading: Promise<PerformanceSample[]> | null = null;
const listeners = new Set<() => void>();

const emit = (): void => { listeners.forEach((listener) => listener()); };

export function getPerformanceSamples(): PerformanceSample[] {
  return samples;
}

export function subscribePerformanceSamples(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function persist(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(samples));
  } catch {
    // The in-memory samples stay usable when storage is not available.
  }
}

/** Loads the saved samples once. Bad saved entries are dropped instead of trusted. */
export function loadPerformanceSamples(): Promise<PerformanceSample[]> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      const valid = validateSamples(Array.isArray(parsed) ? parsed : []).samples.slice(-MAX_SAMPLES);
      if (valid.length > 0 || samples.length === 0) samples = valid;
      emit();
    } catch {
      // Keep any in-memory samples when saved data cannot be read.
    }
    return samples;
  })();
  return loading;
}

/** Validates and stores samples. Returns only the samples that passed the checks. */
export async function recordPerformanceSamples(input: unknown[]): Promise<PerformanceSample[]> {
  const valid = validateSamples(input).samples;
  if (valid.length === 0) return [];
  samples = [...samples, ...valid].slice(-MAX_SAMPLES);
  emit();
  await persist();
  return valid;
}

/** Turns one measured trace into samples and stores them. */
export function recordMeasuredTrace(trace: MeasuredTrace): Promise<PerformanceSample[]> {
  return recordPerformanceSamples(samplesFromMeasuredTrace(trace));
}

export async function clearPerformanceSamples(): Promise<void> {
  samples = [];
  emit();
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // The in-memory list is already cleared.
  }
}
