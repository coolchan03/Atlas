/**
 * Real comparison runner (S3-03): loads each chosen model through the active model service, runs a short
 * capped generation on the local engine, reads real engine timings where the engine reports them, then
 * unloads it. It never changes the selected chat model: loading uses preserveSelection and cleanup puts
 * the previous selection back. Tests inject their own CompareRunner instead of this module.
 */
import { Platform } from 'react-native';
import { useAppStore } from '../stores';
import { activeModelService } from '../services/activeModelService';
import { llmService } from '../services/llm';
import { liteRTService } from '../services/litert';
import { hardwareService } from '../services/hardware';
import type { Message } from '../types';
import type { CompareFixture, CompareModel, CompareRunner, GenerateOutcome } from './types';

const COMPARE_MESSAGE_ID = 'model-compare-fixture';

function backendOf(model: CompareModel): string {
  if (model.engine === 'litert') {
    const backend = liteRTService.getActiveBackend?.();
    return backend ? `LiteRT ${String(backend).toUpperCase()}` : 'LiteRT';
  }
  try {
    const selected = llmService.getSelectedBackend?.();
    const gpu = llmService.getGpuInfo?.();
    if (gpu?.gpu) return `GPU (${String(selected ?? gpu.gpuBackend ?? 'accelerated')})`;
    return `CPU (${String(selected ?? 'llama')})`;
  } catch {
    return 'llama';
  }
}

function fixtureMessage(fixture: CompareFixture): Message {
  return { id: COMPARE_MESSAGE_ID, role: 'user', content: fixture.prompt, timestamp: Date.now() };
}

function llamaOutcome(text: string, wallMs: number, backend: string): GenerateOutcome {
  const stats = llmService.getPerformanceStats();
  const decode = Number(stats.lastDecodeTokensPerSecond) || Number(stats.lastTokensPerSecond) || 0;
  const tokens = Number(stats.lastTokenCount) || 0;
  const ttftMs = Number(stats.lastTimeToFirstToken) > 0 ? Math.round(Number(stats.lastTimeToFirstToken) * 1000) : undefined;
  return {
    text, wallMs, backend,
    ...(decode > 0 ? { tokensPerSecond: decode } : {}),
    ...(tokens > 0 ? { completionTokens: tokens } : {}),
    ...(ttftMs != null ? { firstTokenMs: ttftMs } : {}),
  };
}

function liteRtOutcome(text: string, wallMs: number, backend: string): GenerateOutcome {
  const stats = liteRTService.getLastBenchmarkStats?.();
  const decode = Number(stats?.decodeTokensPerSecond) || 0;
  const tokens = Number(stats?.decodeTokenCount) || 0;
  const ttftMs = Number(stats?.ttft) > 0 ? Math.round(Number(stats?.ttft) * 1000) : undefined;
  return {
    text, wallMs, backend,
    ...(decode > 0 ? { tokensPerSecond: decode } : {}),
    ...(tokens > 0 ? { completionTokens: tokens } : {}),
    ...(ttftMs != null ? { firstTokenMs: ttftMs } : {}),
  };
}

/** Builds the real runner. A fresh runner per screen keeps the saved selection private to that screen. */
export function createRealCompareRunner(): CompareRunner {
  let savedActiveId: string | null = null;
  let captured = false;
  let activeModel: CompareModel | null = null;
  let stopRequested = false;

  const rememberSelection = (): void => {
    if (captured) return;
    captured = true;
    savedActiveId = useAppStore.getState().activeModelId;
  };

  return {
    async checkMemory(model) {
      const result = await activeModelService.checkMemoryForModel(model.id, 'text');
      return {
        canLoad: result.canLoad,
        severity: result.severity,
        availableMemoryGB: result.availableMemoryGB,
        requiredMemoryGB: result.requiredMemoryGB,
        message: result.message,
      };
    },
    async load(model) {
      rememberSelection();
      activeModel = model;
      stopRequested = false;
      const started = Date.now();
      await activeModelService.loadTextModel(model.id, undefined, { preserveSelection: true });
      return { loadMs: Date.now() - started, backend: backendOf(model) };
    },
    async generate(model, fixture) {
      const started = Date.now();
      let text = '';
      let outcome: GenerateOutcome;
      if (model.engine === 'litert') {
        try { liteRTService.invalidateConversation?.(); } catch { /* conversation reset is best effort */ }
        text = await liteRTService.generateRaw(fixture.prompt);
        outcome = liteRtOutcome(String(text ?? ''), Date.now() - started, backendOf(model));
      } else {
        text = await llmService.generateWithMaxTokens([fixtureMessage(fixture)], fixture.maxTokens);
        outcome = llamaOutcome(String(text ?? ''), Date.now() - started, backendOf(model));
      }
      return stopRequested ? { ...outcome, stopped: true } : outcome;
    },
    async stop(model) {
      stopRequested = true;
      const engine = (model ?? activeModel)?.engine;
      try {
        if (engine === 'litert') await liteRTService.stopGeneration();
        else await llmService.stopGeneration();
      } catch { /* the engine may already have finished */ }
    },
    async unload() {
      const loaded = llmService.isModelLoaded() || liteRTService.isModelLoaded();
      try {
        if (loaded) await activeModelService.unloadTextModel(false);
      } finally {
        const store = useAppStore.getState();
        if (savedActiveId && store.activeModelId !== savedActiveId) {
          activeModelService.selectTextModel(savedActiveId);
        } else if (!savedActiveId && store.activeModelId) {
          store.setActiveModelId(null);
        }
        captured = false;
        activeModel = null;
        stopRequested = false;
      }
    },
    async deviceInfo() {
      let totalRamGB: number | undefined;
      try {
        const ram = hardwareService.getTotalMemoryGB();
        if (Number.isFinite(ram) && ram > 0) totalRamGB = ram;
      } catch { /* RAM is optional in the report */ }
      return { platform: Platform.OS, ...(totalRamGB != null ? { totalRamGB } : {}) };
    },
  };
}
