/**
 * Asks the model the person is using, wherever it runs: a local llama model, a LiteRT model, or the chosen remote
 * server (with its key pool and the backup servers). Used by jobs that are not a chat turn, such as the local API
 * server and writing lessons for a skill, so they do not fail with "No model loaded" when no llama model is loaded.
 *
 * When nothing is loaded but a remote model is selected, the remote model answers. With no model at all, the error
 * says what to do in plain words.
 */
import type { Message } from '../types';
import { useAppStore, useRemoteServerStore } from '../stores';
import { llmService } from './llm';
import { liteRTService } from './litert';
import { providerRegistry } from './providers';
import { enabledFallbackTargets, runWithFallback } from './providerFallback';
import { generateRemoteReply, resolveFallbackProvider } from './remoteFallback';
import type { GenerationOptions } from './providers/types';

export interface ActiveModelMessage {
  role: string;
  content: string;
}

export interface AskActiveModelOptions {
  /** Hears each piece of the answer as it is written. */
  onToken?: (token: string) => void;
  temperature?: number;
  maxTokens?: number;
  /** True by default for these one-off jobs: the person gets the answer, not a reasoning trace. */
  disableThinking?: boolean;
  /** Longest wait for one remote attempt. */
  timeoutMs?: number;
}

export interface ActiveModelAnswer {
  content: string;
  /** The model that answered, when one can be named. */
  model?: string;
}

const REMOTE_TIMEOUT_MS = 2 * 60_000;
const LITE_CONVERSATION_ID = '__active_model__';
const BUSY_MESSAGE = 'The model is still writing a reply. Try again when it finishes.';
const NO_MODEL_MESSAGE = 'No model is loaded. Load a local model in Atlantis or choose a remote text model first.';

function isRole(role: string): role is Message['role'] {
  return role === 'user' || role === 'assistant' || role === 'system' || role === 'tool';
}

function toMessages(messages: ActiveModelMessage[]): Message[] {
  return (messages ?? [])
    .filter((m) => m && typeof m.content === 'string')
    .map((m, i) => ({
      id: `active-${i}`,
      role: isRole(m.role) ? m.role : 'user',
      content: m.content,
      timestamp: Date.now(),
    }));
}

function localModelId(): string | undefined {
  const { activeModelId, loadedTextModelId } = useAppStore.getState();
  return loadedTextModelId ?? activeModelId ?? undefined;
}

/** The remote selection, when a server and a model can answer (the provider may not be registered yet). */
function remoteSelection(): { serverId: string; modelId?: string } | null {
  const { activeServerId, activeRemoteTextModelId, servers, discoveredModels } = useRemoteServerStore.getState();
  if (!activeServerId) return null;
  const knownServer = servers.some((s) => s.id === activeServerId);
  if (!knownServer && !providerRegistry.hasProvider(activeServerId)) return null;
  const discovered = discoveredModels?.[activeServerId]?.[0]?.id;
  if (!activeRemoteTextModelId && !discovered && !providerRegistry.hasProvider(activeServerId)) return null;
  return { serverId: activeServerId, ...(activeRemoteTextModelId ? { modelId: activeRemoteTextModelId } : {}) };
}

/** Ids of the models that can answer right now, for GET /v1/models. */
export function listActiveModels(): string[] {
  const ids: string[] = [];
  const remote = remoteSelection();
  if (remote?.modelId) ids.push(remote.modelId);
  const local = localModelId();
  if (local) ids.push(local);
  return [...new Set(ids)];
}

function liteRTInput(messages: Message[]): { system: string; history: Array<{ role: 'user' | 'assistant'; content: string }>; prompt: string } | null {
  const single = require('./promptComposer').finalizeModelRequest(messages, { provider: 'litert-active' }).messages as Message[];
  const system = single.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const turns = single.filter((m) => m.role === 'user' || m.role === 'assistant');
  let lastUser = -1;
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].role === 'user') {
      lastUser = i;
      break;
    }
  }
  if (lastUser < 0) return null;
  const history = turns.slice(0, lastUser).map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  return { system, history, prompt: turns[lastUser].content };
}

