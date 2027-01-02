import type { AdminPolicy } from '../admin/types';

/** Shared channel plugin contract: every chat or email channel speaks the same inbound, outbound, approval and health rules. */

export type ChannelKind = 'slack' | 'discord' | 'whatsapp' | 'signal' | 'teams' | 'email';
export type ChannelPermission = 'receive' | 'send' | 'attachments';

export interface ChannelConfigBase {
  id: string;
  kind: ChannelKind;
  label: string;
  enabled: boolean;
  permissions: ChannelPermission[];
  /** Only these sender ids may talk to Atlas. Empty means any allowed sender in a direct chat. */
  allowedUsers?: string[];
  /** Only these channel, chat or inbox ids are accepted or used for sending. */
  allowedChannels?: string[];
  /** Group chats need an explicit mention of the bot unless this is false. */
  requireMention?: boolean;
  /** Sending asks for approval unless this is false. */
  requireApproval?: boolean;
  botUserId?: string;
  botName?: string;
}

export interface SlackChannelConfig extends ChannelConfigBase {
  kind: 'slack';
  botTokenRef: string;
  signingSecretRef?: string;
}

export interface DiscordChannelConfig extends ChannelConfigBase {
  kind: 'discord';
  botTokenRef: string;
  applicationPublicKey?: string;
  apiBaseUrl?: string;
}

export interface WhatsAppChannelConfig extends ChannelConfigBase {
  kind: 'whatsapp';
  phoneNumberId: string;
  accessTokenRef: string;
  verifyTokenRef?: string;
  appSecretRef?: string;
  graphBaseUrl?: string;
}

export interface SignalChannelConfig extends ChannelConfigBase {
  kind: 'signal';
  bridgeUrl: string;
  accountNumber?: string;
  bridgeTokenRef?: string;
}

export interface TeamsChannelConfig extends ChannelConfigBase {
  kind: 'teams';
  serviceUrl?: string;
  relayWebhookUrl?: string;
  relaySecretRef?: string;
}

export interface EmailChannelConfig extends ChannelConfigBase {
  kind: 'email';
  bridgeUrl: string;
  inboxAddress: string;
  bridgeTokenRef?: string;
  bridgeSecretRef?: string;
  allowUnsignedBridge?: boolean;
}

export type ChannelConfig =
  | SlackChannelConfig
  | DiscordChannelConfig
  | WhatsAppChannelConfig
  | SignalChannelConfig
  | TeamsChannelConfig
  | EmailChannelConfig;

export interface InboundAttachment {
  id?: string;
  name?: string;
  mime?: string;
  url?: string;
}

export interface InboundMessage {
  channelKind: ChannelKind;
  channelId: string;
  messageId: string;
  senderId: string;
  senderName?: string;
  text: string;
  threadId?: string;
  replyToId?: string;
  isDirect: boolean;
  isGroup: boolean;
  mentionsSelf: boolean;
  timestamp?: number;
  attachments?: InboundAttachment[];
}

export interface OutboundMessage {
  channelId: string;
  text: string;
  threadId?: string;
  replyToId?: string;
  subject?: string;
}

export interface ChannelSendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export interface ChannelVerifyResult {
  ok: boolean;
  reason?: string;
  /** Returned by webhook verification handshakes (for example WhatsApp hub.challenge). */
  challenge?: string;
}

export interface ChannelHealth {
  state: 'ready' | 'needs-setup' | 'error';
  detail: string;
}

export interface ParsedInbound {
  messages: InboundMessage[];
  challenge?: string;
}

export type HeaderMap = Record<string, string | string[] | undefined>;

export interface TeamsReplyOverride {
  (config: TeamsChannelConfig, message: OutboundMessage, runtime: ChannelRuntime): Promise<ChannelSendResult>;
}

export interface DiscordSignatureVerifier {
  (publicKey: string, signature: string, timestamp: string, body: string): Promise<boolean>;
}

export interface WebhookAuthVerifier {
  (headers: HeaderMap, rawBody: string, config: ChannelConfig): Promise<boolean>;
}

/** Everything an adapter may use from the app. Network and verification hooks are injected for tests. */
export interface ChannelRuntime {
  fetch: typeof fetch;
  now?: () => number;
  getSecret: (ref: string) => Promise<string | null>;
  verifyDiscordSignature?: DiscordSignatureVerifier;
  verifyTeamsAuth?: WebhookAuthVerifier;
  verifyEmailAuth?: WebhookAuthVerifier;
  teamsReply?: TeamsReplyOverride;
}

export interface VerifyInboundInput {
  config: ChannelConfig;
  headers: HeaderMap;
  rawBody: string;
  query: Record<string, string>;
  runtime: ChannelRuntime;
}

export interface ChannelAdapter {
  kind: ChannelKind;
  label: string;
  permissions: readonly ChannelPermission[];
  validateConfig(config: ChannelConfig): string[];
  verifyInbound(input: VerifyInboundInput): Promise<ChannelVerifyResult>;
  parseInbound(config: ChannelConfig, rawBody: string, headers: HeaderMap): ParsedInbound;
  send(config: ChannelConfig, message: OutboundMessage, runtime: ChannelRuntime): Promise<ChannelSendResult>;
  health(config: ChannelConfig, runtime: ChannelRuntime): Promise<ChannelHealth>;
}

export type InboundPolicyDecision = 'accept' | 'ignore' | 'reject';

export interface ChannelInboundDecision {
  messageId: string;
  decision: InboundPolicyDecision;
  reason?: string;
}

export interface ChannelInboundResult {
  status: 'ok' | 'ignored' | 'rejected' | 'challenge';
  reason?: string;
  challenge?: string;
  messages: InboundMessage[];
  decisions: ChannelInboundDecision[];
}

export interface SendOptions {
  /** True only after the person confirmed this exact outbound message. */
  approved?: boolean;
  /** Optional callback used when the caller wants to ask at send time. */
  approve?: (message: OutboundMessage) => Promise<boolean>;
  /** Admin policy bundle. When set, offline, allow/block lists and approval rules are enforced before any request. */
  adminPolicy?: AdminPolicy;
}

export class ChannelRequestError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ChannelRequestError';
    this.status = status;
  }
}
