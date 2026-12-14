/**
 * Weather for widget formulas: now (wi), by day (wf), by hour (wh) and today's hours at once (wd), from Open-Meteo (free, no key)
 * for where the phone last was. Read once per half hour and only for designs that use it. Values are in the person's units.
 */
import { formatDate } from './dateFormat';
import { wmoDescription } from '../../atlasTools/weather';
import { weatherIcon } from './canvasSources';
import { FormulaError, type Value } from './values';

export interface WeatherHour { at: number; temp: number; flik: number; uv: number; rain: number; code: number; wspeed: number; hum: number }
export interface WeatherDay { at: number; max: number; min: number; code: number; uv: number; rain: number; wspeed: number; sunrise: number; sunset: number }
export interface WeatherNow { temp: number; flik: number; hum: number; code: number; wspeed: number; wdir: number; press: number; clouds: number; precip: number; uv: number }
export interface WeatherSnapshot { now: WeatherNow; hours: WeatherHour[]; days: WeatherDay[] }

const CACHE_MS = 30 * 60 * 1000;
let cache: { key: string; at: number; data: WeatherSnapshot } | null = null;

const VARS = 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,uv_index';
const URL = (lat: number, lon: number): string => 'https://api.open-meteo.com/v1/forecast'
  + `?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}`
  + `&current=${VARS},wind_direction_10m,surface_pressure,cloud_cover,precipitation`
  + `&hourly=${VARS},precipitation_probability`
  + '&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset'
  + '&timezone=auto&forecast_days=7&timeformat=unixtime';

type Units = { f: boolean; mph: boolean };
const temp = (c: unknown, u: Units): number => Math.round(u.f ? Number(c) * 9 / 5 + 32 : Number(c));
const speed = (k: unknown, u: Units): number => Math.round(u.mph ? Number(k) * 0.621371 : Number(k));
const one = (n: unknown): number => Math.round(Number(n ?? 0) * 10) / 10;
const at = (arr: unknown, i: number): unknown => (Array.isArray(arr) ? arr[i] : undefined);

/** The Open-Meteo answer turned into the snapshot, in the person's units. Exported for tests. */
export function parseWeather(json: Record<string, any>, u: Units): WeatherSnapshot | null {
  const c = json.current;
  const h = json.hourly;
  const d = json.daily;
  if (!c || !Array.isArray(h?.time) || !Array.isArray(d?.time)) return null;
  const now: WeatherNow = {
    temp: temp(c.temperature_2m, u), flik: temp(c.apparent_temperature, u), hum: Math.round(Number(c.relative_humidity_2m ?? 0)),
    code: Number(c.weather_code ?? 0), wspeed: speed(c.wind_speed_10m, u), wdir: Math.round(Number(c.wind_direction_10m ?? 0)),
    press: Math.round(Number(c.surface_pressure ?? 0)), clouds: Math.round(Number(c.cloud_cover ?? 0)), precip: one(c.precipitation), uv: one(c.uv_index),
  };
  const hours = (h.time as number[]).map((t, i): WeatherHour => ({
    at: t * 1000, temp: temp(at(h.temperature_2m, i), u), flik: temp(at(h.apparent_temperature, i), u), uv: one(at(h.uv_index, i)),
    rain: Math.round(Number(at(h.precipitation_probability, i) ?? 0)), code: Number(at(h.weather_code, i) ?? 0),
    wspeed: speed(at(h.wind_speed_10m, i), u), hum: Math.round(Number(at(h.relative_humidity_2m, i) ?? 0)),
  }));
  const days = (d.time as number[]).map((t, i): WeatherDay => ({
    at: t * 1000, max: temp(at(d.temperature_2m_max, i), u), min: temp(at(d.temperature_2m_min, i), u), code: Number(at(d.weather_code, i) ?? 0),
    uv: one(at(d.uv_index_max, i)), rain: Math.round(Number(at(d.precipitation_probability_max, i) ?? 0)), wspeed: speed(at(d.wind_speed_10m_max, i), u),
    sunrise: Number(at(d.sunrise, i) ?? 0) * 1000, sunset: Number(at(d.sunset, i) ?? 0) * 1000,
  }));
  return { now, hours, days };
}

