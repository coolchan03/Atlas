/**
 * Asking the loaded model a question for knowledge work. Same conventions as the existing learning engine: it waits behind a chat
 * reply (runBackgroundJob), loads the selected text model if none is loaded, and fits the prompt to the model's memory.
 */
import { llmService } from '../services/llm';
import { activeModelService } from '../services/activeModelService';
import { runBackgroundJob, fitPrompt, liteRtOnly } from '../services/llmJobQueue';
import { useAppStore } from '../stores/appStore';
import { localUniqueId } from '../utils/uniqueId';

export type Ask = (system: string, user: string) => Promise<string>;

/** How many characters a prompt can hold on the loaded model before the middle of it is cut: the same limit modelAsker applies. */
export const promptRoom = (): number => Math.max(2500, ((llmService.getPerformanceSettings().contextLength || 2048) - 700) * 3);

export const currentModelName = (): string => {
  const s = useAppStore.getState();
  return s.downloadedModels.find((m) => m.id === s.activeModelId)?.name ?? 'unknown';
};

export function modelAsker(shouldStop?: () => boolean): Ask {
  return (system, user) => runBackgroundJob(async () => {
    if (shouldStop?.()) throw new Error('stopped');
    const lite = liteRtOnly();
    if (!lite && !llmService.isModelLoaded()) {
      const id = useAppStore.getState().activeModelId;
      if (!id) throw new Error('No model selected. Load a text model first (Models tab).');
      await activeModelService.loadTextModel(id);
      if (!llmService.isModelLoaded()) throw new Error('The model could not be loaded.');
    }
    const maxChars = promptRoom();
    const u = fitPrompt(user, Math.max(800, maxChars - system.length));
    const msg = (role: 'system' | 'user', content: string) => ({ id: localUniqueId(role), role, content, timestamp: Date.now() });
    const out = lite ? await require('../study/engine').askModel(system, u) : await llmService.generateResponse([msg('system', system), msg('user', u)], { disableThinking: true });
    return out.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').trim();
  }, { maxWaitMs: 30 * 60_000, shouldStop, label: 'Working on your documents' });
}
