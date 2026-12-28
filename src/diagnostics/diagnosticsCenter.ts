/* eslint-disable complexity -- Builds the seven diagnostic sections and their status rules in one place. */
/**
 * Diagnostics for Settings: one snapshot of model engines, tool dependencies, storage, database integrity,
 * memory, export checks and recent failures, plus a redacted preview that can be copied and shared.
 * The snapshot reads real runtime state where available and says "not checked" when it cannot know.
 */
import { redactForSharing } from '../utils/explainError';
import { formatBuildStampLines, getBuildStamp } from '../utils/buildStamp';

export type DiagnosticId = 'engines' | 'tools' | 'storage' | 'database' | 'memory' | 'export' | 'failures';
export type DiagnosticStatus = 'ok' | 'warning' | 'fail' | 'unknown';

export interface DiagnosticSection {
  id: DiagnosticId;
  label: string;
  status: DiagnosticStatus;
  detail: string;
}

export interface DiagnosticsSnapshot {
  checkedAt: string;
  target: string;
  sections: DiagnosticSection[];
  /** Time of the last check that finished, when one is recorded. */
  lastSuccessfulCheck: string | null;
}

export interface DiagnosticsFacts {
  target: string;
  checkedAt?: string;
  lastSuccessfulCheck?: string | null;
  model: { loaded: boolean; name?: string; engine?: string };
  tools: { ready: number; needsSetup: number; unsupported: number };
  storage: { freeBytes: number | null; probeOk: boolean | null };
  database: { open: boolean; integrityOk: boolean | null };
  memory: { usedMB: number | null; limitMB: number | null };
  exportCheck: { writable: boolean | null };
  recentFailures: string[];
}

const STATUS_LABEL: Record<DiagnosticStatus, string> = { ok: 'OK', warning: 'Warning', fail: 'Failed', unknown: 'Not checked' };
export const diagnosticStatusLabel = (status: DiagnosticStatus): string => STATUS_LABEL[status];

export function buildDiagnosticsSnapshot(facts: DiagnosticsFacts): DiagnosticsSnapshot {
  const checkedAt = facts.checkedAt ?? new Date().toISOString();
  const sections: DiagnosticSection[] = [];
  const modelText = facts.model.loaded ? `${facts.model.name || 'Loaded model'} (${facts.model.engine || 'unknown engine'})` : 'No model is loaded.';
  sections.push({ id: 'engines', label: 'Model engines', status: facts.model.loaded ? 'ok' : 'warning', detail: modelText });
  const toolTotal = facts.tools.ready + facts.tools.needsSetup + facts.tools.unsupported;
  const toolStatus: DiagnosticStatus = toolTotal === 0 ? 'unknown' : facts.tools.unsupported > 0 ? 'warning' : facts.tools.needsSetup > 0 ? 'warning' : 'ok';
  sections.push({
    id: 'tools', label: 'Tool dependencies', status: toolStatus,
    detail: `${facts.tools.ready} ready, ${facts.tools.needsSetup} need setup, ${facts.tools.unsupported} not available on this build.`,
  });
  const freeGB = facts.storage.freeBytes == null ? null : facts.storage.freeBytes / 1024 ** 3;
  const storageOk = facts.storage.probeOk === true && (freeGB == null || freeGB >= 0.25);
  const storageStatus: DiagnosticStatus = facts.storage.probeOk === false || (freeGB != null && freeGB < 0.05) ? 'fail' : storageOk ? 'ok' : 'unknown';
  const storagePrefix = facts.storage.probeOk === true ? 'Local storage can be written.' : facts.storage.probeOk === false ? 'Local storage could not be written.' : 'Local storage was not checked.';
  const freeNote = freeGB == null ? ' Free space is not reported here.' : ` ${freeGB.toFixed(1)} GB free.`;
  sections.push({ id: 'storage', label: 'Storage', status: storageStatus, detail: storagePrefix + freeNote });
  sections.push({
    id: 'database', label: 'Database integrity', status: !facts.database.open ? 'unknown' : facts.database.integrityOk === true ? 'ok' : facts.database.integrityOk === false ? 'fail' : 'unknown',
    detail: !facts.database.open ? 'No SQLite database is open, so there is nothing to check.' : facts.database.integrityOk === true ? 'The open database passed its quick check.' : 'The open database did not report its integrity yet.',
  });
  const memoryStatus: DiagnosticStatus = facts.memory.usedMB == null ? 'unknown' : facts.memory.limitMB != null && facts.memory.usedMB > facts.memory.limitMB * 0.9 ? 'warning' : 'ok';
  const memoryLimit = facts.memory.limitMB != null ? ` of ${facts.memory.limitMB.toFixed(0)} MB` : '';
  const memoryText = facts.memory.usedMB == null ? 'This build does not report memory use.' : `${facts.memory.usedMB.toFixed(0)} MB in use${memoryLimit}.`;
  sections.push({ id: 'memory', label: 'Current memory', status: memoryStatus, detail: memoryText });
  sections.push({
    id: 'export', label: 'Export checks', status: facts.exportCheck.writable === true ? 'ok' : facts.exportCheck.writable === false ? 'warning' : 'unknown',
    detail: facts.exportCheck.writable === true ? 'Workspace storage can be written, so exports can be saved.' : facts.exportCheck.writable === false ? 'Workspace storage is not writable, so exports cannot be saved.' : 'Export storage was not checked.',
  });
  const failures = facts.recentFailures.filter(Boolean).slice(-5);
  sections.push({
    id: 'failures', label: 'Recent failures', status: failures.length ? 'warning' : 'ok',
    detail: failures.length ? failures.join(' ') : 'No recent failure is recorded.',
  });
  return { checkedAt, target: facts.target, sections, lastSuccessfulCheck: facts.lastSuccessfulCheck ?? null };
}

