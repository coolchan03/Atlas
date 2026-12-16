/**
 * What a canvas widget's formulas can read: the designer's data sources plus a few more (weather, recent chats, mini-apps), the
 * battery and the storage. A source is read only when the person has allowed everything it needs; otherwise its lines say so.
 */
import DeviceInfo from 'react-native-device-info';
import { CUSTOM_SOURCES } from '../customSources';
import type { DataSource, Permission } from '../design';
import type { FormulaContext } from './values';

/** The canvas widget adds one permission to the designer's: showing chat titles on the home screen. */
export type CanvasPermission = Permission | 'chats' | 'web';
export interface CanvasSource { id: string; label: string; needs: CanvasPermission[]; read: () => Promise<string[]> }

const WEATHER_MS = 30 * 60 * 1000;
let weatherCache: { at: number; lines: string[] } | null = null;

/** A Feather icon name for a WMO weather code, so a widget can show the weather as an icon: $src(weather, 6)$. */
export function weatherIcon(code: number): string {
  if (code >= 95) return 'cloud-lightning';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'cloud-snow';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'cloud-rain';
  if (code >= 51 && code <= 57) return 'cloud-drizzle';
  if (code >= 2) return 'cloud';
  return 'sun';
}

/** Weather where the phone last was: description, high, low, chance of rain, UV, icon name. Kept for half an hour. */
async function weatherLines(): Promise<string[]> {
  if (weatherCache && Date.now() - weatherCache.at < WEATHER_MS) return weatherCache.lines;
  const { useMaps } = require('../../atlasMaps/maps');
  const { fetchWeather } = require('../../atlasTools/weather');
  const { currentUnits, fmtTemp } = require('../../atlasTools/units');
  const fix = useMaps.getState().lastFix as { lat: number; lon: number } | null;
  if (!fix) return ['No location yet: open Maps once'];
  const w = await fetchWeather(fix.lat, fix.lon);
  if (!w) return weatherCache?.lines ?? ['Weather unavailable'];
  const unit = currentUnits().temp;
  const lines = [w.description, fmtTemp(w.tempMaxC, unit), fmtTemp(w.tempMinC, unit), `${Math.round(w.precipProbPct)}%`, String(Math.round(w.uvMax)), weatherIcon(w.code)];
  weatherCache = { at: Date.now(), lines };
  return lines;
}

export function recentChatTitles(): string[] {
  const { useChatStore } = require('../../stores/chatStore');
  const chats = (useChatStore.getState().conversations ?? []) as Array<{
    title: string; updatedAt: string; isPrivate?: boolean; isArchived?: boolean;
    pinVerifier?: string; protectedBlob?: unknown; projectId?: string;
  }>;
  return chats
    .filter((c) => !c.isPrivate && !c.pinVerifier && !c.protectedBlob && !c.projectId && !c.isArchived)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5)
    .map((c) => c.title);
}

function miniAppNames(): string[] {
  const { recentResults, useMiniAppResults } = require('../../miniapp/miniAppResults');
  return (recentResults(useMiniAppResults.getState().results) as Array<{ name: string }>).map((r) => r.name);
}

export const EXTRA_SOURCES: CanvasSource[] = [
  { id: 'weather', label: 'Weather where you are: description, high, low, rain chance, UV, icon name', needs: ['location'], read: weatherLines },
  { id: 'recentChats', label: 'Titles of your latest chats', needs: ['chats'], read: async () => recentChatTitles() },
  { id: 'miniApps', label: 'Mini-apps built overnight', needs: [], read: async () => miniAppNames() },
];

export const CANVAS_SOURCES: CanvasSource[] = [...(CUSTOM_SOURCES as DataSource[]), ...EXTRA_SOURCES];

/** Reads only the sources a design's formulas name, so an unused source is never touched. */
export function sourcesNamed(texts: string[]): string[] {
  const joined = texts.join('\n');
  return CANVAS_SOURCES.map((s) => s.id).filter((id) => new RegExp(`\\b(src|cnt)\\(\\s*["']?${id}\\b`).test(joined));
}

export async function readSources(ids: string[], granted: ReadonlySet<CanvasPermission>): Promise<FormulaContext['sources']> {
  const out: FormulaContext['sources'] = {};
  for (const source of CANVAS_SOURCES) {
    if (!ids.includes(source.id)) { out[source.id] = []; continue; }
    const missing = source.needs.filter((p) => !granted.has(p));
    if (missing.length) { out[source.id] = { blocked: `allow ${missing.join(', ')} in the widget settings` }; continue; }
    try { out[source.id] = await source.read(); } catch { out[source.id] = { blocked: `${source.label} could not be read` }; }
  }
  return out;
}

const GB = 1024 ** 3;

/** Battery and storage now. Where the phone cannot say (tests, the web build) the values are zero rather than an error. */
export async function deviceNow(): Promise<Pick<FormulaContext, 'battery' | 'storage'>> {
  const safe = async <T,>(f: () => Promise<T>, fallback: T): Promise<T> => { try { return await f(); } catch { return fallback; } };
  const level = await safe(() => DeviceInfo.getBatteryLevel(), 0);
  const charging = await safe(() => DeviceInfo.isBatteryCharging(), false);
  const free = await safe(() => DeviceInfo.getFreeDiskStorage(), 0);
  const total = await safe(() => DeviceInfo.getTotalDiskCapacity(), 0);
  return { battery: { level: level < 0 ? 0 : level * 100, charging }, storage: { freeGb: free / GB, totalGb: total / GB } };
}
