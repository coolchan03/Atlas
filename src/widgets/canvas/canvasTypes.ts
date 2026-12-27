/**
 * The canvas widget design: layers placed freely on a canvas, drawn by the phone as one picture. A design is plain JSON, so the
 * model can write one and the person can edit it, and every value goes through normalizeCanvas (canvasNormalize.ts) before it is
 * saved or drawn. Texts, values, colors and any property named in `f` are formulas (see formula.ts).
 */
export const CANVAS_VERSION = 2;
/** Layers at the top level, and in the whole design counting groups and the copies a series makes. */
export const MAX_LAYERS = 40;
export const MAX_NODES = 300;
export const MAX_DEPTH = 4;
export const MAX_GLOBALS = 12;

export type ShapeKind = 'rect' | 'oval' | 'line' | 'triangle' | 'polygon' | 'star' | 'arc' | 'crescent' | 'path';
export type FontFamily = 'sans' | 'serif' | 'mono' | 'condensed' | 'rounded';
export type TextAlign = 'left' | 'center' | 'right';
export type IconSet = 'feather' | 'material';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'add' | 'difference';
export type ChartStyle = 'bars' | 'line' | 'area';
export type GroupLayout = 'free' | 'row' | 'column';
export type ClipShape = 'none' | 'rect' | 'oval';

export interface Gradient { colors: string[]; angle: number; radial?: boolean }
/** A solid color, or a gradient that wins over the color when both are given. */
export interface Fill { color: string; gradient?: Gradient }
export interface Shadow { color: string; blur: number; dx: number; dy: number }
export interface Stroke { color: string; width: number }
/** A color a chart uses from a value up: [{ at: 0, color: grey }, { at: 3, color: yellow }]. */
export interface ColorStop { at: number; color: string }

/** What every layer has: where it sits (in canvas units), its turn and size, how see-through it is, and what a tap on it does. */
export interface Box {
  name: string;
  x: number; y: number; w: number; h: number;
  rotation: number;
  /** 1 is as drawn; 0.5 half size, around the layer's middle. */
  scale: number;
  opacity: number;
  /** Softens the layer's edges, 0 to 25. */
  blur: number;
  blend: BlendMode;
  hidden: boolean;
  /** A formula; the layer is left out while it works out to 0, no, false or empty. */
  visible?: string;
  tap?: string;
  /** Formulas that set properties: { "x": "$gv(pos) * 40$", "color": "$if(bi(level) < 20, #EF4444, #34D399)$" }. */
  f?: Record<string, string>;
}

export type ShapeLayer = Box & {
  kind: 'shape'; shape: ShapeKind; fill: Fill; radius: number; stroke?: Stroke; shadow?: Shadow;
  /** Corners of a polygon or points of a star, 3 to 12. */
  sides: number;
  /** How deep a star's points go, 0.1 (spiky) to 0.9 (round). */
  inner: number;
  /** An arc's start and length in degrees, from 3 o'clock going clockwise; its thickness is the stroke width. */
  start: number; sweep: number;
  /** How much of the circle a crescent leaves, 0.05 (thin) to 0.95 (nearly full). */
  cut: number;
  /** An SVG path (the "d" of a <path>), drawn in a box vw by vh and stretched to the layer. */
  d: string; vw: number; vh: number;
};
export type TextLayer = Box & {
  kind: 'text'; text: string; font: FontFamily; fontFile?: string; size: number; bold: boolean; italic: boolean; color: string;
  align: TextAlign; maxLines: number; shadow?: Shadow; outline?: Stroke;
  /** Bends the line along a circle: degrees of the circle it covers, negative to bend down. 0 is straight. */
  curve: number;
  /** Slants the letters, -1 to 1. */
  skew: number;
  /** Extra room between letters, in ems. */
  spacing: number;
};
export type IconLayer = Box & { kind: 'icon'; icon: string; set: IconSet; color: string; shadow?: Shadow };
export type ImageLayer = Box & {
  kind: 'image';
  /** An absolute path on the phone, or mi:cover for the cover of what is playing. */
  path: string;
  radius: number; fit: 'cover' | 'contain';
  /** Colors the picture, keeping its shading. */
  tint?: string;
  /** 0 is grey, 1 as it is, 2 extra color. */
  sat: number;
};
export type ProgressLayer = Box & {
  kind: 'progress'; style: 'ring' | 'bar'; value: string; max: number; color: string; track: string; thickness: number; start: number;
  /** How much of a full turn a ring covers, in degrees: 270 leaves a gap at the bottom. */
  sweep: number;
  /** Colors from a value up, in place of color. */
  stops?: ColorStop[];
};
export type ChartLayer = Box & {
  kind: 'chart'; style: ChartStyle;
  /** A formula that gives numbers separated by commas, like $wd(uv, list)$. */
  values: string;
  /** "auto", or a number. */
  min: string; max: string;
  color: string; stops?: ColorStop[]; track: string; thickness: number; gap: number;
  /** A formula giving which value to mark, from 0 (like $wd(uv, hour)$ for now), drawn in hlColor. */
  hl?: string; hlColor: string;
};
export type GroupLayer = Box & {
  kind: 'group'; children: Layer[]; layout: GroupLayout; gap: number; clip: ClipShape; radius: number; fill?: Fill;
};
/** One layer repeated: copy n sits n * dx right and n * dy down (wrapping after `cols`), and reads its number with sx(index). */
export type SeriesLayer = Box & { kind: 'series'; item: Layer; count: string; cols: number; dx: number; dy: number };

