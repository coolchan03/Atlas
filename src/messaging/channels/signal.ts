/**
 * Signal adapter: a signal-cli REST bridge running on the computer (bbernhard/signal-cli-rest-api).
 * Atlantis polls the bridge for new direct messages and sends answers through it. Group messages are left for
 * the app; only direct chats are answered. The bridge address is set by the person (often http://127.0.0.1:8080).
 */
import { ChannelError, type ChannelMessage, type FetchLike, type InboundBatch, type SignalConfig } from './types';

export const SIGNAL_MAX_CHARS = 4000;

/** A Signal number is in international form: a plus and 7 to 15 digits. */
export const looksLikeSignalNumber = (value: string): boolean => /^\+\d{7,15}$/.test(value.trim());

export function signalBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function validateSignalConfig(config: SignalConfig): string | null {
  const base = signalBaseUrl(config.baseUrl);
  if (!base) return 'Enter the Signal bridge address (for example http://127.0.0.1:8080).';
  if (!/^https?:\/\/[^\s/]+/i.test(base)) return 'The Signal bridge address must start with http:// or https://.';
  if (!looksLikeSignalNumber(config.number)) return 'Enter the Signal phone number in international form (for example +15551234567).';
  return null;
}

const digitsOnly = (value: unknown): string => String(value ?? '').replace(/\D/g, '');

interface SignalEnvelope {
  envelope?: {
    source?: unknown;
    sourceNumber?: unknown;
    sourceUuid?: unknown;
    timestamp?: unknown;
    dataMessage?: { timestamp?: unknown; message?: unknown; groupInfo?: unknown; groupV2?: unknown };
  };
}

/**
 * One message from a signal-cli receive envelope, or null for our own messages, receipts, group messages,
 * attachments with no text, or empty text.
 */
export function parseSignalEnvelope(raw: unknown, account: string): ChannelMessage | null {
  const envelope = (raw as SignalEnvelope | null)?.envelope;
  const data = envelope?.dataMessage;
  if (!envelope || !data) return null;
  if (data.groupInfo || data.groupV2) return null;
  const text = typeof data.message === 'string' ? data.message.trim() : '';
  const sender = String(envelope.sourceNumber ?? envelope.source ?? '');
  if (!text || !sender) return null;
  if (digitsOnly(sender) === digitsOnly(account)) return null;
  const stamp = Number(data.timestamp ?? envelope.timestamp);
  if (!Number.isFinite(stamp) || stamp <= 0) return null;
  return {
    channel: 'signal',
    chatId: sender,
    userId: String(envelope.sourceUuid ?? sender),
    text,
    messageId: `${stamp}-${sender}`,
    timestamp: stamp,
  };
}

export function parseSignalEnvelopes(raw: unknown, account: string): ChannelMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const msg = parseSignalEnvelope(entry, account);
    return msg ? [msg] : [];
  });
}

function signalError(status: number): ChannelError {
  if (status === 400) return new ChannelError('The Signal bridge refused the request. Check the account number and the recipient.', status);
  if (status === 401 || status === 403) return new ChannelError('The Signal bridge refused the request. Check its access settings.', status);
  if (status === 404) return new ChannelError('The Signal bridge could not find that number. Check it is registered in signal-cli.', status);
  if (status === 429) return new ChannelError('The Signal bridge is limiting requests. Trying again shortly.', status);
  return new ChannelError(`The Signal bridge said: error ${status}`, status);
}

/** Reads queued messages from the bridge for our number (the bridge empties its queue for this account). */
export async function pullSignal(
  config: SignalConfig,
  fetcher: FetchLike,
  opts: { cursor?: string; signal?: AbortSignal } = {},
): Promise<InboundBatch> {
  const { cursor, signal } = opts;
  const base = signalBaseUrl(config.baseUrl);
  const url = `${base}/v1/receive/${encodeURIComponent(config.number.trim())}`;
  const res = await fetcher(url, { headers: { Accept: 'application/json' }, signal });
  if (!res.ok) throw signalError(res.status);
  const raw = await res.json?.();
  const messages = parseSignalEnvelopes(raw, config.number.trim()).sort((a, b) => a.timestamp - b.timestamp);
  const newest = messages.reduce((latest, msg) => Math.max(latest, msg.timestamp), 0);
  return { messages, cursor: newest > 0 ? String(newest) : cursor ?? '' };
}

export async function sendSignal(
  config: SignalConfig,
  fetcher: FetchLike,
  message: { chatId: string; text: string },
): Promise<void> {
  const { chatId, text } = message;
  const base = signalBaseUrl(config.baseUrl);
  const res = await fetcher(`${base}/v2/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ message: text, number: config.number.trim(), recipients: [chatId.trim()] }),
  });
  if (!res.ok) throw signalError(res.status);
}
