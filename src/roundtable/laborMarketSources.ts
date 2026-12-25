/**
 * Live labor-market source rules for Resume Roast (audit F17). These are pure helpers: they decide which sites
 * count as official or employer sources, build short search queries from the intake fields, and read a dated
 * source page. Nothing here sends a request. laborMarketLookup.ts does the opt-in network work and never
 * invents a date: a page is kept only when it carries a real calendar date that is not in the future.
 */
import { readPosting } from '../jobs/jobs';
import { postingKeywords } from '../resume/tailor';
import { parseBoundedHtml } from '../utils/boundedHtml';
import { validEvidenceDate, type LaborMarketEvidence, type SourceCredibility } from './resumeRoast';

/** Government and public labor-market statistics sites that count as official data. */
export const OFFICIAL_SOURCE_DOMAINS = [
  'bls.gov', 'dol.gov', 'careeronestop.org', 'onetonline.org', 'usajobs.gov', 'statcan.gc.ca',
  'jobbank.gc.ca', 'ons.gov.uk', 'gov.uk', 'ec.europa.eu', 'oecd.org',
] as const;

/** Applicant tracking systems and employer career boards that count as employer sources. */
export const EMPLOYER_BOARD_DOMAINS = [
  'greenhouse.io', 'lever.co', 'ashbyhq.com', 'workable.com', 'smartrecruiters.com', 'myworkdayjobs.com', 'icims.com',
] as const;

const JOB_BOARD_DOMAINS = [
  'indeed.com', 'linkedin.com', 'glassdoor.com', 'ziprecruiter.com', 'monster.com', 'careerbuilder.com', 'simplyhired.com', 'wellfound.com',
] as const;

const PAGE_LIMITS = { maxChars: 1_500_000, maxDepth: 64, maxElements: 30_000, maxTagChars: 16_384 };
const MAX_JSON_LD_BLOCKS = 12;
const MAX_JSON_LD_CHARS = 200_000;
const META_DATE_KEYS = [
  'article:modified_time', 'article:published_time', 'date', 'dcterms.modified', 'dcterms.created',
  'last-modified', 'citation_date', 'citation_publication_date',
];
const DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/;

export interface DatedSourceContext {
  url: string;
  employerUrl?: string;
  now?: number;
}

export interface LaborMarketQueryInput {
  posting: string;
  location?: string;
  roleLevel?: string;
  industry?: string;
  employerUrl?: string;
}

export interface ParsedJobPosting {
  title: string;
  date: string;
  employer: string;
  location: string;
  summary: string;
}

const clean = (value: string): string => value.replace(/\s+/g, ' ').trim();
const clip = (text: string, limit: number): string => (text.length > limit ? `${text.slice(0, limit - 3).trimEnd()}...` : text);
const asRecord = (value: unknown): Record<string, unknown> | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null);
const asString = (value: unknown): string => (typeof value === 'string' ? value : '');
const scalar = (value: unknown): string => asString(value) || asString(asRecord(value)?.name);

