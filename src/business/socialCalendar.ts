/**
 * Structured social media calendar: platform-specific rows that can be previewed, edited, saved as
 * a UTF-8 CSV and reviewed after a campaign. Exact dates come from the calendar utilities and the
 * holiday database. Posting windows are benchmark starting points unless the owner supplied their
 * own account analytics (see timingGuidance.ts). Captions, formats, hooks and CTAs are varied by
 * platform instead of copying one caption everywhere.
 */
import {
  addDays, diffDays, localTodayIso, requireIsoDate, weekdayIso, weekdayName,
} from '../calendar/gregorian';
import { holidaysBetween, type HolidayOccurrence } from '../calendar/holidays';
import { MARKETING_DISCLAIMER, resolvePlatforms, type PlatformPlaybook } from '../services/tools/businessPlaybook';
import { sanitizeBusinessProfile, splitProfileList, type BusinessProfile } from './businessProfile';
import { resolveTimingSource, timingReferenceText, type TimingSource } from './timingGuidance';
import type { SocialCalendarRow } from './socialCalendarCsv';

export { SOCIAL_CALENDAR_CSV_COLUMNS, type SocialCalendarRow } from './socialCalendarCsv';

export interface SocialCalendarOptions {
  /** First day in YYYY-MM-DD form (default today). */
  startDate?: string;
  /** Last day in YYYY-MM-DD form. When omitted, weeks (default 4) sets the range. */
  endDate?: string;
  weeks?: number;
  /** Comma separated platform names or ids. Defaults to the profile's platforms or instagram, facebook, linkedin. */
  platforms?: string;
  /** Posts per week for each platform, 1-7 (default 3, or 2 for email and Google Business Profile). */
  postsPerWeek?: number;
  /** Alias for postsPerWeek. */
  cadence?: number;
  /** Content pillars; defaults to each platform's own content mix. */
  pillars?: string[] | string;
  /** Campaign objective or measurable goal. */
  objective?: string;
  goal?: string;
  audience?: string;
  /** Brand voice the drafts should follow, for example "warm and plain-spoken". Defaults to the profile's brandVoice. */
  voice?: string;
  /** Alias for voice. */
  brandVoice?: string;
  segment?: string;
  niche?: string;
  region?: string;
  timezone?: string;
  /** Include relevant seasonal hooks (default true). */
  includeHolidays?: boolean;
  holidays?: boolean;
  /** Owner-provided account analytics. Takes priority over benchmark windows. */
  analytics?: string;
  profile?: Partial<BusinessProfile> | BusinessProfile;
}

export interface SocialCalendarResult {
  rows: SocialCalendarRow[];
  startDate: string;
  endDate: string;
  weeks: number;
  platforms: string[];
  timezone: string;
  timing: TimingSource[];
  notes: string[];
}

const DAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function postingDays(platform: PlatformPlaybook, postsPerWeek: number): number[] {
  const wanted = platform.bestDays.map((day) => DAY_INDEX[day]).filter((value) => value !== undefined);
  const fallback = [2, 4, 3, 0, 5, 1, 6];
  const picked: number[] = [];
  for (const day of [...wanted, ...fallback]) {
    if (!picked.includes(day)) picked.push(day);
    if (picked.length >= postsPerWeek) break;
  }
  return picked.slice(0, postsPerWeek);
}

const cleanPillar = (text: string): string => text.replace(/\([^)]*\)/g, '').split(':')[0].trim();

function tagWords(...parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    for (const word of part.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)) {
      if (word.length >= 3 && !out.includes(word)) out.push(word);
    }
  }
  return out;
}

function hashtagsFor(platformId: string, args: { subject: string; audience: string; pillar: string }): string {
  const words = tagWords(args.subject, args.audience, args.pillar);
  const count: Record<string, number> = { instagram: 4, tiktok: 3, linkedin: 2, x: 1, facebook: 1, youtube: 2, pinterest: 3, threads: 2, reddit: 0, email: 0, google_business: 0 };
  const n = count[platformId] ?? 2;
  const tags = [...new Set(words)].slice(0, n).map((word) => `#${word}`);
  return tags.join(' ');
}