/** A short redacted text preview for copying. It has no prompts, file contents, private paths or secrets. */
export function formatDiagnosticsPreview(snapshot: DiagnosticsSnapshot, buildLines?: string[]): string {
  const build = buildLines ?? formatBuildStampLines(getBuildStamp());
  const firstProblem = snapshot.sections.find((section) => section.status === 'fail') ?? snapshot.sections.find((section) => section.status === 'warning');
  const errorCode = firstProblem ? `diagnostics-${firstProblem.id}` : 'none';
  const lines = [
    'Atlantis diagnostics',
    `Checked: ${snapshot.checkedAt}`,
    `Build target: ${snapshot.target}`,
    `Step: Settings > Diagnostics`,
    `Error code: ${errorCode}`,
    ...build.map((line) => `Build: ${line}`),
    `Last check: ${snapshot.lastSuccessfulCheck ?? 'not recorded'}`,
    ...snapshot.sections.map((section) => `${section.label}: ${diagnosticStatusLabel(section.status)} - ${section.detail}`),
  ];
  return redactForSharing(lines.join('\n')).split('\n').map((line) => line.replace(/\/Users\/[^\s]+/g, '[private path]').replace(/[A-Za-z]:\\[^\s]+/g, '[private path]')).join('\n');
}

function safe<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

async function safeAsync<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try { return await fn(); } catch { return fallback; }
}

