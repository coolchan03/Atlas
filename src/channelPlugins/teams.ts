import type {
  ChannelAdapter, ChannelConfig, ChannelHealth, ChannelSendResult, ChannelVerifyResult,
  InboundMessage, OutboundMessage, ParsedInbound, TeamsChannelConfig,
} from './types';
import { validateChannelBase } from './policy';
import {
  headerValue, isRecord, readJsonBody, redactText, resolveSecretOrError, safeRequestError, stringValue,
  verifyTimestampedHmac,
} from './security';

function asTeams(config: ChannelConfig): TeamsChannelConfig {
  if (config.kind !== 'teams') throw new Error('Channel type does not match this adapter.');
  return config;
}

function teamsMentioned(config: TeamsChannelConfig, activity: Record<string, unknown>, text: string): boolean {
  const botId = config.botUserId?.trim() ?? '';
  if (!botId) return false;
  const entities = Array.isArray(activity.entities) ? activity.entities : [];
  const listed = entities.some((entity) => isRecord(entity) && entity.type === 'mention'
    && isRecord(entity.mentioned) && stringValue(entity.mentioned.id) === botId);
  return listed || text.includes(`<at>${botId}</at>`);
}

function parseActivity(config: TeamsChannelConfig, activity: Record<string, unknown>): InboundMessage | null {
  if (activity.type !== 'message') return null;
  const from = isRecord(activity.from) ? activity.from : null;
  const conversation = isRecord(activity.conversation) ? activity.conversation : null;
  const senderId = from ? stringValue(from.id) : '';
  if (!senderId || senderId === config.botUserId) return null;
  const text = stringValue(activity.text);
  if (!text.trim()) return null;
  const channelId = stringValue(conversation?.id) || stringValue(activity.channelId) || senderId;
  const conversationType = stringValue(conversation?.conversationType);
  const isGroup = conversationType === 'groupChat' || conversationType === 'channel';
  const parsedTime = typeof activity.timestamp === 'string' ? Date.parse(activity.timestamp) : NaN;
  return {
    channelKind: 'teams', channelId, messageId: stringValue(activity.id) || `teams-${Date.now()}`, senderId,
    ...(from && stringValue(from.name) ? { senderName: stringValue(from.name) } : {}),
    text, ...(stringValue(activity.replyToId) ? { replyToId: stringValue(activity.replyToId) } : {}),
    isDirect: !isGroup, isGroup, mentionsSelf: teamsMentioned(config, activity, text),
    ...(Number.isFinite(parsedTime) ? { timestamp: parsedTime } : {}),
  };
}

export const teamsChannelAdapter: ChannelAdapter = {
  kind: 'teams',
  label: 'Microsoft Teams',
  permissions: ['receive', 'send'],

  validateConfig(config) {
    if (config.kind !== 'teams') return ['Channel type does not match this adapter.'];
    const errors = validateChannelBase(config);
    if (!config.relayWebhookUrl?.trim() && !config.serviceUrl?.trim()) errors.push('Teams reply address or service URL is missing.');
    if (config.relayWebhookUrl && !/^https?:\/\//i.test(config.relayWebhookUrl)) errors.push('Teams reply webhook must start with https:// or http://.');
    return errors;
  },

  async verifyInbound({ config, headers, rawBody, runtime }): Promise<ChannelVerifyResult> {
    if (runtime.verifyTeamsAuth) {
      let ok = false;
      try { ok = await runtime.verifyTeamsAuth(headers, rawBody, config); } catch { ok = false; }
      return ok ? { ok: true } : { ok: false, reason: 'Teams webhook was not verified.' };
    }
    const teams = asTeams(config);
    if (!teams.relaySecretRef?.trim()) return { ok: false, reason: 'Teams webhook verification is not configured.' };
    let secret = '';
    try { secret = await resolveSecretOrError(runtime, teams.relaySecretRef, 'Teams relay secret'); }
    catch (error) { return { ok: false, reason: error instanceof Error ? error.message : 'Teams relay secret is missing.' }; }
    const signature = headerValue(headers, 'x-atlas-signature');
    const timestamp = headerValue(headers, 'x-atlas-timestamp');
    if (!signature) return { ok: false, reason: 'Teams relay signature header is missing.' };
    const verified = verifyTimestampedHmac({
      secret, body: rawBody, timestamp, signature, replayScope: `teams:${teams.id}`, now: runtime.now?.(),
    });
    return verified.ok ? { ok: true } : { ok: false, reason: verified.reason ?? 'Teams relay request was not verified.' };
  },

  parseInbound(config, rawBody): ParsedInbound {
    try {
      const payload = JSON.parse(rawBody) as Record<string, unknown>;
      const teams = asTeams(config);
      const activities = Array.isArray(payload.activities) ? payload.activities
        : isRecord(payload.activity) ? [payload.activity] : [payload];
      return { messages: activities.filter(isRecord).flatMap((activity) => {
        const message = parseActivity(teams, activity);
        return message ? [message] : [];
      }) };
    } catch { return { messages: [] }; }
  },

  async send(config, message: OutboundMessage, runtime): Promise<ChannelSendResult> {
    const teams = asTeams(config);
    try {
      if (runtime.teamsReply) return await runtime.teamsReply(teams, message, runtime);
      const url = teams.relayWebhookUrl?.trim();
      if (!url) return { ok: false, error: 'Teams reply connector is not configured.' };
      const response = await runtime.fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId: message.channelId, text: message.text, ...(message.replyToId ? { replyToId: message.replyToId } : {}) }),
      });
      if (!response.ok) return { ok: false, error: safeRequestError('Teams relay', response.status) };
      const body = await readJsonBody(response);
      return { ok: true, ...(isRecord(body) && stringValue(body.id) ? { messageId: stringValue(body.id) } : {}) };
    } catch (error) {
      return { ok: false, error: redactText(error instanceof Error ? error.message : 'Teams request failed.') };
    }
  },

  async health(config, runtime): Promise<ChannelHealth> {
    const errors = this.validateConfig(config);
    if (errors.length) return { state: 'needs-setup', detail: errors[0] };
    const teams = asTeams(config);
    if (!runtime.verifyTeamsAuth && !teams.relaySecretRef) return { state: 'needs-setup', detail: 'Teams webhook verification is not configured.' };
    if (teams.relaySecretRef) {
      try {
        const secret = await resolveSecretOrError(runtime, teams.relaySecretRef, 'Teams relay secret');
        if (!secret) return { state: 'needs-setup', detail: 'Teams relay secret is missing.' };
      } catch (error) {
        return { state: 'needs-setup', detail: redactText(error instanceof Error ? error.message : 'Teams setup is incomplete.') };
      }
    }
    return { state: 'ready', detail: runtime.teamsReply || teams.relayWebhookUrl ? 'Teams inbound verification and reply route are configured.' : 'Teams inbound verification is configured.' };
  },
};