const FUNNEL_STAGES = ['awareness', 'consideration', 'conversion'] as const;
type FunnelStage = (typeof FUNNEL_STAGES)[number];

function ctaFor(platformId: string, args: { stage: FunnelStage; goal: string; subject: string }): string {
  const { stage, goal, subject } = args;
  const ask = goal ? `tied to the goal (${goal})` : `for ${subject}`;
  if (platformId === 'reddit') {
    return stage === 'conversion' ? 'Answer questions in the comments; mention the business only when it is directly useful.' : 'Ask for the community\'s experience; do not drop a link.';
  }
  if (platformId === 'email') {
    return stage === 'conversion' ? `One clear reply or booking link ${ask}.` : `Invite a reply with one question ${ask}.`;
  }
  if (stage === 'awareness') return `Save this or follow for more practical ${subject} tips.`;
  if (stage === 'consideration') return `Send this to someone who needs it, or comment with your question ${ask}.`;
  return platformId === 'linkedin' || platformId === 'facebook' || platformId === 'google_business'
    ? `Message or call us to take the next step ${ask}.`
    : `Tap the link in bio or message us to take the next step ${ask}.`;
}

function hookFor(platformId: string, args: { variant: number; subject: string; audience: string; pillar: string }): string {
  const { variant, subject, audience, pillar } = args;
  const hooks: Record<string, string[]> = {
    instagram: [`Stop scrolling: one simple ${subject} fix for ${audience}.`, `Save this before your next ${subject} decision.`, `What most ${audience} miss about ${pillar.toLowerCase()}.`],
    tiktok: [`Watch this before you spend money on ${subject}.`, `Three seconds to see why ${pillar.toLowerCase()} matters.`, `POV: you are one of ${audience} and ${subject} feels confusing.`],
    facebook: [`Local note for ${audience}: ${pillar.toLowerCase()}.`, `A quick question for ${audience} about ${subject}.`, `Behind the scenes of how we handle ${subject}.`],
    linkedin: [`What I keep seeing ${audience} get wrong about ${subject}.`, `A practical lesson on ${pillar.toLowerCase()}.`, `One question worth asking before you choose ${subject}.`],
    x: [`A short thread-style tip on ${subject}:`, `${audience}: check this before your next ${subject} step.`, `Most ${subject} advice skips ${pillar.toLowerCase()}.`],
    youtube: [`How ${audience} can get started with ${subject}`, `${pillar}: a step-by-step ${subject} walkthrough`, `What to know before you buy ${subject}`],
    pinterest: [`${pillar}: a simple ${subject} checklist for ${audience}`, `${subject} ideas that save time`, `Step-by-step ${subject} guide`],
    threads: [`Honest question for ${audience} about ${subject}:`, `One small ${subject} habit that helps:`, `Unpopular opinion about ${pillar.toLowerCase()}?`],
    reddit: [`What actually worked when we looked at ${subject}`, `A plain checklist for ${pillar.toLowerCase()}`, `Lessons from real ${subject} questions`],
    email: [`Subject: A quicker way to handle ${subject}`, `Subject: ${pillar} — one tip for ${audience}`, `Subject: Before your next ${subject} step`],
    google_business: [`Update: ${pillar} for ${audience}`, `Now helping ${audience} with ${subject}`, `A quick tip about ${subject}`],
  };
  const list = hooks[platformId] ?? hooks.instagram;
  return list[variant % list.length];
}

