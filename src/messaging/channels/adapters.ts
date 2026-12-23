/**
 * Binds one channel config and a fetch function into a small driver the loop can use the same way for every
 * channel. WhatsApp is push: an inbound webhook fills a queue and the driver drains it. The others are cursor
 * channels: the driver asks for messages after the saved position.
 */
import { CHANNEL_MAX_CHARS } from './core';
import { pullDiscord, sendDiscord } from './discord';
import { pullSignal, sendSignal } from './signal';
import { pullSlack, sendSlack } from './slack';
import type { ChannelConfig, ChannelDriver, ChannelMessage, FetchLike } from './types';
import { sendWhatsApp } from './whatsapp';

export interface DriverOptions {
  /** Messages parsed from inbound webhooks (WhatsApp), ready for the loop to answer. */
  drainInbound?: () => ChannelMessage[];
}

export function createDriver(config: ChannelConfig, fetcher: FetchLike, opts: DriverOptions = {}): ChannelDriver {
  if (config.channel === 'discord') {
    return {
      channel: 'discord',
      pullMode: 'cursor',
      maxChars: CHANNEL_MAX_CHARS.discord,
      pull: (cursor, signal) => pullDiscord(config, fetcher, { cursor, signal }),
      send: (chatId, text) => sendDiscord(config, fetcher, { chatId, text }),
    };
  }
  if (config.channel === 'slack') {
    return {
      channel: 'slack',
      pullMode: 'cursor',
      maxChars: CHANNEL_MAX_CHARS.slack,
      pull: (cursor, signal) => pullSlack(config, fetcher, { cursor, signal }),
      send: (chatId, text) => sendSlack(config, fetcher, { chatId, text }),
    };
  }
  if (config.channel === 'whatsapp') {
    return {
      channel: 'whatsapp',
      pullMode: 'push',
      maxChars: CHANNEL_MAX_CHARS.whatsapp,
      pull: async () => {
        const queued = opts.drainInbound?.() ?? [];
        return { messages: [...queued].sort((a, b) => a.timestamp - b.timestamp), cursor: '' };
      },
      send: (chatId, text) => sendWhatsApp(config, fetcher, { chatId, text }),
    };
  }
  return {
    channel: 'signal',
    pullMode: 'cursor',
    maxChars: CHANNEL_MAX_CHARS.signal,
    pull: (cursor, signal) => pullSignal(config, fetcher, { cursor, signal }),
    send: (chatId, text) => sendSignal(config, fetcher, { chatId, text }),
  };
}
