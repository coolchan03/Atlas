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
    version: '0.616',
    title: "What's new in 0.616",
    highlights: [
      'Windows agent mode: a screen click or typed text no longer fails after the approval prompt. "Allow for this task" approves clicks, typing and window changes until the reply ends, for up to 15 minutes.',
      'Agent mode can save to your real Downloads folder, read the text of an open document or page, and run longer tasks.',
      'Code chats show three starter requests and list which languages run on this device.',
      'Review with team sends the last written files to a code review team, and Send fixes to Coder brings the answer back.',
      'The business team has COO and CTO seats.',
      'On a computer, the welcome screens sit in a centred panel.',
    ],
  },
  {
    version: '0.615',
    title: "What's new in 0.615",
    highlights: [
      'Deleting a project now removes its linked leads, outreach, schedule checks, client work, book work, documents and widgets. Other projects and Home widgets stay.',
      'Backups leave out device-only shell preferences, layout and widget instances, and protected-project business data stays out of plain exports until unlocked.',
      'Impossible dates like 30 February are refused in calendar events, study plans, exam imports, vacation pauses and overnight plans. Unclear company watch times are refused instead of being changed to 08:00.',
      'Sharing a picture or file with a caption on Android keeps both the text and the file.',
      'Business tools refuse locked projects until unlocked, and approvals appear when screen records are read.',
      'Moving a protected chat out of a project keeps its own PIN.',
    ],
  },
  {
    version: '0.614',
    title: "What's new in 0.614",
    highlights: [
      'Draw, fill, erase, draw shapes, use layers, add pictures and emojis in the photo editor. Save drawings to the gallery, or send the picture to the loaded vision model with a question. Ask a model to describe or improve your drawing too.',
      'Sensors has an Ask button that sends recent readings so the model can explain what is happening.',
      'Business projects can hold client projects as sub-project folders.',
      'Browser agent can click by words, fill fields by label and wait for pages.',
      'The Windows app can move and copy files, make folders and open Start menu apps after your yes.',
      'The Studio hub shows only working local tools: Artifacts, Spaces and Memory.',
      'Screens are easier to use on tablets and desktops, controls have screen-reader labels, and presentation export works on every platform.',
      'Windows Agent mode checks scope and screen state before acting, and screen looks no longer ask for approval each time.',
    ],
  },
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
