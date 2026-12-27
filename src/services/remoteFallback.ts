/**
 * Remote generation that survives a bad key or a down server.
 *
 * Each attempt asks the key pool for a usable key (when the server has a pool) and loads the model on the server
 * that will answer. The walk across keys and backup servers lives in providerFallback.ts; this module connects it
 * to the real remote providers for both plain streaming replies and tool-calling turns.
 */
import type { Message } from '../types';
import { activeAgentOverrides } from '../agents/activeAgentOverrides';
import { useAppStore, useRemoteServerStore } from '../stores';
import { providerRegistry } from './providers';
import { createOpenAIProvider } from './providers/openAICompatibleProvider';
import { getApiKeyImpl } from './remoteServerManagerUtils';
import { enabledFallbackTargets, runWithFallback, type FallbackAttempt, type FallbackTarget } from './providerFallback';
import type { CompletionResult, GenerationOptions, LLMProvider, StreamCallbacks } from './providers/types';
import type { StreamToken } from './llmStreamTypes';
import type { ToolCall } from './tools/types';
import { parseRecord } from '../utils/parseRecord';
import logger from '../utils/logger';

type UpdatableProvider = LLMProvider & { updateConfig?: (config: { apiKey?: string }) => void };

/** Runs one ending exactly once and cancels the pending timeout (if any) at the same time. */
function createOnceSettler(cancel: () => void): { readonly settled: boolean; finish: (fn: () => void) => void } {
  let done = false;
  return {
    get settled() { return done; },
    finish(fn: () => void): void {
      if (done) return;
      done = true;
      cancel();
      fn();
    },
  };
}

/**
 * The model one attempt must load. A backup server never borrows the active server's model id: it uses the model
 * chosen for it, or the first model it discovered. With neither, it says what to do instead of sending a wrong id.
 */
function modelForAttempt(attempt: FallbackAttempt, discovered: string | undefined, serverName: string | undefined): string {
  if (attempt.target.modelId) return attempt.target.modelId;
  const store = useRemoteServerStore.getState();
  const isPrimary = !attempt.isFallback && attempt.target.serverId === store.activeServerId;
  if (isPrimary) return store.activeRemoteTextModelId || discovered || '';
  if (discovered) return discovered;
  const label = serverName || attempt.target.serverId;
  throw new Error(`No model selected for the backup server "${label}". Choose a model for it in Backup servers settings.`);
}

/** Finds (or makes) the provider for one attempt and loads the model it should answer with. */
export async function resolveFallbackProvider(attempt: FallbackAttempt, primaryProvider?: LLMProvider): Promise<LLMProvider> {
  const store = useRemoteServerStore.getState();
  const { serverId } = attempt.target;
  let provider: LLMProvider | undefined = attempt.isFallback
    ? providerRegistry.getProvider(serverId)
    : (primaryProvider ?? providerRegistry.getProvider(serverId));
  const server = store.servers.find((item) => item.id === serverId);
  if (!provider) {
    if (!server) throw new Error(`The backup server "${serverId}" is not set up.`);
    const storedKey = await getApiKeyImpl(serverId);
    provider = createOpenAIProvider(serverId, server.endpoint, { apiKey: storedKey || undefined });
    providerRegistry.registerProvider(serverId, provider);
  }
  if (attempt.key && typeof (provider as UpdatableProvider).updateConfig === 'function') {
    (provider as UpdatableProvider).updateConfig?.({ apiKey: attempt.key });
  }
  const discovered = store.discoveredModels?.[serverId]?.[0]?.id;
  const modelId = modelForAttempt(attempt, discovered, server?.name);
  if (modelId) {
    const loaded = typeof provider.getLoadedModelId === 'function' ? provider.getLoadedModelId() : null;
    if (loaded !== modelId && typeof provider.loadModel === 'function') await provider.loadModel(modelId);
  }
  return provider;
}

interface StreamInput {
  provider: LLMProvider;
  messages: Message[];
  options: GenerationOptions;
  callbacks: StreamCallbacks;
  /** What the person asked for, before per-server capability gating. */
  thinkingRequested?: boolean;
  hasOutput?: () => boolean;
}

