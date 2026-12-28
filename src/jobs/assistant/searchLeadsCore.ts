/**
 * Lead parsing helpers: stable opening ids, search-hit to lead conversion and pay normalization.
 * Verification, deduplication, ranking and deal-breaker checks live in their own files and are re-exported
 * from `leads.ts`.
 */
import { normalizeEmployer, sourceForUrl, parseSearchHit, type JobSource } from './sources';
import type { OpeningCandidate, PayInfo, SavedSearchRun } from './searchTypes';

const clean = (value: string): string => String(value ?? '').replace(/\s+/g, ' ').trim();

function hashText(value: string): string {
  let hash = 7;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 2147483647;
  return hash.toString(36);
}

function titleCaseSlug(value: string): string {
  return value.split(/[-_\s]+/).filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

export function openingKey(employer: string, requisitionId?: string, canonicalUrl?: string): string {
  const company = normalizeEmployer(employer);
  const req = clean(requisitionId ?? '').toLowerCase();
  if (company && req) return `${company}::${req}`;
  if (canonicalUrl) return `url::${canonicalUrl}`;
  return `${company}::${company}`;
}

export function openingId(employer: string, requisitionId?: string, canonicalUrl?: string): string {
  return `opening-${hashText(openingKey(employer, requisitionId, canonicalUrl))}`;
}

function employerFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (!/greenhouse|lever|ashbyhq|workable|smartrecruiters|myworkdayjobs|icims/i.test(host)) return '';
    const segment = parsed.pathname.split('/').filter(Boolean).find((part) => !/^(jobs?|embed|apply|careers?|company|en|en-us)$/i.test(part));
    return segment && /[a-z]/i.test(segment) ? titleCaseSlug(segment) : '';
  } catch {
    return '';
  }
}

function parseDate(value: string | number | undefined): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

/** Turns every hit with a link from a search run into an unverified lead. */
export function candidatesFromSearchRun(run: SavedSearchRun, catalog?: JobSource[]): OpeningCandidate[] {
  const out: OpeningCandidate[] = [];
  for (const result of run.queries) {
    for (const hit of result.hits) {
      if (!hit.url || !/^https?:\/\//i.test(hit.url)) continue;
      const parsed = parseSearchHit(hit);
      const source = sourceForUrl(hit.url, catalog);
      const datePosted = parseDate(hit.publishedAt);
      const text = clean(hit.snippet);
      out.push({
        employer: parsed.employer || employerFromUrl(hit.url),
        title: parsed.title,
        url: hit.url,
        sourceUrl: hit.url,
        ...(source ? { sourceId: source.id } : {}),
        postingSnapshot: text,
        snippet: text,
        foundAt: result.searchedAt,
        ...(datePosted === undefined ? {} : { datePosted }),
      });
    }
  }
  return out;
}

function normalizeObjectPay(raw: PayInfo): PayInfo | undefined {
  const min = typeof raw.min === 'number' && Number.isFinite(raw.min) ? raw.min : undefined;
  const max = typeof raw.max === 'number' && Number.isFinite(raw.max) ? raw.max : undefined;
  if (min === undefined && max === undefined && !raw.raw) return undefined;
  const period = raw.period ?? (min !== undefined && min < 200 ? 'hour' : min !== undefined ? 'year' : 'unknown');
  return { ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }), ...(raw.currency ? { currency: raw.currency } : {}), period, ...(raw.raw ? { raw: raw.raw } : {}) };
}

function normalizeNumberPay(value: number): PayInfo | undefined {
  if (!Number.isFinite(value) || value <= 0) return undefined;
  return { min: value, period: value < 200 ? 'hour' : 'year' };
}

function amountsFrom(text: string): number[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? [])
    .map((item) => Number(item.replace(/,/g, '')))
    .filter((value) => Number.isFinite(value) && value > 0);
}

function payPeriod(text: string, firstAmount: number): PayInfo['period'] {
  if (/hour|\bhr\b|hourly|\/h\b/i.test(text)) return 'hour';
  if (/year|\byr\b|annual|salary/i.test(text)) return 'year';
  return firstAmount < 200 ? 'hour' : 'year';
}

function payCurrency(text: string): string | undefined {
  if (/€|eur\b/i.test(text)) return 'EUR';
  if (/£|gbp\b/i.test(text)) return 'GBP';
  if (/\$|usd\b/i.test(text)) return 'USD';
  return undefined;
}

function parsePayText(text: string): PayInfo | undefined {
  if (!text) return undefined;
  const amounts = amountsFrom(text);
  if (!amounts.length) return { raw: text, period: 'unknown' };
  const period = payPeriod(text, amounts[0]);
  const thousands = /\b(?:k|thousand)\b/i.test(text) || (period !== 'hour' && payCurrency(text) !== undefined && amounts.some((value) => value < 1000));
  const scaled = amounts.map((value) => (thousands && value < 1000 ? value * 1000 : value));
  const currency = payCurrency(text);
  return {
    min: Math.min(...scaled),
    ...(scaled.length > 1 ? { max: Math.max(...scaled) } : {}),
    ...(currency ? { currency } : {}),
    period,
    raw: text,
  };
}

/** Reads a pay amount in the forms a site or a person may write: "$80,000 - $95,000 a year", "€40,000", a number. */
export function normalizePay(raw: PayInfo | string | number | undefined): PayInfo | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'object') return normalizeObjectPay(raw);
  if (typeof raw === 'number') return normalizeNumberPay(raw);
  return parsePayText(clean(raw));
}