function visualFor(platformId: string, args: { format: string; pillar: string; subject: string; visualDirection: string }): string {
  const { format, pillar, subject, visualDirection } = args;
  const style = visualDirection || 'clean, real photos, brand colours, readable text';
  const shape: Record<string, string> = {
    instagram: '4:5 or 1:1 image or Reel cover', tiktok: '9:16 vertical video, hook on screen in the first 2 seconds',
    facebook: '1.91:1 photo or short video', linkedin: '1:1 or 1.91:1 simple graphic', x: '16:9 simple graphic or chart',
    youtube: '16:9 thumbnail with a short readable title', pinterest: '2:3 vertical pin with a headline',
    threads: '1:1 photo with short overlay text', reddit: 'plain useful diagram or checklist image, no ad styling',
    email: '600px wide header image with short alt text', google_business: '4:3 real photo of the team, place or result',
  };
  return `${shape[platformId] ?? 'clean 1:1 image'}: ${format} about ${pillar.toLowerCase()} for ${subject}. Style: ${style}.`;
}

function platformCaption(platformId: string, args: { format: string; pillar: string; subject: string; audience: string; area: string; hook: string; cta: string; tags: string }): string {
  const { format, pillar, subject, audience, area, cta, tags } = args;
  const body: Record<string, string> = {
    instagram: `${args.hook}\n\n${pillar}: here is one practical step for ${audience} working on ${subject}. Keep it simple and check it against your own situation.\n\n${cta}\n\n${tags}`,
    tiktok: `${args.hook}\n\nOn-screen text: ${format} — ${pillar}.\nSay: "Here is the one thing to try first with ${subject}."\n\n${cta} ${tags}`,
    facebook: `${args.hook}\n\nWe help people in ${area} with ${subject}. Today's ${format.toLowerCase()} covers ${pillar.toLowerCase()} in plain words.\n\n${cta} ${tags}`,
    linkedin: `${args.hook}\n\nA pattern we notice with ${audience}: ${pillar.toLowerCase()} is often the step that gets skipped. Start with one clear action, measure it, then improve it.\n\n${cta}\n\n${tags}`,
    x: `${args.hook} ${pillar}: one small step beats a big overhaul. ${cta} ${tags}`.trim(),
    youtube: `${args.hook}\n\nIn this ${format.toLowerCase()}, we explain ${pillar.toLowerCase()} for ${audience} in plain steps. No jargon, no inflated promises.\n\n${cta}\n\n${tags}`,
    pinterest: `${args.hook}\n\nSave this ${subject} guide for ${audience}. Includes a ${format.toLowerCase()} on ${pillar.toLowerCase()}.\n\n${cta}\n\n${tags}`,
    threads: `${args.hook}\n\nWhat works for you when it comes to ${pillar.toLowerCase()} for ${subject}? ${cta} ${tags}`,
    reddit: `${args.hook}\n\nDetails: what we see with ${subject} for ${audience}, and the one step that usually helps first. Happy to answer follow-up questions. No promotion, just the checklist.\n\n${cta}`,
    email: `${args.hook}\n\nHi,\n\nOne idea for ${audience} this week: ${pillar.toLowerCase()} for ${subject}.\n\n${cta}\n\nReply if you want a second opinion; a person reads every reply.`,
    google_business: `${args.hook}\n\n${pillar}: a practical note for ${audience} in ${area} about ${subject}.\n\n${cta}`,
  };
  const text = body[platformId] ?? body.instagram;
  return platformId === 'x' ? text.slice(0, 280) : text;
}

function holidayRelevant(holiday: HolidayOccurrence, region: string, profile: BusinessProfile): boolean {
  if (!['retail', 'marketing', 'public', 'observance'].includes(holiday.category)) return false;
  if (!['global', region].includes(holiday.region)) return false;
  const brandText = `${profile.services.join(' ')} ${profile.brandVoice} ${profile.exclusions.join(' ')}`.toLowerCase();
  return !brandText.includes('no holiday') && !brandText.includes('do not use holiday');
}

