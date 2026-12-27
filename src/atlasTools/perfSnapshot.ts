/**
 * The numbers one device benchmark needs, kept in memory so the Diagnostics copy carries them: memory before and after the model
 * loads and after the last reply (with the peak since launch), and the last reply's prompt and writing timings. Counts, sizes and
 * times only: never prompt or reply text. Reading memory is one native call and, on Android, one small /proc read, done after a
 * load or a reply has finished, never while tokens are being written.
 */
import { logIgnored } from '../utils/logIgnored';
import { recordModelReply } from '../services/modelPerformance';

export interface MemoryReading {
  /** The app's footprint as the memory sensor reports it (DeviceMemoryModule). */
  footprintMB?: number | null;
  /** Resident memory and its peak since launch, from /proc/self/status (Android, where the model runs inside the app). */
  rssMB?: number | null;
  peakMB?: number | null;
}
export interface ReplyTimings {
  /** The whole prompt, and the part the engine had to read (the rest came from its cache). */
  promptTokens: number;
  readTokens: number;
  promptMs: number;
  outTokens: number;
  writeMs: number;
}
type When = 'beforeLoad' | 'afterLoad' | 'afterReply';
const state: { memory: Partial<Record<When, MemoryReading>>; reply: ReplyTimings | null } = { memory: {}, reply: null };

/** VmRSS and VmHWM (peak resident) in MB from /proc/self/status text, or null when it has no VmRSS line. Pure. */
export function parseProcStatus(text: string): { rssMB: number; peakMB: number } | null {
  const kb = (name: string): number | null => {
    const m = new RegExp(`^${name}:\\s+(\\d+)\\s*kB`, 'm').exec(text || '');
    return m ? Number(m[1]) / 1024 : null;
  };
  const rss = kb('VmRSS');
  return rss === null ? null : { rssMB: Math.round(rss), peakMB: Math.round(kb('VmHWM') ?? rss) };
}

type FootprintReader = () => Promise<{ footprintMB: number } | null>;
/** Set by the model service, which already depends on the hardware service, so this module does not (no import cycle). */
let footprintReader: FootprintReader | null = null;
export function setFootprintReader(reader: FootprintReader | null): void { footprintReader = reader; }

/** One memory reading now. Any part that cannot be read is left out. */
export async function readMemory(): Promise<MemoryReading> {
  const out: MemoryReading = {};
  try {
    const proc = footprintReader ? await footprintReader() : null;
    if (proc && proc.footprintMB > 0) out.footprintMB = proc.footprintMB;
  } catch (skippedError) { logIgnored('perfSnapshot footprint')(skippedError); }
  try {
    const status = parseProcStatus(await require('react-native-fs').readFile('/proc/self/status', 'utf8'));
    if (status) { out.rssMB = status.rssMB; out.peakMB = status.peakMB; }
  } catch { /* not Android (Windows, iOS): no /proc */ }
  return out;
}

/** Takes a reading in the background and keeps it under `when`. Never throws and never delays the caller. */
export function noteMemory(when: When): void {
  readMemory().then((m) => { state.memory[when] = m; }, logIgnored('perfSnapshot noteMemory'));
}

export interface ReplyMeasurementMeta {
  modelId?: string;
  modelName?: string;
  /** Backend actually reported by the loaded engine, when known. */
  backend?: string | null;
  /** Measured time to first token in milliseconds, when the caller timed it. */
  ttftMs?: number | null;
}

/** Records a measured reply for the model performance summary (AG-023). Unknown fields are left absent. */
function recordFromTimings(t: Record<string, unknown>, totalPromptTokens: number, meta?: ReplyMeasurementMeta): void {
  const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  let backend = meta?.backend;
  if (backend === undefined) {
    try { backend = (require('./speed') as typeof import('./speed')).currentBackend?.() ?? null; } catch { backend = null; }
  }
  try {
    recordModelReply({
      ...(meta?.modelId ? { modelId: meta.modelId } : {}), ...(meta?.modelName ? { modelName: meta.modelName } : {}),
      backend: backend ?? null,
      ...(meta?.ttftMs !== undefined ? { ttftMs: meta.ttftMs } : {}),
      tokensPerSecond: positive(t.predicted_per_second),
      decodeMs: positive(t.predicted_ms), outputTokens: positive(t.predicted_n),
      promptTokens: totalPromptTokens > 0 ? totalPromptTokens : null,
    });
  } catch { /* measuring never brakes a reply */ }
}

