/**
 * Turns the latest sensor readings into a short text for the model, and builds the prompt around it when the person
 * asks about their sensors. Pure: no device access, so it is tested directly. Only recent readings are sent; exact
 * coordinates stay on the phone.
 */
import { fmtDistance, fmtTemp, fmtWind, type Units } from '../atlasTools/units';
import { SENSOR_INFO, graphPoint, labelOf, readout, type ListedSensor } from './sensorCatalog';

/** How many recent readings per sensor are sent by default. Matches the 500 ms tick used by useSensors. */
export const SENSOR_ASK_POINTS = 10;
const TICK_MS = 500;
const MAX_CONTEXT_CHARS = 6000;

export interface SensorAskFix {
  altitude?: number;
  speed?: number;
  accuracy?: number;
}

export interface SensorAskInput {
  sensors: readonly ListedSensor[];
  values: Readonly<Record<number, readonly number[]>>;
  history: Readonly<Record<number, readonly (readonly number[])[]>>;
  fix?: SensorAskFix | null;
  batteryTempC?: number | null;
  units: Units;
}

export interface SensorAskOptions {
  /** Most recent readings per sensor to include (1 to 30). */
  maxPoints?: number;
  /** Spacing between graph points in milliseconds. */
  tickMs?: number;
  /** Hard cap on the context text. Sensors or old points are left out to fit. */
  maxChars?: number;
}

export interface SensorAskContext {
  text: string;
  hasData: boolean;
  sensorCount: number;
  pointCount: number;
  maxPoints: number;
  seconds: number;
  hasGps: boolean;
  hasBattery: boolean;
  pressureAltitudeM: number | null;
}

export const DEFAULT_SENSOR_QUESTION = 'Look at these readings. What stands out, and what might explain it?';

export const SENSOR_ASK_SYSTEM = `You help the person understand live readings from their phone's sensors. Answer ONLY from the sensor data in the message. Never invent, estimate or round sensor values that are not given. If the data is missing or not enough to answer, say what is missing. Point out trends (rising, falling, steady) and how readings relate to each other when the numbers support it. For example, air pressure falling while GPS height changes quickly can happen in a lift, on stairs or in an aircraft: say it is a possibility and ask a short clarifying question. Keep the answer short: at most five short sentences in plain words. Do not claim the person's exact location. This is not medical or safety advice.`;

const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