function pickHolidayRows(rows: SocialCalendarRow[], args: { startIso: string; endIso: string; region: string; profile: BusinessProfile }): SocialCalendarRow[] {
  const { startIso, endIso, region, profile } = args;
  let holidays: HolidayOccurrence[] = [];
  try {
    holidays = holidaysBetween(startIso, endIso, { region: region === 'all' ? 'global' : region, excludeMonthLong: true });
  } catch {
    holidays = [];
  }
  const chosen: HolidayOccurrence[] = [];
  const seen = new Set<string>();
  for (const holiday of holidays) {
    if (chosen.length >= 3) break;
    if (seen.has(holiday.name) || !holidayRelevant(holiday, region, profile)) continue;
    seen.add(holiday.name);
    chosen.push(holiday);
  }
  const used = new Set<SocialCalendarRow>();
  for (const holiday of chosen) {
    const candidates = rows
      .filter((row) => !used.has(row))
      .map((row) => ({ row, delta: Math.abs(diffDays(row.date, holiday.date)) }))
      .filter((item) => item.delta <= 2)
      .sort((a, b) => a.delta - b.delta);
    const pick = candidates[0]?.row;
    if (!pick) continue;
    used.add(pick);
    pick.hook = `${pick.hook} Optional seasonal angle: ${holiday.name}.`;
    pick.source_or_claim = `${pick.source_or_claim} | Holiday date: ${holiday.name} ${holiday.date} (Atlantis holiday database; optional seasonal angle, use only if it fits the brand).`;
  }
  return rows;
}

function normalizePillars(input: SocialCalendarOptions['pillars'], platform: PlatformPlaybook): string[] {
  const given = Array.isArray(input) ? input : splitProfileList(String(input ?? ''));
  const clean = given.map(cleanPillar).filter(Boolean);
  if (clean.length) return clean;
  const fromPlatform = [...new Set(platform.contentMix.map(cleanPillar).filter(Boolean))];
  return fromPlatform.length ? fromPlatform : ['Practical tips'];
}

