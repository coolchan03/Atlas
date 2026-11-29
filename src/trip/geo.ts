/** Looking up a destination from the built-in list of large cities (no internet). */
import { CITY_ROWS, COUNTRY_NAMES } from '../atlasMaps/cities';

export interface CityHit { name: string; country: string; lat: number; lon: number }
let rows: Array<CityHit & { people: number }> | null = null;

export function findCities(query: string, limit = 5): CityHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  rows ??= CITY_ROWS.split('\n').map((r) => { const [name, cc, lat, lon, k] = r.split('|'); return { name, country: COUNTRY_NAMES[cc] ?? cc, lat: Number(lat), lon: Number(lon), people: Number(k) }; });
  return rows.filter((c) => c.name.toLowerCase().startsWith(q) || `${c.name}, ${c.country}`.toLowerCase().includes(q)).sort((a, b) => b.people - a.people).slice(0, limit).map(({ people: _p, ...c }) => c);
}
