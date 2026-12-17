/**
 * Data that formulas read but that takes a moment to fetch: the weather and the forecast, sunrise and moon, calendar events and web
 * pages. It is read once per refresh, and only what the design's formulas name, and only what the person has allowed.
 */
import type { CanvasPermission } from './canvasSources';
import type { WeatherSnapshot } from './weatherData';
import type { WebBodies } from './webData';

export interface CalendarItem { title: string; start: number; end: number; allDay: boolean; location: string; calendar: string; color: string }
export type Blocked = { blocked: string };

export interface CanvasData {
  weather?: WeatherSnapshot | Blocked;
  place?: { lat: number; lon: number } | Blocked;
  calendar?: CalendarItem[] | Blocked;
  web?: WebBodies;
}

/** What a design's formulas need fetched, found by reading its function names (see formula.ts dataNeeds). */
export interface DataNeeds { weather: boolean; place: boolean; calendar: boolean; urls: string[] }

export const isBlocked = (v: unknown): v is Blocked => typeof v === 'object' && v !== null && 'blocked' in v;

const ASK = (what: string): Blocked => ({ blocked: `allow ${what} for the widget in the designer` });

function lastPlace(): { lat: number; lon: number } | null {
  const { useMaps } = require('../../atlasMaps/maps');
  return (useMaps.getState().lastFix as { lat: number; lon: number } | null) ?? null;
}

async function readCalendar(): Promise<CalendarItem[] | Blocked> {
  try {
    const mod = require('react-native-calendar-events');
    const cal = mod.default ?? mod;
    if ((await cal.checkPermissions(true)) !== 'authorized') return { blocked: 'Atlantis may not read the calendar yet' };
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(start.getTime() + 14 * 864e5);
    const events: Array<Record<string, any>> = await cal.fetchAllEvents(start.toISOString(), end.toISOString(), []);
    return events
      .map((e) => ({
        title: String(e.title ?? '').trim(), start: Date.parse(e.startDate ?? '') || 0, end: Date.parse(e.endDate ?? '') || 0,
        allDay: Boolean(e.allDay), location: String(e.location ?? ''), calendar: String(e.calendar?.title ?? ''), color: String(e.calendar?.color ?? ''),
      }))
      .filter((e) => e.title && e.end >= now.getTime() - 60_000)
      .sort((a, b) => a.start - b.start)
      .slice(0, 50);
  } catch {
    return { blocked: 'the calendar could not be read' };
  }
}

export async function readCanvasData(needs: DataNeeds, granted: ReadonlySet<CanvasPermission>): Promise<CanvasData> {
  const data: CanvasData = {};
  const jobs: Array<Promise<void>> = [];
  if (needs.weather || needs.place) {
    const place = lastPlace();
    if (!granted.has('location')) {
      data.place = ASK('location');
      data.weather = ASK('location');
    } else if (!place) {
      data.place = { blocked: 'no location yet: open Maps once' };
      data.weather = data.place;
    } else {
      data.place = place;
      if (needs.weather) {
        jobs.push((async () => {
          const { fetchWeatherSnapshot } = require('./weatherData');
          const { currentUnits } = require('../../atlasTools/units');
          const u = currentUnits();
          const w = await fetchWeatherSnapshot(place.lat, place.lon, { f: u.temp === 'f', mph: u.imperial });
          data.weather = w ?? { blocked: 'the weather could not be read' };
        })());
      }
    }
  }
  if (needs.calendar) {
    if (granted.has('calendar')) jobs.push(readCalendar().then((c) => { data.calendar = c; }));
    else data.calendar = ASK('the calendar');
  }
  if (needs.urls.length) {
    if (granted.has('web')) {
      jobs.push((async () => {
        const { fetchPages } = require('./webData');
        data.web = await fetchPages(needs.urls);
      })());
    } else {
      data.web = Object.fromEntries(needs.urls.map((u) => [u, { error: 'allow web pages for the widget in the designer' }]));
    }
  }
  await Promise.all(jobs);
  return data;
}
