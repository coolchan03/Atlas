/**
 * What each Android sensor type is called, what its numbers mean and how to show them. Pure, so it is tested without a
 * device. A sensor type this list does not know is still shown, under the name the phone gives it.
 */
import { fmtTemp, type Units } from '../atlasTools/units';

export interface SensorInfo { label: string; hint: string; show: (v: number[], units: Units) => string }

const fixed = (n: number | undefined, digits = 1): string => (Number.isFinite(n) ? (n as number).toFixed(digits) : '-');
const triple = (v: number[], unit: string, digits = 2): string => `x ${fixed(v[0], digits)}  y ${fixed(v[1], digits)}  z ${fixed(v[2], digits)} ${unit}`;

export const SENSOR_INFO: Record<number, SensorInfo> = {
  1: { label: 'Accelerometer', hint: 'Movement and tilt, including gravity', show: (v) => triple(v, 'm/s²') },
  2: { label: 'Magnetometer', hint: 'Magnetic field, what the compass and metal detector read', show: (v) => `${fixed(Math.hypot(v[0], v[1], v[2]))} µT` },
  4: { label: 'Gyroscope', hint: 'How fast the phone is turning', show: (v) => triple(v, 'rad/s') },
  5: { label: 'Light', hint: 'Brightness around the phone', show: (v) => `${fixed(v[0], 0)} lux` },
  6: { label: 'Air pressure', hint: 'Barometer: weather and height', show: (v) => `${fixed(v[0])} hPa` },
  8: { label: 'Proximity', hint: 'Whether something is close to the screen', show: (v) => (v[0] === 0 ? 'Near' : 'Far') },
  9: { label: 'Gravity', hint: 'The pull of gravity alone', show: (v) => triple(v, 'm/s²') },
  10: { label: 'Linear acceleration', hint: 'Movement with gravity taken out', show: (v) => triple(v, 'm/s²') },
  11: { label: 'Rotation vector', hint: 'Which way the phone faces', show: (v) => triple(v, '', 3) },
  12: { label: 'Humidity', hint: 'Moisture in the air', show: (v) => `${fixed(v[0], 0)} %` },
  13: { label: 'Air temperature', hint: 'Temperature around the phone', show: (v, units) => fmtTemp(v[0], units.temp) },
  15: { label: 'Game rotation', hint: 'Turning, without the compass', show: (v) => triple(v, '', 3) },
  17: { label: 'Significant motion', hint: 'Fires when you start to walk, drive or similar', show: () => 'Waiting for movement' },
  18: { label: 'Step detector', hint: 'One tick per step', show: () => 'Counts each step' },
  19: { label: 'Step counter', hint: 'Steps since the phone started (needs Physical activity permission)', show: (v) => `${fixed(v[0], 0)} steps` },
  20: { label: 'Geomagnetic rotation', hint: 'Which way the phone faces, from the magnetometer', show: (v) => triple(v, '', 3) },
  30: { label: 'Motion detect', hint: 'Whether the phone is moving', show: (v) => (v[0] ? 'Moving' : 'Still') },
  29: { label: 'Stationary detect', hint: 'Whether the phone has been still for a while', show: (v) => (v[0] ? 'Still' : 'Moving') },
};

/** Sensors that need a permission Atlas does not ask for here: they are listed but not read. */
export const NEEDS_PERMISSION = new Set([21, 31, 34, 35]);

export interface ListedSensor { type: number; name: string; vendor?: string; stringType?: string; maxRange?: number; resolution?: number }

/** One entry per sensor type, in a steady order: the ones this list knows first, then the rest by name. */
export function uniqueSensors(list: ListedSensor[]): ListedSensor[] {
  const seen = new Set<number>();
  const unique = list.filter((s) => (seen.has(s.type) ? false : (seen.add(s.type), true)));
  return unique.sort((a, b) => Number(!(a.type in SENSOR_INFO)) - Number(!(b.type in SENSOR_INFO)) || a.type - b.type);
}

export const labelOf = (s: ListedSensor): string => SENSOR_INFO[s.type]?.label ?? (s.stringType?.split('.').pop()?.replace(/_/g, ' ') || s.name);

export type SensorGroup = 'motion' | 'environment' | 'orientation' | 'activity' | 'other';
export interface SensorMeta { group: SensorGroup; icon: string; /** Full scale of one axis, for sensors that report x, y and z. */ scale?: number }

