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

const uv = {
  name: 'UV today', width: 400, height: 200, background: BG, tap: 'toggle:open',
  globals: [{ name: 'open', kind: 'switch', value: '0' }],
  layers: [
    { kind: 'icon', name: 'Sun', x: 24, y: 60, w: 80, h: 80, icon: 'sun', set: 'feather', color: '#FACC15', visible: CLOSED, f: { color: uvColor('wd(uv, now)') } },
    { kind: 'text', name: 'UV now', x: 120, y: 44, w: 260, h: 80, text: 'UV $wd(uv, now)$', size: 56, bold: true, color: '#FFFFFF', visible: CLOSED, f: { color: uvColor('wd(uv, now)') } },
    { kind: 'text', name: 'Max line', x: 120, y: 126, w: 260, h: 30, text: 'Max $wd(uv, max)$ at $wd(uv, maxtime, h:mm a)$', size: 18, color: '#CBD5E1', visible: CLOSED },
    { kind: 'text', name: 'Hint', x: 120, y: 160, w: 260, h: 22, text: 'Tap for the day', size: 13, color: '#64748B', visible: CLOSED },
    { kind: 'text', name: 'Chart title', x: 20, y: 12, w: 220, h: 28, text: 'UV today', size: 18, bold: true, color: '#FFFFFF', visible: OPEN },
    { kind: 'text', name: 'Max big', x: 230, y: 6, w: 150, h: 40, text: 'Max $wd(uv, max)$', size: 26, bold: true, color: '#FFFFFF', align: 'right', visible: OPEN, f: { color: uvColor('wd(uv, max)') } },
    { kind: 'text', name: 'Max time', x: 230, y: 42, w: 150, h: 22, text: 'at $wd(uv, maxtime, h:mm a)$', size: 14, color: '#CBD5E1', align: 'right', visible: OPEN },
    { kind: 'chart', name: 'UV by hour', x: 20, y: 70, w: 360, h: 96, style: 'bars', values: '$wd(uv, list)$', min: '0', max: 'auto', color: '#22C55E',
      stops: UV_STOPS, track: '#1E293B', gap: 0.2, hl: '$wd(uv, hour)$', hlColor: '#FFFFFF', visible: OPEN },
    { kind: 'text', name: 'Start of day', x: 20, y: 170, w: 100, h: 20, text: '12 AM', size: 11, color: '#64748B', visible: OPEN },
    { kind: 'text', name: 'Noon', x: 150, y: 170, w: 100, h: 20, text: 'Noon', size: 11, color: '#64748B', align: 'center', visible: OPEN },
    { kind: 'text', name: 'End of day', x: 280, y: 170, w: 100, h: 20, text: '11 PM', size: 11, color: '#64748B', align: 'right', visible: OPEN },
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
  { id: 'preset-uv', name: 'UV today', about: 'The UV level now; tap for today as a chart with the highest level and its time. Needs Weather where you are.', design: uv },
  { id: 'preset-mix-1', name: 'Playlist one', about: 'Tap to shuffle your first YouTube Music playlist.', design: playlist('Playlist one', 'PLJuUPaDFJKsvetvZRLxopu_fVI7DiJHxG', '#7C3AED') },
  { id: 'preset-news', name: 'Latest news', about: 'Tap to play the newest news briefing.', design: news },
  { id: 'preset-mix-2', name: 'Playlist two', about: 'Tap to shuffle your second YouTube Music playlist.', design: playlist('Playlist two', 'PL9jg-lJdphCCEUhSPpns7HF4118lf3K3A', '#DB2777') },
];

/** A starter as a design of its own, with a new id so each copy can sit on a different widget. */
export function presetDesign(preset: CanvasPreset, now = Date.now()): CanvasDesign {
  return normalizeCanvas({ ...(preset.design as object), id: `${preset.id}-${now.toString(36)}` }).design;
}
