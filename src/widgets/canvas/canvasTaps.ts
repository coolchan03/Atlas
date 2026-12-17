/**
 * What a tap on a canvas widget layer can do. Every target is checked here before it is saved, and the phone checks it again
 * (AtlasCanvasWidgetProvider.kt), so a design can only ask for the kinds of tap listed in TAP_HELP.
 */

/** Actions the phone does in place (torch, music, volume) or opens (camera, settings pages and the like). */
export const SYSTEM_ACTIONS = [
  'torch', 'play_pause', 'next_track', 'previous_track', 'volume_up', 'volume_down', 'mute',
  'camera', 'alarms', 'dialer', 'calendar', 'contacts', 'maps', 'settings', 'wifi', 'bluetooth', 'display', 'sound',
  'battery', 'location', 'dnd', 'airplane', 'data', 'apps',
] as const;

/** Pages of the app a tap can open (navigation/appLinks.ts). */
export const APP_PAGES = ['chat', 'call', 'record', 'brief', 'news', 'schedule', 'feed', 'widgets', 'canvas'] as const;

/** Link schemes a tap may open in another app. file:, content: and javascript: are never allowed. */
const BLOCKED_SCHEMES = ['file', 'content', 'javascript', 'data', 'about', 'atlas'];

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** The tap as saved, or undefined when it is not one of the kinds a widget may do. */
export function tapTarget(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  if (t === 'refresh') return t;
  const page = /^atlas:\/\/app\/([a-z]+)\/?$/.exec(t);
  if (page && (APP_PAGES as readonly string[]).includes(page[1])) return `atlas://app/${page[1]}`;
  if (/^https:\/\/[^\s"'<>]+$/.test(t)) return t.slice(0, 300);
  const ask = /^ask:([\s\S]+)$/.exec(t);
  if (ask && oneLine(ask[1])) return `ask:${oneLine(ask[1]).slice(0, 300)}`;
  const run = /^run:([\s\S]+)$/.exec(t);
  if (run && oneLine(run[1])) return `run:${oneLine(run[1]).slice(0, 80)}`;
  if (/^app:[a-zA-Z][\w]*(\.[a-zA-Z_][\w]*)+$/.test(t) && t.length <= 160) return t;
  const system = /^system:([a-z_]+)$/.exec(t);
  if (system && (SYSTEM_ACTIONS as readonly string[]).includes(system[1])) return t;
  if (/^intent:android\.settings\.[A-Z_]{2,60}$/.test(t)) return t;
  if (/^tel:[0-9+*#() -]{1,30}$/.test(t)) return t;
  if (/^geo:[^\s"'<>]{1,200}$/.test(t)) return t;
  return moreTargets(t);
}

const GLOBAL = /^[a-zA-Z][\w]{0,23}$/;
/** Prefixes with their own rules above: a tap that fails those rules is not let through as some other app's link. */
const OWN_SCHEMES = ['intent', 'https', 'http', 'app', 'system', 'tel', 'geo', 'ask', 'run', 'activity', 'broadcast', 'shuffle', 'toggle', 'cycle', 'set'];

/** Taps added for the KWGT-style maker: switches, other apps' screens and links, broadcasts, shuffling a playlist, no tap. */
function moreTargets(t: string): string | undefined {
  if (t === 'none' || t === 'update') return t;
  const toggle = /^(toggle|cycle):(.+)$/.exec(t);
  if (toggle && GLOBAL.test(toggle[2])) return t;
  const set = /^set:([^=]+)=([\s\S]{0,200})$/.exec(t);
  if (set && GLOBAL.test(set[1])) return `set:${set[1]}=${oneLine(set[2])}`;
  if (/^activity:[a-zA-Z][\w.]*\/[\w.$]+$/.test(t) && t.length <= 200) return t;
  if (/^broadcast:[a-zA-Z][\w.]{2,150}$/.test(t)) return t;
  const shuffle = /^shuffle:(https:\/\/[^\s"'<>]+)$/.exec(t);
  if (shuffle) return `shuffle:${shuffle[1].slice(0, 400)}`;
  if (/^http:\/\/[^\s"'<>]+$/.test(t)) return t.slice(0, 300);
  if (/^intent:\/\/[^\s"'<>]*#Intent;[^\s"'<>]*end$/.test(t) && t.length <= 600) return t;
  const scheme = /^([a-z][a-z0-9+.-]{1,30}):[^\s"'<>]{1,500}$/.exec(t);
  if (scheme && !BLOCKED_SCHEMES.includes(scheme[1]) && !OWN_SCHEMES.includes(scheme[1])) return t;
  return undefined;
}

export const TAP_HELP = [
  'refresh: redraw the widget now',
  `atlas://app/<page>: open a page of Atlas (${APP_PAGES.join(', ')})`,
  'https://...: open a website',
  'ask:<question>: open a new Atlantis chat with the question typed in, ready to send',
  'run:<task name>: run one of the saved scheduled tasks now (an AI action) and open the Schedule page',
  'app:<package name>: open another app (get the names with canvas_widget_show action apps)',
  `system:<action>: ${SYSTEM_ACTIONS.join(', ')} (torch, music and volume act in place; the rest open the phone's screen for it)`,
  'intent:android.settings.<NAME>: open any Android settings page, for example intent:android.settings.NFC_SETTINGS',
  'tel:<number>: open the dialer with the number typed in (it does not call)',
  'geo:<place>: open the maps app, for example geo:0,0?q=coffee',
  'toggle:<global>: flip a switch global (for a second page, a menu or a theme); cycle:<global> steps a list global; set:<global>=<value> sets one',
  'shuffle:<https link>: play a YouTube Music or YouTube playlist on shuffle (needs notification access for the shuffle; without it the playlist opens)',
  'activity:<package>/<class>: open one screen of another app; intent://...#Intent;...;end: any Android intent link',
  '<scheme>:<rest>: a deep link into another app, like spotify:playlist:ID, vnd.youtube:ID, market://details?id=PKG or mailto:',
  'broadcast:<action>: send a broadcast other apps can catch, like a Tasker or MacroDroid trigger',
  'update: read the weather, calendar and web pages again and redraw; none: the tap does nothing (blocks taps to layers below)',
];