/** Where each sensor sits on the screen, its icon, and (for x/y/z sensors) how big a full bar is. */
const SENSOR_META: Record<number, SensorMeta> = {
  1: { group: 'motion', icon: 'move', scale: 20 }, 4: { group: 'motion', icon: 'rotate-cw', scale: 8 }, 9: { group: 'motion', icon: 'arrow-down', scale: 10 },
  10: { group: 'motion', icon: 'wind', scale: 10 }, 2: { group: 'orientation', icon: 'compass' }, 11: { group: 'orientation', icon: 'navigation', scale: 1 },
  15: { group: 'orientation', icon: 'rotate-ccw', scale: 1 }, 20: { group: 'orientation', icon: 'compass', scale: 1 },
  5: { group: 'environment', icon: 'sun' }, 6: { group: 'environment', icon: 'cloud' }, 12: { group: 'environment', icon: 'droplet' },
  13: { group: 'environment', icon: 'thermometer' }, 8: { group: 'environment', icon: 'smartphone' },
  17: { group: 'activity', icon: 'activity' }, 18: { group: 'activity', icon: 'activity' }, 19: { group: 'activity', icon: 'award' },
  29: { group: 'activity', icon: 'pause-circle' }, 30: { group: 'activity', icon: 'play-circle' },
};
const OTHER: SensorMeta = { group: 'other', icon: 'cpu' };
export const metaOf = (type: number): SensorMeta => SENSOR_META[type] ?? OTHER;

const SENSOR_GROUPS: Array<{ id: SensorGroup; label: string }> = [
  { id: 'environment', label: 'Around you' }, { id: 'motion', label: 'Motion' }, { id: 'orientation', label: 'Direction' },
  { id: 'activity', label: 'Activity' }, { id: 'other', label: 'Other sensors' },
];

/** The sensors split into the screen's groups, in a steady order, with empty groups left out. */
export function groupSensors<T extends { type: number }>(list: T[]): Array<{ id: SensorGroup; label: string; sensors: T[] }> {
  return SENSOR_GROUPS.map((g) => ({ ...g, sensors: list.filter((s) => metaOf(s.type).group === g.id) })).filter((g) => g.sensors.length > 0);
}

/** x, y and z of a reading with how far along its bar each one is, from -1 (full negative) to 1 (full positive). Null for other sensors. */
export function axisBars(type: number, v: number[] | undefined): Array<{ axis: string; value: number; fraction: number }> | null {
  const scale = SENSOR_META[type]?.scale;
  if (!scale || !v || v.length < 3) return null;
  return ['x', 'y', 'z'].map((axis, i) => ({ axis, value: v[i], fraction: Math.max(-1, Math.min(1, (Number.isFinite(v[i]) ? v[i] : 0) / scale)) }));
}

/** Sensors that report x, y and z: their graph draws one line per axis. */
const TRIPLES = new Set([1, 4, 9, 10, 11, 15, 20]);
/** Sensors whose one number is how strong the x, y and z reading is overall, and its unit. */
const STRENGTH: Record<number, string> = { 1: 'm/s²', 4: 'rad/s', 9: 'm/s²', 10: 'm/s²' };

/**
 * The one short number shown for a sensor, rounded so it does not flicker: how strong a motion reading is, the light level, the
 * pressure and so on. Empty for the direction sensors, whose graph says more than their numbers.
 */
export function readout(type: number, v: number[], units: Units): string {
  const unit = STRENGTH[type];
  if (unit) return `${fixed(Math.hypot(v[0], v[1], v[2]))} ${unit}`;
  if (type === 2) return `${fixed(Math.hypot(v[0], v[1], v[2]), 0)} µT`;
  if (TRIPLES.has(type)) return '';
  const info = SENSOR_INFO[type];
  return info ? info.show(v, units) : fixed(v[0]);
}

/** What a sensor's live graph draws from one reading: one value per line, or null when a graph does not suit it (on or off sensors, steps). */
export function graphPoint(type: number, v: number[] | undefined): number[] | null {
  if (!v?.length || !v.every(Number.isFinite)) return null;
  if (TRIPLES.has(type)) return v.length >= 3 ? v.slice(0, 3) : null;
  if (type === 2) return [Math.hypot(v[0], v[1], v[2])];
  if ([8, 17, 18, 19, 29, 30].includes(type)) return null;
  return [v[0]];
}
