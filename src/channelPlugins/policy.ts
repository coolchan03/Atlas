import type {
  ChannelAdapter, ChannelConfig, ChannelInboundDecision, ChannelInboundResult, ChannelPermission,
  InboundMessage, InboundPolicyDecision, OutboundMessage, SendOptions,
} from './types';
import { evaluatePolicy } from '../admin/policy';
import { redactText } from './security';

const ALL_PERMISSIONS: readonly ChannelPermission[] = ['receive', 'send', 'attachments'];

export interface PolicyResult {
  decision: InboundPolicyDecision;
  reason?: string;
}

function sameId(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Allowlist, channel scope and mention-only group activation. Pure and shared by every adapter. */
export function checkInboundPolicy(config: ChannelConfig, message: InboundMessage): PolicyResult {
  if (!config.permissions.includes('receive')) return { decision: 'reject', reason: 'Receiving is turned off for this channel.' };
  if (config.allowedUsers?.length && !config.allowedUsers.some((user) => sameId(user, message.senderId))) {
    return { decision: 'reject', reason: 'Sender is not on this channel allowlist.' };
  }
  if (config.allowedChannels?.length && !config.allowedChannels.some((channel) => sameId(channel, message.channelId))) {
    return { decision: 'reject', reason: 'Channel is not on this channel allowlist.' };
  }
  if (message.isGroup && config.requireMention !== false && !message.mentionsSelf) {
    return { decision: 'ignore', reason: 'Group message does not mention this bot.' };
  }
  return { decision: 'accept' };
}

/** True when the config can receive and send at least one direction, has an id and valid permissions. */
export function validateChannelBase(config: ChannelConfig): string[] {
  const errors: string[] = [];
  if (!config.id.trim()) errors.push('Channel id is missing.');
  if (!config.label.trim()) errors.push('Channel label is missing.');
  if (!config.permissions.length) errors.push('Pick at least one permission (receive or send).');
  for (const permission of config.permissions) {
    if (!ALL_PERMISSIONS.includes(permission)) errors.push(`Unknown permission: ${String(permission)}.`);
  }
  if (config.allowedUsers?.some((id) => !id.trim())) errors.push('Allowlist entries cannot be empty.');
  return errors;
}

/** Verifies the sender, parses the payload and applies the allowlist and mention rules to every message. */
// eslint-disable-next-line max-params -- the webhook handler receives the adapter plus the raw request pieces
export async function handleInbound(
  adapter: ChannelAdapter,
  config: ChannelConfig,
  headers: Record<string, string | string[] | undefined>,
  rawBody: string,
  runtime: Parameters<ChannelAdapter['verifyInbound']>[0]['runtime'],
  query: Record<string, string> = {},
): Promise<ChannelInboundResult> {
  const empty = { messages: [] as InboundMessage[], decisions: [] as ChannelInboundDecision[] };
  if (config.kind !== adapter.kind) return { status: 'rejected', reason: 'Channel type does not match this adapter.', ...empty };
  if (!config.enabled) return { status: 'rejected', reason: 'This channel is off.', ...empty };
  const configErrors = [...validateChannelBase(config), ...adapter.validateConfig(config)];
  if (configErrors.length) return { status: 'rejected', reason: configErrors[0], ...empty };
  if (!config.permissions.includes('receive')) return { status: 'rejected', reason: 'Receiving is turned off for this channel.', ...empty };
  const verified = await adapter.verifyInbound({ config, headers, rawBody, query, runtime });
  if (!verified.ok) return { status: 'rejected', reason: verified.reason ?? 'The sender could not be verified.', ...empty };
  if (verified.challenge !== undefined) return { status: 'challenge', challenge: verified.challenge, ...empty };
  let parsed;
  try { parsed = adapter.parseInbound(config, rawBody, headers); }
  catch { return { status: 'rejected', reason: 'The incoming message could not be read.', ...empty }; }
  if (parsed.challenge) return { status: 'challenge', challenge: parsed.challenge, ...empty };
  if (!parsed.messages.length) return { status: 'ignored', reason: 'The payload had no new message.', ...empty };
  const messages: InboundMessage[] = [];
  const decisions: ChannelInboundDecision[] = [];
  for (const message of parsed.messages) {
    const result = checkInboundPolicy(config, message);
    decisions.push({ messageId: message.messageId, decision: result.decision, ...(result.reason ? { reason: result.reason } : {}) });
    if (result.decision === 'accept') messages.push(message);
  }
  if (messages.length) return { status: 'ok', messages, decisions };
  const rejected = decisions.find((decision) => decision.decision === 'reject');
  if (rejected) return { status: 'rejected', reason: rejected.reason ?? 'The message was rejected.', messages: [], decisions };
  return { status: 'ignored', reason: decisions[0]?.reason ?? 'No message passed the policy.', messages: [], decisions };
}

export interface OutboundPolicyResult {
  ok: boolean;
  reason?: string;
  result?: { ok: boolean; messageId?: string; error?: string };
}

/** Sends with permission, channel scope, approval and secret redaction enforced before any network call. */
// eslint-disable-next-line max-params, complexity -- one linear sequence of fail-closed permission, policy and approval checks
export async function sendThroughChannel(
  adapter: ChannelAdapter,
  config: ChannelConfig,
  message: OutboundMessage,
  runtime: Parameters<ChannelAdapter['send']>[2],
  options: SendOptions = {},
): Promise<OutboundPolicyResult> {
  if (config.kind !== adapter.kind) return { ok: false, reason: 'Channel type does not match this adapter.' };
  if (!config.enabled) return { ok: false, reason: 'This channel is off.' };
  if (!config.permissions.includes('send')) return { ok: false, reason: 'Sending is turned off for this channel.' };
  const errors = [...validateChannelBase(config), ...adapter.validateConfig(config)];
  if (errors.length) return { ok: false, reason: errors[0] };
  if (!message.channelId.trim()) return { ok: false, reason: 'A destination channel is required.' };
  if (!message.text.trim()) return { ok: false, reason: 'Message text is empty.' };
  if (config.allowedChannels?.length && !config.allowedChannels.some((id) => sameId(id, message.channelId))) {
    return { ok: false, reason: 'Destination is not on this channel allowlist.' };
  }
  if (options.adminPolicy) {
    const precheck = evaluatePolicy(options.adminPolicy, {
      kind: 'channel', id: config.id, requiresNetwork: true, externalSend: true, approved: true,
    });
    if (!precheck.allowed) return { ok: false, reason: precheck.reason };
  }
  const policyNeedsApproval = options.adminPolicy?.requireApprovalForExternalSend === true;
  if (config.requireApproval !== false || policyNeedsApproval) {
    let approved = options.approved === true;
    if (!approved && options.approve) approved = await options.approve(message).catch(() => false);
    if (!approved) return { ok: false, reason: 'Outbound message needs approval before it is sent.' };
  }
  if (options.adminPolicy) {
    const decision = evaluatePolicy(options.adminPolicy, {
      kind: 'channel', id: config.id, requiresNetwork: true, externalSend: true, approved: true,
    });
    if (!decision.allowed) return { ok: false, reason: decision.reason };
  }
  try {
    const result = await adapter.send(config, message, runtime);
    return { ok: result.ok, ...(result.error ? { reason: redactText(result.error) } : {}), result };
  } catch (error) {
    const reason = redactText(error instanceof Error ? error.message : String(error));
    return { ok: false, reason: reason || 'The channel request failed.', result: { ok: false, error: reason } };
  }
}
