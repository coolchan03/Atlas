/**
 * Runs the pre-stage decision for a trigger and loads the model it picks, through the same load path the app uses for the selected
 * model. Only the model the person already selected is warmed, so the selection never changes. The decision is in modelPreStaging.ts.
 */
import { decidePreStage, type PreStageTrigger, type PreStageInstalled, type PreStageConditions } from './modelPreStaging';
import { useAppStore } from '../stores/appStore';
import { hardwareService } from './hardware';
import { activeModelService } from './activeModelService';
import { textOverheadMultiplier } from './activeModelService/types';
import { estimateTextLoad } from './loadEstimate';
import { knownKvBytesPerToken } from './ggufHeader';
import { visionChoices } from '../translator/translateService';
import logger from '../utils/logger';

export type PreStageOutcome = 'staged' | 'skipped';

export async function preStageForTrigger(trigger: PreStageTrigger): Promise<PreStageOutcome> {
  try {
    const st = useAppStore.getState();
    const settings = st.settings;
    const selected = st.downloadedModels.find((m) => m.id === st.activeModelId);
    // Only the selected model is warmed, and only when it can see pictures (the camera uses no other model).
    const canSee = !!selected && visionChoices().selectedCanSee;
    const installed: PreStageInstalled = {
      byKind: { vision: canSee && selected ? [selected.id] : [] },
      loadedModelId: st.loadedTextModelId,
    };
    const requiredGBByModel: Record<string, number> = {};
    if (selected?.fileSize) {
      requiredGBByModel[selected.id] = estimateTextLoad({
        fileSizeBytes: selected.fileSize,
        mmProjBytes: (selected as { mmProjFileSize?: number }).mmProjFileSize,
        contextLength: settings.contextLength || 4096,
        overheadMultiplier: textOverheadMultiplier(settings.inferenceBackend),
        kvBytesPerToken: knownKvBytesPerToken(selected.filePath, settings.cacheType),
      }).totalGB;
    }
    await hardwareService.refreshMemoryInfo();
    const conditions: PreStageConditions = {
      enabled: settings.preStageModels === true,
      freeRamGB: hardwareService.getAvailableMemoryGB(),
      requiredGBByModel,
      // The app does not read the battery yet, so the low-battery guard has no value to act on (null is not blocked).
      batteryPercent: null,
      charging: false,
    };
    const decision = decidePreStage(trigger, installed, conditions);
    if (decision.action === 'skip') {
      logger.log(`[PRESTAGE] ${trigger} skipped: ${decision.reason}`);
      return 'skipped';
    }
    await activeModelService.loadTextModel(decision.modelId);
    logger.log(`[PRESTAGE] ${trigger} staged ${decision.kind} model`);
    return 'staged';
  } catch (e) {
    logger.warn('[PRESTAGE] skipped:', e);
    return 'skipped';
  }
}