const hostMatches = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`);

export function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL((value ?? '').trim());
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname ? url : null;
  } catch { return null; }
}

/** Lower-case host name without a leading www, or an empty string when the link is not http(s). */
export function hostOf(value: string): string {
  return parseHttpUrl(value)?.hostname.toLowerCase().replace(/^www\./, '') ?? '';
}

/** Classifies a source link as official data, employer source, job-board sample or unknown. */
export function classifyLaborMarketSource(url: string, employerUrl = ''): SourceCredibility {
  const host = hostOf(url);
  if (!host) return 'unknown';
  if (OFFICIAL_SOURCE_DOMAINS.some((domain) => hostMatches(host, domain))) return 'official';
  const employerHost = hostOf(employerUrl);
  if (employerHost && hostMatches(host, employerHost)) return 'employer';
  if (EMPLOYER_BOARD_DOMAINS.some((domain) => hostMatches(host, domain))) return 'employer';
  if (JOB_BOARD_DOMAINS.some((domain) => hostMatches(host, domain))) return 'job-board';
  return 'unknown';
}

/** A real YYYY-MM-DD prefix from a date or ISO timestamp, only when it is a valid day not after now. */
export function evidenceDateFromValue(value: string, now = Date.now()): string | null {
  const match = DATE_PREFIX.exec(clean(value));
  if (!match) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  return validEvidenceDate(date, now) ? date : null;
}

/** Short search queries for the role, location, seniority and industry. Official sources and the employer come first. */
export function buildLaborMarketQueries(input: LaborMarketQueryInput): string[] {
  const posting = input.posting ?? '';
  const read = readPosting(posting);
  const firstLine = clean(posting.replace(/\r/g, '').split('\n')[0] ?? '').slice(0, 80);
  const role = clean(read.title).slice(0, 80) || firstLine || 'target role';
  const keywords = postingKeywords(posting, 4).filter((word) => !role.toLowerCase().includes(word)).join(' ');
  const focus = clean([role, keywords].filter(Boolean).join(' ')).slice(0, 120);
  const industry = clean(input.industry ?? '').slice(0, 60);
  const place = clean(input.location ?? '').slice(0, 60);
  const level = clean(input.roleLevel ?? '').slice(0, 40);
  const company = clean(read.company).slice(0, 60);
  const employerHost = hostOf(input.employerUrl ?? '');
  const queries = [
    `site:bls.gov ${focus} ${industry} ${place} employment outlook wages`,
    `site:onetonline.org ${focus} ${industry} ${level} outlook`,
  ];
  if (employerHost) queries.push(`site:${employerHost} ${focus} ${level}`);
  else if (company) queries.push(`${company} careers ${focus} ${place}`);
  else if (place) queries.push(`${focus} employer job posting ${place}`);
  return [...new Set(queries.map((query) => clip(clean(query), 200)))];
}

function typeNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  return typeof value === 'string' ? [value] : [];
}

const hasType = (value: unknown, wanted: string): boolean => typeNames(value).some((name) => name === wanted || name.endsWith(`/${wanted}`));

function jsonLdObjects(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const pattern = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let blocks = 0;
  for (const match of html.matchAll(pattern)) {
    if (blocks >= MAX_JSON_LD_BLOCKS) break;
    blocks += 1;
    const body = match[1];
    if (body.length > MAX_JSON_LD_CHARS) continue;
    try {
      const parsed: unknown = JSON.parse(body.trim());
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      for (const item of queue) {
        const record = asRecord(item);
        if (!record) continue;
        if (Array.isArray(record['@graph'])) queue.push(...record['@graph']);
        out.push(record);
      }
    } catch { /* Malformed JSON-LD is skipped; meta tags may still carry a usable date. */ }
  }
  return out;
}

function plainText(value: string): string {
  return clean(value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' '));
}

function jobLocationText(value: unknown): string {
  const items = Array.isArray(value) ? value : [value];
  for (const item of items) {
    const record = asRecord(item);
    const address = asRecord(record?.address) ?? record;
    const parts = [address?.addressLocality, address?.addressRegion, address?.addressCountry].map(scalar).map(clean).filter(Boolean);
    if (parts.length) return clip(parts.join(', '), 100);
  }
  return '';
}

function jobPostingRecord(records: Record<string, unknown>[], now: number): ParsedJobPosting | null {
  const posting = records.find((record) => hasType(record['@type'], 'JobPosting'));
  if (!posting) return null;
  const date = evidenceDateFromValue(scalar(posting.datePosted), now)
    ?? evidenceDateFromValue(scalar(posting.dateModified), now)
    ?? evidenceDateFromValue(scalar(posting.datePublished), now);
  if (!date) return null;
  return {
    title: clip(clean(scalar(posting.title) || scalar(posting.name)), 120),
    date,
    employer: clip(clean(scalar(posting.hiringOrganization)), 80),
    location: jobLocationText(posting.jobLocation),
    summary: clip(plainText(scalar(posting.description)), 220),
  };
}

function generalJsonLdRecord(records: Record<string, unknown>[], now: number): ParsedJobPosting | null {
  for (const record of records) {
    const date = evidenceDateFromValue(scalar(record.dateModified), now) ?? evidenceDateFromValue(scalar(record.datePublished), now);
    if (!date) continue;
    return {
      title: clip(clean(scalar(record.headline) || scalar(record.name)), 120),
      date,
      employer: '',
      location: '',
      summary: clip(plainText(scalar(record.description)), 220),
    };
  }
  return null;
}

function readMeta(root: ReturnType<typeof parseBoundedHtml>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const meta of root.querySelectorAll('meta')) {
    const key = (meta.getAttribute('property') ?? meta.getAttribute('name') ?? meta.getAttribute('http-equiv') ?? meta.getAttribute('itemprop') ?? '').toLowerCase();
    const content = clean(meta.getAttribute('content') ?? '');
    if (key && content && !out[key]) out[key] = content;
  }
  return out;
}

function metaDate(metas: Record<string, string>, now: number): string | null {
  for (const key of META_DATE_KEYS) {
    const date = evidenceDateFromValue(metas[key] ?? '', now);
    if (date) return date;
  }
  return null;
}

function timeDate(root: ReturnType<typeof parseBoundedHtml>, now: number): string | null {
  for (const time of root.querySelectorAll('time')) {
    const date = evidenceDateFromValue(time.getAttribute('datetime') ?? '', now);
    if (date) return date;
  }
  return null;
}

function pageTitle(root: ReturnType<typeof parseBoundedHtml>, metas: Record<string, string>): string {
  return clip(clean(scalar(metas['og:title']) || root.querySelector('title')?.text || root.querySelector('h1')?.text || ''), 120);
}

function evidenceNote(parsed: ParsedJobPosting | null, metas: Record<string, string>, lines: { title: string; source: string }): string {
  const official = lines.title && lines.title !== lines.source ? lines.title : '';
  const summary = clip(parsed?.summary || plainText(metas['og:description'] ?? metas.description ?? ''), 220);
  const parts = [parsed?.employer, parsed?.location, official, summary].map((part) => clean(part ?? '')).filter(Boolean);
  return clip(parts.length ? parts.join(' — ') : 'Dated page found by the opt-in lookup.', 280);
}

/**
 * Reads a fetched official or employer page and returns a dated evidence entry, or null when the page is not an
 * accepted source or carries no real date on or before now. Parses JSON-LD JobPosting / dated objects first, then
 * article meta tags, then <time datetime>. HTML goes through the bounded sanitizer for the meta and title read.
 */
export function parseDatedSourcePage(html: string, context: DatedSourceContext): LaborMarketEvidence | null {
  const sourceUrl = parseHttpUrl(context.url);
  const credibility = classifyLaborMarketSource(context.url, context.employerUrl ?? '');
  if (!sourceUrl || (credibility !== 'official' && credibility !== 'employer')) return null;
  if (typeof html !== 'string' || html.length > PAGE_LIMITS.maxChars) return null;
  const now = context.now ?? Date.now();
  const records = jsonLdObjects(html);
  const parsed = jobPostingRecord(records, now) ?? generalJsonLdRecord(records, now);
  const root = parseBoundedHtml(html, { limits: PAGE_LIMITS });
  const metas = readMeta(root);
  const date = parsed?.date ?? metaDate(metas, now) ?? timeDate(root, now);
  if (!date) return null;
  const host = sourceUrl.hostname.toLowerCase().replace(/^www\./, '');
  const siteName = clean(scalar(metas['og:site_name']));
  const source = credibility === 'official' ? (siteName || host) : (parsed?.employer || siteName || host);
  const title = parsed?.title || pageTitle(root, metas);
  const clippedSource = clip(source || host, 100);
  const note = evidenceNote(parsed, metas, { title, source: clippedSource });
  return { source: clippedSource, url: sourceUrl.toString(), date, credibility, note };
}
