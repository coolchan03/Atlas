import { logIgnored } from '../utils/logIgnored';
import { redactForSharing } from '../utils/explainError';
import { knownSecretValues } from '../secrets/knownSecrets';
/**
 * A short, plain-text summary of this phone and how Atlas is running on it, to copy and paste when something is slow or
 * broken: no chats, no file names, no keys, nothing personal. The text builder is pure (tested); the gatherer reads the app.
 */
export interface DiagnosticsInput {
  app: string;
  device: { model: string; os: string; ramGB: number; freeGB: number; soc: string; cores: number; fastThreads: number };
  gpus: string[];
  settings: { backend: string; threads: number | 'auto'; context: number; gpuLayers: number; flashAttn: boolean; cache: string; warmUp: boolean };
  model: { name: string; engine: string; sizeMB: number; quant?: string; loadSeconds?: number } | null;
  running: { gpu: boolean; backend: string; layers: string; threads?: number } | null;
  speed: { decode: number; prefill: number; replies: number } | null;
  tuned: boolean;
  lastCall: string | null;
  /** The newest call-state lines (phase changes, errors, route), oldest first. */
  callTrace?: string[];
  /** The llama.rn version and what the first-reply check found for each GPU setting tried (see services/outputHealth.ts). */
  llamaRn?: string;
  gpuChecks?: string[];
  /** Benchmark numbers (loaded context and KV cache size, the last reply's timings, memory at load and after replies). See perfSnapshot.ts. */
  perf?: string[];
  /** How the launch before this one ended, and the last lines it wrote. Survives a crash, unlike the call trace. */
  previous?: { health: string; ended: string; tail: string[]; exit?: string; lastMemory?: string };
  /** Typed model health failures recorded on this device (no chat text or file paths). */
  modelHealth?: string[];
  /** Bounded local-generation failure records with model metadata and a redacted native-log tail. */
  generationFailures?: string[];
  /** What each model file did on this device only (never a universal recommendation). */
  modelCompatibility?: string[];
}

const num = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '?');

export function formatDiagnostics(d: DiagnosticsInput): string {
  const lines = [
    `Atlantis ${d.app}`,
    `Device: ${d.device.model}, ${d.device.os}, ${num(d.device.ramGB)} GB RAM (${num(d.device.freeGB)} GB free), ${d.device.soc}`,
    `CPU: ${d.device.cores} cores, ${d.device.fastThreads} fast`,
    `GPU: ${d.gpus.length ? d.gpus.join('; ') : 'none found'}`,
    `Settings: backend ${d.settings.backend}, threads ${d.settings.threads}, context ${d.settings.context}, GPU layers ${d.settings.gpuLayers}, flash attention ${d.settings.flashAttn ? 'on' : 'off'}, KV cache ${d.settings.cache}, warm-up ${d.settings.warmUp ? 'on' : 'off'}`,
  ];
  if (d.model) {
    lines.push(`Model: ${d.model.name} (${d.model.engine}${d.model.quant ? ', '.concat(String(d.model.quant)) : ''}, ${Math.round(d.model.sizeMB)} MB)${d.model.loadSeconds != null ? ', loaded in '.concat(String(num(d.model.loadSeconds)), ' s') : ''}`);
    lines.push(d.running
      ? `Running on: ${d.running.backend}${d.running.gpu ? ' (GPU layers '.concat(String(d.running.layers), ')') : ''}${d.running.threads ? ', '.concat(String(d.running.threads), ' threads') : ''}`
      : 'Running on: model not loaded');
    lines.push(d.speed ? `Speed: writes ${num(d.speed.decode)} tok/s, reads ${d.speed.prefill ? String(Math.round(d.speed.prefill)).concat(' tok/s') : 'not measured'} (${d.speed.replies} replies)${d.tuned ? ', settings tuned' : ''}` : 'Speed: not measured yet');
  } else {
    lines.push('Model: none selected');
  }
  if (d.perf?.length) lines.push(`Performance:\n${d.perf.map((l) => '  '.concat(l)).join('\n')}`);
  if (d.llamaRn) lines.push(`llama.rn: ${d.llamaRn}`);
  if (d.model) lines.push(d.gpuChecks?.length ? `First-reply checks for this model:\n${d.gpuChecks.map((c) => '  '.concat(String(c))).join('\n')}` : 'First-reply checks for this model: none yet.');
  lines.push(`Last call: ${d.lastCall ?? 'none yet'}`);
  if (d.callTrace?.length) lines.push(`Call trace (newest 12):\n${d.callTrace.slice(-12).join('\n')}`);
  if (d.modelHealth?.length) lines.push(...d.modelHealth);
  if (d.generationFailures?.length) lines.push(...d.generationFailures);
  if (d.modelCompatibility?.length) lines.push(...d.modelCompatibility);
  if (d.previous) {
    lines.push(`Load health: ${d.previous.health}`);
    lines.push(`The launch before this one ended: ${d.previous.ended}`);
    if (d.previous.exit) lines.push(`What Android recorded for it: ${d.previous.exit}`);
    if (d.previous.lastMemory) lines.push(`Its last memory reading: ${d.previous.lastMemory}`);
    if (d.previous.tail.length) lines.push(`Its last ${d.previous.tail.length} lines:\n${d.previous.tail.join('\n')}`);
  }
  return lines.join('\n');
}

