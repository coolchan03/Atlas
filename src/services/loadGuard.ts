/**
 * Load guard: survives a native crash during a model load or while a reply is written.
 *
 * A native abort (SIGSEGV in a GPU driver, an out-of-memory kill by Android) takes the whole process down, so
 * nothing in JS can catch it. What can be done is to write a breadcrumb BEFORE each dangerous native step and
 * remove it when the step is over. If the next launch finds a breadcrumb still there, the process died during
 * that step: the exact configuration (model + accelerator + MTP + vision + KV cache type + flash attention) is
 * remembered as a crash, and the next load of the same configuration steps down to a safer one instead of
 * crashing again. The cache and flash steps come before the accelerator is given up.
 *
 * Nothing here deletes a model, an attachment or a setting. It only records what happened and decides how much
 * optional machinery (picture file, MTP drafting, cache and flash settings, GPU/NPU) to switch on for the next load.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceInfo from 'react-native-device-info';
import logger from '../utils/logger';
import { flushAppLog } from '../utils/appLog';
import { __resetExitReasonsForTests, explainExit, isBenignExit, noteLastExit } from './exitReasons';
import { recordModelHealth } from './modelHealth';
import { recordCompatibilityOutcome } from './modelCompatibility';

const STORAGE_KEY = '@atlas/loadGuard.v1';
/** A crash is forgotten after this long, so a fixed driver or a freed-up phone gets another chance. */
const CRASH_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_CRASH_RECORDS = 40;
const MAX_FAILURES = 12;

/**
 * The installed app's version and build, e.g. "0.0.266+576". A crash recorded under another build says nothing about
 * this one (a native fix may have landed since), so records from other builds are dropped. Empty when unknown.
 */
function currentBuild(): string {
  try {
    const version = DeviceInfo.getVersion?.() ?? '';
    const build = DeviceInfo.getBuildNumber?.() ?? '';
    return version ? `${version}${build ? '+'.concat(String(build)) : ''}` : '';
  } catch { return ''; }
}

export type LoadStage = 'check' | 'init' | 'draft' | 'vision' | 'output-check' | 'vulkan' | 'reply';

const STAGE_LABEL: Record<LoadStage, string> = {
  check: 'checking the file',
  init: 'starting the model',
  draft: 'starting the MTP draft file',
  vision: 'starting the picture (vision) file',
  'output-check': 'testing the first reply',
  vulkan: 'starting the Vulkan GPU engine',
  reply: 'writing a reply',
};

/** The KV cache type the guard falls back to: the one every backend accepts, and the one that uses the most memory. */
const SAFE_CACHE = 'f16';

/**
 * The parts of a load that can change whether it crashes. Context length is NOT part of it (shrinking it is a remedy).
 * `cache` and `flash` are optional: a configuration recorded before they were tracked is matched without them.
 */
export interface LoadConfig {
  modelPath: string;
  backend: string;
  mtp: boolean;
  vision: boolean;
  /** The KV cache type in use (f16, q8_0, q4_0). */
  cache?: string;
  /** Whether flash attention is on. */
  flash?: boolean;
}

interface Breadcrumb extends LoadConfig {
  startedAt: number;
  stage: LoadStage;
  contextLength?: number;
  gpuLayers?: number;
  /** The size of the prompt a reply was reading, so a crash on a long message says so. */
  prompt?: PromptSize;
  /** The app build that wrote the breadcrumb. */
  build?: string;
}

/** How big the prompt was: characters and messages, after the context window was managed. */
export interface PromptSize { chars: number; messages: number }

let lastPrompt: PromptSize | undefined;
/** Notes the size of the prompt about to be read by the model. The next breadcrumb for a reply carries it. */
export function noteReplyPrompt(chars: number, messages: number): void { lastPrompt = { chars, messages }; }

