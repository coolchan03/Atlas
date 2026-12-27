import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useTelegram } from './telegramStore';
import { loadTelegramToken } from './telegramToken';
import { runTelegramLoop } from './telegramLoop';
import { offGridOn } from '../atlasTools/offGridState';

/**
 * Runs the Telegram loop while Atlantis is open and Telegram is turned on. Draws nothing. In the background the loop
 * pauses unless the person turned on "Always on in the background".
 */
export function TelegramBridgeHost(): null {
  const enabled = useTelegram((s) => s.enabled);
  const tokenVersion = useTelegram((s) => s.tokenVersion);
  useEffect(() => {
    if (!enabled) return undefined;
    const stop = new AbortController();
    let active = AppState.currentState === 'active';
    const watch = AppState.addEventListener('change', (state) => { active = state === 'active'; });
    loadTelegramToken().then((token) => {
      if (!token || stop.signal.aborted) return;
      runTelegramLoop({
        token,
        fetcher: (url, init) => fetch(url, init),
        offGrid: offGridOn,
        signal: stop.signal,
        shouldPause: () => !active && !useTelegram.getState().alwaysOn,
      }).catch(() => undefined);
    });
    return () => { watch.remove(); stop.abort(); };
  }, [enabled, tokenVersion]);
  return null;
}