/** Builds structured, platform-specific calendar rows with exact dates and honest timing labels. */
// eslint-disable-next-line complexity -- one pass over platforms and dates; each platform's content comes from small helpers.
export function buildSocialCalendarRows(options: SocialCalendarOptions = {}): SocialCalendarResult {
  const profile = sanitizeBusinessProfile(options.profile);
  const rawStart = String(options.startDate ?? '').trim() || localTodayIso();
  const startIso = rawStart.toLowerCase() === 'today' ? localTodayIso() : rawStart;
  requireIsoDate(startIso);
  const rawEnd = String(options.endDate ?? '').trim();
  let endIso: string;
  let weeks: number;
  if (rawEnd) {
    requireIsoDate(rawEnd);
    if (diffDays(startIso, rawEnd) < 0) throw new Error('The end date must be on or after the start date.');
    if (diffDays(startIso, rawEnd) > 91) throw new Error('Choose a date range of 12 weeks or less.');
    endIso = rawEnd;
    weeks = Math.ceil((diffDays(startIso, endIso) + 1) / 7);
  } else {
    weeks = Math.max(1, Math.min(12, Math.trunc(Number(options.weeks) || 4)));
    endIso = addDays(startIso, weeks * 7 - 1);
  }
  const platformText = String(options.platforms ?? '').trim() || profile.platforms.join(', ') || 'instagram, facebook, linkedin';
  const platforms = resolvePlatforms(platformText);
  const timezone = String(options.timezone ?? '').trim() || profile.timezone || 'local time (not set)';
  const region = String(options.region ?? '').trim() || 'all';
  const audience = String(options.audience ?? options.segment ?? '').trim() || profile.idealClients[0] || 'General audience';
  const goal = String(options.objective ?? options.goal ?? '').trim() || profile.goals[0] || '';
  const voice = String(options.voice ?? options.brandVoice ?? '').trim() || profile.brandVoice;
  const subject = String(options.niche ?? '').trim() || profile.services[0] || profile.businessName || 'your service';
  const area = profile.serviceArea || 'your area';
  const analytics = String(options.analytics ?? '').trim() || profile.analyticsNotes;
  const requestedCadence = Number(options.postsPerWeek ?? options.cadence);
  const rows: SocialCalendarRow[] = [];

  platforms.forEach((platform, platformIndex) => {
    const perWeek = Number.isFinite(requestedCadence) && requestedCadence > 0
      ? Math.max(1, Math.min(7, Math.round(requestedCadence)))
      : (platform.id === 'google_business' || platform.id === 'email' ? 2 : 3);
    const days = postingDays(platform, perWeek);
    const pillars = normalizePillars(options.pillars, platform);
    const timing = timingReferenceText(platform.name, { timezone, region, audience, analytics });
    let postIndex = 0;
    for (let weekIndex = 0; weekIndex < weeks; weekIndex += 1) {
      const weekStart = addDays(startIso, weekIndex * 7);
      for (const day of days) {
        const delta = (day - weekdayIso(weekStart) + 7) % 7;
        const date = addDays(weekStart, delta);
        if (date < startIso || date > endIso) continue;
        const index = postIndex + platformIndex;
        const stage = FUNNEL_STAGES[(postIndex + platformIndex) % FUNNEL_STAGES.length];
        const pillar = pillars[postIndex % pillars.length];
        const format = platform.formats[index % platform.formats.length];
        const time = platform.bestTimes[index % platform.bestTimes.length];
        const hook = hookFor(platform.id, { variant: index, subject, audience, pillar });
        const cta = ctaFor(platform.id, { stage, goal, subject });
        const tags = hashtagsFor(platform.id, { subject, audience, pillar });
        const caption = platformCaption(platform.id, { format, pillar, subject, audience, area, hook, cta, tags });
        const claimParts: string[] = [];
        if (voice) claimParts.push(`Brand voice: ${voice}`);
        if (profile.canClaim) claimParts.push(`Allowed claim from Business Profile: ${profile.canClaim}`);
        if (profile.cannotClaim) claimParts.push(`Do not claim: ${profile.cannotClaim}`);
        if (!claimParts.length) claimParts.push('Original practical advice based on the saved service description; no external statistic, client result or testimonial claimed.');
        claimParts.push(`Timing basis: ${timing}.`);
        rows.push({
          date,
          day: weekdayName(date),
          local_time: time,
          timezone,
          platform: platform.name,
          audience_segment: audience,
          content_pillar: pillar,
          funnel_stage: stage,
          format,
          hook,
          caption,
          call_to_action: cta,
          visual_prompt: visualFor(platform.id, { format, pillar, subject, visualDirection: profile.visualDirection }),
          hashtags: tags,
          source_or_claim: claimParts.join(' | '),
          status: 'draft',
          results_to_review: '',
        });
        postIndex += 1;
      }
    }
  });

  rows.sort((a, b) => (a.date === b.date ? platforms.findIndex((p) => p.name === a.platform) - platforms.findIndex((p) => p.name === b.platform) : a.date < b.date ? -1 : 1));
  const includeHolidays = options.includeHolidays ?? options.holidays ?? true;
  if (includeHolidays) pickHolidayRows(rows, { startIso, endIso, region, profile });

  const timing = platforms.map((platform) => resolveTimingSource(platform.name, { timezone, region, audience, analytics }));
  const notes = [
    MARKETING_DISCLAIMER,
    `Time zone used for every local_time value: ${timezone}. Region used for seasonal hooks: ${region}.`,
    ...(voice ? [`Brand voice used for every draft: ${voice}. Audience: ${audience}.`] : []),
    analytics.trim()
      ? 'Timing basis: the owner-provided account analytics come first; benchmark windows are only a fallback.'
      : 'Timing basis: benchmark starting points only (no account analytics were provided). Test them against your own numbers.',
    'Review the captions and claims before posting. Nothing here is sent or posted by Atlantis.',
  ];
  return { rows, startDate: startIso, endDate: endIso, weeks, platforms: platforms.map((p) => p.name), timezone, timing, notes };
}

/** Replaces calendar rows after an edit, keeping the exact column set and trimming nothing the owner typed. */
export function updateCalendarRow(
  rows: readonly SocialCalendarRow[],
  index: number,
  patch: Partial<SocialCalendarRow>,
): SocialCalendarRow[] {
  return rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
}

