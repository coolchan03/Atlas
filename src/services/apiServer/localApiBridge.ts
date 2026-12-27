/**
 * Bridge between the Windows local API server and the model inside the app.
 *
 * The desktop host listens on 127.0.0.1 and forwards each API request to the page. Register this bridge once at
 * start-up (only the Windows app has `atlasHost.api`). For every request the bridge calls `ask`, sends live tokens
 * back through `sendToken`, and answers with the final text or an error.
 */
export interface ApiChatMessage {
  role: string;
  content: string;
}

export interface LocalApiChatRequest {
  messages: ApiChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LocalApiAnswer {
  content: string;
  model?: string;
}

export interface LocalApiReply {
  content?: string;
  model?: string;
  models?: string[];
  error?: string;
}

export interface LocalApiHelpers {
  /** Sends one streamed token to the waiting API client. */
  sendToken: (token: string) => void;
  /** Ends the request with the final text, a model list, or an error. */
  respond: (result: LocalApiReply) => void;
}

export interface LocalApiIncoming {
  id: string;
  kind: 'chat' | 'models';
  payload?: Record<string, unknown>;
}

type HostApi = {
  api?: {
    onRequest?: (cb: (message: LocalApiIncoming, helpers: LocalApiHelpers) => void) => () => void;
  };
};

export interface LocalApiBridgeOptions {
  /** Model ids offered to GET /v1/models. */
  models?: () => string[];
}

function toChatRequest(payload: Record<string, unknown>): LocalApiChatRequest {
  const list = Array.isArray(payload.messages) ? payload.messages : [];
  const messages: ApiChatMessage[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as { role?: unknown; content?: unknown };
    messages.push({ role: String(raw.role ?? 'user'), content: String(raw.content ?? '') });
  }
  const request: LocalApiChatRequest = { messages };
  if (typeof payload.model === 'string' && payload.model) request.model = payload.model;
  if (typeof payload.temperature === 'number' && Number.isFinite(payload.temperature)) request.temperature = payload.temperature;
  if (typeof payload.max_tokens === 'number' && Number.isFinite(payload.max_tokens) && payload.max_tokens > 0) request.maxTokens = Math.floor(payload.max_tokens);
  return request;
}

/** True when the Windows host offers the local API bridge. */
export function isLocalApiSupported(): boolean {
  return typeof (globalThis as { atlasHost?: HostApi }).atlasHost?.api?.onRequest === 'function';
}

/**
 * Registers the bridge with the Windows host. `ask` runs one chat request and may call `onToken` for each piece of
 * the answer. Returns the unsubscribe function; off Windows, or before the host is ready, it returns a no-op.
 */
export function registerDesktopApiBridge(
  ask: (request: LocalApiChatRequest, onToken: (token: string) => void) => Promise<LocalApiAnswer | string>,
  options: LocalApiBridgeOptions = {},
): () => void {
  const onRequest = (globalThis as { atlasHost?: HostApi }).atlasHost?.api?.onRequest;
  if (typeof onRequest !== 'function') return () => {};
  return onRequest((message, helpers) => {
    if (message.kind === 'models') {
      helpers.respond({ models: options.models?.() ?? [] });
      return;
    }
    const request = toChatRequest(message.payload ?? {});
    void Promise.resolve()
      .then(() => ask(request, helpers.sendToken))
      .then((answer) => {
        const result: LocalApiAnswer = typeof answer === 'string' ? { content: answer } : answer;
        helpers.respond({ content: result.content, ...(result.model ? { model: result.model } : {}) });
      })
      .catch((error: unknown) => {
        helpers.respond({ error: String((error as Error)?.message ?? error ?? 'The model failed.') });
      });
  });
}