export interface CrashRecord extends LoadConfig {
  signature: string;
  stage: LoadStage;
  count: number;
  lastAt: number;
  contextLength?: number;
  gpuLayers?: number;
  /** What the operating system said ended that run, when it said (Android 11 and up). */
  exitReason?: string;
  /** The prompt size of the reply that was being read when the run ended. */
  prompt?: PromptSize;
  /** The app build the crash happened in. Records without one come from before builds were tracked. */
  build?: string;
}

/** A load that failed in a way JS could see (not a crash). Kept so the failing operation can be explained later. */
export interface FailureRecord extends LoadConfig {
  stage: LoadStage;
  at: number;
  message: string;
  /** The last lines llama.cpp itself printed, when it printed any. */
  nativeTail?: string;
}

interface GuardState {
  inFlight: Breadcrumb | null;
  crashes: Record<string, CrashRecord>;
  failures: FailureRecord[];
}

let state: GuardState = { inFlight: null, crashes: {}, failures: [] };
let loaded: Promise<void> | null = null;
let recovered: CrashRecord | null = null;
let writeChain: Promise<void> = Promise.resolve();

/** The key from before the cache and flash settings were tracked. Records saved under it stay in force after an update. */
function legacySignature(c: LoadConfig): string {
  // Vulkan is text-only, so crash keys must match the configuration used natively.
  const textOnly = c.backend.toLowerCase() === 'vulkan';
  return `${c.modelPath}|${c.backend}|mtp:${!textOnly && c.mtp ? 1 : 0}|vision:${!textOnly && c.vision ? 1 : 0}`;
}

export function loadSignature(c: LoadConfig): string {
  const memory = c.cache === undefined && c.flash === undefined ? '' : `|kv:${c.cache ?? '-'}|flash:${c.flash === undefined ? '-' : c.flash ? 1 : 0}`;
  return `${legacySignature(c)}${memory}`;
}

/** The crash remembered for this configuration: under its full key, or under the older key that has no cache or flash in it. */
function crashFor(c: LoadConfig): CrashRecord | undefined {
  return state.crashes[loadSignature(c)] ?? state.crashes[legacySignature(c)];
}

/** The cache and flash settings of a configuration in words, for notes and the log. Empty when neither was recorded. */
export function describeMemory(c: Pick<LoadConfig, 'cache' | 'flash'>): string {
  const parts: string[] = [];
  if (c.cache !== undefined) parts.push(`${c.cache} cache`);
  if (c.flash !== undefined) parts.push(`flash attention ${c.flash ? 'on' : 'off'}`);
  return parts.length ? ` with ${parts.join(' and ')}` : '';
}

/** A quantized cache or flash attention: the settings a model that runs fine on the safe ones can still crash on. */
const isRiskyMemory = (c: LoadConfig): boolean => c.flash === true || (c.cache !== undefined && c.cache !== SAFE_CACHE);

function persist(): Promise<void> {
  // Serialized so two quick breadcrumbs cannot land out of order; the caller awaits it before the native call.
  const snapshot = JSON.stringify(state);
  writeChain = writeChain.then(() => AsyncStorage.setItem(STORAGE_KEY, snapshot)).catch((e) => {
    logger.warn('[LOAD-GUARD] could not save the load record:', e);
  });
  return writeChain;
}

function prune(now: number): void {
  const build = currentBuild();
  // After an update every configuration gets a fresh try: the crash may have been fixed in this build.
  const entries = Object.values(state.crashes).filter((c) => now - c.lastAt < CRASH_TTL_MS && (!build || c.build === build))
    .sort((a, b) => b.lastAt - a.lastAt).slice(0, MAX_CRASH_RECORDS);
  state.crashes = Object.fromEntries(entries.map((c) => [c.signature, c]));
  state.failures = state.failures.slice(-MAX_FAILURES);
}