export async function fetchWeatherSnapshot(lat: number, lon: number, u: Units): Promise<WeatherSnapshot | null> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${u.f},${u.mph}`;
  if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.data;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 10_000);
  try {
    const r = await fetch(URL(lat, lon), { signal: abort.signal });
    if (!r.ok) return cache?.data ?? null;
    const data = parseWeather(await r.json(), u);
    if (data) cache = { key, at: Date.now(), data };
    return data ?? cache?.data ?? null;
  } catch {
    return cache?.data ?? null;
  } finally {
    clearTimeout(timer);
  }
}


const FIELDS = ['temp', 'flik', 'uv', 'rain', 'wspeed', 'hum'] as const;
type HourField = typeof FIELDS[number];

/** A field of the forecast for now, an hour or a day, with the code also as words and as an icon name. */
function described(code: number, field: string): Value | undefined {
  if (field === 'cond') return wmoDescription(code);
  if (field === 'icon') return weatherIcon(code);
  return undefined;
}

export function weatherNow(w: WeatherSnapshot, field: string): Value {
  const n = w.now as unknown as Record<string, number>;
  const v = described(w.now.code, field) ?? n[field];
  if (v === undefined) throw new FormulaError('wi takes temp, flik, hum, cond, code, icon, wspeed, wdir, press, clouds, precip or uv');
  return v;
}

/** What a weather formula asks for: which day or how many hours ahead (n), the field, today's summary (what) and a date pattern. */
export interface WeatherAsk { field: string; n?: number; now?: Date; what?: string; pattern?: string }

export function weatherDay(w: WeatherSnapshot, { n: day = 0, field, pattern }: WeatherAsk): Value {
  const d = w.days[Math.max(0, Math.round(day))];
  if (!d) return '';
  if (field === 'sunrise' || field === 'sunset') return formatDate(new Date(d[field]), pattern || 'HH:mm');
  if (field === 'date') return formatDate(new Date(d.at), pattern || 'EEE');
  const v = described(d.code, field) ?? (d as unknown as Record<string, number>)[field];
  if (v === undefined) throw new FormulaError('wf takes max, min, cond, code, icon, uv, rain, wspeed, sunrise, sunset or date');
  return v;
}

/** The hour `ahead` hours from now (0 is this hour). */
export function weatherHour(w: WeatherSnapshot, { now = new Date(), n: ahead = 0, field, pattern }: WeatherAsk): Value {
  const start = w.hours.findIndex((h) => h.at + 3_600_000 > now.getTime());
  const h = start < 0 ? undefined : w.hours[start + Math.max(0, Math.round(ahead))];
  if (!h) return '';
  if (field === 'time') return formatDate(new Date(h.at), pattern || 'HH:mm');
  const v = described(h.code, field) ?? (h as unknown as Record<string, number>)[field];
  if (v === undefined) throw new FormulaError('wh takes temp, flik, uv, rain, cond, code, icon, wspeed, hum or time');
  return v;
}

/** Today's hours together: wd(uv, list) for a chart, wd(uv, max), wd(uv, maxtime), wd(temp, min), wd(rain, now) and so on. */
export function weatherToday(w: WeatherSnapshot, { now = new Date(), field, what = 'list', pattern }: WeatherAsk): Value {
  if (!(FIELDS as readonly string[]).includes(field)) throw new FormulaError(`wd takes ${FIELDS.join(', ')}`);
  const day = formatDate(now, 'yyyy-MM-dd');
  const hours = w.hours.filter((h) => formatDate(new Date(h.at), 'yyyy-MM-dd') === day);
  if (!hours.length) return '';
  const values = hours.map((h) => h[field as HourField]);
  const best = (pick: (a: number, b: number) => boolean): number => values.reduce((bi, v, i) => (pick(v, values[bi]) ? i : bi), 0);
  switch (what) {
    case 'list': return values.join(',');
    case 'max': return values[best((a, b) => a > b)];
    case 'min': return values[best((a, b) => a < b)];
    case 'maxtime': return formatDate(new Date(hours[best((a, b) => a > b)].at), pattern || 'HH:mm');
    case 'mintime': return formatDate(new Date(hours[best((a, b) => a < b)].at), pattern || 'HH:mm');
    case 'avg': return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
    case 'now': return weatherHour(w, { now, field });
    case 'hour': return Math.max(0, hours.findIndex((h) => h.at + 3_600_000 > now.getTime()));
    default: throw new FormulaError('wd takes list, max, min, maxtime, mintime, avg, now or hour');
  }
}
