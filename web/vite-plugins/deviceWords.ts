// The app's wording says "phone" in hundreds of places, written for the Android build.
// On the web and Windows builds those words are wrong, so they are swapped at build time:
// "device" in the browser, "computer" in the Windows app. Files that talk about a second
// device on purpose (pairing) are left alone.
import type { Plugin } from 'vite';
import { swapDeviceWords } from './deviceWordsCore';

const LEAVE_ALONE = /(NearbySync|nearbySync|pairing|Pairing|\/survival\/|MapsScreen)/;

export function deviceWords(root: string, word: 'device' | 'computer'): Plugin {
  return {
    name: 'atlas-device-words',
    enforce: 'pre',
    transform(code, id) {
      if (!id.startsWith(`${root}/src/`) || !/\.(tsx?|jsx?)$/.test(id) || LEAVE_ALONE.test(id)) return null;
      const next = swapDeviceWords(code, word);
      return next === null ? null : { code: next, map: null };
    },
  };
}
