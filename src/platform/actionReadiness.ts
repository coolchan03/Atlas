/**
 * Live action readiness (audit A01). Builds a runtime probe context from the real stores, device bridges, sandbox
 * runtimes, local storage and network state, then resolves the action's full dependency tree. Undeclared screens or
 * actions are blocked. `useActionAvailability` keeps a control in step with the probe, and `assertActionReady`
 * refuses an action before it runs with the exact missing setup.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { NativeModules } from 'react-native';
import {
  currentTarget, featureAvailability, useFeatureAvailability, type BuildTarget, type FeatureAvailability,
} from './featureSupport';
import {
  declaredActionIds, resolveAction, type ActionAvailability, type DependencyContext,
  type DependencyResolution, type HostName, type PermissionName,
} from './dependencyGraph';
import { readRuntimeFacts, runtimeFactsFor, type RuntimeCapabilityFacts } from './runtimeTruth';
import type { OperationId } from './capabilities';
import { subscribeAvailability, availabilityRevision, notifyAvailabilityChanged } from './availabilityEvents';
export type { ActionAvailability } from './dependencyGraph';

interface VoiceHost {
  status?: () => Promise<{ installed?: boolean; running?: boolean; installing?: boolean }>;
}
interface AtlasBridge {
  ext?: (name: string, req?: Record<string, unknown>) => Promise<any>;
  shell?: { run?: unknown };
  db?: { query?: unknown };
  api?: { status?: unknown };
  voice?: VoiceHost;
  paperTest?: { status?: () => Promise<unknown> };
}

const bridge = (): AtlasBridge | undefined => (globalThis as { atlasHost?: AtlasBridge }).atlasHost;

async function readModels(): Promise<{ text: boolean }> {
  try {
    const app = require('../stores/appStore') as typeof import('../stores/appStore');
    const localId = app.useAppStore.getState().activeModelId || app.useAppStore.getState().loadedTextModelId;
    if (localId) return { text: true };
    const remote = require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore');
    const state = remote.useRemoteServerStore.getState();
    const list = state.activeServerId ? (state.discoveredModels[state.activeServerId] ?? []) : [];
    const remoteReady = !!(state.activeServerId && state.activeRemoteTextModelId
      && (list.length === 0 || list.some((model) => model.id === state.activeRemoteTextModelId)));
    return { text: remoteReady };
  } catch {
    return { text: false };
  }
}

async function readApiKeys(): Promise<{ xai: boolean; github: boolean }> {
  let xai = false;
  let github = false;
  try {
    const x = require('../services/tools/xSearch') as typeof import('../services/tools/xSearch');
    xai = x.useXSearchSettings.getState().apiKey.trim().length > 0;
    if (!xai) {
      await x.useXSearchSettings.getState().loadSecureKey();
      xai = x.useXSearchSettings.getState().apiKey.trim().length > 0;
    }
  } catch { /* keep the fail-closed false */ }
  try {
    const gh = require('../services/github/githubToken') as typeof import('../services/github/githubToken');
    github = gh.getGitHubTokenReady();
    if (!github) github = !!(await gh.loadGitHubToken());
  } catch { /* keep the fail-closed false */ }
  return { xai, github };
}

async function readBinaries(target: BuildTarget): Promise<Record<string, boolean>> {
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
  if (target === 'windows') {
    try {
      const status = await bridge()?.voice?.status?.();
      out.voicebox = !!status?.installed;
    } catch { out.voicebox = false; }
    try {
      const ext = bridge()?.ext;
      const paper = typeof ext === 'function' ? await ext('paper:status', {}) : null;
      if (typeof paper?.runtime?.nodeAvailable === 'boolean') out.node = paper.runtime.nodeAvailable;
      else {
        const check = typeof ext === 'function' ? await ext('program:check', { name: 'node' }) : null;
        out.node = check?.available === true;
      }
    } catch { out.node = false; }
  }
  if (target === 'android') {
    const tts = (NativeModules as { AtlasTts?: { voiceLab?: unknown } }).AtlasTts;
    out['android-voice-lab'] = typeof tts?.voiceLab === 'function';
  }
  return out;
}

