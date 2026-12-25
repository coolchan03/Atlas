/**
 * WhatsApp adapter: Meta WhatsApp Cloud API. Atlantis sends with the phone number ID and access token from the
 * Meta app dashboard. Inbound messages arrive as a webhook call, so there is no poll: parseWhatsAppWebhook turns
 * the payload into channel messages for the loop to answer.
 */
import { ChannelError, type ChannelMessage, type FetchLike, type WhatsAppConfig } from './types';

export const WHATSAPP_API = 'https://graph.facebook.com/v20.0';
export const WHATSAPP_MAX_CHARS = 4000;

/** A Meta access token starts with EAA and has no spaces. */
export const looksLikeWhatsAppToken = (token: string): boolean => /^EAA[A-Za-z0-9_-]{16,}$/.test(token.trim());

export function validateWhatsAppConfig(config: WhatsAppConfig): string | null {
  if (!looksLikeWhatsAppToken(config.token)) return 'Paste the WhatsApp access token from the Meta app dashboard.';
  if (!/^\d{5,25}$/.test(config.phoneNumberId.trim())) return 'Enter the WhatsApp phone number ID (numbers only).';
  return null;
}

/** A phone number as digits only, without a leading plus, spaces or dashes. */
export const whatsAppDigits = (raw: unknown): string => String(raw ?? '').replace(/\D/g, '');

function whatsappError(status: number, detail: string): ChannelError {
  if (status === 401 || status === 403) return new ChannelError('WhatsApp did not accept the access token. Check it in the Meta app dashboard.', status);
  if (status === 404) return new ChannelError('WhatsApp could not find that phone number ID. Check it in the Meta app dashboard.', status);
  if (status === 429) return new ChannelError('WhatsApp is limiting requests. Trying again shortly.', status);
  if (status === 400) return new ChannelError(`WhatsApp refused the message: ${detail || 'the number or text is not accepted.'}`, status);
  return new ChannelError(`WhatsApp said: error ${status}`, status);
}

interface WhatsAppWebhookMessage {
  from?: unknown;
  id?: unknown;
  timestamp?: unknown;
  type?: unknown;
  text?: { body?: unknown };
}

interface WhatsAppChange {
  field?: unknown;
  value?: { metadata?: { phone_number_id?: unknown }; messages?: WhatsAppWebhookMessage[] };
}

function messagesFromChange(change: WhatsAppChange, phoneNumberId?: string): ChannelMessage[] {
  if (change.field && change.field !== 'messages') return [];
  const value = change.value ?? {};
  if (phoneNumberId && String(value.metadata?.phone_number_id ?? '') !== phoneNumberId) return [];
  const list = Array.isArray(value.messages) ? value.messages : [];
  const out: ChannelMessage[] = [];
  for (const msg of list) {
    if (msg?.type !== 'text') continue;
    const text = typeof msg.text?.body === 'string' ? msg.text.body.trim() : '';
    const from = whatsAppDigits(msg.from);
    const id = typeof msg.id === 'string' ? msg.id : '';
    if (!text || !from || !id) continue;
    const seconds = Number(msg.timestamp);
    out.push({
      channel: 'whatsapp',
      chatId: from,
      userId: from,
      text,
      messageId: id,
      timestamp: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : Date.now(),
    });
  }
  return out;
}

/**
 * Reads a WhatsApp webhook payload: the text messages sent to our phone number. Status notices (delivered,
 * read), media messages and messages for another number are left out. An unknown payload gives an empty list.
 */
export function parseWhatsAppWebhook(payload: unknown, phoneNumberId?: string): ChannelMessage[] {
  const body = payload as { object?: unknown; entry?: Array<{ changes?: WhatsAppChange[] }> } | null;
  if (!body || typeof body !== 'object' || body.object !== 'whatsapp_business_account') return [];
  const entries = Array.isArray(body.entry) ? body.entry : [];
  const out: ChannelMessage[] = [];
  for (const entry of entries) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      out.push(...messagesFromChange(change, phoneNumberId));
    }
  }
  return out.sort((a, b) => a.timestamp - b.timestamp);
}

/** Sends one text message with the Cloud API. The number is digits only (with the country code). */
export async function sendWhatsApp(
  config: WhatsAppConfig,
  fetcher: FetchLike,
  message: { chatId: string; text: string },
): Promise<void> {
  const { chatId, text } = message;
  const to = whatsAppDigits(chatId);
  if (to.length < 7) throw new ChannelError('That WhatsApp number is not valid.', 0);
  const url = `${WHATSAPP_API}/${config.phoneNumberId.trim()}/messages`;
  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body: text } }),
  });
  if (!res.ok) {
    let detail = '';
    try {
      const json = await res.json?.() as { error?: { message?: unknown } } | undefined;
      detail = typeof json?.error?.message === 'string' ? json.error.message : '';
    } catch {
      detail = '';
    }
    throw whatsappError(res.status, detail);
  }
}