/** Keeps a typed model health record and per-device outcome for a recovered crash. Never deletes the model or a chat. */
function noteRecoveredCrashHealth(crumb: Breadcrumb, exitNote?: string): void {
  const promptNote = crumb.prompt ? ` (prompt ${crumb.prompt.chars} characters in ${crumb.prompt.messages} messages)` : '';
  void recordModelHealth({
    stage: 'recovered-crash', errorCode: 'native_crash',
    message: `The app closed while ${STAGE_LABEL[crumb.stage]}${describeMemory(crumb)}${promptNote}.`,
    modelFile: crumb.modelPath, backend: crumb.backend, contextLength: crumb.contextLength, gpuLayers: crumb.gpuLayers,
    exitReason: exitNote, promptChars: crumb.prompt?.chars,
  });
  void recordCompatibilityOutcome({ modelFile: crumb.modelPath, backend: crumb.backend, result: 'crashed', reasonCode: `crash:${crumb.stage}` });
}

/**
 * Read the saved record once per process. If the previous process left a breadcrumb, it died mid-step:
 * turn it into a crash record. Safe to call from anywhere, any number of times.
 */
export function recoverFromPreviousRun(now: number = Date.now()): Promise<CrashRecord | null> {
  if (!loaded) {
    loaded = (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<GuardState>;
          state = { inFlight: parsed.inFlight ?? null, crashes: parsed.crashes ?? {}, failures: parsed.failures ?? [] };
        }
      } catch (e) {
        logger.warn('[LOAD-GUARD] the saved load record was unreadable and was reset:', e);
        state = { inFlight: null, crashes: {}, failures: [] };
      }
      let crumb = state.inFlight;
      let exitNote: string | undefined;
      if (crumb) {
        // The system's own record of how that run ended. A load or reply cut short because the person closed the app says nothing about the model, so it
        // is not recorded as a crash (and the next load is not made more careful for it). No record, or one from before the step began: as before.
        const exit = await noteLastExit().catch(() => null);
        if (exit && exit.at >= crumb.startedAt) {
          if (isBenignExit(exit)) {
            logger.log(`[LOAD-GUARD] the previous run ended during ${STAGE_LABEL[crumb.stage]}, but ${explainExit(exit)}: not recorded as a crash`);
            state.inFlight = null;
            crumb = null;
            await persist();
          } else exitNote = explainExit(exit);
        }
      }
      if (crumb) {
        const signature = loadSignature(crumb);
        const prev = state.crashes[signature];
        recovered = {
          modelPath: crumb.modelPath, backend: crumb.backend, mtp: crumb.mtp, vision: crumb.vision, signature,
          cache: crumb.cache, flash: crumb.flash,
          stage: crumb.stage, count: (prev?.count ?? 0) + 1, lastAt: now,
          contextLength: crumb.contextLength, gpuLayers: crumb.gpuLayers, exitReason: exitNote, prompt: crumb.prompt, build: crumb.build,
        };
        state.crashes[signature] = recovered;
        state.inFlight = null;
        logger.error(`[LOAD-GUARD] the previous run ended while ${STAGE_LABEL[crumb.stage]} (${crumb.backend}${describeMemory(crumb)}, MTP ${crumb.mtp ? 'on' : 'off'}, pictures ${crumb.vision ? 'on' : 'off'}${crumb.contextLength ? ', context '.concat(String(crumb.contextLength)) : ''}): recorded as a crash${exitNote ? '; the system says '.concat(String(exitNote)) : ''}`);
        noteRecoveredCrashHealth(crumb, exitNote);
      }
      const before = Object.keys(state.crashes).length;
      prune(now);
      if (recovered && !state.crashes[recovered.signature]) {
        logger.log('[LOAD-GUARD] that crash happened in an older build of Atlantis, so it is not held against this one');
        recovered = null;
      }
      if (crumb || Object.keys(state.crashes).length !== before) await persist();
    })();
  }
  return loaded.then(() => recovered);
}

