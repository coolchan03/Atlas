/**
 * Business and job leads from public sources only: Reddit's public search listing, Craigslist search pages,
 * Hacker News, Remotive job listings, public search results from social sites (Facebook, LinkedIn and others)
 * and public government or civic meeting pages (meeting minutes, agendas and public notices).
 * No login, no posting, no contact. This file builds the search addresses and reads the results into leads
 * with the source shown. Fetching happens in the caller, so the parts here stay pure and testable.
 */

export type LeadSource = 'reddit' | 'craigslist' | 'hackernews' | 'remotive' | 'web' | 'minutes';
export type LeadAccessScope = 'public-only';

export interface Lead {
  id: string;
  title: string;
  /** Where the post is, so the person can open it themselves. */
  url: string;
  /** Which public source it came from, shown next to the lead. */
  source: LeadSource;
  /** Where it was posted: a subreddit name, a Craigslist area, a company or a social site name. */
  place: string;
  /** A short piece of the public post that matched, when the source gives one. */
  snippet?: string;
  postedAt?: number;
}

export function redditSearchUrl(query: string): string {
  return `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=new&limit=25`;
}

export function craigslistSearchUrl(area: string, query: string): string {
  return `https://${area}.craigslist.org/search/sss?query=${encodeURIComponent(query)}&sort=date`;
}

export function hackerNewsSearchUrl(query: string): string {
  return `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=(story,comment)&hitsPerPage=20`;
}

export function remotiveSearchUrl(query: string): string {
  return `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=20`;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", nbsp: ' ', apos: "'" } as Record<string, string>;

/** Plain text from a small HTML fragment, with common entities decoded. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|#x27|nbsp|apos);/g, (_, code: string) => NAMED[code] ?? ' ')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

const clip = (text: string, n = 240): string => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

interface RedditChild { data?: { id?: string; title?: string; permalink?: string; subreddit?: string; created_utc?: number } }

/** Reads Reddit's listing JSON. Anything that is not a post is skipped, so a changed page never throws. */
export function leadsFromReddit(json: unknown): Lead[] {
  const children = (json as { data?: { children?: RedditChild[] } } | null)?.data?.children ?? [];
  const leads: Lead[] = [];
  for (const child of children) {
    const d = child?.data;
    if (!d?.id || !d.title || !d.permalink) continue;
    leads.push({
      id: `reddit-${d.id}`,
      title: d.title,
      url: `https://www.reddit.com${d.permalink}`,
      source: 'reddit',
      place: d.subreddit ? `r/${d.subreddit}` : 'Reddit',
      postedAt: d.created_utc ? d.created_utc * 1000 : undefined,
    });
  }
  return leads;
}

/** Reads Craigslist search results from its page markup. Rows without a title link are skipped. */
export function leadsFromCraigslist(html: string, area: string): Lead[] {
  const leads: Lead[] = [];
  const row = /<a[^>]+href="(https:\/\/[^"]+\/d\/[^"]+\.html)"[^>]*>([^<]+)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = row.exec(html)) !== null) {
    const url = m[1];
    const title = m[2].trim();
    const id = url.split('/').pop()?.replace('.html', '') ?? url;
    if (!title) continue;
    leads.push({ id: `craigslist-${id}`, title, url, source: 'craigslist', place: area });
  }
  return leads;
}

interface HnHit { objectID?: string; title?: string | null; story_title?: string | null; comment_text?: string | null; created_at_i?: number }

/** Reads Hacker News search hits (stories and comments). Each links to the discussion on Hacker News. */
export function leadsFromHackerNews(json: unknown): Lead[] {
  const hits = (json as { hits?: HnHit[] } | null)?.hits ?? [];
  const leads: Lead[] = [];
  for (const hit of hits) {
    if (!hit?.objectID) continue;
    const text = hit.comment_text ? plainText(hit.comment_text) : '';
    const heading = hit.title ? plainText(hit.title) : (hit.story_title ? plainText(hit.story_title) : '');
    const title = heading || clip(text, 100);
    if (!title) continue;
    leads.push({
      id: `hackernews-${hit.objectID}`,
      title,
      url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
      source: 'hackernews',
      place: 'Hacker News',
      ...(text ? { snippet: clip(text) } : {}),
      postedAt: hit.created_at_i ? hit.created_at_i * 1000 : undefined,
    });
  }
  return leads;
}

interface RemotiveJob { id?: number; title?: string; company_name?: string; url?: string; candidate_required_location?: string; publication_date?: string }

