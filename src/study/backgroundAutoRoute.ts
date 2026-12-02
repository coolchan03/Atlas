import type { LlamaDownloadedModel } from '../types';
import { configKey, modelFileStamp, useSpeedStats, type ModelLoadProfile } from '../atlasTools/speed';
import { useAppStore } from '../stores/appStore';
import { chooseBackgroundRoute, type BackgroundWorkload, type RouteCandidate } from './backgroundRoutePolicy';

/** No automatic switching for vision, draft or embedded-MTP configurations until their memory costs are measured separately. */
function plainModel(model: LlamaDownloadedModel): boolean {
  return !model.embeddedMtp && !(model.mmProjPath && !model.mmProjDisabled) && !(model.draftPath && !model.draftDisabled);
}
function compatibleProfile(model: LlamaDownloadedModel, profile: ModelLoadProfile, workload: BackgroundWorkload): boolean {
  const settings = useAppStore.getState().settings;
  const context = settings.contextMode === 'auto' ? profile.contextLength : Math.min(profile.contextLength, settings.contextLength);
  return profile.fileStamp === modelFileStamp(model) && context >= workload.contextNeeded && (settings.inferenceBackend === 'auto' || settings.inferenceBackend === profile.backend);
}
async function safeCandidate(model: LlamaDownloadedModel, profile: ModelLoadProfile): Promise<boolean> {
  const { hasRecentModelCrash } = require('../services/loadGuard');
  if (hasRecentModelCrash(model.filePath)) return false;
  const fs = require('react-native-fs').default ?? require('react-native-fs');
  if (!await fs.exists(model.filePath)) return false;
  const { activeModelService } = require('../services/activeModelService');
  const memory = await activeModelService.checkMemoryForModel(model.id, 'text');
  const { estimateTextLoad } = require('../services/loadEstimate');
  const estimated = estimateTextLoad({ fileSizeBytes: model.fileSize, contextLength: profile.contextLength, overheadMultiplier: 2.2 });
  return memory.canLoad && memory.severity === 'safe' && Number.isFinite(memory.availableMemoryGB) && estimated.highGB <= memory.availableMemoryGB && memory.remainingAfterLoadGB >= 0;
}
async function candidate(model: LlamaDownloadedModel, workload: BackgroundWorkload): Promise<RouteCandidate | null> {
  const stats = useSpeedStats.getState();
  const profile = stats.loadProfiles[model.id];
  if (!profile || !plainModel(model) || !compatibleProfile(model, profile, workload)) return null;
  const measured = stats.byConfig[configKey(model.id, profile.backend)];
  if (!measured || measured.samples < 3) return null;
  const eligible = await safeCandidate(model, profile);
  return { id: model.id, eligible, context: profile.contextLength, prefill: measured.prefill, decode: measured.decode, samples: measured.samples, loadMs: profile.durationMs };
}
export function automaticBackgroundEnabled(): boolean {
  const settings = useAppStore.getState().settings;
  return settings.autoBackgroundModel === true && !settings.safeModelLoading;
}
/** Advisory decision inside the existing local job queue; the actual load still uses all native memory/crash gates. */
export async function recommendBackgroundModel(workload: BackgroundWorkload): Promise<string | null> {
  const start = useAppStore.getState();
  const chatId = start.activeModelId;
  if (!automaticBackgroundEnabled() || !chatId || start.settings.backgroundModelId) return null;
  try {
    await require('../services/loadGuard').recoverFromPreviousRun();
    const models = start.downloadedModels.filter((m): m is LlamaDownloadedModel => m.engine === 'llama');
    if (models.length < 2) return null;
    const candidates: RouteCandidate[] = [];
    for (const m of models) {
      const checked = await candidate(m, workload).catch(() => null);
      if (checked) candidates.push(checked);
    }
    const now = useAppStore.getState();
    if (!automaticBackgroundEnabled() || now.settings.backgroundModelId || now.activeModelId !== chatId || now.loadedTextModelId !== start.loadedTextModelId || now.settings !== start.settings || now.downloadedModels !== start.downloadedModels) return null;
    return chooseBackgroundRoute({ ...workload, chatId, residentId: now.loadedTextModelId, candidates });
  } catch { return null; }
}
export function workloadForBackground(promptChars: number, maxTokens: number): BackgroundWorkload {
  const promptTokens = Math.ceil(Math.max(0, promptChars) / 2);
  const outputTokens = Math.max(256, maxTokens);
  return { promptTokens, outputTokens, contextNeeded: promptTokens + outputTokens + 256 };
}
