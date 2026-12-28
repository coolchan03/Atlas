/**
 * Candidate job-search sources (audit handoff Part 2, section 1).
 *
 * Every source in the supplied list starts unconfirmed: a search result alone does not show that a board is
 * available, current or relevant. The person confirms each source before queries are built for it. Employer
 * career pages and authorized applicant portals are always allowed as a destination for an application.
 */
import type { ApplicationChannel, WebSearchHit } from './searchTypes';

export type SourceGroup =
  | 'direct-employer'
  | 'direct-listing'
  | 'other-platform'
  | 'public-sector'
  | 'lead-board';

export interface JobSource {
  id: string;
  group: SourceGroup;
  label: string;
  /** Host suffixes. Empty for a pattern source (an employer's own career site). */
  domains: string[];
  /** True only when the person confirmed the source is available and relevant. */
  confirmed: boolean;
  /** True for an employer's own career pages (a pattern, not one fixed domain). */
  employerSite?: boolean;
  description?: string;
}

export const SOURCE_GROUP_LABELS: Record<SourceGroup, string> = {
  'direct-employer': 'Direct employer career pages',
  'direct-listing': 'Direct listing boards',
  'other-platform': 'Other hiring platforms',
  'public-sector': 'Public sector',
  'lead-board': 'Accounting, data and remote lead boards',
};

interface SourceSeed {
  id: string;
  group: SourceGroup;
  label: string;
  domains?: string[];
  employerSite?: boolean;
  description?: string;
}

const SEEDS: SourceSeed[] = [
  { id: 'employer-careers', group: 'direct-employer', label: 'Employer career pages', domains: [], employerSite: true, description: 'The employer’s own site or its authorized application portal.' },
  { id: 'ashby', group: 'direct-listing', label: 'Ashby', domains: ['jobs.ashbyhq.com'] },
  { id: 'greenhouse-boards', group: 'direct-listing', label: 'Greenhouse job boards', domains: ['job-boards.greenhouse.io', 'boards.greenhouse.io'] },
  { id: 'lever', group: 'direct-listing', label: 'Lever', domains: ['jobs.lever.co'] },
  { id: 'workable', group: 'direct-listing', label: 'Workable', domains: ['apply.workable.com'] },
  { id: 'workday', group: 'other-platform', label: 'Workday', domains: ['myworkdayjobs.com'] },
  { id: 'smartrecruiters', group: 'other-platform', label: 'SmartRecruiters', domains: ['jobs.smartrecruiters.com'] },
  { id: 'icims', group: 'other-platform', label: 'iCIMS', domains: ['icims.com'] },
  { id: 'governmentjobs', group: 'public-sector', label: 'GovernmentJobs', domains: ['governmentjobs.com'] },
  { id: 'usajobs', group: 'public-sector', label: 'USAJOBS', domains: ['usajobs.gov'] },
  { id: 'agency-websites', group: 'public-sector', label: 'Agency websites', domains: [], description: 'A public agency’s own careers page.' },
  { id: 'auditfriendly', group: 'lead-board', label: 'AuditFriendly', domains: ['auditfriendly.co'] },
  { id: 'dataanalystjobs', group: 'lead-board', label: 'Data Analyst Jobs', domains: ['dataanalystjobs.io'] },
  { id: 'careerhound', group: 'lead-board', label: 'CareerHound', domains: ['careerhound.io'] },
  { id: 'woodyjobs', group: 'lead-board', label: 'Woody Jobs', domains: ['woodyjobs.com'] },
  { id: 'bestpmjobs', group: 'lead-board', label: 'Best PM Jobs', domains: ['bestpmjobs.com'] },
  { id: 'uiuxjobsboard', group: 'lead-board', label: 'UI/UX Jobs Board', domains: ['uiuxjobsboard.com'] },
  { id: 'techsalesjobs', group: 'lead-board', label: 'Tech Sales Jobs', domains: ['techsalesjobs.org'] },
  { id: 'venturecapitalcareers', group: 'lead-board', label: 'Venture Capital Careers', domains: ['venturecapitalcareers.com'] },
  { id: 'nextaijobs', group: 'lead-board', label: 'Next AI Jobs', domains: ['nextaijobs.com'] },
  { id: 'weloveproduct', group: 'lead-board', label: 'We Love Product', domains: ['weloveproduct.co'] },
];

/** The catalog with every candidate source unconfirmed. Copy it before changing a confirmation. */
export function defaultSourceCatalog(): JobSource[] {
  return SEEDS.map((seed) => ({
    id: seed.id,
    group: seed.group,
    label: seed.label,
    domains: [...(seed.domains ?? [])],
    confirmed: false,
    ...(seed.employerSite ? { employerSite: true } : {}),
    ...(seed.description ? { description: seed.description } : {}),
  }));
}

/** Marks one source confirmed or unconfirmed. Returns a new catalog; never changes the input. */
export function setSourceConfirmed(catalog: JobSource[], id: string, confirmed: boolean): JobSource[] {
  return catalog.map((source) => (source.id === id ? { ...source, confirmed } : source));
}

/** Confirms several sources at once (for example after the person checked them). */
export function confirmSources(catalog: JobSource[], ids: string[]): JobSource[] {
  const wanted = new Set(ids);
  return catalog.map((source) => ({ ...source, confirmed: wanted.has(source.id) }));
}

