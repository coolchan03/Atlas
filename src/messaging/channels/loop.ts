/**
 * The channel loop: polls one channel while Atlantis is open and hands each new message to the shared handler.
 * The first cursor poll only marks old messages as seen, so turning a channel on never answers its history.
 * Stops when turned off, in off-grid mode, paused in the background, or when the host aborts it.
 */
import { createDriver } from './adapters';
import { CHANNEL_LABEL, createSeen, handleInboundMessage, type SeenMessages } from './core';
import { ChannelError, type ChannelConfig, type ChannelDriver, type ChannelMessage, type FetchLike } from './types';

export interface PollerOptions {
  driver: ChannelDriver;
  channel: ChannelConfig['channel'];
  allowed: string[];
  answer: () => boolean;
  status: () => string;
  cursor: () => string;
  setCursor: (cursor: string) => void;
  ask: (text: string) => Promise<string>;
  keep: (question: string, answer: string) => void;
  seen?: SeenMessages;
}

export interface PollResult {
  handled: number;
  ignored: number;
}

export interface ChannelPoller {
  poll(signal?: AbortSignal): Promise<PollResult>;
}

/** One poller per channel: remembers seen message IDs and the first poll baseline. */
export function createChannelPoller(opts: PollerOptions): ChannelPoller {
  const seen = opts.seen ?? createSeen();
  let baselineDone = opts.driver.pullMode === 'push' || !!opts.cursor();
  return {
    async poll(signal?: AbortSignal): Promise<PollResult> {
      const before = opts.cursor();
      const batch = await opts.driver.pull(before || undefined, signal);
      const fresh = batch.messages
        .filter((m) => !!m.messageId && !seen.has(m.messageId))
        .sort((a, b) => a.timestamp - b.timestamp);
      if (!baselineDone) {
        baselineDone = true;
        for (const msg of fresh) seen.add(msg.messageId);
        if (batch.cursor && batch.cursor !== before) opts.setCursor(batch.cursor);
        return { handled: 0, ignored: fresh.length };
      }
      let handled = 0;
      let ignored = 0;
      for (const msg of fresh) {
        seen.add(msg.messageId);
        const result = await handleInboundMessage({ ...msg, channel: opts.channel }, {
          channel: opts.channel,
          allowed: opts.allowed,
          answer: opts.answer(),
          status: opts.status(),
          send: (chatId, text) => opts.driver.send(chatId, text),
          ask: opts.ask,
          keep: opts.keep,
        });
        if (result === 'ignored') ignored += 1;
        else handled += 1;
      }
      if (batch.cursor && batch.cursor !== before) opts.setCursor(batch.cursor);
      return { handled, ignored };
    },
  };
}

export interface ChannelLoopOptions {
  config: ChannelConfig;
  fetcher: FetchLike;
  signal: AbortSignal;
  state: () => { enabled: boolean; answer: boolean; cursor: string; status?: string };
  setCursor: (cursor: string) => void;
  setStatus: (status: string) => void;
  ask: (text: string) => Promise<string>;
  keep: (question: string, answer: string) => void;
  /** Messages from inbound webhooks (WhatsApp), drained by the push driver. */
  drainInbound?: () => ChannelMessage[];
  offGrid: () => boolean;
  shouldPause?: () => boolean;
  wait?: (ms: number) => Promise<void>;
  pollMs?: number;
}

/** Resolves at once when the loop is stopped, even in the middle of a pause (up to 60 seconds). */
function finishOnAbort(signal: AbortSignal, rawWait: (ms: number) => Promise<void>): (ms: number) => Promise<void> {
  return (ms) => new Promise<void>((resolve) => {
    if (signal.aborted) { resolve(); return; }
    let done = false;
    const finish = () => { if (done) return; done = true; signal.removeEventListener('abort', finish); resolve(); };
    signal.addEventListener('abort', finish);
    rawWait(ms).then(finish, finish);
  });
}

function isFatal(error: unknown): error is ChannelError {
  return error instanceof ChannelError && (error.status === 401 || error.status === 403 || error.status === 404);
}

function nextPause(error: unknown, pause: number): { waitMs: number; next: number } {
  if (isFatal(error)) return { waitMs: 60000, next: pause };
  return { waitMs: pause, next: Math.min(pause * 2, 60000) };
}

export async function runChannelLoop(opts: ChannelLoopOptions): Promise<void> {
  const { config, signal } = opts;
  const label = CHANNEL_LABEL[config.channel];
  const driver = createDriver(config, opts.fetcher, { drainInbound: opts.drainInbound });
  const poller = createChannelPoller({
    driver,
    channel: config.channel,
    allowed: config.allowed,
    answer: () => opts.state().answer,
    status: () => opts.state().status ?? `Connected to ${label}.`,
    cursor: () => opts.state().cursor,
    setCursor: opts.setCursor,
    ask: opts.ask,
    keep: opts.keep,
  });
  const rawWait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const wait = finishOnAbort(signal, rawWait);
  const pollMs = opts.pollMs ?? (driver.pullMode === 'push' ? 1000 : 2000);
  let pause = pollMs;
  while (!signal.aborted) {
    if (!opts.state().enabled) { opts.setStatus('Turned off.'); return; }
    if (opts.offGrid()) { opts.setStatus('Paused: off-grid mode is on.'); await wait(5000); continue; }
    if (opts.shouldPause?.()) { opts.setStatus('Paused: Atlantis is in the background.'); await wait(5000); continue; }
    try {
      await poller.poll(signal);
      opts.setStatus(`Connected to ${label}.`);
      pause = pollMs;
      await wait(pollMs);
    } catch (e) {
      if (signal.aborted) break;
      opts.setStatus(isFatal(e) ? e.message : `Cannot reach ${label} right now. Trying again.`);
      const step = nextPause(e, pause);
      await wait(step.waitMs);
      pause = step.next;
    }
  }
}
