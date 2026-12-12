// The app's wording says "this phone" and "your phone" in hundreds of places, written for the Android build.
// On the web and Windows builds those words are wrong, so they are swapped at build time: "device" in the browser,
// "computer" in the Windows app. Files that talk about a second device on purpose (pairing, OpenClaw) are left alone.
import type { Plugin } from 'vite';

const LEAVE_ALONE = /(OpenClaw|NearbySync|nearbySync|pairing|Pairing|\/survival\/|MapsScreen)/;

export function deviceWords(root: string, word: 'device' | 'computer'): Plugin {
  return {
    name: 'atlas-device-words',
    enforce: 'pre',
    transform(code, id) {
      if (!id.startsWith(`${root}/src/`) || !/\.(tsx?|jsx?)$/.test(id) || LEAVE_ALONE.test(id)) return null;
      if (!/(this|your) phone/i.test(code)) return null;
      return { code: code.replace(/\b(this|your) phone\b/gi, (m, w: string) => `${w[0] === 'T' || w[0] === 'Y' ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()} ${word}`), map: null };
    },
  };
}