function generateStreamOnce(provider: LLMProvider, input: { messages: Message[]; options: GenerationOptions; callbacks: StreamCallbacks }): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const pending = provider.generate(input.messages, input.options, {
      onToken: (token) => input.callbacks.onToken(token),
      onReasoning: (content) => input.callbacks.onReasoning?.(content),
      onComplete: (result) => {
        if (settled) return;
        settled = true;
        input.callbacks.onComplete(result);
        resolve();
      },
      onError: (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      },
    });
    Promise.resolve(pending).then(
      () => { if (!settled) { settled = true; resolve(); } },
      (error) => { if (!settled) { settled = true; reject(error); } },
    );
  });
}

export interface RemoteReplyInput {
  provider: LLMProvider;
  messages: Message[];
  options: GenerationOptions;
  onToken?: (token: string) => void;
  timeoutMs?: number;
}

const REMOTE_REPLY_TIMEOUT_MS = 2 * 60_000;

/**
 * One plain reply from a remote provider. The promise settles exactly once: on the completion callback, on an error
 * callback or rejection, on a timeout, or when the provider's own promise finishes without calling a callback (then
 * the streamed text is the answer, or it is an error when nothing arrived).
 */
export function generateRemoteReply(input: RemoteReplyInput): Promise<string> {
  return new Promise((resolve, reject) => {
    let streamed = '';
    const settler = createOnceSettler(() => clearTimeout(timer));
    const finish = settler.finish;
    const fail = (error: unknown): void => finish(() => {
      reject(error instanceof Error ? error : new Error(String(error ?? 'The remote model failed.')));
    });
    const timer = setTimeout(() => fail(new Error('The remote model timed out.')), input.timeoutMs ?? REMOTE_REPLY_TIMEOUT_MS);
    const callbacks: StreamCallbacks = {
      onToken: (token: string) => {
        if (settler.settled || !token) return;
        streamed += token;
        input.onToken?.(token);
      },
      onReasoning: () => undefined,
      onComplete: (result) => finish(() => resolve(typeof result?.content === 'string' && result.content ? result.content : streamed)),
      onError: (error) => fail(error),
    };
    let pending: unknown;
    try {
      pending = input.provider.generate(input.messages, input.options, callbacks);
    } catch (error) {
      fail(error);
      return;
    }
    Promise.resolve(pending).then(
      () => finish(() => resolve(streamed)),
      (error) => fail(error),
    );
  });
}

/** Streams one reply, trying the active server's keys first, then the backup servers. */
export async function generateStreamWithFallback(input: StreamInput): Promise<{ isFallback: boolean }> {
  const activeServerId = useRemoteServerStore.getState().activeServerId;
  if (!activeServerId) {
    await generateStreamOnce(input.provider, { messages: input.messages, options: input.options, callbacks: input.callbacks });
    return { isFallback: false };
  }
  const fallbacks = enabledFallbackTargets().filter((target) => target.serverId !== activeServerId);
  const outcome = await runWithFallback({
    primary: { serverId: activeServerId },
    fallbacks,
    hasOutput: input.hasOutput ?? (() => false),
    run: async (attempt) => {
      const provider = attempt.isFallback || attempt.key
        ? await resolveFallbackProvider(attempt, input.provider)
        : input.provider;
      const requested = input.thinkingRequested ?? input.options.enableThinking === true;
      const options: GenerationOptions = {
        ...input.options,
        enableThinking: requested && provider.capabilities?.supportsThinking === true,
      };
      await generateStreamOnce(provider, { messages: input.messages, options, callbacks: input.callbacks });
    },
  });
  return { isFallback: outcome.isFallback };
}

export interface ToolGenerationInput {
  provider: LLMProvider;
  messages: Message[];
  tools: any[];
  thinkingRequested: boolean;
  onStream?: (data: StreamToken) => void;
  conversationId?: string;
  hasOutput?: () => boolean;
  /** Longest wait for one answer before the attempt fails and the next key or server is tried. */
  timeoutMs?: number;
  /** Explicit remote server and model for this turn; overrides the process-wide active selection. */
  target?: FallbackTarget;
}

type ToolResult = { fullResponse: string; toolCalls: ToolCall[] };
type StreamedError = Error & { streamed?: boolean };

function toolOptions(provider: LLMProvider, input: ToolGenerationInput, tools: any[]): GenerationOptions {
  const settings = useAppStore.getState().settings;
  const overrides = activeAgentOverrides();
  return {
    temperature: overrides.temperature ?? settings.temperature,
    maxTokens: overrides.maxTokens ?? settings.maxTokens,
    topP: overrides.topP ?? settings.topP,
    tools,
    enableThinking: input.thinkingRequested && provider.capabilities?.supportsThinking === true,
  };
}