/** Parses the first number in an owner-entered result (for example "120 saves, 8 clicks" -> 120). */
export function firstMetricNumber(text: string): number | null {
  const match = /(-?\d[\d,]*(?:\.\d+)?)\s*([kKmM])?/.exec(text);
  if (!match) return null;
  const base = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(base)) return null;
  const suffix = match[2]?.toLowerCase();
  return suffix === 'k' ? base * 1000 : suffix === 'm' ? base * 1_000_000 : base;
}

export interface CampaignReviewResult {
  reviewedRows: number;
  suggestions: string[];
}

function average(nums: number[]): number {
  return nums.reduce((sum, n) => sum + n, 0) / Math.max(1, nums.length);
}

function bestAndWorst(groups: Map<string, number[]>): { best: string; bestAvg: number; worst: string; worstAvg: number } | null {
  const scored = [...groups.entries()].filter(([, nums]) => nums.length > 0).map(([label, nums]) => ({ label, avg: average(nums) }));
  if (scored.length < 2) return null;
  scored.sort((a, b) => b.avg - a.avg);
  const best = scored[0];
  const worst = scored[scored.length - 1];
  if (best.avg === worst.avg) return null;
  return { best: best.label, bestAvg: best.avg, worst: worst.label, worstAvg: worst.avg };
}

/**
 * Compares scheduled time and format with the owner's own results (results_to_review) and suggests
 * controlled adjustments: repeat what worked, test one variable at a time. Never promises reach or leads.
 */
export function afterCampaignReview(rows: readonly SocialCalendarRow[]): CampaignReviewResult {
  const withNotes = rows.filter((row) => row.results_to_review.trim().length > 0);
  if (!withNotes.length) {
    return {
      reviewedRows: 0,
      suggestions: ['No results entered yet. Add what you saw for each post under "Results to review" (for example saves, clicks, replies or bookings), then run the review again. No adjustments are suggested without your numbers.'],
    };
  }
  const suggestions: string[] = [];
  const byPlatform = new Map<string, SocialCalendarRow[]>();
  for (const row of withNotes) byPlatform.set(row.platform, [...(byPlatform.get(row.platform) ?? []), row]);
  for (const [platform, platformRows] of byPlatform) {
    const numeric = platformRows.filter((row) => firstMetricNumber(row.results_to_review) !== null);
    if (!numeric.length) {
      suggestions.push(`${platform}: you entered notes for ${platformRows.length} post${platformRows.length === 1 ? '' : 's'} without a number. Keep the format and time that got the clearest response, and write one number next time (saves, clicks, replies or bookings).`);
      continue;
    }
    const byFormat = new Map<string, number[]>();
    const byTime = new Map<string, number[]>();
    for (const row of numeric) {
      const value = firstMetricNumber(row.results_to_review) as number;
      byFormat.set(row.format, [...(byFormat.get(row.format) ?? []), value]);
      byTime.set(row.local_time, [...(byTime.get(row.local_time) ?? []), value]);
    }
    const format = bestAndWorst(byFormat);
    if (format) {
      suggestions.push(`${platform}: your entered numbers were higher for ${format.best} (average ${Math.round(format.bestAvg)}) than for ${format.worst} (average ${Math.round(format.worstAvg)}). Consider repeating ${format.best} and testing one other format in the same slot.`);
    }
    const time = bestAndWorst(byTime);
    if (time) {
      suggestions.push(`${platform}: your entered numbers were higher at ${time.best} (average ${Math.round(time.bestAvg)}) than at ${time.worst} (average ${Math.round(time.worstAvg)}). Consider keeping ${time.best} and moving one post at a time to test a change.`);
    }
    if (!format && !time) {
      suggestions.push(`${platform}: your entered numbers do not yet show a clear difference by time or format. Keep the schedule steady for 2-4 more weeks before changing it.`);
    }
  }
  suggestions.push('Use only your own entered numbers: test one variable at a time (time or format, not both), and compare at least 2-4 weeks before changing the plan. These are controlled suggestions, not a forecast of reach or leads.');
  return { reviewedRows: withNotes.length, suggestions };
}
