import AsyncStorage from '@react-native-async-storage/async-storage';

/** Short in-app notes shown once after the installed build changes. */
export interface WhatsNewRelease {
  version: string;
  title: string;
  highlights: string[];
}

export const WHATS_NEW_SEEN_KEY = 'atlas-whats-new-seen-v1';

/** Keep one entry per shipped release; plain words, only what a person will notice. */
export const WHATS_NEW_RELEASES: readonly WhatsNewRelease[] = [
  {
    version: '0.613',
    title: "What's new in 0.613",
    highlights: [
      'Offline device sync shows the last issue and has a Try again button.',
      'Settings → Diagnostics can share a redacted summary and logs.',
      'First steps on Home includes Try a skill.',
      'Chats have More on long press and right-click, with Move to project.',
      'Appearance preview follows text size, spacing, shapes, colours and effects.',
      'Protected chats keep their own PIN when moved out of a project.',
    ],
  },
];

export interface WhatsNewStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface WhatsNewCheck {
  show: boolean;
  release: WhatsNewRelease | null;
  currentLabel: string;
}

/** Finds the notes for an app version label such as "0.613" or "0.613.0 (build 700)". */
export function releaseForLabel(label: string): WhatsNewRelease | null {
  const match = /^(\d+\.\d+(?:\.\d+)?)/.exec(label.trim());
  const version = match?.[1] ?? '';
  if (!version) return null;
  return WHATS_NEW_RELEASES.find((release) => version === release.version || version.startsWith(`${release.version}.`)) ?? null;
}

/**
 * A first install stores the current label and shows nothing. An update shows the notes once.
 * A changed version with no notes is recorded and shows nothing.
 */
export async function checkWhatsNew(label: string, storage: WhatsNewStorage = AsyncStorage): Promise<WhatsNewCheck> {
  const currentLabel = label.trim();
  const empty: WhatsNewCheck = { show: false, release: null, currentLabel };
  if (!currentLabel) return empty;
  let seen: string | null;
  try { seen = await storage.getItem(WHATS_NEW_SEEN_KEY); } catch { return empty; }
  if (!seen) {
    try { await storage.setItem(WHATS_NEW_SEEN_KEY, currentLabel); } catch { /* show nothing this time */ }
    return empty;
  }
  if (seen === currentLabel) return empty;
  const release = releaseForLabel(currentLabel);
  if (!release) {
    try { await storage.setItem(WHATS_NEW_SEEN_KEY, currentLabel); } catch { /* try again on the next launch */ }
    return empty;
  }
  return { show: true, release, currentLabel };
}

/** Marks these notes as seen when the person closes the card. */
export async function dismissWhatsNew(label: string, storage: WhatsNewStorage = AsyncStorage): Promise<void> {
  const currentLabel = label.trim();
  if (currentLabel) await storage.setItem(WHATS_NEW_SEEN_KEY, currentLabel);
}
