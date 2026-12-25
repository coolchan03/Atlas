/**
 * Shared shapes for the chat channels Atlantis can bridge: Discord, Slack, WhatsApp (Cloud API) and Signal
 * (signal-cli REST bridge). Kept free of React and of the network so every part can be tested.
 */
export type ChannelId = 'discord' | 'slack' | 'whatsapp' | 'signal';

/** One message read from a channel, in a shape every channel shares. */
export interface ChannelMessage {
  channel: ChannelId;
  /** The chat that sent it: a channel ID (Discord, Slack) or a phone number (WhatsApp, Signal). */
  chatId: string;
  userId: string;
  text: string;
  messageId: string;
  timestamp: number;
}

/** What one pull of a channel returns: the messages and where to continue next time. */
export interface InboundBatch {
  messages: ChannelMessage[];
  cursor: string;
}

/** A fetch function, small enough to fake in tests. The app passes its own fetch. */
export type FetchLike = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<{ ok: boolean; status: number; json?: () => Promise<any>; text?: () => Promise<string> }>;

export interface DiscordConfig {
  channel: 'discord';
  token: string;
  channelId: string;
  allowed: string[];
}

export interface SlackConfig {
  channel: 'slack';
  token: string;
  channelId: string;
  allowed: string[];
}

export interface WhatsAppConfig {
  channel: 'whatsapp';
  token: string;
  phoneNumberId: string;
  allowed: string[];
}

export interface SignalConfig {
  channel: 'signal';
  baseUrl: string;
  number: string;
  allowed: string[];
}

export type ChannelConfig = DiscordConfig | SlackConfig | WhatsAppConfig | SignalConfig;

/** A channel problem with a short, safe message to show the person (never the token). */
export class ChannelError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ChannelError';
  }
}

/** A driver binds one channel config and a fetch function, so the loop does not care which channel it is. */
export interface ChannelDriver {
  readonly channel: ChannelId;
  /** cursor: the loop asks for new messages after a saved position. push: messages arrive from a webhook. */
  readonly pullMode: 'cursor' | 'push';
  readonly maxChars: number;
  pull(cursor: string | undefined, signal?: AbortSignal): Promise<InboundBatch>;
  send(chatId: string, text: string): Promise<void>;
}
