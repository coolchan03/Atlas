import type {
  ChannelAdapter, ChannelConfig, ChannelHealth, ChannelSendResult, ChannelVerifyResult,
  InboundMessage, OutboundMessage, ParsedInbound, SignalChannelConfig,
} from './types';
import { validateChannelBase } from './policy';
import {
  headerValue, isRecord, normalizeBaseUrl, readJsonBody, redactText, resolveSecretOrError, safeEqual,
  safeRequestError, stringValue,
} from './security';

function asSignal(config: ChannelConfig): SignalChannelConfig {
  if (config.kind !== 'signal') throw new Error('Channel type does not match this adapter.');
  return config;
}

function signalBase(config: SignalChannelConfig): string {
  const base = normalizeBaseUrl(config.bridgeUrl, '');
  if (!/^https?:\/\//i.test(base)) throw new Error('Signal bridge address must start with https:// or http://.');
  return base;
}

function signalData(envelope: Record<string, unknown>): Record<string, unknown> {
  if (isRecord(envelope.dataMessage)) return envelope.dataMessage;
  if (isRecord(envelope.message)) return envelope.message;
  return envelope;
}

function signalMentionsSelf(input: { config: SignalChannelConfig; data: Record<string, unknown>; envelope: Record<string, unknown>; text: string }): boolean {
  const { config, data, envelope, text } = input;
  if (envelope.mentionsSelf === true || data.mentionsSelf === true) return true;
  const account = config.accountNumber?.trim() ?? '';
  if (!account) return false;
  const list = Array.isArray(data.mentions) ? data.mentions : [];
  const listed = list.some((entry) => isRecord(entry) && (stringValue(entry.number) === account || stringValue(entry.uuid) === account));
  return listed || text.includes(`@${account}`);
}

function signalTimestamp(data: Record<string, unknown>, envelope: Record<string, unknown>): number | undefined {
  const rawTs = Number(data.timestamp ?? envelope.timestamp);
  if (!Number.isFinite(rawTs) || rawTs <= 0) return undefined;
  return rawTs < 1_000_000_000_000 ? rawTs * 1000 : rawTs;
}

function signalAttachments(data: Record<string, unknown>) {
  if (!Array.isArray(data.attachments)) return undefined;
  const list = data.attachments.filter(isRecord).map((item, index) => ({
    id: stringValue(item.id) || `attachment-${index}`, name: stringValue(item.filename) || undefined,
    mime: stringValue(item.contentType) || undefined,
  }));
  return list.length ? list : undefined;
}

function signalMessagesFromEnvelope(config: SignalChannelConfig, envelope: Record<string, unknown>): InboundMessage[] {
  const data = signalData(envelope);
  const senderId = stringValue(envelope.sourceNumber) || stringValue(envelope.source) || stringValue(envelope.from);
  const text = stringValue(data.message) || stringValue(data.text) || stringValue(envelope.text);
  if (!senderId || !text) return [];
  const groupInfo = isRecord(data.groupInfo) ? data.groupInfo : null;
  const groupId = stringValue(groupInfo?.groupId) || stringValue(envelope.groupId) || stringValue(data.groupId);
  const timestamp = signalTimestamp(data, envelope);
  const attachments = signalAttachments(data);
  return [{
    channelKind: 'signal', channelId: groupId || senderId, messageId: stringValue(envelope.id) || stringValue(data.timestamp) || `signal-${Date.now()}`,
    senderId, ...(stringValue(envelope.sourceName) ? { senderName: stringValue(envelope.sourceName) } : {}),
    text, isDirect: !groupId, isGroup: !!groupId, mentionsSelf: signalMentionsSelf({ config, data, envelope, text }),
    ...(timestamp ? { timestamp } : {}), ...(attachments ? { attachments } : {}),
  }];
}

function signalEnvelopes(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  if (payload.jsonrpc === '2.0' && payload.method === 'receive') {
    const params = payload.params;
    if (Array.isArray(params)) return params.flatMap((item) => signalEnvelopes(item));
    if (isRecord(params)) return isRecord(params.envelope) ? [params.envelope] : signalEnvelopes(params);
    return [];
  }
  if (Array.isArray(payload.envelopes)) return payload.envelopes.filter(isRecord);
  if (isRecord(payload.envelope)) return [payload.envelope];
  return [payload];
}

export const signalChannelAdapter: ChannelAdapter = {
  kind: 'signal',
  label: 'Signal',
  permissions: ['receive', 'send'],

  validateConfig(config) {
    if (config.kind !== 'signal') return ['Channel type does not match this adapter.'];
    const errors = validateChannelBase(config);
    if (!/^https?:\/\//i.test(config.bridgeUrl ?? '')) errors.push('Signal bridge address must start with https:// or http://.');
    if (!config.bridgeTokenRef?.trim()) errors.push('Signal bridge token reference is missing.');
    if (!config.accountNumber?.trim()) errors.push('Signal account number is missing.');
    return errors;
  },

  async verifyInbound({ config, headers, runtime }): Promise<ChannelVerifyResult> {
    const signal = asSignal(config);
    if (!signal.bridgeTokenRef) return { ok: false, reason: 'Signal bridge token is not configured.' };
    let token = '';
    try { token = await resolveSecretOrError(runtime, signal.bridgeTokenRef, 'Signal bridge token'); }
    catch (error) { return { ok: false, reason: error instanceof Error ? error.message : 'Signal bridge token is missing.' }; }
    const given = headerValue(headers, 'x-atlas-bridge-token') || headerValue(headers, 'authorization').replace(/^Bearer\s+/i, '');
    if (!safeEqual(given, token)) return { ok: false, reason: 'Signal bridge token does not match.' };
    return { ok: true };
  },

  parseInbound(config, rawBody): ParsedInbound {
    try {
      const payload = JSON.parse(rawBody) as unknown;
      const signal = asSignal(config);
      return { messages: signalEnvelopes(payload).flatMap((envelope) => signalMessagesFromEnvelope(signal, envelope)) };
    } catch { return { messages: [] }; }
  },

  async send(config, message: OutboundMessage, runtime): Promise<ChannelSendResult> {
    const signal = asSignal(config);
    let token = '';
    try {
      token = await resolveSecretOrError(runtime, signal.bridgeTokenRef, 'Signal bridge token');
      const response = await runtime.fetch(`${signalBase(signal)}/v2/send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message.text, number: signal.accountNumber, recipients: [message.channelId] }),
      });
      if (!response.ok) return { ok: false, error: safeRequestError('Signal bridge', response.status) };
      const body = await readJsonBody(response);
      const id = isRecord(body) ? stringValue(body.timestamp) || stringValue(body.id) : '';
      return { ok: true, ...(id ? { messageId: id } : {}) };
    } catch (error) {
      return { ok: false, error: redactText(error instanceof Error ? error.message : 'Signal request failed.', [token]) };
    }
  },

  async health(config, runtime): Promise<ChannelHealth> {
    const errors = this.validateConfig(config);
    if (errors.length) return { state: 'needs-setup', detail: errors[0] };
    try {
      const token = await resolveSecretOrError(runtime, asSignal(config).bridgeTokenRef, 'Signal bridge token');
      return token ? { state: 'ready', detail: 'Signal bridge address, account number and token are saved.' } : { state: 'needs-setup', detail: 'Signal bridge token is missing.' };
    } catch (error) {
      return { state: 'needs-setup', detail: redactText(error instanceof Error ? error.message : 'Signal setup is incomplete.') };
    }
  },
};