function rounded(value: number, digits = 2): string {
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

function unitOf(type: number, units: Units): string {
  if (type === 1 || type === 9 || type === 10) return 'm/s²';
  if (type === 4) return 'rad/s';
  if (type === 2) return 'µT';
  if (type === 5) return 'lux';
  if (type === 6) return 'hPa';
  if (type === 12) return '%';
  if (type === 13) return units.temp === 'f' ? '°F' : '°C';
  if (type === 19) return 'steps';
  return '';
}

function isTriple(type: number): boolean {
  return type === 1 || type === 4 || type === 9 || type === 10 || type === 11 || type === 15 || type === 20;
}

function latestText(type: number, latest: readonly number[], units: Units): string {
  const shown = readout(type, [...latest], units);
  if (shown) return shown;
  if (type === 13) {
    const c = finite(latest[0]);
    if (c !== null) return fmtTemp(c, units.temp);
  }
  const parts = latest.map((v) => (finite(v) === null ? '-' : rounded(v as number, 3)));
  return parts.join(', ') || '-';
}

function historyText(type: number, point: readonly number[], units: Units): string {
  if (type === 13) {
    const c = finite(point[0]);
    if (c === null) return '-';
    return rounded(units.temp === 'f' ? (c * 9) / 5 + 32 : c, 1);
  }
  const graph = graphPoint(type, [...point]);
  if (!graph) {
    const fallback = point.map((v) => (finite(v) === null ? '-' : rounded(v as number, 2)));
    return fallback.join('/') || '-';
  }
  if (graph.length === 1) return rounded(graph[0], type === 6 ? 2 : 1);
  return graph.map((v) => rounded(v, 2)).join('/');
}

function pressureAltitude(pressureHpa: number | null): number | null {
  if (pressureHpa === null || pressureHpa <= 0) return null;
  return 44330 * (1 - (pressureHpa / 1013.25) ** (1 / 5.255));
}

interface SensorEntry {
  type: number;
  label: string;
  latest: readonly number[];
  history: readonly (readonly number[])[];
}

function buildExtras(input: SensorAskInput, units: Units): { lines: string[]; hasGps: boolean; hasBattery: boolean; pressureAltitudeM: number | null } {
  const lines: string[] = [];
  const fix = input.fix;
  const gps: string[] = [];
  if (fix) {
    const altitude = finite(fix.altitude);
    if (altitude !== null && altitude > -99999) gps.push(`height ${fmtDistance(altitude, units.imperial)}`);
    const speed = finite(fix.speed);
    if (speed !== null && speed >= 0) gps.push(`speed ${fmtWind(speed * 3.6, units.imperial)}`);
    const accuracy = finite(fix.accuracy);
    if (accuracy !== null && accuracy > 0) gps.push(`accuracy ±${fmtDistance(accuracy, units.imperial)}`);
  }
  if (gps.length) lines.push(`- GPS: ${gps.join('; ')}. Exact coordinates are not included.`);

  const pressure = finite(input.values[6]?.[0]);
  const altitudeM = pressureAltitude(pressure);
  if (altitudeM !== null && pressure !== null) {
    lines.push(`- Air pressure height estimate: ${fmtDistance(altitudeM, units.imperial)} above sea level (rough; from ${rounded(pressure, 2)} hPa).`);
  }

  const battery = finite(input.batteryTempC);
  if (battery !== null) lines.push(`- Battery temperature: ${fmtTemp(battery, units.temp)}.`);

  return { lines, hasGps: gps.length > 0, hasBattery: battery !== null, pressureAltitudeM: altitudeM };
}

function sensorEntries(input: SensorAskInput, limit: number): SensorEntry[] {
  const labelByType = new Map<number, string>();
  for (const sensor of input.sensors) {
    if (!labelByType.has(sensor.type)) labelByType.set(sensor.type, labelOf(sensor));
  }
  const ordered: number[] = [];
  for (const sensor of input.sensors) {
    if (!ordered.includes(sensor.type)) ordered.push(sensor.type);
  }
  const extraTypes = [...new Set([...Object.keys(input.values), ...Object.keys(input.history)].map(Number))]
    .filter((type) => Number.isFinite(type) && !ordered.includes(type))
    .sort((a, b) => a - b);
  const entries: SensorEntry[] = [];
  for (const type of [...ordered, ...extraTypes]) {
    const history = input.history[type] ?? [];
    const latest = input.values[type] ?? history[history.length - 1];
    if (!latest || !latest.length) continue;
    const label = labelByType.get(type) ?? SENSOR_INFO[type]?.label ?? `Sensor ${type}`;
    entries.push({ type, label, latest, history: history.slice(-limit) });
  }
  return entries;
}

function composeText(entries: SensorEntry[], extras: string[], meta: { maxShown: number; tickMs: number; units: Units }): string {
  const { maxShown, tickMs, units } = meta;
  const seconds = maxShown > 1 ? Math.round((((maxShown - 1) * tickMs) / 1000) * 10) / 10 : 0;
  const lines = ['Phone sensor snapshot, taken now.'];
  if (maxShown > 1) {
    lines.push(`Up to ${maxShown} recent readings per sensor, one every ${rounded(tickMs / 1000, 2)} s (about ${seconds} s), listed oldest to newest.`);
  } else {
    lines.push('Latest reading per sensor only; no history was recorded yet.');
  }
  for (const entry of entries) {
    const unit = unitOf(entry.type, units);
    const latest = latestText(entry.type, entry.latest, units);
    const pieces = [`- ${entry.label}: latest ${latest}`];
    if (entry.history.length > 1) {
      const values = entry.history.map((point) => historyText(entry.type, point, units)).join(', ');
      const shape = isTriple(entry.type) ? ' (x/y/z per reading)' : '';
      const suffix = unit ? ` ${unit}` : '';
      pieces.push(`; last ${entry.history.length} readings: ${values}${shape}${suffix}`);
    }
    lines.push(pieces.join(''));
  }
  if (extras.length) lines.push(...extras);
  return lines.join('\n');
}

/** Builds the capped sensor context sent to the model. Empty text when there is nothing to send. */
export function buildSensorAskContext(input: SensorAskInput, options: SensorAskOptions = {}): SensorAskContext {
  const units = input.units;
  const pointsLimit = Math.max(1, Math.min(30, Math.round(options.maxPoints ?? SENSOR_ASK_POINTS)));
  const tickMs = Math.max(1, Math.round(options.tickMs ?? TICK_MS));
  const maxChars = Math.max(500, Math.floor(options.maxChars ?? MAX_CONTEXT_CHARS));
  const extras = buildExtras(input, units);

  let entries = sensorEntries(input, pointsLimit);
  const compose = (list: SensorEntry[]): { text: string; maxShown: number } => {
    const maxShown = list.reduce((most, entry) => Math.max(most, entry.history.length), 0);
    return { text: composeText(list, extras.lines, { maxShown, tickMs, units }), maxShown };
  };

  let built = compose(entries);
  // Too long: first drop the oldest readings from every sensor, then leave out sensors from the end.
  if (built.text.length > maxChars && built.maxShown > 1) {
    entries = entries.map((entry) => ({ ...entry, history: entry.history.slice(-1) }));
    built = compose(entries);
  }
  while (built.text.length > maxChars && entries.length > 1) {
    entries = entries.slice(0, -1);
    built = compose(entries);
  }
  // Even one sensor can be longer than a very small cap: cut the text so the limit always holds.
  if (built.text.length > maxChars) {
    built = { ...built, text: `${built.text.slice(0, maxChars - 1)}…` };
  }

  const hasData = entries.length > 0 || extras.hasGps || extras.hasBattery || extras.pressureAltitudeM !== null;
  if (!hasData) {
    return {
      text: '', hasData: false, sensorCount: 0, pointCount: 0, maxPoints: 0, seconds: 0,
      hasGps: false, hasBattery: false, pressureAltitudeM: null,
    };
  }
  const pointCount = entries.reduce((total, entry) => total + entry.history.length, 0);
  const seconds = built.maxShown > 1 ? Math.round((((built.maxShown - 1) * tickMs) / 1000) * 10) / 10 : 0;
  return {
    text: built.text,
    hasData: true,
    sensorCount: entries.length,
    pointCount,
    maxPoints: built.maxShown,
    seconds,
    hasGps: extras.hasGps,
    hasBattery: extras.hasBattery,
    pressureAltitudeM: extras.pressureAltitudeM,
  };
}

/** One plain line under the question box, saying what will be sent and what stays private. */
export function describeSensorAskContext(context: SensorAskContext): string {
  if (!context.hasData) return 'Waiting for sensor readings. You can ask as soon as a sensor, GPS or the battery reports.';
  const parts: string[] = [];
  if (context.sensorCount > 0) {
    const readings = context.maxPoints > 1
      ? `up to the last ${context.maxPoints} readings each (about ${context.seconds} s)`
      : 'the latest reading each';
    parts.push(`${context.sensorCount} sensor${context.sensorCount === 1 ? '' : 's'} with ${readings}`);
  }
  if (context.hasGps) parts.push('GPS height, speed and accuracy');
  if (context.pressureAltitudeM !== null) parts.push('pressure height estimate');
  if (context.hasBattery) parts.push('battery temperature');
  return `Sends ${parts.join(', ')}. Your exact coordinates are not sent.`;
}

/** The system and user messages for one question about the sensor readings. */
export function buildSensorAskPrompt(question: string, contextText: string): { system: string; user: string } {
  const asked = question.trim() || DEFAULT_SENSOR_QUESTION;
  const data = contextText.trim() || 'No readings are available.';
  return {
    system: SENSOR_ASK_SYSTEM,
    user: `Sensor data from the phone:\n${data}\n\nQuestion: ${asked}\nAnswer using only the readings above. If they are not enough, say what is missing.`,
  };
}
