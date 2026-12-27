/**
 * Runtime capability truth (audit AG-014). Static platform support is not the same as "ready now". Each tracked
 * operation also records installation, permission, probe result, runtime degradation and the last successful
 * execution. A missing probe or permission never shows as ready, even when the build supports the operation.
 * These are local runtime facts, not a substitute for real device tests.
 */
import { NativeModules } from 'react-native';
import {
  capabilityFor, OPERATION_IDS, type BuildTarget, type Capability, type OperationId, type SupportLevel,
} from './capabilities';
import { currentTarget } from './featureSupport';

export type RuntimeReadiness = 'ready' | 'needs-setup' | 'needs-permission' | 'not-checked' | 'degraded' | 'unavailable';

export const RUNTIME_READINESS_LABEL: Record<RuntimeReadiness, string> = {
  ready: 'Ready now',
  'needs-setup': 'Needs setup',
  'needs-permission': 'Needs permission',
  'not-checked': 'Not checked yet',
  degraded: 'Runtime degraded',
  unavailable: 'Not available on this build',
};

export interface RuntimeRequirement {
  needsInstall?: boolean;
  needsPermission?: boolean;
  needsProbe?: boolean;
}

export interface RuntimeCapabilityFacts {
  installed?: boolean;
  permissionGranted?: boolean;
  probeAttempted?: boolean;
  probeSucceeded?: boolean;
  degradedReason?: string;
  lastSuccessAt?: string | null;
}

export interface RuntimeCapability extends Capability {
  platformSupport: SupportLevel;
  installed: boolean | null;
  permissionGranted: boolean | null;
  probeSucceeded: boolean | null;
  readyNow: boolean;
  runtimeStatus: RuntimeReadiness;
  runtimeReason: string;
  lastSuccessAt: string | null;
  degraded: boolean;
  degradedReason: string | null;
}

interface RuntimeHint {
  install?: string;
  permission?: string;
  probe?: string;
}

/** Operations whose readiness depends on a runtime asset, permission or probe. Pure data. */
export const RUNTIME_REQUIREMENTS: Partial<Record<OperationId, RuntimeRequirement>> = Object.freeze({
  microphone: { needsPermission: true },
  camera: { needsPermission: true },
  location: { needsPermission: true },
  'device-calendar': { needsPermission: true },
  'speech-to-text': { needsInstall: true, needsProbe: true },
  'text-to-speech': { needsProbe: true },
  'ocr-engine': { needsInstall: true, needsProbe: true },
  'screen-control': { needsInstall: true, needsPermission: true, needsProbe: true },
  shell: { needsInstall: true, needsProbe: true },
  database: { needsInstall: true, needsProbe: true },
  'desktop-tools': { needsInstall: true, needsProbe: true },
  'desktop-local-api': { needsInstall: true, needsProbe: true },
  'telegram-bridge': { needsInstall: true, needsProbe: true },
});

const RUNTIME_HINTS: Partial<Record<OperationId, RuntimeHint>> = Object.freeze({
  microphone: { permission: 'Allow microphone access in the device settings or when Android asks. Run a short microphone test to check input.' },
  camera: { permission: 'Allow camera access in the device settings or when Android asks.' },
  location: { permission: 'Allow location access in the device settings or when Android asks.' },
  'device-calendar': { permission: 'Allow calendar access in the device settings or when Android asks.' },
  'speech-to-text': { install: 'Download a speech model in Models > Discover.', probe: 'Run a short speech-to-text check after the model is installed.' },
  'text-to-speech': { probe: 'Play a short test sentence to check the system voice.' },
  'ocr-engine': { install: 'Set up Windows OCR on this PC or attach a vision model. No OCR engine is bundled.', probe: 'Run an OCR check on a small image.' },
  'screen-control': {
    install: 'Screen control needs the Windows desktop host.',
    permission: 'Turn on Screen control in the chat and approve the host grant.',
    probe: 'Take a screen look to check the host connection.',
  },
  shell: { install: 'The Windows desktop host shell is not connected.', probe: 'The shell bridge is not connected.' },
  database: { install: 'The Windows desktop database bridge is not connected.', probe: 'The database bridge is not connected.' },
  'desktop-tools': { install: 'The Windows desktop tools bridge is not connected.', probe: 'The desktop tools bridge is not connected.' },
  'desktop-local-api': { install: 'The local API bridge is not connected.', probe: 'The local API bridge is not connected.' },
  'telegram-bridge': { install: 'The Telegram bridge is not connected.', probe: 'The Telegram bridge is not connected.' },
});

