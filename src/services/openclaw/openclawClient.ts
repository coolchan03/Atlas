/**
 * Talks to an OpenClaw gateway that the person runs on their own computer. The gateway's OpenAI-compatible endpoint
 * (POST /v1/chat/completions) runs a task through the default agent. The endpoint is off in OpenClaw until the person enables
 * gateway.http.endpoints.chatCompletions.enabled, so the app shows a clear message when the gateway refuses.
 * Pure: the caller supplies the transport (fetch), so this file has no network code of its own and is tested without a gateway.
 */

export const OPENCLAW_DEFAULT_MODEL = 'openclaw/default';
export const OPENCLAW_CHAT_PATH = '/v1/chat/completions';

export interface OpenClawConnection {
  /** The address the gateway listens on, for example http://192.168.1.20:18789. Only http or https. */
  baseUrl: string;
  /** The gateway's token (gateway.auth.token). Kept on the phone or computer, never sent anywhere else. */
  token: string;
  /** The OpenClaw agent that gets the task, for example main. Empty means the gateway's default agent. */
  agent?: string;
}

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

export type OpenClawResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'not-set-up' | 'not-enabled' | 'unauthorized' | 'unreachable' | 'bad-address' | 'bad-reply'; message: string };

/** The full chat URL for a connection, or null when the address is not a plain http or https address. */
export function chatUrl(connection: OpenClawConnection): string | null {
  const base = connection.baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/?#]+$/i.test(base)) return null;
  return `${base}${OPENCLAW_CHAT_PATH}`;
}

/** The request body. Streaming is off: the app waits for one complete answer. */
/** The model name the gateway reads as the agent: openclaw/<agent>, or openclaw/default when no agent is named. */
export function modelFor(connection: OpenClawConnection): string {
  const agent = (connection.agent ?? '').trim();
  return agent ? `openclaw/${agent}` : OPENCLAW_DEFAULT_MODEL;
}

export function chatBody(messages: ChatMessage[], model = OPENCLAW_DEFAULT_MODEL): string {
  return JSON.stringify({ model, messages, stream: false });
}

/** The headers. The token is sent only as a bearer credential. */
export function chatHeaders(connection: OpenClawConnection): Record<string, string> {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${connection.token}` };
}

/** Reads the answer text from a non-streaming chat completion, or null when the reply has no text in it. */
export function readCompletion(raw: string): string | null {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  const choices = (data as { choices?: unknown })?.choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const content = (choices[0] as { message?: { content?: unknown } })?.message?.content;
  return typeof content === 'string' && content.trim() ? content : null;
}

/** Maps an HTTP status to a plain reason the person can act on. */
export function explainStatus(status: number): { reason: 'not-enabled' | 'unauthorized' | 'bad-reply'; message: string } {
  if (status === 401 || status === 403) return { reason: 'unauthorized', message: 'The OpenClaw token was refused. Copy gateway.auth.token from OpenClaw again.' };
  if (status === 404 || status === 405) {
    return { reason: 'not-enabled', message: 'OpenClaw did not answer on its chat endpoint. Turn it on with gateway.http.endpoints.chatCompletions.enabled set to true.' };
  }
  return { reason: 'bad-reply', message: `OpenClaw answered with status ${status}.` };
}

/** Sends one task to the gateway through the transport the caller passes in (fetch in the app). */
export async function askOpenClaw(
  connection: OpenClawConnection,
  messages: ChatMessage[],
  transport: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; text: () => Promise<string> }>,
): Promise<OpenClawResult> {
  const url = chatUrl(connection);
  if (!url) return { ok: false, reason: 'bad-address', message: 'The OpenClaw address must start with http:// or https:// and name a computer, for example http://192.168.1.20:18789.' };
  let response: { status: number; text: () => Promise<string> };
  try {
    response = await transport(url, { method: 'POST', headers: chatHeaders(connection), body: chatBody(messages, modelFor(connection)) });
  } catch {
    return { ok: false, reason: 'unreachable', message: 'Could not reach OpenClaw. Check that the gateway is running and that this phone is on the same network.' };
  }
  const raw = await response.text();
  if (response.status < 200 || response.status >= 300) return { ok: false, ...explainStatus(response.status) };
  const text = readCompletion(raw);
  if (text === null) return { ok: false, reason: 'bad-reply', message: 'OpenClaw answered, but the reply had no text.' };
  return { ok: true, text };
}
