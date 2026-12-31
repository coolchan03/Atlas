/**
 * Public data services that need no account and no key, offered to the model as one tool. Every address here answered
 * without a sign-in and allows a browser to call it, so the same list works on Android, Windows and the web.
 * The reply is trimmed to the fields that matter, so a small model is not buried in raw JSON.
 */
import { countryCode } from './countryCodes';

type Json = any;

export interface PublicDataSource {
  id: string;
  name: string;
  /** What the query should hold, in words the model and the person both read. */
  query: string;
  url: (query: string) => string;
  read: (reply: Json) => string;
}

const q = encodeURIComponent;
const list = (rows: Json[] | undefined, line: (row: Json) => string, max = 8): string => (rows ?? []).slice(0, max).map(line).join('\n');
const words = (text: unknown, max = 300): string => String(text ?? '').replace(/<[^>]*>/g, '').slice(0, max);
const day = (seconds: number): string => new Date(seconds).toISOString().slice(0, 10);

const INDICATORS: Array<[RegExp, string]> = [
  [/unemploy|jobless/i, 'SL.UEM.TOTL.ZS'], [/gdp|economy|output/i, 'NY.GDP.MKTP.CD'],
  [/population|people/i, 'SP.POP.TOTL'], [/inflation|prices|cpi/i, 'FP.CPI.TOTL.ZG'],
];

/** The currencies the exchange service quotes, so an ordinary three-letter word is not read as one. */
const CURRENCIES = new Set('AUD BGN BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR ISK JPY KRW MXN MYR NOK NZD PHP PLN RON SEK SGD THB TRY USD ZAR'.split(' '));

function currencyCodes(query: string): string[] {
  const inCapitals = (query.match(/\b[A-Z]{3}\b/g) ?? []).filter((code) => CURRENCIES.has(code));
  if (inCapitals.length >= 2) return inCapitals;
  // In small letters "try" is a word far more often than it is the Turkish lira.
  return (query.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? []).filter((code) => CURRENCIES.has(code) && (code !== 'TRY' || inCapitals.includes(code)));
}

function moneyUrl(query: string): string {
  const codes = currencyCodes(query);
  if (codes.length < 2) throw new Error('Give two three-letter currency codes, for example "100 USD EUR".');
  const amount = /\d[\d,]*(\.\d+)?/.exec(query)?.[0].replace(/,/g, '') ?? '1';
  return `https://api.frankfurter.app/latest?amount=${amount}&from=${codes[0]}&to=${codes[1]}`;
}