/** Only sources the person confirmed, in catalog order. */
export function enabledSources(catalog: JobSource[]): JobSource[] {
  return catalog.filter((source) => source.confirmed);
}

/** Sources that can carry a domain query (`site:domain ...`). */
export function sourcesWithDomains(catalog: JobSource[]): JobSource[] {
  return catalog.filter((source) => source.confirmed && source.domains.length > 0);
}

const hostOf = (url: string): string => {
  try {
    return new URL(url.trim()).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

const hostMatches = (host: string, domain: string): boolean => {
  const d = domain.toLowerCase();
  return host === d || host.endsWith(`.${d}`);
};

/** The catalog source that owns a URL, if any (confirmed or not). */
export function sourceForUrl(url: string, catalog: JobSource[] = defaultSourceCatalog()): JobSource | undefined {
  const host = hostOf(url);
  if (!host) return undefined;
  return catalog.find((source) => source.domains.some((domain) => hostMatches(host, domain)));
}

const TRACKING_PARAMS = /^(utm_.*|ref|refid|source|src|gh_src|lever-source|lever-origin|sourceType|jobBoardSource|iis|iisn|rx_cid|rx_aid|fbclid|gclid)$/i;

/** Canonical form of a link for duplicate checks: no tracking parameters, fragment or trailing slash. */
export function canonicalizeUrl(url: string): string {
  const raw = url.trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    parsed.hash = '';
    const keep: string[] = [];
    parsed.searchParams.forEach((value, key) => {
      if (!TRACKING_PARAMS.test(key)) keep.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    });
    const query = keep.sort().join('&');
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.protocol === 'http:' ? 'https:' : parsed.protocol}//${host}${path}${query ? `?${query}` : ''}`;
  } catch {
    return raw;
  }
}

/** True for a link on an employer site (unknown domain that is not a known board) or an authorized ATS portal. */
export function isDirectEmployerSource(source: JobSource | undefined, url?: string): boolean {
  if (source) return source.group === 'direct-employer' || source.group === 'direct-listing' || source.group === 'other-platform';
  if (!url) return false;
  const host = hostOf(url);
  return !!host && !/indeed|linkedin|glassdoor|monster|ziprecruiter|facebook|twitter|reddit/i.test(host);
}

/** Domains known to be third-party boards rather than an employer or authorized portal. */
export const THIRD_PARTY_BOARDS = ['indeed.com', 'linkedin.com', 'glassdoor.com', 'monster.com', 'ziprecruiter.com'];

export function isThirdPartyBoardUrl(url: string): boolean {
  const host = hostOf(url);
  return !!host && THIRD_PARTY_BOARDS.some((domain) => hostMatches(host, domain));
}

const CORPORATE_SUFFIXES = /\b(?:inc|incorporated|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|gmbh|lp|llp|pc|pa)\b\.?/gi;

/** Lower-case employer name with punctuation and company suffixes removed, for comparisons. */
export function normalizeEmployer(value: string): string {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  return clean.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(CORPORATE_SUFFIXES, ' ').replace(/\s+/g, ' ').trim();
}

/** Lower-case job title with punctuation removed, for comparisons. */
export function normalizeTitle(value: string): string {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  return clean.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Channel for an application link: employer site, an authorized applicant portal, or a third-party board. */
export function channelForUrl(url: string, catalog: JobSource[] = []): ApplicationChannel {
  if (!url) return 'unknown';
  if (isThirdPartyBoardUrl(url)) return 'third-party-board';
  const list = catalog.length ? catalog : defaultSourceCatalog();
  const source = sourceForUrl(url, list);
  if (source?.group === 'direct-employer') return 'employer-portal';
  if (source) return 'authorized-portal';
  if (isDirectEmployerSource(undefined, url)) return 'employer-portal';
  return 'unknown';
}

/** True for an employer page or an authorized applicant portal (not a third-party board). */
export const isDirectChannel = (channel: ApplicationChannel): boolean =>
  channel === 'employer-portal' || channel === 'authorized-portal';

/** Parses the employer and title out of a search result title such as "Role - Employer | Greenhouse". */
export function parseSearchHit(hit: WebSearchHit): { employer: string; title: string } {
  return splitHitTitle(hit.title);
}

/** Splits "Employer hiring Role" or "Role - Employer" style titles. Best effort; later verification confirms it. */
export function splitHitTitle(title: string): { employer: string; title: string } {
  const clean = String(title ?? '').replace(/\s+/g, ' ').trim();
  const suffix = clean.replace(/\s*[|·]\s*(greenhouse|lever|ashby|workable|workday|indeed|linkedin|glassdoor).*$/i, '').trim();
  const at = /^(.{2,90}?)\s+at\s+(.{2,70}?)(?:\s*[-–|].*)?$/i.exec(suffix);
  if (at) return { title: at[1].trim(), employer: at[2].trim() };
  const hiring = /^(.{2,70}?)\s+(?:is\s+)?hiring\s+(.{2,90})$/i.exec(suffix);
  if (hiring) return { employer: hiring[1].trim(), title: hiring[2].trim() };
  const parts = suffix.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    const first = parts[0].trim();
    const last = parts[parts.length - 1].trim();
    if (first.length <= 70 && last.length <= 70) return { title: first, employer: last };
  }
  const comma = suffix.split(/,\s+/);
  if (comma.length >= 2) return { title: comma[0].trim(), employer: comma.slice(1).join(', ').trim() };
  return { title: suffix, employer: '' };
}