const HISTORY_PREFIX = 'atlas.capability.lastSuccess.v1';
const OPERATION_SET = new Set<string>(OPERATION_IDS);

function historyKey(target: BuildTarget): string {
  return `${HISTORY_PREFIX}.${target}`;
}

function dependsOnRuntime(operation: OperationId): boolean {
  return !!RUNTIME_REQUIREMENTS[operation];
}

function supportOf(operation: OperationId, target: BuildTarget): SupportLevel {
  const status = capabilityFor(operation, target).status;
  return status === 'available' ? 'full' : status === 'needs-setup' ? 'partial' : 'none';
}

function factOrNull(value: boolean | undefined): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function probeFailed(facts: RuntimeCapabilityFacts): boolean {
  return facts.probeSucceeded === false || (facts.probeAttempted === true && facts.probeSucceeded !== true);
}

function withHint(base: string, hint?: string): string {
  return hint ? `${base} ${hint}` : base;
}

function unmetRequirement(
  operation: OperationId,
  context: { entry: Capability; requirement: RuntimeRequirement; facts: RuntimeCapabilityFacts },
): { runtimeStatus: RuntimeReadiness; runtimeReason: string } | null {
  const { entry, requirement, facts } = context;
  const hint = RUNTIME_HINTS[operation] ?? {};
  if (requirement.needsInstall) {
    if (facts.installed === false) {
      return { runtimeStatus: 'needs-setup', runtimeReason: hint.install ?? (entry.action || entry.reason) };
    }
    if (facts.installed !== true) {
      return { runtimeStatus: 'not-checked', runtimeReason: withHint('Installation has not been checked yet.', hint.install) };
    }
  }
  if (requirement.needsPermission) {
    if (facts.permissionGranted === false) {
      return { runtimeStatus: 'needs-permission', runtimeReason: hint.permission ?? (entry.action || 'Allow this permission to use the feature.') };
    }
    if (facts.permissionGranted !== true) {
      return { runtimeStatus: 'not-checked', runtimeReason: withHint('Permission has not been checked yet.', hint.permission) };
    }
  }
  if (requirement.needsProbe) {
    if (probeFailed(facts)) {
      return { runtimeStatus: 'degraded', runtimeReason: hint.probe ?? `The runtime check for ${operation} failed.` };
    }
    if (facts.probeSucceeded !== true) {
      return { runtimeStatus: 'not-checked', runtimeReason: withHint('The runtime check has not run yet.', hint.probe) };
    }
  }
  return null;
}

/** One operation's runtime truth. Pure. Never returns ready now from the platform name alone. */
export function capabilityRuntimeFor(
  operation: OperationId,
  target: BuildTarget,
  facts: RuntimeCapabilityFacts = {},
): RuntimeCapability {
  const entry = capabilityFor(operation, target);
  const platformSupport = supportOf(operation, target);
  const degradedReason = typeof facts.degradedReason === 'string' && facts.degradedReason.trim() ? facts.degradedReason.trim() : null;
  const requirement = RUNTIME_REQUIREMENTS[operation];
  let runtimeStatus: RuntimeReadiness = 'ready';
  let runtimeReason = 'Ready now.';
  if (platformSupport === 'none' || entry.status === 'unavailable') {
    runtimeStatus = 'unavailable';
    runtimeReason = entry.reason;
  } else if (degradedReason) {
    runtimeStatus = 'degraded';
    runtimeReason = degradedReason;
  } else if (requirement) {
    const unmet = unmetRequirement(operation, { entry, requirement, facts });
    if (unmet) {
      runtimeStatus = unmet.runtimeStatus;
      runtimeReason = unmet.runtimeReason;
    }
  } else if (entry.status === 'needs-setup') {
    runtimeStatus = 'needs-setup';
    runtimeReason = entry.action ? `${entry.reason} ${entry.action}` : entry.reason;
  }
  return {
    ...entry,
    platformSupport,
    installed: factOrNull(facts.installed),
    permissionGranted: factOrNull(facts.permissionGranted),
    probeSucceeded: factOrNull(facts.probeSucceeded),
    readyNow: runtimeStatus === 'ready' && platformSupport !== 'none',
    runtimeStatus,
    runtimeReason,
    lastSuccessAt: typeof facts.lastSuccessAt === 'string' && facts.lastSuccessAt ? facts.lastSuccessAt : null,
    degraded: runtimeStatus === 'degraded',
    degradedReason,
  };
}