export const PUBLIC_DATA_SOURCES: readonly PublicDataSource[] = [
  {
    id: 'exchange_rate', name: 'Exchange rates (Frankfurter)', query: 'an amount and two currency codes, e.g. 100 USD EUR', url: moneyUrl,
    read: (r) => Object.entries(r.rates ?? {}).map(([code, value]) => `${r.amount} ${r.base} = ${String(value)} ${code} (${r.date})`).join('\n'),
  },
  {
    id: 'books', name: 'Books (Open Library)', query: 'a title, author or subject', url: (x) => `https://openlibrary.org/search.json?limit=8&q=${q(x)}`,
    read: (r) => list(r.docs, (d) => `${d.title} by ${(d.author_name ?? ['unknown']).slice(0, 2).join(', ')} (${d.first_publish_year ?? 'year unknown'})`),
  },
  {
    id: 'research_papers', name: 'Research papers (Crossref)', query: 'a topic', url: (x) => `https://api.crossref.org/works?rows=8&query=${q(x)}`,
    read: (r) => list(r.message?.items, (d) => `${words(d.title?.[0], 160)} (${d.published?.['date-parts']?.[0]?.[0] ?? '?'}) https://doi.org/${d.DOI}`),
  },
  {
    id: 'medical_papers', name: 'Medical and life science papers (Europe PMC)', query: 'a topic',
    url: (x) => `https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=8&query=${q(x)}`,
    read: (r) => list(r.resultList?.result, (d) => `${words(d.title, 160)} (${d.pubYear ?? '?'})${d.doi ? ` https://doi.org/${d.doi}` : ''}`),
  },
  {
    id: 'economy', name: 'Country economy figures (World Bank)', query: 'a country code and inflation, gdp, unemployment or population, e.g. US inflation',
    url: (x) => `https://api.worldbank.org/v2/country/${countryCode(x)}/indicator/${(INDICATORS.find(([test]) => test.test(x)) ?? INDICATORS[3])[1]}?format=json&per_page=8`,
    read: (r) => list(r[1], (d) => `${d.date}: ${d.indicator?.value} ${d.country?.value} = ${d.value ?? 'not published'}`),
  },
  {
    id: 'tech_news', name: 'Technology news (Hacker News)', query: 'a topic', url: (x) => `https://hn.algolia.com/api/v1/search?hitsPerPage=8&query=${q(x)}`,
    read: (r) => list(r.hits, (d) => `${words(d.title ?? d.story_title, 160)} ${d.url ?? `https://news.ycombinator.com/item?id=${d.objectID}`}`),
  },
  {
    id: 'dictionary', name: 'English dictionary', query: 'one word', url: (x) => `https://api.dictionaryapi.dev/api/v2/entries/en/${q(x.trim())}`,
    read: (r) => list(r[0]?.meanings, (m) => `${m.partOfSpeech}: ${list(m.definitions, (d) => words(d.definition, 200), 2).replace(/\n/g, '; ')}`, 4),
  },
  {
    id: 'us_interest_rates', name: 'US Treasury interest rates', query: 'anything; the latest rates come back',
    url: () => 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page%5Bsize%5D=16',
    read: (r) => list(r.data, (d) => `${d.record_date} ${d.security_desc}: ${d.avg_interest_rate_amt}%`, 16),
  },
  {
    id: 'public_holidays', name: 'Public holidays (Nager.Date)', query: 'a country code and a year, e.g. US 2027',
    url: (x) => `https://date.nager.at/api/v3/PublicHolidays/${/\b(19|20)\d\d\b/.exec(x)?.[0] ?? new Date().getFullYear()}/${countryCode(x)}`,
    read: (r) => list(r, (d) => `${d.date} ${d.name}`, 30),
  },
  {
    id: 'federal_register', name: 'US rules and notices (Federal Register)', query: 'a topic, e.g. independent contractor',
    url: (x) => `https://www.federalregister.gov/api/v1/documents.json?per_page=8&order=newest&conditions%5Bterm%5D=${q(x)}`,
    read: (r) => list(r.results, (d) => `${d.publication_date} ${d.type}: ${words(d.title, 160)} ${d.html_url}`),
  },
  {
    id: 'github_repos', name: 'GitHub repository search', query: 'a topic or name', url: (x) => `https://api.github.com/search/repositories?per_page=8&q=${q(x)}`,
    read: (r) => list(r.items, (d) => `${d.full_name} (${d.stargazers_count} stars): ${words(d.description, 140)} ${d.html_url}`),
  },
  {
    id: 'earthquakes', name: 'Recent earthquakes (USGS)', query: 'the smallest magnitude to show, e.g. 4.5',
    url: (x) => `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&orderby=time&limit=10&minmagnitude=${Number(/\d+(\.\d+)?/.exec(x)?.[0] ?? 4.5)}`,
    read: (r) => list(r.features, (d) => `${day(d.properties.time)} magnitude ${d.properties.mag}, ${d.properties.place}`, 10),
  },
  {
    id: 'place', name: 'Find a place (Open-Meteo geocoding)', query: 'a town or city name', url: (x) => `https://geocoding-api.open-meteo.com/v1/search?count=5&name=${q(x.trim())}`,
    read: (r) => list(r.results, (d) => `${d.name}, ${d.admin1 ?? ''} ${d.country_code}: ${d.latitude}, ${d.longitude}, ${d.timezone}`),
  },
  {
    id: 'crypto_price', name: 'Cryptocurrency price (CoinGecko)', query: 'a coin name, e.g. bitcoin',
    url: (x) => `https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&include_24hr_change=true&ids=${q(x.trim().toLowerCase())}`,
    read: (r) => Object.entries(r as Record<string, Json>).map(([coin, v]) => `${coin}: ${v.usd} USD (${Number(v.usd_24h_change ?? 0).toFixed(1)}% in a day)`).join('\n'),
  },
  {
    id: 'stack_overflow', name: 'Programming questions (Stack Overflow)', query: 'the problem in a few words',
    url: (x) => `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&pagesize=8&q=${q(x)}`,
    read: (r) => list(r.items, (d) => `${words(d.title, 160)} (${d.is_answered ? 'answered' : 'open'}) ${d.link}`),
  },
];

const TIMEOUT_MS = 20000;

export async function runPublicData(args: { source?: unknown; query?: unknown }): Promise<string> {
  const source = PUBLIC_DATA_SOURCES.find((item) => item.id === String(args.source ?? '').trim());
  if (!source) throw new Error(`Choose a source: ${PUBLIC_DATA_SOURCES.map((item) => item.id).join(', ')}.`);
  const query = String(args.query ?? '').trim();
  if (!query) throw new Error(`Say what to look for: ${source.query}.`);
  const url = source.url(query);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const reply = await fetch(url, { headers: { accept: 'application/json' }, signal: controller.signal });
    if (!reply.ok) throw new Error(`${source.name} answered with status ${reply.status}. Try again later.`);
    const text = source.read(await reply.json()).trim();
    return text ? `${source.name}\n${text}` : `${source.name} had nothing for "${query}".`;
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw new Error(`${source.name} did not answer in time.`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
