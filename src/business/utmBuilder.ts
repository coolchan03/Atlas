/**
 * Lightweight campaign/UTM link builder and monthly snapshot. Pure: it builds links with the five standard
 * UTM fields and totals only numbers the person enters. It never fetches short links or estimates missing data.
 */

export interface UtmInput {
  baseUrl: string;
  source: string;
  medium: string;
  campaign: string;
  term?: string;
  content?: string;
}

export interface UtmResult {
  url: string;
  params: Record<string, string>;
}

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** UTM values are lower-case with spaces and unsafe runs turned into single hyphens. */
export function normalizeUtmValue(value: string): string {
  return clean(value).toLowerCase().replace(/[^a-z0-9._~-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/** Builds a campaign URL, keeping any existing query text and replacing only the UTM fields. Throws on bad input. */
export function buildUtmUrl(input: UtmInput): UtmResult {
  const base = clean(input.baseUrl);
  if (!base) throw new Error('Enter the page address to tag, for example https://example.com/offer.');
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new Error('The page address must be a full web address starting with https:// or http://.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('The page address must start with https:// or http://.');
  const source = normalizeUtmValue(input.source);
  const medium = normalizeUtmValue(input.medium);
  const campaign = normalizeUtmValue(input.campaign);
  const missing: string[] = [];
  if (!source) missing.push('source');
  if (!medium) missing.push('medium');
  if (!campaign) missing.push('campaign');
  if (missing.length) throw new Error(`Missing campaign field${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`);
  const params: Record<string, string> = { utm_source: source, utm_medium: medium, utm_campaign: campaign };
  const term = normalizeUtmValue(input.term ?? '');
  const content = normalizeUtmValue(input.content ?? '');
  if (term) params.utm_term = term;
  if (content) params.utm_content = content;
  for (const key of Object.keys(params)) parsed.searchParams.set(key, params[key]);
  return { url: parsed.toString(), params };
}

export interface MonthlySnapshotInput {
  month: string;
  postsPublished?: number;
  leads?: number;
  replies?: number;
  meetings?: number;
  proposals?: number;
  signedWork?: number;
  revenueCents?: number;
  adSpendCents?: number;
}

export interface MonthlySnapshot {
  month: string;
  activity: { postsPublished: number | null; leads: number | null; replies: number | null; meetings: number | null; proposals: number | null };
  outcomes: { signedWork: number | null; revenueCents: number | null; adSpendCents: number | null; revenueMinusAdSpendCents: number | null };
  rates: { leadToMeeting: number | null; meetingToSigned: number | null };
  missing: string[];
  lines: string[];
}

const countOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);

/**
 * Monthly activity and outcomes from numbers the person enters. Missing values stay null and are named;
 * no rate is calculated unless both its numbers were entered (a zero denominator stays null).
 */
export function buildMonthlySnapshot(input: MonthlySnapshotInput): MonthlySnapshot {
  const month = clean(input.month);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('month must be in YYYY-MM form, for example 2026-12.');
  const postsPublished = countOrNull(input.postsPublished);
  const leads = countOrNull(input.leads);
  const replies = countOrNull(input.replies);
  const meetings = countOrNull(input.meetings);
  const proposals = countOrNull(input.proposals);
  const signedWork = countOrNull(input.signedWork);
  const revenueCents = countOrNull(input.revenueCents);
  const adSpendCents = countOrNull(input.adSpendCents);
  const revenueMinusAdSpendCents = revenueCents !== null && adSpendCents !== null ? revenueCents - adSpendCents : null;
  const rate = (top: number | null, bottom: number | null): number | null =>
    top !== null && bottom !== null && bottom > 0 ? Number((top / bottom).toFixed(2)) : null;
  const activity = { postsPublished, leads, replies, meetings, proposals };
  const outcomes = { signedWork, revenueCents, adSpendCents, revenueMinusAdSpendCents };
  const rates = { leadToMeeting: rate(meetings, leads), meetingToSigned: rate(signedWork, meetings) };
  const missing = (Object.entries({ ...activity, ...outcomes }) as Array<[string, number | null]>).filter(([, v]) => v === null).map(([k]) => k);
  const money = (cents: number | null): string => (cents === null ? 'not entered' : `${(cents / 100).toFixed(2)}`);
  const pct = (r: number | null): string => (r === null ? 'not available' : `${Math.round(r * 100)}%`);
  const lines = [
    `Month ${month}: ${postsPublished ?? 0} post${postsPublished === 1 ? '' : 's'} recorded, ${leads ?? 0} lead${leads === 1 ? '' : 's'}, ${meetings ?? 0} meeting${meetings === 1 ? '' : 's'}, ${signedWork ?? 0} signed.`,
    `Revenue: ${money(revenueCents)}; ad spend: ${money(adSpendCents)}; revenue minus ad spend: ${money(revenueMinusAdSpendCents)}.`,
    `Lead-to-meeting: ${pct(rates.leadToMeeting)}; meeting-to-signed: ${pct(rates.meetingToSigned)}.`,
    ...(missing.length ? [`Not entered yet: ${missing.join(', ')}. These are left blank, not estimated.`] : []),
  ];
  return { month, activity, outcomes, rates, missing, lines };
}
