import { useEffect } from 'react';
import { useTelegram } from './telegramStore';
import { loadTelegramToken } from './telegramToken';
import { runTelegramLoop } from './telegramLoop';
import { offGridOn } from '../atlasTools/offGridState';

/** Runs the Telegram loop while Atlas is open and Telegram is turned on. Draws nothing. */
export function TelegramBridgeHost(): null {
  const enabled = useTelegram((s) => s.enabled);
  const tokenVersion = useTelegram((s) => s.botName);
  useEffect(() => {
    if (!enabled) return undefined;
    const stop = new AbortController();
    loadTelegramToken().then((token) => {
      if (!token || stop.signal.aborted) return;
      runTelegramLoop({ token, fetcher: (url, init) => fetch(url, init), offGrid: offGridOn, signal: stop.signal }).catch(() => undefined);
    });
    return () => stop.abort();
  }, [enabled, tokenVersion]);
  return null;
}