/** Reads the real device state. A missing module or permission becomes "not checked" instead of throwing. */
export async function gatherDiagnosticsSnapshot(): Promise<DiagnosticsSnapshot> {
  const { currentTarget } = require('../platform/featureSupport') as typeof import('../platform/featureSupport');
  const target = safe(() => currentTarget(), 'web');
  let model: DiagnosticsFacts['model'] = { loaded: false };
  try {
    const { llmService } = require('../services/llm') as typeof import('../services/llm');
    const { liteRTService } = require('../services/litert') as typeof import('../services/litert');
    const { isRemoteTextModelActive } = require('../services/engines') as typeof import('../services/engines');
    const loaded = llmService.isModelLoaded() || liteRTService.isModelLoaded() || isRemoteTextModelActive();
    const app = require('../stores/appStore') as typeof import('../stores/appStore');
    const activeId = app.useAppStore.getState().activeModelId;
    const active = activeId ? app.useAppStore.getState().downloadedModels.find((m) => m.id === activeId) : undefined;
    model = { loaded, name: active?.name, engine: active?.engine };
  } catch { model = { loaded: false }; }
  let tools: DiagnosticsFacts['tools'] = { ready: 0, needsSetup: 0, unsupported: 0 };
  try {
    const contracts = require('../services/tools/toolContracts') as typeof import('../services/tools/toolContracts');
    const list = contracts.listToolContracts(target);
    tools = {
      ready: list.filter((c) => c.status === 'Ready').length,
      needsSetup: list.filter((c) => c.status === 'Setup required' || c.status === 'Permission required' || c.status === 'Offline unavailable' || c.status === 'Limited' || c.status === 'Failed').length,
      unsupported: list.filter((c) => c.status === 'Unsupported').length,
    };
  } catch { /* keep zero counts */ }
  const storage = await safeAsync(async () => {
    let freeBytes: number | null = null;
    try {
      const rnfs = require('react-native-fs') as typeof import('react-native-fs');
      if (typeof rnfs.getFSInfo === 'function') freeBytes = Number((await rnfs.getFSInfo()).freeSpace) || null;
    } catch { /* not reported */ }
    const { probeLocalStorage } = require('../platform/runtimeTruth') as typeof import('../platform/runtimeTruth');
    const probeOk = await safeAsync(() => probeLocalStorage(), null);
    return { freeBytes, probeOk };
  }, { freeBytes: null, probeOk: null });
  // A SQLite file is only usable in the Windows host and the database screen owns the open file, so no open file means nothing to check here.
  const database = { open: false, integrityOk: null as boolean | null };
  const perf = (globalThis as { performance?: { memory?: { usedJSHeapSize?: number; jsHeapSizeLimit?: number } } }).performance;
  const memory = perf?.memory
    ? { usedMB: (perf.memory.usedJSHeapSize ?? 0) / 1024 ** 2, limitMB: perf.memory.jsHeapSizeLimit ? perf.memory.jsHeapSizeLimit / 1024 ** 2 : null }
    : { usedMB: null, limitMB: null };
  const exportWritable = await safeAsync(async () => {
    const { probeWorkspaceStorage } = require('../platform/runtimeTruth') as typeof import('../platform/runtimeTruth');
    return await probeWorkspaceStorage();
  }, null as boolean | null);
  const recentFailures: string[] = [];
  try {
    const guard = require('../services/loadGuard') as typeof import('../services/loadGuard');
    const health = guard.describeLoadHealth();
    if (health.lastFailure) recentFailures.push(`Step: model load. Error code: load-${String(health.lastFailure.stage ?? 'unknown')}. ${health.summary}`);
  } catch { /* no recorded load failures */ }
  const last = await safeAsync(async () => {
    const AsyncStorage = require('@react-native-async-storage/async-storage') as { default?: { getItem: (k: string) => Promise<string | null> } };
    const store = AsyncStorage.default ?? (AsyncStorage as unknown as { getItem: (k: string) => Promise<string | null> });
    return typeof store.getItem === 'function' ? await store.getItem('atlas.diagnostics.lastCheck') : null;
  }, null);
  const checkedAt = new Date().toISOString();
  await safeAsync(async () => {
    const AsyncStorage = require('@react-native-async-storage/async-storage') as { default?: { setItem: (k: string, v: string) => Promise<void> } };
    const store = AsyncStorage.default ?? (AsyncStorage as unknown as { setItem: (k: string, v: string) => Promise<void> });
    if (typeof store.setItem === 'function') await store.setItem('atlas.diagnostics.lastCheck', checkedAt);
  }, undefined);
  return buildDiagnosticsSnapshot({
    target, checkedAt, lastSuccessfulCheck: last, model, tools, storage, database, memory,
    exportCheck: { writable: exportWritable }, recentFailures,
  });
}
