/**
 * Starter widgets the person can add to their designs and change freely. Each is an ordinary design, cleaned by normalizeCanvas
 * like any other, so it shows everything the maker can do with nothing hidden.
 */
import { normalizeCanvas, type CanvasDesign } from './canvasDesign';

export interface CanvasPreset { id: string; name: string; about: string; design: unknown }

/** UV colors by level: 0 grey, then green, yellow from 3, red from 6 (high), purple from 11. */
export const UV_STOPS = [
  { at: 0, color: '#64748B' }, { at: 0.5, color: '#22C55E' }, { at: 3, color: '#FACC15' }, { at: 6, color: '#EF4444' }, { at: 11, color: '#A855F7' },
];
const uvColor = (expr: string): string =>
  `$if(${expr} >= 11, #A855F7, if(${expr} >= 6, #EF4444, if(${expr} >= 3, #FACC15, if(${expr} > 0, #22C55E, #64748B))))$`;

const BG = { color: '#0F172A', gradient: { colors: ['#0F172A', '#1E293B'], angle: 135 }, radius: 24, opacity: 1 };
const OPEN = '$gv(open) = 1$';
const CLOSED = '$gv(open) = 0$';

/** Today's UV for the hour that copy n of the series stands for: 7 AM for the first copy, 7 PM for the last. */
const HOUR_UV = 'tc(split, wd(uv, list), ",", sx(index) + 7)';
/** Pill height: 6 points per UV level, at least a thin dash, at most the top of the pill area. */
const PILL_H = `max(4, min(64, round(${HOUR_UV} * 6)))`;
/** Where the pills stand, as y from the top. */
const BASE = 168;
const formula = (body: string): string => ['$', body, '$'].join('');

/** Laid out like Alex's own UV widget: a sun to tap, then UV now and today's max over one pill per hour from 7 AM to 7 PM. */
const uv = {
  name: 'UV today', width: 400, height: 200, background: { color: '#00000000', radius: 0, opacity: 0 }, tap: 'toggle:open',
  globals: [{ name: 'open', kind: 'switch', value: '0' }],
  layers: [
    { kind: 'shape', name: 'Outline', x: 6, y: 6, w: 388, h: 188, shape: 'rect', radius: 18, fill: { color: '#00000000' }, stroke: { color: '#9CA3AF', width: 1.5 } },
    { kind: 'icon', name: 'Sun', x: 150, y: 50, w: 100, h: 100, icon: 'sun', set: 'feather', color: '#FACC15', visible: CLOSED, f: { color: uvColor('wi(uv)') } },
    { kind: 'text', name: 'UV now and max', x: 20, y: 22, w: 360, h: 32, text: 'UV Now: $wi(uv)$   Max Today: $wf(0, uv)$', size: 22, color: '#FFFFFF', align: 'center', visible: OPEN },
    { kind: 'text', name: 'Time of max', x: 20, y: 56, w: 360, h: 22, text: 'Highest at $wd(uv, maxtime, h:mm a)$', size: 13, color: '#CBD5E1', align: 'center', visible: OPEN },
    { kind: 'series', name: 'Hours', x: 0, y: 0, w: 400, h: 200, count: 13, cols: 13, dx: 27, dy: 0, visible: OPEN,
      item: { kind: 'shape', name: 'Hour', x: 31, y: BASE - 4, w: 14, h: 4, shape: 'rect', radius: 7, fill: { color: '#64748B' },
        f: { h: formula(PILL_H), y: formula(`${BASE} - ${PILL_H}`), fill: uvColor(HOUR_UV) } } },
    { kind: 'text', name: '7am', x: 13, y: 172, w: 50, h: 18, text: '7am', size: 11, color: '#FFFFFF', align: 'center', visible: OPEN },
    { kind: 'text', name: '1pm', x: 175, y: 172, w: 50, h: 18, text: '1pm', size: 11, color: '#FFFFFF', align: 'center', visible: OPEN },
    { kind: 'text', name: '7pm', x: 337, y: 172, w: 50, h: 18, text: '7pm', size: 11, color: '#FFFFFF', align: 'center', visible: OPEN },
  ],
};

const playlist = (name: string, list: string, accent: string): Record<string, unknown> => ({
  name, width: 400, height: 140, background: { ...BG, gradient: { colors: ['#111827', accent], angle: 120 } },
  tap: `shuffle:https://music.youtube.com/playlist?list=${list}`,
  layers: [
    { kind: 'shape', name: 'Button', x: 24, y: 30, w: 80, h: 80, shape: 'oval', fill: { color: '#FFFFFF' }, opacity: 0.15 },
    { kind: 'icon', name: 'Shuffle', x: 44, y: 50, w: 40, h: 40, icon: 'shuffle', set: 'feather', color: '#FFFFFF' },
    { kind: 'text', name: 'Title', x: 124, y: 36, w: 260, h: 36, text: name, size: 24, bold: true, color: '#FFFFFF' },
    { kind: 'text', name: 'Now playing', x: 124, y: 76, w: 260, h: 26, text: '$if(mi(state) = playing, mi(title), "Tap to shuffle")$', size: 15, color: '#E2E8F0' },
  ],
});

const news = {
  name: 'Latest news', width: 400, height: 140, background: BG, tap: 'atlas://app/news',
  layers: [
    { kind: 'shape', name: 'Button', x: 24, y: 30, w: 80, h: 80, shape: 'oval', fill: { color: '#38BDF8' }, opacity: 0.2 },
    { kind: 'icon', name: 'Play', x: 46, y: 50, w: 40, h: 40, icon: 'play', set: 'feather', color: '#38BDF8' },
    { kind: 'text', name: 'Title', x: 124, y: 36, w: 260, h: 36, text: 'Latest news', size: 24, bold: true, color: '#FFFFFF' },
    { kind: 'text', name: 'When', x: 124, y: 76, w: 260, h: 26, text: 'Tap to listen, $df(EEE h:mm a)$', size: 15, color: '#CBD5E1' },
  ],
};

export const CANVAS_PRESETS: CanvasPreset[] = [
  { id: 'preset-uv', name: 'UV today', about: 'A sun colored by the UV level. Tap for UV now, the day\'s max and when it peaks, with a pill for each hour from 7 AM to 7 PM. Needs Weather where you are.', design: uv },
  { id: 'preset-mix-1', name: 'Playlist one', about: 'Tap to shuffle your first YouTube Music playlist.', design: playlist('Playlist one', 'PLJuUPaDFJKsvetvZRLxopu_fVI7DiJHxG', '#7C3AED') },
  { id: 'preset-news', name: 'Latest news', about: 'Tap to play the newest news briefing.', design: news },
  { id: 'preset-mix-2', name: 'Playlist two', about: 'Tap to shuffle your second YouTube Music playlist.', design: playlist('Playlist two', 'PL9jg-lJdphCCEUhSPpns7HF4118lf3K3A', '#DB2777') },
];

/** A starter as a design of its own, with a new id so each copy can sit on a different widget. */
export function presetDesign(preset: CanvasPreset, now = Date.now()): CanvasDesign {
  return normalizeCanvas({ ...(preset.design as object), id: `${preset.id}-${now.toString(36)}` }).design;
}