/** Reads Remotive's public remote job list. Jobs without a title or link are skipped. */
export function leadsFromRemotive(json: unknown): Lead[] {
  const jobs = (json as { jobs?: RemotiveJob[] } | null)?.jobs ?? [];
  const leads: Lead[] = [];
  for (const job of jobs) {
    if (!job?.id || !job.title || !job.url) continue;
    const company = job.company_name?.trim() || 'Remotive';
    const location = job.candidate_required_location?.trim() ?? '';
    const posted = job.publication_date ? Date.parse(job.publication_date) : NaN;
    leads.push({
      id: `remotive-${job.id}`,
      title: job.title,
      url: job.url,
      source: 'remotive',
      place: company,
      snippet: clip([company, location].filter(Boolean).join(' · ')),
      ...(Number.isNaN(posted) ? {} : { postedAt: posted }),
    });
  }
  return leads;
}

const PLATFORMS: Array<[RegExp, string]> = [
  [/(^|\.)facebook\.com$/i, 'Facebook'],
  [/(^|\.)reddit\.com$/i, 'Reddit'],
  [/(^|\.)linkedin\.com$/i, 'LinkedIn'],
  [/(^|\.)nextdoor\.com$/i, 'Nextdoor'],
  [/(^|\.)(x|twitter)\.com$/i, 'X'],
  [/(^|\.)indeed\.com$/i, 'Indeed'],
];

/** The social or job site a result comes from, when it is one of the public platforms this app reads. */
export function platformOf(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return PLATFORMS.find(([re]) => re.test(host))?.[1] ?? null;
  } catch {
    return null;
  }
}

function urlId(url: string): string {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i += 1) hash = Math.imul(hash ^ url.charCodeAt(i), 16777619) >>> 0;
  return hash.toString(36);
}

export interface WebHit { title?: string; snippet?: string; url?: string }

/** Turns public web search results from known social or job sites into leads. Results from other sites are skipped. */
export function leadsFromWebResults(results: WebHit[], platforms?: readonly string[]): Lead[] {
  const leads: Lead[] = [];
  for (const result of results) {
    const url = result.url?.trim() ?? '';
    if (!url) continue;
    const place = platformOf(url);
    if (!place || (platforms && !platforms.includes(place))) continue;
    const title = (result.title?.trim() || url).slice(0, 160);
    const snippet = clip((result.snippet ?? '').trim());
    leads.push({
      id: `web-${urlId(url)}`,
      title,
      url,
      source: 'web',
      place,
      ...(snippet ? { snippet } : {}),
    });
  }
  return leads;
}

const MEETING_WORDS = /(minutes|agenda|public notice|notice of (meeting|hearing|request)|request for (proposals?|qualifications?|bids?|information)|\brfp\b|\brfq\b|city council|town council|county (board|commission)|planning commission|board of (supervisors|commissioners|education)|zoning)/i;
const CIVIC_HOSTS = /(legistar\.com|civicplus\.com|granicus\.com|civicweb\.net|municode\.com|boarddocs\.com|primegov\.com|iqm2\.com)$/;
const PLACE_HINT = /(^|[.-])(city|county|town|village|borough|township|parish|council|municipality|municipal)([.-]|$)/;

/** True for a public government or civic meeting site where minutes, agendas and public notices are published. Pure. */
export function isPublicMeetingHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (/\.(gov|mil|us)$/.test(host) || /\.gov\.[a-z]{2}$/.test(host)) return true;
    return CIVIC_HOSTS.test(host) || PLACE_HINT.test(host);
  } catch {
    return false;
  }
}

/** Reads public search results from government or civic pages that mention minutes, agendas, notices or requests. Pure. */
export function leadsFromPublicMeetingResults(results: WebHit[]): Lead[] {
  const leads: Lead[] = [];
  for (const result of results) {
    const url = result.url?.trim() ?? '';
    const title = result.title?.trim() ?? '';
    const snippet = (result.snippet ?? '').trim();
    if (!url || !isPublicMeetingHost(url) || !MEETING_WORDS.test(`${title} ${snippet}`)) continue;
    let place = 'Public meeting';
    try { place = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { /* keep the generic place */ }
    leads.push({
      id: `minutes-${urlId(url)}`,
      title: (title || url).slice(0, 160),
      url,
      source: 'minutes',
      place,
      ...(snippet ? { snippet: clip(snippet) } : {}),
    });
  }
  return leads;
}

/** Stable key for a lead page: ignores scheme, www, tracking query words, hash and a trailing slash, but keeps identifying query words such as id or v. */
export function leadPageKey(url: string): string {
  const clean = String(url ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/#.*$/, '');
  const [base, query = ''] = clean.split('?');
  const kept = query.split('&').filter((part) => part && !/^(utm_[^=]*|fbclid|gclid|mc_[^=]*|ref|source|si)=/.test(part)).join('&');
  return (kept ? `${base}?${kept}` : base).replace(/\/+$/, '');
}

/** Drops duplicates by id or normalized page address, keeps the first and the original order. */
export function uniqueLeads(leads: Lead[]): Lead[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  return leads.filter((l) => {
    const url = leadPageKey(l.url);
    if (seenIds.has(l.id) || (url && seenUrls.has(url))) return false;
    seenIds.add(l.id);
    if (url) seenUrls.add(url);
    return true;
  });
}