/** The last reply's timings from llama.rn's completion result (llama-server's on Windows). Ignored when it reported none. */
export function noteReplyTimings(cr: { tokens_evaluated?: unknown; timings?: Record<string, unknown> } | null | undefined, meta?: ReplyMeasurementMeta): void {
  const t = cr?.timings;
  const n = (v: unknown): number => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
  if (!t || !(n(t.predicted_n) || n(t.prompt_n))) return;
  state.reply = {
    promptTokens: Math.max(n(cr?.tokens_evaluated), n(t.prompt_n)), readTokens: n(t.prompt_n), promptMs: n(t.prompt_ms),
    outTokens: n(t.predicted_n), writeMs: n(t.predicted_ms),
  };
  recordFromTimings(t, Math.max(n(cr?.tokens_evaluated), n(t.prompt_n)), meta);
}

export const perfSnapshot = (): { memory: Partial<Record<When, MemoryReading>>; reply: ReplyTimings | null } => ({ memory: { ...state.memory }, reply: state.reply });
export function resetPerfSnapshot(): void { state.memory = {}; state.reply = null; }

export interface PerfInput {
  snapshot: ReturnType<typeof perfSnapshot>;
  now?: MemoryReading;
  /** The context the model really loaded with, what the setting asked for, and what its file header said. */
  loaded?: { contextLength: number; setting: string; trainedContext?: number | null; kvBytesPerToken?: number | null; cacheType?: string } | null;
  firstTokenSec?: number;
  decodeTps?: number;
  /** Windows: the llama-server processes, where the model's memory really is. */
  servers?: Array<{ rssMB?: number | null; peakMB?: number | null }>;
}

const mb = (v: number | null | undefined): string | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? `${Math.round(v)} MB` : null);
const rate = (tokens: number, ms: number): string => (ms > 0 ? `${(tokens / (ms / 1000)).toFixed(1)} tok/s` : '? tok/s');
const reading = (m: MemoryReading | undefined): string | null => (m ? mb(m.rssMB ?? m.footprintMB) : null);

function contextLine(l: NonNullable<PerfInput['loaded']>): string {
  const trained = l.trainedContext ? `, model trained for ${l.trainedContext}` : '';
  const kv = l.kvBytesPerToken
    ? `; KV cache about ${Math.round((l.contextLength * l.kvBytesPerToken) / 1048576)} MB (${l.cacheType ?? '?'}, ${(l.kvBytesPerToken / 1024).toFixed(1)} KB per token, from the file header)`
    : '; KV cache size not read from the file header (estimated)';
  return `Context: ${l.contextLength} tokens loaded (setting ${l.setting})${trained}${kv}`;
}

function replyLine(p: PerfInput): string | null {
  const r = p.snapshot.reply;
  if (!r) return null;
  const first = p.firstTokenSec && p.firstTokenSec > 0 ? `first word after ${p.firstTokenSec.toFixed(2)} s; ` : '';
  const reused = r.promptTokens > r.readTokens ? `, ${r.promptTokens - r.readTokens} more reused from the cache` : '';
  return `Last reply: ${first}read ${r.readTokens} prompt tokens in ${(r.promptMs / 1000).toFixed(2)} s (${rate(r.readTokens, r.promptMs)})${reused}; wrote ${r.outTokens} tokens at ${rate(r.outTokens, r.writeMs)}`;
}

function memoryLine(p: PerfInput): string | null {
  const m = p.snapshot.memory;
  const parts = [
    ['before model load', reading(m.beforeLoad)], ['after load', reading(m.afterLoad)], ['after last reply', reading(m.afterReply)],
    ['now', reading(p.now)], ['peak since launch', mb(p.now?.peakMB ?? m.afterReply?.peakMB)],
  ].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`);
  return parts.length ? `Memory (app): ${parts.join(', ')}` : null;
}

/** Plain lines for the Diagnostics copy. Pure. */
export function perfLines(p: PerfInput): string[] {
  const lines: string[] = [];
  if (p.loaded) lines.push(contextLine(p.loaded));
  const reply = replyLine(p);
  if (reply) lines.push(reply);
  else if (p.decodeTps && p.decodeTps > 0) lines.push(`Last reply: wrote at ${p.decodeTps.toFixed(1)} tok/s (engine timings not reported)`);
  const memory = memoryLine(p);
  if (memory) lines.push(memory);
  for (const s of p.servers ?? []) {
    const now = mb(s.rssMB);
    if (now) lines.push(`Memory (llama-server): ${now} now${mb(s.peakMB) ? ', peak '.concat(String(mb(s.peakMB))) : ''}`);
  }
  return lines;
}