async function readStorage(): Promise<{ local: boolean }> {
  const key = `atlas.capability.storage-probe.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}`;
  const value = `probe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const mod = require('@react-native-async-storage/async-storage') as { default?: any } & any;
    const store = mod.default ?? mod;
    await store.setItem(key, value);
    const read = await store.getItem(key);
    await store.removeItem(key);
    return { local: read === value };
  } catch {
    return { local: false };
  }
}

async function readNetwork(): Promise<boolean> {
  try {
    const offGrid = require('../atlasTools/offGridState') as typeof import('../atlasTools/offGridState');
    if (offGrid.offGridOn()) return false;
  } catch { return false; }
  const nav = (globalThis as { navigator?: { onLine?: unknown } }).navigator;
  if (nav?.onLine === false) return false;
  try {
    const net = require('../services/networkStatus') as typeof import('../services/networkStatus');
    await net.refreshNetworkStatus();
    return !net.useNetworkStatus.getState().offline;
  } catch {
    return nav?.onLine === true;
  }
}

async function readSchedulerBridge(target: BuildTarget): Promise<boolean> {
  if (target !== 'windows') return false;
  const host = bridge();
  if (host?.paperTest && typeof host.paperTest.status === 'function') {
    try { await host.paperTest.status(); return true; } catch { /* try the ext bridge next */ }
  }
  if (typeof host?.ext === 'function') {
    try { await host.ext('paper:status', {}); return true; } catch { return false; }
  }
  return false;
}

/** Build a live probe context from the real app state. Never throws; missing facts stay fail-closed. */
export async function buildProbeContext(target: BuildTarget = currentTarget()): Promise<DependencyContext> {
  let facts: Partial<Record<OperationId, RuntimeCapabilityFacts>> = {};
  try { facts = await readRuntimeFacts(target); } catch { facts = runtimeFactsFor(target); }
  const permissions: Partial<Record<PermissionName, boolean>> = {};
  const factFor = (operation: 'camera' | 'microphone' | 'location' | 'device-calendar' | 'screen-control') => {
    const granted = facts[operation]?.permissionGranted;
    if (typeof granted === 'boolean') permissions[operation] = granted;
  };
  factFor('camera'); factFor('microphone'); factFor('location'); factFor('device-calendar'); factFor('screen-control');
  const runtimeFacts: NonNullable<DependencyContext['runtimeFacts']> = { ...facts };
  if (target === 'windows' && typeof bridge()?.ext === 'function') {
    try {
      const status = await bridge()!.ext!('screen:control:status', {});
      const enabled = status?.enabled === true;
      permissions['screen-control'] = enabled;
      runtimeFacts['screen-control'] = { ...(runtimeFacts['screen-control'] ?? {}), installed: true, permissionGranted: enabled, probeAttempted: true, probeSucceeded: true };
    } catch { permissions['screen-control'] = false; }
  }
  const hosts: Partial<Record<HostName, boolean>> = { 'task-scheduler': await readSchedulerBridge(target) };
  const [models, apiKeys, binaries, storage, network] = await Promise.all([
    readModels(), readApiKeys(), readBinaries(target), readStorage(), readNetwork(),
  ]);
  return {
    target, strictRuntime: true, runtimeFacts, permissions, hosts, models, apiKeys, binaries,
    storage: { local: storage.local }, network,
  };
}

/** Resolve an action with a prepared context. Pure. */
export function actionAvailabilityWithContext(screen: string, action: string, context: DependencyContext): ActionAvailability {
  return resolveAction(screen, action, context);
}

/** Live probe for one action: reads real runtime facts and resolves the full recursive dependency tree. */
export async function probeActionReadiness(
  screen: string,
  action: string,
  target: BuildTarget = currentTarget(),
): Promise<ActionAvailability> {
  const context = await buildProbeContext(target);
  return resolveAction(screen, action, context);
}

/** Every declared action on a screen, probed against one live context. */
export async function probeScreenReadiness(screen: string, target: BuildTarget = currentTarget()): Promise<{
  feature: FeatureAvailability;
  actions: ActionAvailability[];
  ready: boolean;
  blocked: ActionAvailability[];
}> {
  const context = await buildProbeContext(target);
  const actions = declaredActionIds(screen).map((action) => resolveAction(screen, action, context));
  const blocked = actions.filter((action) => action.status === 'blocked');
  return { feature: featureAvailability(screen, target), actions, ready: blocked.length === 0, blocked };
}

/**
 * Check an action right before it runs. Throws a plain sentence with the missing setup unless the action is ready.
 * `needs-setup` is refused for execution; blocked (undeclared or unsupported platform) is refused as well.
 */
export async function assertActionReady(screen: string, action: string, target: BuildTarget = currentTarget()): Promise<ActionAvailability> {
  const result = await probeActionReadiness(screen, action, target);
  if (!result.ready) {
    const next = result.setup ? ` ${result.setup}` : '';
    throw new Error(result.reason ? `${result.reason}${next}` : `The ${action} action on ${screen} is not ready.${next}`);
  }
  return result;
}

/** Flat list of dependency problems for a prominent setup message. */
export function missingSetupLines(results: readonly DependencyResolution[]): string[] {
  const lines: string[] = [];
  for (const item of results) {
    if (item.state !== 'ready') lines.push(`${item.label}: ${setupSentence(item.reason, item.setup)}`);
    if (item.children.length) lines.push(...missingSetupLines(item.children));
  }
  return [...new Set(lines)];
}

export { notifyAvailabilityChanged };

export interface ActionProbeState {
  availability: ActionAvailability;
  /** True after at least one live probe finished (or failed closed). */
  checked: boolean;
}

/**
 * React hook: starts from the static declaration, runs the live probe, and re-runs when availability is refreshed.
 * `checked` stays false until the probe answers, so a control does not flash a setup message before the check.
 */
export function useActionProbe(screen: string, action: string, target: BuildTarget = currentTarget()): ActionProbeState {
  const revision = useSyncExternalStore(subscribeAvailability, availabilityRevision, availabilityRevision);
  const [state, setState] = useState<ActionProbeState>(() => ({
    availability: resolveAction(screen, action, { target }), checked: false,
  }));
  useEffect(() => {
    let alive = true;
    setState({ availability: resolveAction(screen, action, { target }), checked: false });
    void probeActionReadiness(screen, action, target)
      .then((next) => { if (alive) setState({ availability: next, checked: true }); })
      .catch(() => { if (alive) setState((prev) => ({ ...prev, checked: true })); });
    return () => { alive = false; };
  }, [screen, action, target, revision]);
  return state;
}

/** Fire-and-forget probe that always keeps the live target when no target was fixed by the caller. */
export function useActionAvailability(screen: string, action: string, target: BuildTarget = currentTarget()): ActionAvailability {
  return useActionProbe(screen, action, target).availability;
}

export interface NavigationReadiness {
  screen: string;
  target: BuildTarget;
  allowed: boolean;
  checked: boolean;
  reason: string;
  setup: string;
  feature: FeatureAvailability;
  openAction: ActionAvailability;
}

export interface ScreenGuardState extends NavigationReadiness {
  /** Plain setup message to show when checked and the screen or its open action is not ready. */
  notice: string;
}

function setupSentence(reason: string, setup: string): string {
  return [reason, setup].filter((part) => !!part && !!part.trim()).join(' ');
}

/** Static navigation check: screen visibility plus the recursive open action with no runtime facts assumed. */
export function navigationReadiness(screen: string, target: BuildTarget = currentTarget()): NavigationReadiness {
  const feature = featureAvailability(screen, target);
  const openAction = resolveAction(screen, 'open', { target });
  const allowed = feature.available && openAction.allowed;
  const reason = !feature.available ? feature.reason : openAction.reason;
  const setup = !feature.available ? feature.action : openAction.setup;
  return { screen, target, allowed, checked: true, reason, setup, feature, openAction };
}

/** Live navigation check with the same recursive probes as an action. Fails closed on probes that throw. */
export async function probeNavigationReadiness(screen: string, target: BuildTarget = currentTarget()): Promise<NavigationReadiness> {
  const feature = featureAvailability(screen, target);
  let openAction: ActionAvailability;
  try {
    const context = await buildProbeContext(target);
    openAction = resolveAction(screen, 'open', context);
  } catch {
    openAction = resolveAction(screen, 'open', { target });
  }
  const allowed = feature.available && openAction.allowed;
  const reason = !feature.available ? feature.reason : openAction.reason;
  const setup = !feature.available ? feature.action : openAction.setup;
  return { screen, target, allowed, checked: true, reason, setup, feature, openAction };
}

/** True only when this build can open the screen now. */
export async function canNavigateTo(screen: string, target: BuildTarget = currentTarget()): Promise<boolean> {
  return (await probeNavigationReadiness(screen, target)).allowed;
}

/** Reactive screen + open-action guard for screen components and navigation checks. */
export function useScreenGuard(screen: string, target: BuildTarget = currentTarget()): ScreenGuardState {
  const feature = useFeatureAvailability(screen, target);
  const probe = useActionProbe(screen, 'open', target);
  const openAction = probe.availability;
  const allowed = feature.available && openAction.allowed;
  const reason = !feature.available ? feature.reason : openAction.reason;
  const setup = !feature.available ? feature.action : openAction.setup;
  const ready = allowed && openAction.ready;
  const notice = probe.checked && !ready ? setupSentence(reason, setup) : '';
  return { screen, target, allowed, checked: probe.checked, reason, setup, feature, openAction, notice };
}
