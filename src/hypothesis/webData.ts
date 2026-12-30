/**
 * Data the lab can fetch by itself, from Our World in Data: public charts, no key and no account. Each chart is a CSV of
 * place, code, year (or day) and value, so two charts join by date and one can be tested against the other.
 */
import { parseCsvText } from './dataset';
import { offGridOn } from '../atlasTools/offGridState';

const BASE = 'https://ourworldindata.org';
const MAX_DOWNLOAD_CHARS = 12_000_000;
const TIMEOUT_MS = 30_000;
export const DEFAULT_PLACE = 'United States';

export interface DataHit { slug: string; title: string; subtitle: string; source: string; places: string[] }
/** One measure for one place: ISO date to value. */
export interface DataColumn { name: string; title: string; values: Record<string, number> }

async function getText(url: string): Promise<string> {
  if (offGridOn()) throw new Error('Off-grid mode is on, so nothing was fetched from the web.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`The data site answered ${response.status}. Try again, or choose another result.`);
    const text = await response.text();
    if (text.length > MAX_DOWNLOAD_CHARS) throw new Error('That data set is too large to load here. Choose a smaller one.');
    return text;
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw new Error('The data site did not answer in time.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchPublicData(query: string): Promise<DataHit[]> {
  const words = query.trim();
  if (!words) return [];
  const body = JSON.parse(await getText(`${BASE}/api/search?q=${encodeURIComponent(words)}&hitsPerPage=12`));
  return (Array.isArray(body?.results) ? body.results : [])
    .filter((r: any) => r?.type === 'chart' && typeof r.slug === 'string' && typeof r.title === 'string')
    .map((r: any) => ({
      slug: r.slug,
      title: r.variantName ? `${r.title} (${r.variantName})` : r.title,
      subtitle: String(r.subtitle ?? ''),
      source: String(r.source ?? 'Our World in Data'),
      places: Array.isArray(r.availableEntities) ? r.availableEntities.map(String) : [],
    }));
}

export function columnName(title: string): string {
  const name = title.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return name || 'value';
}

const isoDate = (raw: string): string | null => {
  const text = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  return /^\d{1,4}$/.test(text) && Number(text) > 0 ? `${text.padStart(4, '0')}-01-01` : null;
};

/** The rows of one chart for one place (by name or three-letter code). */
export async function fetchColumn(hit: Pick<DataHit, 'slug' | 'title'>, place: string = DEFAULT_PLACE): Promise<DataColumn> {
  const table = parseCsvText(await getText(`${BASE}/grapher/${encodeURIComponent(hit.slug)}.csv?csvType=full`));
  const wanted = place.trim().toLowerCase();
  const values: Record<string, number> = {};
  for (const row of table.rows) {
    if ((row[0] ?? '').toLowerCase() !== wanted && (row[1] ?? '').toLowerCase() !== wanted) continue;
    const date = isoDate(row[2] ?? '');
    const cell = (row[3] ?? '').trim();
    if (date && cell !== '' && Number.isFinite(Number(cell))) values[date] = Number(cell);
  }
  if (!Object.keys(values).length) throw new Error(`"${hit.title}" has no numbers for ${place}. Choose another place or result.`);
  return { name: columnName(hit.title), title: hit.title, values };
}

/** A CSV of the dates every column has, oldest first. The last column is what the lab tests by default. */
export function joinColumns(columns: DataColumn[]): { csv: string; rows: number } {
  if (!columns.length) return { csv: '', rows: 0 };
  const seen = new Set<string>();
  const names = columns.map((column) => {
    let name = column.name;
    for (let n = 2; seen.has(name); n++) name = `${column.name}_${n}`;
    seen.add(name);
    return name;
  });
  const dates = Object.keys(columns[0].values).filter((date) => columns.every((c) => date in c.values)).sort();
  // One measure alone has nothing to predict it with, so the year becomes the input and the test is of its trend.
  const year = columns.length === 1;
  const lines = [['date', ...(year ? ['year'] : []), ...names].join(','), ...dates.map((date) => [date, ...(year ? [Number(date.slice(0, 4))] : []), ...columns.map((c) => c.values[date])].join(','))];
  return { csv: `${lines.join('\n')}\n`, rows: dates.length };
}

/** A CSV file at a web address the person or the model found. */
export async function fetchCsvFromAddress(address: string): Promise<string> {
  const url = address.trim();
  if (!/^https:\/\//i.test(url)) throw new Error('Use a web address that starts with https.');
  const text = await getText(url);
  if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('That address is a web page, not a CSV file. Use the link that downloads the CSV.');
  return text;
}