/** Runtime truth for every supported operation that depends on a runtime check. Pure. */
export function runtimeCapabilities(
  target: BuildTarget,
  factsByOperation: Partial<Record<OperationId, RuntimeCapabilityFacts>> = {},
): RuntimeCapability[] {
  return runtimeTrackedOperations(target).map((operation) => capabilityRuntimeFor(operation, target, factsByOperation[operation]));
}

/** Operations shown in the runtime truth list: supported here and dependent on install, permission or a probe. */
export function runtimeTrackedOperations(target: BuildTarget): OperationId[] {
  return OPERATION_IDS.filter((operation) => supportOf(operation, target) !== 'none' && dependsOnRuntime(operation));
}

interface AtlasHostProbe {
  ocr?: { available?: unknown };
  shell?: { run?: unknown };
  db?: { query?: unknown };
  ext?: unknown;
  api?: { status?: unknown };
}

function hostProbe(): AtlasHostProbe | undefined {
  return (globalThis as { atlasHost?: AtlasHostProbe }).atlasHost;
}

function bridgeFact(present: boolean): RuntimeCapabilityFacts {
  return { installed: present, probeAttempted: true, probeSucceeded: present };
}

function windowsFacts(): Partial<Record<OperationId, RuntimeCapabilityFacts>> {
  const host = hostProbe();
  const ocrFlag = host?.ocr?.available;
  const ext = typeof host?.ext === 'function';
  return {
    shell: bridgeFact(typeof host?.shell?.run === 'function'),
    database: bridgeFact(typeof host?.db?.query === 'function'),
    'desktop-tools': bridgeFact(ext),
    'desktop-local-api': bridgeFact(typeof host?.api?.status === 'function'),
    'telegram-bridge': bridgeFact(ext),
    'screen-control': { installed: ext },
    'ocr-engine': typeof ocrFlag === 'boolean'
      ? { installed: ocrFlag, probeAttempted: true, probeSucceeded: ocrFlag }
      : {},
  };
}

function androidFacts(): Partial<Record<OperationId, RuntimeCapabilityFacts>> {
  const modules = NativeModules as { AtlasTextReader?: unknown; AtlasImageCrop?: unknown };
  const textReader = !!(modules?.AtlasTextReader || modules?.AtlasImageCrop);
  return { 'ocr-engine': { installed: textReader } };
}

/** Facts that can be read synchronously, without claiming anything that needs an async permission check. Pure. */
export function runtimeFactsFor(target: BuildTarget): Partial<Record<OperationId, RuntimeCapabilityFacts>> {
  if (target === 'windows') return windowsFacts();
  if (target === 'android') return androidFacts();
  return {};
}

const ANDROID_PERMISSIONS: Array<[OperationId, string]> = [
  ['microphone', 'android.permission.RECORD_AUDIO'],
  ['camera', 'android.permission.CAMERA'],
  ['location', 'android.permission.ACCESS_FINE_LOCATION'],
  ['device-calendar', 'android.permission.READ_CALENDAR'],
];

