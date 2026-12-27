/**
 * Compliant Android user handoff (audit AG-004). Atlantis cannot tap or control another installed app on Android
 * and does not request AccessibilityService. When a request needs another app, Agent Mode explains the limit and
 * offers Android's share sheet as a handoff. Opening the sheet never sends anything: the person picks the app and
 * presses Send. This module is pure until `openAndroidShareHandoff` is called by an explicit user action.
 */

export type AgentHandoffKind = 'android-share-sheet';

export interface AgentHandoff {
  kind: AgentHandoffKind;
  label: string;
  /** Named app the person asked for, when one was named. The share sheet is still chosen by the person. */
  targetApp: string | null;
  title: string;
  text: string;
  /** False until there is message text to hand to the share sheet. */
  ready: boolean;
  requiresUserConfirmation: true;
  opensAutomatically: false;
  note: string;
}

export interface HandoffOpenResult {
  status: 'opened' | 'dismissed' | 'needs-content' | 'unavailable';
  message: string;
}

const KNOWN_APPS = [
  'Google Messages', 'Samsung Messages', 'WhatsApp', 'Signal', 'Telegram', 'Slack', 'Messenger', 'Instagram',
  'Facebook', 'TikTok', 'Discord', 'Snapchat', 'Gmail', 'Outlook', 'Yahoo Mail', 'Messages', 'Chrome', 'YouTube',
  'Spotify', 'Google Maps', 'Files', 'Drive', 'Dropbox', 'Notion', 'Teams', 'Zoom',
];
const APP_NAMES = KNOWN_APPS.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const APP_INSTALLED = /\b(?:open|launch|control|use|tap|click|switch\s+to|send|post|share|message|text|chat|reply|forward|upload)\b[^.]{0,60}\b(?:another|other|installed)\s+app\b/i;
const APP_NAMED = new RegExp(
  `\\b(?:open|launch|control|use|tap|click|switch\\s+to|send|post|share|message|text|chat|reply|forward|upload)\\b[^.]{0,60}\\b(?:on|in|via|through|using|to|into)?\\s*(?:my\\s+|the\\s+)?(?:${APP_NAMES})\\b`,
  'i',
);
const NAMED_APP = new RegExp(`\\b(${APP_NAMES})\\b`, 'i');

/** True when the request asks Atlantis to act inside another Android app or through it. Pure. */
export function requestsAndroidAppControl(text: string): boolean {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return false;
  return APP_INSTALLED.test(clean) || APP_NAMED.test(clean);
}

function namedApp(text: string): string | null {
  const found = text.match(NAMED_APP);
  if (!found) return null;
  const hit = found[1].toLowerCase();
  return KNOWN_APPS.find((name) => name.toLowerCase() === hit) ?? found[1];
}

function quotedContent(text: string): string {
  const match = text.match(/["“]([^"”]{1,4000})["”]/);
  return match ? match[1].trim() : '';
}

function handoffNote(targetApp: string | null): string {
  const where = targetApp ? ` Choose ${targetApp} there` : ' Choose the app there';
  return `Android cannot send into another app for you. This opens the Android share sheet.${where} and press Send. Nothing is sent until you confirm.`;
}

/** Build a share-sheet handoff with whatever content is already prepared. Pure. */
export function prepareShareHandoff(input: { targetApp?: string | null; text?: string; title?: string } = {}): AgentHandoff {
  const targetApp = input.targetApp ? String(input.targetApp).trim() || null : null;
  const text = String(input.text ?? '').trim();
  return {
    kind: 'android-share-sheet',
    label: targetApp ? `Share in ${targetApp}` : 'Open share sheet',
    targetApp,
    title: String(input.title ?? '').trim() || (targetApp ? `Share to ${targetApp}` : 'Share from Atlantis'),
    text,
    ready: text.length > 0,
    requiresUserConfirmation: true,
    opensAutomatically: false,
    note: handoffNote(targetApp),
  };
}

/** Add prepared content to an existing handoff just before the person presses the share button. Pure. */
export function withHandoffContent(handoff: AgentHandoff, text: string): AgentHandoff {
  const clean = String(text ?? '').trim();
  return { ...handoff, text: clean, ready: clean.length > 0 };
}

/** The handoff offered by Agent Mode on Android for a request that needs another app. Pure. */
export function androidHandoffFor(text: string, platform?: string): AgentHandoff | null {
  if ((platform ?? '').toLowerCase() !== 'android') return null;
  const clean = String(text ?? '').trim();
  if (!requestsAndroidAppControl(clean)) return null;
  return prepareShareHandoff({ targetApp: namedApp(clean), text: quotedContent(clean) });
}

/**
 * Opens the Android share sheet after an explicit user action. It reports "opened", not "sent": Atlantis cannot
 * know whether the person picked an app or pressed Send there. An empty handoff never opens the sheet.
 */
export async function openAndroidShareHandoff(handoff: AgentHandoff): Promise<HandoffOpenResult> {
  if (!handoff.ready || !handoff.text.trim()) {
    return { status: 'needs-content', message: 'Prepare the message text first. Nothing was sent.' };
  }
  try {
    const { Platform, Share } = require('react-native') as typeof import('react-native');
    if (Platform.OS === 'web') {
      return { status: 'unavailable', message: 'This build has no Android share sheet. Copy the text and paste it in the app you want to use. Nothing was sent.' };
    }
    const result = await Share.share({ title: handoff.title, message: handoff.text });
    if (result.action === Share.dismissedAction) {
      return { status: 'dismissed', message: 'The share sheet was closed. Nothing was sent.' };
    }
    return {
      status: 'opened',
      message: 'The share sheet was opened. Pick an app there and press Send. Nothing is sent until you confirm.',
    };
  } catch {
    return { status: 'unavailable', message: 'The share sheet could not be opened. Nothing was sent.' };
  }
}