/** Write the breadcrumb and WAIT until it is saved: call this immediately before a native step. */
export async function enterStage(config: LoadConfig & { stage: LoadStage; contextLength?: number; gpuLayers?: number }): Promise<void> {
  await recoverFromPreviousRun();
  state.inFlight = { ...config, startedAt: Date.now(), build: currentBuild(), ...(config.stage === 'reply' && lastPrompt ? { prompt: lastPrompt } : {}) };
  // The rolling app log is written out first, so the lines just before a crash are on the phone when the next launch reads them.
  await flushAppLog();
  await persist();
}

/** The native step finished (or failed in a way JS saw): remove the breadcrumb. */
export async function leaveStage(): Promise<void> {
  await recoverFromPreviousRun();
  if (!state.inFlight) return;
  state.inFlight = null;
  await persist();
}

/** The whole configuration loaded: it is no longer suspected. */
export async function recordLoadSuccess(config: LoadConfig): Promise<void> {
  await recoverFromPreviousRun();
  state.inFlight = null;
  delete state.crashes[loadSignature(config)];
  delete state.crashes[legacySignature(config)];
  await persist();
}

/** A load failed with an error JS could read. Keep the failing operation and any native message. */
export async function recordLoadFailure(failure: Omit<FailureRecord, 'at'>): Promise<void> {
  await recoverFromPreviousRun();
  state.inFlight = null;
  state.failures.push({ ...failure, message: failure.message.slice(0, 400), at: Date.now() });
  prune(Date.now());
  await persist();
}

/** Automatic routing is deliberately stricter than a manual retry. */
export function hasRecentModelCrash(modelPath: string): boolean {
  return Object.values(state.crashes).some(record => record.modelPath === modelPath && Date.now() - record.lastAt < CRASH_TTL_MS);
}
export function isQuarantined(config: LoadConfig): boolean {
  const record = crashFor(config);
  return !!record && Date.now() - record.lastAt < CRASH_TTL_MS;
}

export interface LoadPlan {
  backend: string;
  mtp: boolean;
  vision: boolean;
  /** The KV cache type and flash attention to load with: the requested ones, unless a step-down changed them. */
  cache?: string;
  flash?: boolean;
  /** True when nothing safer than the requested configuration is left and that one has crashed before. */
  blocked: boolean;
  /** Plain-language notes on what was switched off and why, for the UI and the report. */
  notes: string[];
}

/**
 * Pick how much to switch on. Steps, each only taken while the one before has crashed this phone:
 *   as requested  →  same accelerator without MTP/pictures  →  safe cache and flash off  →  CPU without MTP/pictures.
 * An accelerator the user chose explicitly is never swapped silently: that case is `blocked` so the caller can say so.
 */
