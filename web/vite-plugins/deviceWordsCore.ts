// Build-time wording swap for non-Android builds: "phone" becomes "device" (browser) or "computer" (Windows).
export type DeviceWord = 'device' | 'computer';

function matchCase(source: string, word: string): string {
  return source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()
    ? word[0].toUpperCase() + word.slice(1)
    : word;
}

/** Returns the changed source, or null when nothing changed. Code identifiers such as `phone` alone are left alone. */
export function swapDeviceWords(code: string, word: DeviceWord): string | null {
  if (!/phone/i.test(code)) return null;
  const next = code
    .replace(/\bphone's\b/gi, (m: string) => matchCase(m, `${word}'s`))
    .replace(/\bphones\b/gi, (m: string) => matchCase(m, `${word}s`))
    .replace(/\b(this|your|the|a|an|every|any|other|one|my|our) phone\b/gi, (m: string, lead: string) => `${matchCase(m, lead)} ${word}`);
  return next === code ? null : next;
}
