/**
 * Local storage for the last manual model comparison reports. Plain AsyncStorage helper (kept outside the
 * zustand persisted-store backup scan, like model health records): reports stay on this device and are
 * never restored from or copied into a backup. No paths, chat text or credentials are stored.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ComparisonReport } from './types';

export const MODEL_COMPARE_KEY = 'atlas-model-compare-reports-v1';
export const MAX_SAVED_REPORTS = 8;

function isValidReport(value: unknown): value is ComparisonReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<ComparisonReport>;
  return typeof report.id === 'string' && typeof report.createdAt === 'string'
    && Array.isArray(report.fixtures) && Array.isArray(report.models) && report.models.length === 2
    && !!report.device && typeof report.device.platform === 'string' && Array.isArray(report.notes);
}

async function readStored(): Promise<ComparisonReport[]> {
  try {
    const raw = await AsyncStorage.getItem(MODEL_COMPARE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { reports?: unknown };
    if (!Array.isArray(parsed.reports)) return [];
    return parsed.reports.filter(isValidReport).slice(0, MAX_SAVED_REPORTS);
  } catch {
    return [];
  }
}

/** Saved reports, newest first. Damaged or old entries are skipped, never fatal. */
export async function loadComparisonReports(): Promise<ComparisonReport[]> {
  return readStored();
}

/** Saves a report as the newest entry (replacing the same id), keeping the last MAX_SAVED_REPORTS. */
export async function saveComparisonReport(report: ComparisonReport): Promise<ComparisonReport[]> {
  const rest = (await readStored()).filter((item) => item.id !== report.id);
  const next = [report, ...rest].slice(0, MAX_SAVED_REPORTS);
  await AsyncStorage.setItem(MODEL_COMPARE_KEY, JSON.stringify({ reports: next }));
  return next;
}

/** Test helper: forget saved comparison reports. */
export async function resetModelCompareForTests(): Promise<void> {
  try { await AsyncStorage.removeItem(MODEL_COMPARE_KEY); } catch { /* nothing to clear */ }
}