export function planLoad(requested: LoadConfig, opts: { explicitBackend: boolean; cpuBackend: string }): LoadPlan {
  const notes: string[] = [];
  const { cpuBackend } = opts;
  const plan = (c: LoadConfig, blocked: boolean): LoadPlan => ({ backend: c.backend, mtp: c.mtp, vision: c.vision, cache: c.cache, flash: c.flash, blocked, notes });
  if (!isQuarantined(requested)) return plan(requested, false);

  const crash = crashFor(requested) as CrashRecord;
  const why = `Atlantis closed while ${STAGE_LABEL[crash.stage]}${describeMemory(crash)} last time`;
  const optional = requested.mtp || requested.vision;
  const dropped = [requested.mtp ? 'MTP drafting' : '', requested.vision ? 'the picture file' : ''].filter(Boolean).join(' and ');

  if (optional) {
    const lean = { ...requested, mtp: false, vision: false };
    if (!isQuarantined(lean)) {
      notes.push(`${why}, so this load leaves out ${dropped}. Your files and settings are untouched. To try them again, use Settings → Safe Model Loading → Forget crash history.`);
      return plan(lean, false);
    }
  }
  // The cache and flash settings are the cheapest thing to change and the likeliest cause, so they go before the accelerator is given up.
  if (isRiskyMemory(requested)) {
    const safe = { ...requested, mtp: false, vision: false, cache: SAFE_CACHE, flash: false };
    if (!isQuarantined(safe)) {
      notes.push(`${why}, so this load uses an f16 cache with flash attention off${optional ? ' and leaves out '.concat(String(dropped)) : ''}. Your files and settings are untouched. To try them again, use Settings → Safe Model Loading → Forget crash history.`);
      return plan(safe, false);
    }
  }
  if (crash.stage === 'reply') {
    // The load itself worked; the reply closed the app (often low memory on a long chat). Loading is never refused for that.
    notes.push(`${why}, so this load leaves out the extras and keeps the cache small where it can. If it closes again, start a new chat or lower the context length in the model settings.`);
    return plan({ ...requested, mtp: false, vision: false, ...(isRiskyMemory(requested) ? { cache: SAFE_CACHE, flash: false } : {}) }, false);
  }
  if (requested.backend !== cpuBackend) {
    const cpu = { ...requested, backend: cpuBackend, mtp: false, vision: false };
    if (!opts.explicitBackend && !isQuarantined(cpu)) {
      notes.push(`${why} on the ${requested.backend.toUpperCase()}, so this load uses the CPU${optional ? ' without '.concat(String(dropped)) : ''}.`);
      return plan(cpu, false);
    }
    notes.push(`${why} on the ${requested.backend.toUpperCase()}. Choose Automatic or CPU for this model, or turn on Safe Model Loading, then try again.`);
    return plan({ ...requested, mtp: false, vision: false }, true);
  }
  const tried = isRiskyMemory(requested) ? 'with an f16 cache and flash attention off' : 'with nothing extra switched on';
  notes.push(`${why} even on the CPU ${tried}, so Atlantis will not try this exact file again automatically. The file may be damaged or unsupported by this build. Re-download it, or choose another model. You can retry from Settings → Safe Model Loading → Forget crash history.`);
  return plan({ ...requested, mtp: false, vision: false }, true);
}

/** Everything a settings screen needs to explain the situation without showing raw logs. */
export function describeLoadHealth(): { crashes: CrashRecord[]; lastFailure: FailureRecord | null; summary: string } {
  const crashes = Object.values(state.crashes).sort((a, b) => b.lastAt - a.lastAt);
  const lastFailure = state.failures.length ? state.failures[state.failures.length - 1] : null;
  const name = (p: string): string => p.split('/').pop() ?? p;
  let summary = 'No model load has crashed Atlantis recently.';
  if (crashes.length) {
    const c = crashes[0];
    summary = `Atlantis closed while ${STAGE_LABEL[c.stage]}${describeMemory(c)} for ${name(c.modelPath)} (${c.backend}${c.mtp ? ', MTP' : ''}${c.vision ? ', pictures' : ''}). ${c.prompt ? ' The reply was reading a prompt of '.concat(String(c.prompt.chars), ' characters in ', String(c.prompt.messages), ' messages.') : ''} That setup is now loaded more carefully.${c.exitReason ? ' The system says '.concat(String(c.exitReason), '.') : ''}`;
  } else if (lastFailure) {
    summary = `The last load of ${name(lastFailure.modelPath)} failed while ${STAGE_LABEL[lastFailure.stage]}: ${lastFailure.message}`;
  }
  return { crashes, lastFailure, summary };
}

/** Forget remembered crashes (the user's way back after fixing a file or updating the app). */
export async function clearCrashHistory(): Promise<void> {
  await recoverFromPreviousRun();
  state.crashes = {};
  state.inFlight = null;
  await persist();
}

/** Test seam: forget everything held in memory (not the saved copy) so the next call re-reads storage. */
export function __resetLoadGuardForTests(): void {
  state = { inFlight: null, crashes: {}, failures: [] };
  loaded = null;
  recovered = null;
  __resetExitReasonsForTests();
  writeChain = Promise.resolve();
}
