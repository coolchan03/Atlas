import type {
  ChannelAdapter, ChannelConfig, ChannelHealth, ChannelSendResult, ChannelVerifyResult, WhatsAppChannelConfig,
} from './types';
import { validateChannelBase } from './policy';
import {
  headerValue, hmacHex, isRecord, normalizeBaseUrl, readJsonBody, redactText, resolveSecretOrError, safeEqual,
  safeRequestError, stringValue,
} from './security';
import type { InboundMessage } from './types';

const GRAPH_API = 'https://graph.facebook.com/v20.0';

function asWhatsApp(config: ChannelConfig): WhatsAppChannelConfig {
  if (config.kind !== 'whatsapp') throw new Error('Channel type does not match this adapter.');
  return config;
}

function graphBase(config: WhatsAppChannelConfig): string {
  return normalizeBaseUrl(config.graphBaseUrl ?? '', GRAPH_API);
}

function parseMessage(config: WhatsAppChannelConfig, raw: Record<string, unknown>, when?: number): InboundMessage | null {
  const from = stringValue(raw.from);
  const id = stringValue(raw.id);
  if (!from || !id) return null;
  const textObj = isRecord(raw.text) ? raw.text : null;
  const caption = isRecord(raw.image) ? raw.image.caption : isRecord(raw.document) ? raw.document.caption : undefined;
  const text = stringValue(textObj?.body) || stringValue(caption);
  if (!text) return null;
  const timestamp = Number(raw.timestamp);
  const media = isRecord(raw.image) ? raw.image : isRecord(raw.document) ? raw.document : null;
  return {
    channelKind: 'whatsapp', channelId: from, messageId: id, senderId: from,
    ...(isRecord(raw.profile) && typeof raw.profile.name === 'string' ? { senderName: raw.profile.name } : {}),
    text, isDirect: true, isGroup: false, mentionsSelf: true,
    ...(Number.isFinite(timestamp) ? { timestamp: timestamp * 1000 } : when ? { timestamp: when } : {}),
    ...(media ? { attachments: [{ id: stringValue(media.id), mime: stringValue(media.mime_type), name: stringValue(media.filename) || undefined }] } : {}),
  };
}

export const whatsappChannelAdapter: ChannelAdapter = {
  kind: 'whatsapp',
  label: 'WhatsApp',
  permissions: ['receive', 'send'],

  validateConfig(config) {
    if (config.kind !== 'whatsapp') return ['Channel type does not match this adapter.'];
    const errors = validateChannelBase(config);
    if (!config.phoneNumberId.trim()) errors.push('WhatsApp phone number id is missing.');
    if (!config.accessTokenRef.trim()) errors.push('WhatsApp access token reference is missing.');
    if (!config.appSecretRef?.trim()) errors.push('WhatsApp app secret reference is needed to verify webhooks.');
    if (config.permissions.includes('receive') && !config.verifyTokenRef?.trim()) errors.push('WhatsApp verify token reference is needed for webhook setup.');
    return errors;
  },

  async verifyInbound({ config, headers, rawBody, query, runtime }): Promise<ChannelVerifyResult> {
    const wa = asWhatsApp(config);
    if (query['hub.mode']) {
      if (query['hub.mode'] !== 'subscribe') return { ok: false, reason: 'WhatsApp webhook mode is not subscribe.' };
      if (!wa.verifyTokenRef) return { ok: false, reason: 'WhatsApp verify token is not configured.' };
      let expected = '';
      try { expected = await resolveSecretOrError(runtime, wa.verifyTokenRef, 'WhatsApp verify token'); }
      catch (error) { return { ok: false, reason: error instanceof Error ? error.message : 'WhatsApp verify token is missing.' }; }
      if (!safeEqual(query['hub.verify_token'] ?? '', expected)) return { ok: false, reason: 'WhatsApp verify token does not match.' };
      return { ok: true, challenge: query['hub.challenge'] ?? '' };
    }
    if (!wa.appSecretRef) return { ok: false, reason: 'WhatsApp app secret is not configured.' };
    const signature = headerValue(headers, 'x-hub-signature-256');
    if (!signature) return { ok: false, reason: 'WhatsApp signature header is missing.' };
    let secret: string;
    try { secret = await resolveSecretOrError(runtime, wa.appSecretRef, 'WhatsApp app secret'); }
    catch (error) { return { ok: false, reason: error instanceof Error ? error.message : 'WhatsApp app secret is missing.' }; }
    const expected = `sha256=${hmacHex(secret, rawBody)}`;
    return safeEqual(signature.trim().toLowerCase(), expected) ? { ok: true } : { ok: false, reason: 'WhatsApp signature does not match.' };
  },

  parseInbound(config, rawBody) {
    try {
      const payload = JSON.parse(rawBody) as Record<string, unknown>;
      const wa = asWhatsApp(config);
      const entries = Array.isArray(payload.entry) ? payload.entry : [];
      const messages: InboundMessage[] = [];
      const now = Date.now();
      for (const entry of entries) {
        if (!isRecord(entry)) continue;
        const changes = Array.isArray(entry.changes) ? entry.changes : [];
        for (const change of changes) {
          if (!isRecord(change) || !isRecord(change.value)) continue;
          const incoming = Array.isArray(change.value.messages) ? change.value.messages : [];
          for (const raw of incoming) {
            if (!isRecord(raw)) continue;
            const message = parseMessage(wa, raw, now);
            if (message) messages.push(message);
          }
        }
      }
      return { messages };
    } catch { return { messages: [] }; }
  },

  async send(config, message, runtime): Promise<ChannelSendResult> {
    const wa = asWhatsApp(config);
    let token = '';
    try {
      token = await resolveSecretOrError(runtime, wa.accessTokenRef, 'WhatsApp access token');
      const response = await runtime.fetch(`${graphBase(wa)}/${encodeURIComponent(wa.phoneNumberId)}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp', recipient_type: 'individual', to: message.channelId,
          type: 'text', text: { preview_url: false, body: message.text },
        }),
      });
      if (!response.ok) return { ok: false, error: safeRequestError('WhatsApp', response.status) };
      const body = await readJsonBody(response);
      const sent = isRecord(body) && Array.isArray(body.messages) && isRecord(body.messages[0]) ? body.messages[0] : null;
      return { ok: true, ...(sent ? { messageId: stringValue(sent.id) } : {}) };
    } catch (error) {
      return { ok: false, error: redactText(error instanceof Error ? error.message : 'WhatsApp request failed.', [token]) };
    }
  },

  async health(config, runtime): Promise<ChannelHealth> {
    const errors = this.validateConfig(config);
    if (errors.length) return { state: 'needs-setup', detail: errors[0] };
    const wa = asWhatsApp(config);
    try {
      const token = await resolveSecretOrError(runtime, wa.accessTokenRef, 'WhatsApp access token');
      const secret = await resolveSecretOrError(runtime, wa.appSecretRef, 'WhatsApp app secret');
      return token && secret ? { state: 'ready', detail: 'WhatsApp token and webhook secret are saved.' } : { state: 'needs-setup', detail: 'WhatsApp setup is incomplete.' };
    } catch (error) {
      return { state: 'needs-setup', detail: redactText(error instanceof Error ? error.message : 'WhatsApp setup is incomplete.') };
    }
  },
};