/** How the launch before this one ended and its last lines, read from the crash journal and the load guard. Both are written to disk as it runs. */
async function previousLaunch(): Promise<NonNullable<DiagnosticsInput['previous']>> {
  const RNFS = require('react-native-fs');
  const { PREVIOUS_JOURNAL_PATH, describeEnd } = require('../utils/crashJournal');
  const { describeLoadHealth } = require('../services/loadGuard');
  const text: string = (await RNFS.exists(PREVIOUS_JOURNAL_PATH)) ? await RNFS.readFile(PREVIOUS_JOURNAL_PATH, 'utf8') : '';
  const lines = text.split('\n').filter((l) => l.trim() && !/heartbeat: app running/.test(l));
  const { noteLastExit, explainExit } = require('../services/exitReasons');
  const exit = await noteLastExit().catch(() => null);
  const memory = [...text.split('\n')].reverse().find((l) => /heartbeat: app running, /.test(l));
  return {
    health: describeLoadHealth().summary as string,
    ended: text ? describeEnd(text.slice(-4000)) as string : 'no earlier launch is on record',
    tail: lines.slice(-25).map((l) => l.slice(0, 220)),
    exit: exit ? `${explainExit(exit) as string}${exit.rssKb ? `; it held about ${Math.round(exit.rssKb / 1024)} MB` : ''}` : undefined,
    lastMemory: memory ? memory.replace(/^.*heartbeat: app running, /, '').slice(0, 80) : undefined,
  };
}

/** The benchmark lines: the context the model really loaded with, the last reply's timings and memory readings. Numbers only. */
async function gatherPerf(llm: any, s: { contextMode?: string; contextLength?: number }): Promise<string[]> {
  const { perfLines, perfSnapshot, readMemory } = require('./perfSnapshot');
  const { formatModelPerformanceLines, summarizeModelPerformance } = require('../services/modelPerformance') as typeof import('../services/modelPerformance');
  const loaded = llm.isModelLoaded?.() ? llm.getPerformanceSettings?.() : null;
  const shape = llm.getLoadShape?.() ?? null;
  const stats = llm.getPerformanceStats?.();
  const host = (globalThis as { atlasHost?: { llama?: { memory?: () => Promise<Array<{ rssMB?: number | null; peakMB?: number | null }>> } } }).atlasHost;
  const servers = host?.llama?.memory ? await host.llama.memory().catch(() => []) : [];
  const lines = perfLines({
    snapshot: perfSnapshot(),
    now: await readMemory(),
    loaded: loaded ? { contextLength: loaded.contextLength, setting: s.contextMode === 'auto' ? 'automatic' : String(s.contextLength), trainedContext: shape?.trainedContext, kvBytesPerToken: shape?.kvBytesPerToken, cacheType: shape?.cacheType } : null,
    firstTokenSec: stats?.lastTimeToFirstToken,
    decodeTps: stats?.lastDecodeTokensPerSecond,
    servers,
  });
  return [...lines, ...formatModelPerformanceLines(summarizeModelPerformance())];
}