export type Layer = ShapeLayer | TextLayer | IconLayer | ImageLayer | ProgressLayer | ChartLayer | GroupLayer | SeriesLayer;
export type LayerKind = Layer['kind'];

/** A value the design keeps and taps can change, like a switch for a second page or the city a weather layer shows. */
export interface Global { name: string; kind: 'switch' | 'list' | 'text' | 'number'; value: string; options?: string[] }

export interface CanvasDesign {
  version: typeof CANVAS_VERSION;
  /** Ties the design to the home-screen widgets placed with it. */
  id: string;
  name: string;
  width: number;
  height: number;
  background: Fill & { radius: number; opacity: number };
  tap?: string;
  globals: Global[];
  layers: Layer[];
}

const BOX = { rotation: 0, scale: 1, opacity: 1, blur: 0, blend: 'normal' as const, hidden: false };
const TEXT = { font: 'sans' as const, italic: false, maxLines: 1, curve: 0, skew: 0, spacing: 0 };

export const DEFAULT_CANVAS: CanvasDesign = {
  version: CANVAS_VERSION,
  id: 'default',
  name: 'Clock and battery',
  width: 400,
  height: 200,
  background: { color: '#101418', gradient: { colors: ['#101418', '#1F2A36'], angle: 135 }, radius: 24, opacity: 1 },
  globals: [],
  layers: [
    { ...BOX, ...TEXT, kind: 'text', name: 'Time', x: 24, y: 28, w: 240, h: 80, text: '$df(HH:mm)$', size: 64, bold: true, color: '#FFFFFF', align: 'left' },
    { ...BOX, ...TEXT, kind: 'text', name: 'Date', x: 24, y: 112, w: 240, h: 30, opacity: 0.8, text: '$df(EEEE d MMMM)$', size: 20, bold: false, color: '#CBD5E1', align: 'left' },
    { ...BOX, kind: 'progress', name: 'Battery ring', x: 280, y: 40, w: 100, h: 100, style: 'ring', value: '$bi(level)$', max: 100, color: '#34D399', track: '#334155', thickness: 10, start: -90, sweep: 360 },
    { ...BOX, kind: 'icon', name: 'Battery icon', x: 314, y: 74, w: 32, h: 32, icon: 'battery-charging', set: 'feather', color: '#FFFFFF' },
    { ...BOX, ...TEXT, kind: 'text', name: 'Next up', x: 24, y: 150, w: 360, h: 30, opacity: 0.9, text: '$src(nextUp, 1)$', size: 16, bold: false, color: '#A7F3D0', align: 'left', tap: 'atlas://app/schedule' },
  ],
};


/** Shared canvas data and permission types live in the leaf type module to keep data sources acyclic. */
export type CanvasPermission = import('../design').Permission | 'chats' | 'web';
export interface CalendarItem { title: string; start: number; end: number; allDay: boolean; location: string; calendar: string; color: string }
export type Blocked = { blocked: string };
export interface WeatherHour { at: number; temp: number; flik: number; uv: number; rain: number; code: number; wspeed: number; hum: number }
export interface WeatherDay { at: number; max: number; min: number; code: number; uv: number; rain: number; wspeed: number; sunrise: number; sunset: number }
export interface WeatherNow { temp: number; flik: number; hum: number; code: number; wspeed: number; wdir: number; press: number; clouds: number; precip: number; uv: number }
export interface WeatherSnapshot { now: WeatherNow; hours: WeatherHour[]; days: WeatherDay[] }
export type WebBodies = Record<string, { body: string } | { error: string }>;
export interface CanvasData {
  weather?: WeatherSnapshot | Blocked;
  place?: { lat: number; lon: number } | Blocked;
  calendar?: CalendarItem[] | Blocked;
  web?: WebBodies;
}
export interface PhoneNow {
  sys?: { dark?: number; ringer?: string; bright?: number; alarm?: number; wpcolor?: string };
  mem?: { free: number; total: number };
  net?: { wifi?: number; type?: string; ssid?: string; wsig?: number; csig?: number; air?: number; bt?: number };
  media?: { title?: string; artist?: string; album?: string; app?: string; state?: string; pos?: number; len?: number; color?: string };
  notif?: { count: number; items: Array<{ app: string; pkg: string; title: string; text: string }> };
}
export interface FormulaContext {
  now: Date;
  battery: { level: number; charging: boolean; temp?: number; volt?: number; source?: string };
  storage: { freeGb: number; totalGb: number };
  sources: Record<string, string[] | { blocked: string }>;
  phone?: PhoneNow;
  globals?: Record<string, string>;
  series?: { index: number; count: number };
  data?: CanvasData;
}