async function androidPermissionFacts(
  base: Partial<Record<OperationId, RuntimeCapabilityFacts>>,
): Promise<Partial<Record<OperationId, RuntimeCapabilityFacts>>> {
  const device = (NativeModules as { AtlasDevice?: { permissionState?: (permission: string) => Promise<boolean | null> } }).AtlasDevice;
  if (!device || typeof device.permissionState !== 'function') return base;
  const out = { ...base };
  for (const [operation, permission] of ANDROID_PERMISSIONS) {
    try {
      const granted = await device.permissionState(permission);
      if (typeof granted === 'boolean') out[operation] = { ...(out[operation] ?? {}), permissionGranted: granted };
    } catch { /* keep the honest not-checked state */ }
  }
  return out;
}

async function windowsPermissionFacts(
  base: Partial<Record<OperationId, RuntimeCapabilityFacts>>,
): Promise<Partial<Record<OperationId, RuntimeCapabilityFacts>>> {
  const ext = hostProbe()?.ext;
  if (typeof ext !== 'function') return base;
  try {
    const status = await (ext as (name: string, request?: Record<string, unknown>) => Promise<{ enabled?: unknown }>)('screen:control:status', {});
    if (typeof status?.enabled !== 'boolean') return base;
    return {
      ...base,
      'screen-control': {
        ...(base['screen-control'] ?? {}), installed: true,
        permissionGranted: status.enabled, probeAttempted: true, probeSucceeded: true,
      },
    };
  } catch {
    return {
      ...base,
      'screen-control': {
        ...(base['screen-control'] ?? {}), permissionGranted: false, probeAttempted: true, probeSucceeded: false,
      },
    };
  }
}

/** Live runtime facts for a build, including permission probes and recorded last-success times. */
export async function readRuntimeFacts(target: BuildTarget): Promise<Partial<Record<OperationId, RuntimeCapabilityFacts>>> {
  let facts = runtimeFactsFor(target);
  if (target === 'android') facts = await androidPermissionFacts(facts);
  if (target === 'windows') facts = await windowsPermissionFacts(facts);
  const history = await loadCapabilityHistory(target);
  const out = { ...facts };
  for (const operation of Object.keys(history) as OperationId[]) {
    if (!OPERATION_SET.has(operation)) continue;
    out[operation] = { ...(out[operation] ?? {}), lastSuccessAt: history[operation] ?? null };
  }
  return out;
}