const TOOL_GENERATION_TIMEOUT_MS = 5 * 60_000;

function generateToolsOnce(provider: LLMProvider, input: ToolGenerationInput, tools: any[]): Promise<ToolResult> {
  const options = toolOptions(provider, input, tools);
  return new Promise((resolve, reject) => {
    let streamed = false;
    let streamedContent = '';
    const settler = createOnceSettler(() => clearTimeout(timer));
    const finish = settler.finish;
    const fail = (error: unknown): void => finish(() => {
      const err = error instanceof Error ? error : new Error(String(error ?? 'The remote model failed.'));
      (err as StreamedError).streamed = streamed;
      reject(err);
    });
    const timer = setTimeout(() => fail(new Error('The remote model timed out.')), input.timeoutMs ?? TOOL_GENERATION_TIMEOUT_MS);
    const callbacks: StreamCallbacks = {
      onToken: (token: string) => {
        if (settler.settled || !token) return;
        streamed = true;
        streamedContent += token;
        input.onStream?.({ content: token });
      },
      onReasoning: (reasoning: string) => {
        if (settler.settled || !reasoning) return;
        streamed = true;
        input.onStream?.({ reasoningContent: reasoning });
      },
      onComplete: (result: CompletionResult) => {
        finish(() => {
          try {
            const toolCalls: ToolCall[] = (result.toolCalls ?? []).map((call) => ({
              id: call.id || `call-${Date.now()}`,
              name: call.name,
              arguments: typeof call.arguments === 'string'
                ? parseRecord(call.arguments, `The arguments for the ${call.name} tool`) as Record<string, any>
                : call.arguments,
            }));
            resolve({ fullResponse: result.content, toolCalls });
          } catch (error) {
            reject(error);
          }
        });
      },
      onError: (error: Error) => {
        logger.error('[RemoteFallback] provider generation failed', input.conversationId ? `chat ${input.conversationId}` : 'no chat');
        fail(error);
      },
    };
    let pending: unknown;
    try {
      pending = provider.generate(input.messages, options, callbacks);
    } catch (error) {
      fail(error);
      return;
    }
    // A provider whose promise finishes without a callback must not leave the tool loop waiting forever.
    Promise.resolve(pending).then(
      () => {
        if (settler.settled) return;
        if (streamedContent.trim()) finish(() => resolve({ fullResponse: streamedContent, toolCalls: [] }));
        else fail(new Error('The remote model timed out or gave no answer.'));
      },
      (error) => fail(error),
    );
  });
}

/** One attempt, with the old grammar safety net: a server that cannot compile the tool schemas is retried without tools. */
async function runToolsAttempt(provider: LLMProvider, input: ToolGenerationInput): Promise<ToolResult> {
  try {
    return await generateToolsOnce(provider, input, input.tools);
  } catch (error) {
    const message = (error as Error)?.message || String(error ?? '');
    const streamed = (error as StreamedError).streamed === true;
    if (input.tools.length > 0 && /parse grammar|initialize samplers/i.test(message) && !streamed) {
      logger.warn('[RemoteFallback] remote rejected tool grammar; retrying without tools');
      return generateToolsOnce(provider, input, []);
    }
    throw error;
  }
}

/** One tool-calling generation turn, with key rotation and backup servers. */
export async function generateRemoteWithToolsFallback(input: ToolGenerationInput): Promise<ToolResult> {
  const activeServerId = useRemoteServerStore.getState().activeServerId;
  const primary = input.target ?? { serverId: activeServerId ?? '' };
  if (!primary.serverId) throw new Error('No remote provider active');
  const fallbacks = enabledFallbackTargets().filter((target) => target.serverId !== primary.serverId);
  const outcome = await runWithFallback({
    primary,
    fallbacks,
    hasOutput: input.hasOutput ?? (() => false),
    run: async (attempt) => {
      // An explicit per-turn target loads its own model on the provider, without changing the global selection.
      const explicit = !!input.target;
      const provider = attempt.isFallback || attempt.key || explicit
        ? await resolveFallbackProvider(attempt, input.provider)
        : input.provider;
      return runToolsAttempt(provider, input);
    },
  });
  return outcome.result;
}
