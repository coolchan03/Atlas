import { logIgnored } from '../utils/logIgnored';
import { currentBackend, recordSpeed } from './speed';
import { useAccelRecord } from './accelRecord';
import { noteStage } from './stageTimes';
import { useSpecBenefit } from './specBenefit';
import { useAppStore } from '../stores/appStore';
import { noteMemory, noteReplyTimings, type ReplyMeasurementMeta } from './perfSnapshot';

/** How much of the last prompt the engine did not have to read again (its cache already held the start of it). */
export interface PromptReuse { promptTokens: number; processedTokens: number; reusedTokens: number }
let lastReuse: PromptReuse | null = null;

/** The reuse seen by the last completion, or null when the engine did not report it. Lessons are written as an outline, then pieces, then a finish: each should start from the same cached opening. */
export const lastPromptReuse = (): PromptReuse | null => lastReuse;

/** ", prompt P tokens, R reused from the cache" for a log line, or nothing when the engine reported none. */
export function reuseNote(): string {
  const r = lastReuse;
  return r ? `, prompt ${r.promptTokens} tokens (${r.reusedTokens} reused from the cache, ${r.processedTokens} read)` : '';
}

/** Reuse from llama.rn's completion result: the whole prompt (`tokens_evaluated`) against what it actually processed this time (`timings.prompt_n`). Pure. */
export function promptReuseOf(cr: any): PromptReuse | null {
  const total = Number(cr?.tokens_evaluated);
  const processed = Number(cr?.timings?.prompt_n);
  if (!Number.isFinite(total) || !Number.isFinite(processed) || total <= 0 || processed < 0) return null;
  const reused = Math.max(0, total - processed);
  return { promptTokens: total, processedTokens: processed, reusedTokens: reused };
}

/** The time to read a prompt, per 1000 tokens, kept for the model and accelerator that produced it. */
function recordFirstWord(promptMs: unknown, promptTokens: unknown): void {
  const ms = Number(promptMs);
  const n = Number(promptTokens);
  const app = useAppStore.getState();
  const file = app.downloadedModels.find((m) => m.id === app.activeModelId)?.filePath;
  const backend = currentBackend();
  // Kept per 1000 prompt tokens, so a long chat on one accelerator is not compared with a short test on another. Tiny prompts say nothing (overhead).
  if (file && backend && Number.isFinite(ms) && ms > 0 && Number.isFinite(n) && n >= 64) useAccelRecord.getState().recordAnswer(file, backend, (ms / n) * 1000);
}

/** Feed llama.rn's own timings (completion result) into the per-model speed memory. */
export function recordLlamaTimings(cr: any, options?: { fallbackDecode?: number; drafting?: boolean; ttftMs?: number }): void {
  try {
    const { fallbackDecode, drafting, ttftMs } = options ?? {};
    lastReuse = promptReuseOf(cr);
    // The benchmark numbers for Diagnostics: this reply's timings, and memory now that it has finished (read in the background).
    const meta: ReplyMeasurementMeta | undefined = ttftMs !== undefined && ttftMs > 0 ? { ttftMs } : undefined;
    noteReplyTimings(cr, meta);
    noteMemory('afterReply');
    const t = cr?.timings;
    // A reply of real length, with whether speculative decoding was running, feeds the "does it help on this phone" comparison.
    const decode = t?.predicted_per_second || fallbackDecode;
    recordFirstWord(t?.prompt_ms, t?.prompt_n);
    noteStage('prompt', Number(t?.prompt_ms));
    noteStage('writing', Number(t?.predicted_ms));
    if(drafting===true)useSpecBenefit.getState().recordAcceptance(useAppStore.getState().activeModelId??'',cr?.draft_tokens,cr?.draft_tokens_accepted);
    if (drafting !== undefined && decode && Number(t?.predicted_n) >= 24) useSpecBenefit.getState().record(useAppStore.getState().activeModelId ?? '', drafting, decode);
    recordSpeed({
      decode: t?.predicted_per_second || fallbackDecode,
      prefill: t?.prompt_per_second,
      promptTokens: t?.prompt_n,
      outLen: t?.predicted_n,
    });
  } catch (skippedError) { /* best-effort */ logIgnored('speedHooks.ts line 58')(skippedError); }
}