async function askLlama(messages: Message[], options: AskActiveModelOptions): Promise<ActiveModelAnswer> {
  if (llmService.isCurrentlyGenerating()) throw new Error(BUSY_MESSAGE);
  let streamed = '';
  const content = await llmService.generateResponse(messages, {
    disableThinking: options.disableThinking !== false,
    ...(options.maxTokens ? { maxTokens: options.maxTokens } : {}),
    onStream: options.onToken
      ? (chunk) => {
        const piece = typeof chunk === 'string' ? chunk : String((chunk as { content?: string } | undefined)?.content ?? '');
        if (!piece) return;
        streamed += piece;
        options.onToken?.(piece);
      }
      : undefined,
  });
  return { content: content || streamed, model: localModelId() };
}

async function askLiteRT(messages: Message[], options: AskActiveModelOptions): Promise<ActiveModelAnswer> {
  if (liteRTService.isCurrentlyGenerating()) throw new Error(BUSY_MESSAGE);
  const input = liteRTInput(messages);
  if (!input) throw new Error('The request needs a user message.');
  const { settings } = useAppStore.getState();
  await liteRTService.prepareConversation(LITE_CONVERSATION_ID, input.system, {
    samplerConfig: {
      temperature: options.temperature ?? settings.liteRTTemperature,
      topP: settings.liteRTTopP,
    },
    history: input.history,
  });
  try {
    const content = await liteRTService.generateRaw(input.prompt, undefined, options.onToken ? { onToken: options.onToken } : undefined);
    return { content: content ?? '', model: localModelId() };
  } finally {
    liteRTService.invalidateConversation();
  }
}

async function askRemote(
  selection: { serverId: string; modelId?: string },
  messages: Message[],
  options: AskActiveModelOptions,
): Promise<ActiveModelAnswer> {
  const { settings } = useAppStore.getState();
  const generationOptions: GenerationOptions = {
    temperature: options.temperature ?? settings.temperature,
    maxTokens: options.maxTokens ?? settings.maxTokens,
    topP: settings.topP,
    enableThinking: false,
  };
  const primaryProvider = providerRegistry.getProvider(selection.serverId);
  const fallbacks = enabledFallbackTargets().filter((target) => target.serverId !== selection.serverId);
  let outputSeen = false;
  let answeredModel: string | undefined;
  const outcome = await runWithFallback({
    primary: selection,
    fallbacks,
    hasOutput: () => outputSeen,
    run: async (attempt) => {
      outputSeen = false;
      const provider = await resolveFallbackProvider(attempt, primaryProvider);
      const reply = await generateRemoteReply({
        provider,
        messages,
        options: generationOptions,
        timeoutMs: options.timeoutMs ?? REMOTE_TIMEOUT_MS,
        onToken: (token) => {
          const piece = String(token ?? '');
          if (!piece) return;
          outputSeen = true;
          options.onToken?.(piece);
        },
      });
      if (!reply.trim()) throw new Error('The remote model returned an empty answer.');
      const loaded = typeof provider.getLoadedModelId === 'function' ? provider.getLoadedModelId() : null;
      answeredModel = attempt.target.modelId || loaded || undefined;
      return reply;
    },
  });
  return { content: outcome.result, model: answeredModel };
}

/** Answers one request with the active model: loaded llama, loaded LiteRT, or the chosen remote server with fallbacks. */
export async function askActiveModel(messages: ActiveModelMessage[], options: AskActiveModelOptions = {}): Promise<ActiveModelAnswer> {
  const normalized = toMessages(messages);
  if (normalized.length === 0) throw new Error('The request needs at least one message.');

  if (llmService.isModelLoaded()) return askLlama(normalized, options);
  if (liteRTService.isModelLoaded()) return askLiteRT(normalized, options);
  const remote = remoteSelection();
  if (remote) return askRemote(remote, normalized, options);
  throw new Error(NO_MODEL_MESSAGE);
}