interface AsyncStore {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

function asyncStore(): AsyncStore {
  const mod = require('@react-native-async-storage/async-storage') as AsyncStore & { default?: AsyncStore };
  return mod.default ?? mod;
}

/** Record the time an operation last succeeded on a build. Persists locally; never throws. */
export async function recordCapabilitySuccess(
  operation: OperationId,
  at: string = new Date().toISOString(),
  target: BuildTarget = currentTarget(),
): Promise<void> {
  try {
    const history = await loadCapabilityHistory(target);
    history[operation] = at;
    await asyncStore().setItem(historyKey(target), JSON.stringify(history));
  } catch { /* history is best effort; readiness never depends on it */ }
}

export async function loadCapabilityHistory(target: BuildTarget = currentTarget()): Promise<Partial<Record<OperationId, string>>> {
  try {
    const raw = await asyncStore().getItem(historyKey(target));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Record<OperationId, string>> = {};
    for (const [key, value] of Object.entries(parsed ?? {})) {
      if (OPERATION_SET.has(key) && typeof value === 'string' && value) out[key as OperationId] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** Model readiness shared by action gates and tool dispatch: local model, loaded engine or an active remote model. */
export function readModelReady(): boolean {
  try {
    const app = require('../stores/appStore') as typeof import('../stores/appStore');
    const local = app.useAppStore.getState();
    if (local.activeModelId || local.loadedTextModelId || local.downloadedModels.length > 0) return true;
    const llm = require('../services/llm') as { llmService?: { isModelLoaded?: () => boolean } };
    if (llm.llmService?.isModelLoaded?.() === true) return true;
    const lite = require('../services/litert') as { liteRTService?: { isModelLoaded?: () => boolean } };
    if (lite.liteRTService?.isModelLoaded?.() === true) return true;
    const remote = require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore');
    const state = remote.useRemoteServerStore.getState();
    const list = state.activeServerId ? (state.discoveredModels[state.activeServerId] ?? []) : [];
    return !!(state.activeServerId && state.activeRemoteTextModelId
      && (list.length === 0 || list.some((model) => model.id === state.activeRemoteTextModelId)));
  } catch {
    return false;
  }
}

/** Real local AsyncStorage write/read/remove probe. Never throws. */
export async function probeLocalStorage(): Promise<boolean> {
  const key = `atlas.tool.storage-probe.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}`;
  const value = `probe-${Date.now().toString(36)}`;
  try {
    const mod = require('@react-native-async-storage/async-storage') as { default?: any } & any;
    const store = mod.default ?? mod;
    await store.setItem(key, value);
    const read = await store.getItem(key);
    await store.removeItem(key);
    return read === value;
  } catch {
    return false;
  }
}

/** Real workspace write/stat/remove probe. Never throws. */
export async function probeWorkspaceStorage(): Promise<boolean> {
  try {
    const device = require('../atlasTools/deviceTools') as { workspaceDir?: () => Promise<string> };
    const rnfs = require('react-native-fs') as {
      ExternalDirectoryPath?: string;
      DocumentDirectoryPath?: string;
      mkdir?: (path: string) => Promise<void>;
      writeFile?: (path: string, contents: string, encoding?: string) => Promise<void>;
      stat?: (path: string) => Promise<{ isFile?: () => boolean }>;
      unlink?: (path: string) => Promise<void>;
    };
    if (typeof rnfs.writeFile !== 'function') return false;
    let dir = '';
    try {
      dir = typeof device.workspaceDir === 'function' ? await device.workspaceDir() : '';
    } catch {
      return false;
    }
    if (!dir) {
      const root = rnfs.ExternalDirectoryPath || rnfs.DocumentDirectoryPath || '';
      if (!root) return false;
      dir = `${root}/Workspace`;
    }
    if (typeof rnfs.mkdir === 'function') await rnfs.mkdir(dir).catch(() => undefined);
    const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const file = `${dir}/.atlas-workspace-probe-${token}`;
    await rnfs.writeFile(file, token, 'utf8');
    let ok = false;
    if (typeof rnfs.stat === 'function') {
      const info = await rnfs.stat(file);
      ok = typeof info?.isFile === 'function' ? info.isFile() === true : !!info;
    }
    if (typeof rnfs.unlink === 'function') await rnfs.unlink(file).catch(() => undefined);
    return ok;
  } catch {
    return false;
  }
}

/** Binary/tool runtime facts shared by action readiness and other callers. Never throws. */
export async function readBinaryFacts(target: BuildTarget): Promise<Record<string, boolean>> {
  const out: Record<string, boolean> = {};
  try {
    const sandbox = require('../services/sandbox/runtimeStatus') as typeof import('../services/sandbox/runtimeStatus');
    const status = await sandbox.getSandboxRuntimeStatus();
    out.python = status.python;
    out.typescript = status.typescript;
  } catch {
    out.python = false;
    out.typescript = false;
  }
  const host = (globalThis as {
    atlasHost?: {
      ext?: (name: string, request?: Record<string, unknown>) => Promise<any>;
      voice?: { status?: () => Promise<{ installed?: boolean }> };
    };
  }).atlasHost;
  if (target === 'windows') {
    try {
      const status = await host?.voice?.status?.();
      out.voicebox = !!status?.installed;
    } catch { out.voicebox = false; }
    const ext = host?.ext;
    let paper: any = null;
    try { paper = typeof ext === 'function' ? await ext('paper:status', {}) : null; } catch { paper = null; }
    if (typeof paper?.runtime?.nodeAvailable === 'boolean') out.node = paper.runtime.nodeAvailable;
    else {
      try {
        const check = typeof ext === 'function' ? await ext('program:check', { name: 'node' }) : null;
        out.node = check?.available === true;
      } catch { out.node = false; }
    }
  }
  if (target === 'android') {
    const tts = (NativeModules as { AtlasTts?: { voiceLab?: unknown } }).AtlasTts;
    out['android-voice-lab'] = typeof tts?.voiceLab === 'function';
  }
  return out;
}

export function readinessLabel(status: RuntimeReadiness): string {
  return RUNTIME_READINESS_LABEL[status];
}
