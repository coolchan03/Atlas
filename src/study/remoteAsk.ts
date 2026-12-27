/**
 * Writing lessons with the model the person chose for chat, when that is a bigger model on a server. Lessons, quizzes and learning reports
 * go through askModel, which only used the model on the phone; a small phone model makes more mistakes on tax and accounting, so when a
 * remote model is active it writes these too. Null when none is active (the phone's model is then used), or when every server fails (the
 * phone's model is the fallback, so a lesson is still written).
 *
 * The request goes through the same key pool and backup server walk as chat: a rejected or rate-limited key rests, the
 * next usable key is tried, and then the backup servers in order.
 */
import type { Message } from '../types';
import { useAppStore, useRemoteServerStore } from '../stores';
import { providerRegistry } from '../services/providers';
import { enabledFallbackTargets, runWithFallback } from '../services/providerFallback';
import { generateRemoteReply, resolveFallbackProvider } from '../services/remoteFallback';
import type { GenerationOptions } from '../services/providers/types';
import logger from '../utils/logger';
import { localBackgroundOnly } from '../services/backgroundWork';

/** Lessons are long: even if chat is set to short answers, leave room for a whole lesson. */
const MIN_TOKENS = 4000;
/** The longest a lesson waits for the server before the phone's model takes over. */
const MAX_WAIT_MS = 5 * 60_000;

export function remoteActive(): boolean {
  const { activeServerId, activeRemoteTextModelId } = useRemoteServerStore.getState();
  return !!activeServerId && !!activeRemoteTextModelId && providerRegistry.hasProvider(activeServerId);
}

export async function askRemote(system: string, user: string, onToken?: (token: string) => void): Promise<string | null> {
  if (localBackgroundOnly() || !remoteActive()) return null;
  const store = useRemoteServerStore.getState();
  const serverId = store.activeServerId as string;
  const modelId = store.activeRemoteTextModelId as string;
  const provider = providerRegistry.getProvider(serverId);
  if (!provider) return null;
  const s = useAppStore.getState().settings;
  const messages: Message[] = [
    { id: 's', role: 'system', content: system, timestamp: 0 },
    { id: 'u', role: 'user', content: user, timestamp: 0 },
  ];
  const options: GenerationOptions = {
    temperature: Math.min(s.temperature ?? 0.4, 0.5),
    maxTokens: Math.max(s.maxTokens || 0, MIN_TOKENS),
    topP: s.topP,
    enableThinking: false,
  };
  const fallbacks = enabledFallbackTargets().filter((target) => target.serverId !== serverId);
  let outputSeen = false;
  try {
    const outcome = await runWithFallback({
      primary: { serverId, modelId },
      fallbacks,
      hasOutput: () => outputSeen,
      run: async (attempt) => {
        outputSeen = false;
        const targetProvider = await resolveFallbackProvider(attempt, provider);
        return generateRemoteReply({
          provider: targetProvider,
          messages,
          options,
          timeoutMs: MAX_WAIT_MS,
          onToken: (token) => {
            if (!token) return;
            outputSeen = true;
            onToken?.(token);
          },
        });
      },
    });
    // An empty answer is a failed one: the phone's model writes it instead.
    return outcome.result.trim() ? outcome.result : null;
  } catch (e) {
    logger.warn(`[Study] remote model failed, using the phone's model: ${String((e as Error)?.message || e).slice(0, 120)}`);
    return null;
  }
}