/** Reads everything from the running app; any piece that cannot be read is left out rather than failing the copy. */
export async function gatherDiagnostics(): Promise<string> {
  const { Platform } = require('react-native');
  const { appVersionLabel } = require('../utils/appVersion');
  const { hardwareService } = require('../services/hardware');
  const { useAppStore } = require('../stores/appStore');
  const { llmService } = require('../services/llm');
  const { vulkanEngine } = require('../services/vulkanEngine');
  const { useSpeedStats, useTuned } = require('./speed');
  const { lastCallTiming } = require('../atlasVoice/turnTiming');
  const safe = async <T,>(fn: () => Promise<T> | T, fallback: T): Promise<T> => { try { return await fn(); } catch { return fallback; } };

  const st = useAppStore.getState();
  const [info, soc, cores, fast, vk] = await Promise.all([
    safe(() => hardwareService.getDeviceInfo(), null as any),
    safe(() => hardwareService.getSoCInfo(), null as any),
    safe(() => hardwareService.getCpuCoreCount(), 0),
    safe(() => hardwareService.getRecommendedThreadCount(), 0),
    safe(() => vulkanEngine.runtimeStatus(), { devices: [] } as any),
  ]);
  const s = st.settings;
  const active = st.downloadedModels.find((m: any) => m.id === st.activeModelId);
  const gpuInfo = safe(() => llmService.getGpuInfo(), null as any);
  const perf = await safe(() => llmService.getPerformanceSettings(), null as any);
  const speed = active ? useSpeedStats.getState().byModel[active.id] : undefined;
  let loadSeconds: number | undefined;
  try { const ms = require('../services/activeModelService/runtimeInfo').getTextRuntimeInfo(active?.id ?? null, false)?.loadDurationMs; if (ms) loadSeconds = ms / 1000; } catch (skippedError) { /* not loaded yet */ logIgnored('diagnostics.ts line 74')(skippedError); }
  const g = await gpuInfo;

  const text = formatDiagnostics({
    app: appVersionLabel(),
    device: {
      model: info?.deviceModel ?? 'unknown', os: `${info?.systemName ?? Platform.OS} ${info?.systemVersion ?? ''}`.trim(),
      ramGB: (info?.totalMemory ?? 0) / 1024 ** 3, freeGB: (info?.availableMemory ?? 0) / 1024 ** 3,
      soc: soc ? `${soc.vendor}${soc.hasNPU && !(typeof globalThis !== 'undefined' && (globalThis as { atlasHost?: unknown }).atlasHost) ? ', NPU' : ''}` : 'unknown', cores, fastThreads: fast,
    },
    gpus: (vk?.devices ?? []).map((d: any) => [d.name, d.description].filter(Boolean).join(' ')),
    settings: { backend: s.inferenceBackend, threads: s.nThreads ? s.nThreads : 'auto', context: s.contextLength, gpuLayers: s.gpuLayers, flashAttn: !!s.flashAttn, cache: s.cacheType, warmUp: !!s.warmUpAfterLoad },
    model: active ? { name: active.name, engine: active.engine ?? 'llama', sizeMB: (active.fileSize ?? 0) / 1024 ** 2, quant: active.quantization, loadSeconds } : null,
    running: active && llmService.isModelLoaded?.() && g ? { gpu: g.gpu, backend: g.gpuBackend || (g.gpu ? 'GPU' : 'CPU'), layers: `${g.gpuLayers}/${g.totalLayers ?? '?'}`, threads: perf?.nThreads } : null,
    speed: speed ? { decode: speed.decode, prefill: speed.prefill, replies: speed.samples } : null,
    tuned: !!(active && useTuned.getState().at[active.id]),
    lastCall: lastCallTiming(),
    callTrace: require('../atlasVoice/callLifecycle').callTrace() as string[],
    llamaRn: await safe(() => require('llama.rn/package.json').version as string, undefined),
    previous: await safe(previousLaunch, undefined),
    perf: await safe(() => gatherPerf(llmService, s), []),
    gpuChecks: active ? await safe(() => require('../services/outputHealth').describeVerdicts(String(active.fileName || String(active.filePath || '').split('/').pop() || '')) as Promise<string[]>, []) : [],
    modelHealth: await safe(() => require('../services/modelHealth').describeModelHealth() as Promise<string[]>, []),
    generationFailures: await safe(() => require('../services/llmFailureDiagnostics').describeGenerationFailures() as Promise<string[]>, []),
    modelCompatibility: await safe(() => require('../services/modelCompatibility').describeModelCompatibility() as Promise<string[]>, []),
  });
  const { getBuildStamp, formatBuildStampLines } = require('../utils/buildStamp') as typeof import('../utils/buildStamp');
  const provenance = formatBuildStampLines(getBuildStamp());
  const withProvenance = `${text}\n\nBuild provenance\n${provenance.join('\n')}`;
  return redactForSharing(withProvenance, await knownSecretValues());
}
