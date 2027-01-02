/* eslint-disable max-lines, complexity, sonarjs/no-nested-template-literals -- platform playbooks and the calendar builder stay together. */
/**
 * Business, marketing and social-media knowledge used by the business_playbook tool and as a reference
 * for the built-in business skills. Posting days and times are practical starting points from common
 * industry benchmarks, not guarantees: audiences, time zones, industries and seasons change results.
 */
import { addDays, localTodayIso, parseIsoDate, requireIsoDate, weekdayIso, weekdayName, MONTH_NAMES } from '../../calendar/gregorian';
import { holidaysBetween, type HolidayOccurrence } from '../../calendar/holidays';
import { timingGuidanceLines, TIMING_BENCHMARK_UPDATED, type TimingOptions } from '../../business/timingGuidance';
import { sanitizeBusinessProfile, type BusinessProfile } from '../../business/businessProfile';

export interface PlatformPlaybook {
  id: string;
  name: string;
  aliases: string[];
  bestDays: string[];
  bestDaysText: string;
  bestTimes: string[];
  postingWindow: string;
  cadence: string;
  formats: string[];
  contentMix: string[];
  tips: string[];
  note: string;
}

export const PLATFORM_PLAYBOOKS: readonly PlatformPlaybook[] = [
  {
    id: 'instagram', name: 'Instagram', aliases: ['ig', 'insta', 'reels', 'stories'],
    bestDays: ['Tue', 'Wed', 'Fri'], bestDaysText: 'Tuesday, Wednesday and Friday (Reels often do well Tuesday, Thursday and Sunday too).',
    bestTimes: ['7:00 AM', '11:00 AM', '1:00 PM', '7:00 PM'], postingWindow: '7-9 AM, 11 AM-1 PM and 7-9 PM local time; Reels often 9 AM-12 PM.',
    cadence: 'Start with 3-5 feed posts per week, 1-3 Reels per week and 3-7 Stories per week.',
    formats: ['Reel', 'Carousel', 'Single photo', 'Story poll'],
    contentMix: ['Educational carousel (how to / tips)', 'Behind-the-scenes Reel', 'Customer result or story', 'Myth vs fact', 'Offer or reminder'],
    tips: ['Put the hook in the first line or first 2 seconds.', 'Use 3-5 specific hashtags, not 30 generic ones.', 'Add alt text and captions; most people watch muted.', 'Reply to comments and DMs within the first hour when possible.'],
    note: 'Instagram is visual-first. Show the product or result; product-only posts usually do better when paired with a person or a useful tip.',
  },
  {
    id: 'tiktok', name: 'TikTok', aliases: ['tik tok', 'tt'],
    bestDays: ['Tue', 'Thu', 'Fri', 'Sat'], bestDaysText: 'Tuesday, Thursday, Friday and Saturday.',
    bestTimes: ['7:00 AM', '12:00 PM', '3:00 PM', '8:00 PM'], postingWindow: '6-10 AM, 2-4 PM and 7-11 PM local time.',
    cadence: 'Start with 3-5 short videos per week; daily can work if you can keep quality. Consistency beats occasional bursts.',
    formats: ['Short tutorial', 'Talking head', 'Before/after', 'Quick tip with text overlay'],
    contentMix: ['Answer one real customer question', 'Show a 30-second process', 'Myth vs fact', 'Behind the scenes', 'Trend adapted to your topic'],
    tips: ['Hook viewers in the first 1-2 seconds with the problem or result.', 'Use on-screen text and a clear spoken description.', 'Keep videos short at first (10-30 seconds); length should match the value.', 'Use relevant sounds and searchable keywords in the caption.'],
    note: 'TikTok can drive fast discovery, but hurts if every video is an ad. Aim to teach or entertain first.',
  },
  {
    id: 'facebook', name: 'Facebook', aliases: ['fb'],
    bestDays: ['Tue', 'Wed', 'Thu'], bestDaysText: 'Tuesday, Wednesday and Thursday; Saturday mornings can work for local businesses.',
    bestTimes: ['8:00 AM', '10:00 AM', '1:00 PM', '3:00 PM'], postingWindow: '8-11 AM and 1-3 PM local time.',
    cadence: 'Start with 2-4 posts per week on your Page, plus active participation in 2-4 relevant Groups.',
    formats: ['Local update', 'Event post', 'Photo album', 'Short video', 'Link post'],
    contentMix: ['Local news or event', 'Customer story or review', 'Helpful tip linked to your service', 'Team or behind-the-scenes photo', 'Community question'],
    tips: ['Facebook Groups are for helping and answers, not drive-by ads; read rules first.', 'Use Facebook Events for local happenings and reply to everyone who says they are going.', 'Keep link previews clean and put the key message in the post text too.', 'Reply to reviews and questions quickly; local trust drives results.'],
    note: 'Facebook is strong for local businesses, events and communities. Do not spam Groups with the same ad.',
  },
  {
    id: 'linkedin', name: 'LinkedIn', aliases: ['li'],
    bestDays: ['Tue', 'Wed', 'Thu'], bestDaysText: 'Tuesday, Wednesday and Thursday mornings.',
    bestTimes: ['8:00 AM', '10:00 AM', '12:00 PM', '5:00 PM'], postingWindow: '8-10 AM, 12 PM and 5-6 PM local time on weekdays.',
    cadence: 'Start with 2-4 posts per week, plus comments on others\' posts.',
    formats: ['Text insight', 'Case study', 'Carousel/document', 'Short video', 'Poll'],
    contentMix: ['Lesson from a client project (with permission)', 'A mistake you see repeatedly and how to fix it', 'Step-by-step checklist', 'Industry observation with a clear opinion', 'Question for peers'],
    tips: ['Write a strong first two lines; only that shows before "see more".', 'Spend 10-15 minutes commenting thoughtfully on others\' posts after posting.', 'Avoid vague corporate language; use specific numbers and lessons.', 'Personal profiles usually reach more people than company pages alone.'],
    note: 'Best for B2B, hiring, partnerships and professional services. Value and a point of view beat press releases.',
  },
  {
    id: 'x', name: 'X (Twitter)', aliases: ['twitter', 'twitter/x', 'tweets', 'x.com'],
    bestDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], bestDaysText: 'Weekdays, Tuesday to Thursday are often strongest.',
    bestTimes: ['8:00 AM', '12:00 PM', '5:00 PM'], postingWindow: '8-10 AM, 12 PM and 5-6 PM local time.',
    cadence: 'Start with 5-10 short posts per week or 1-3 per day when you have something useful to say.',
    formats: ['Short text post', 'Thread', 'Image or chart', 'Question', 'Curated link with your take'],
    contentMix: ['Quick tip', 'Thread breaking down one process', 'Comment on news in your field with your view', 'Customer win', 'Question to the audience'],
    tips: ['One idea per post; threads for a full story.', 'Use replies and quote posts to join conversations.', 'Avoid hashtags in every post; one or two only if relevant.', 'Do not automate repetitive replies.'],
    note: 'Fast-moving; post often and expect a short lifespan. Repost your best ideas later in a new way.',
  },
  {
    id: 'youtube', name: 'YouTube', aliases: ['yt', 'youtube shorts', 'shorts'],
    bestDays: ['Thu', 'Fri', 'Sat'], bestDaysText: 'Thursday, Friday and Saturday; publish 2-3 hours before the peak viewing window.',
    bestTimes: ['2:00 PM', '4:00 PM', '7:00 PM', '9:00 PM'], postingWindow: '2-4 PM and 7-9 PM local time; Friday-Saturday afternoons often do well for long videos.',
    cadence: 'Start with 1 long video per week and 2-3 Shorts per week if you can; a steady schedule matters more than volume.',
    formats: ['Long tutorial', 'How-to', 'Product or service walkthrough', 'Customer story', 'Short clip from a longer video'],
    contentMix: ['Solve one searchable problem', 'Beginner guide', 'Mistake checklist', 'Comparison or buyer guide', 'Behind-the-scenes'],
    tips: ['Title and thumbnail carry most of the click; write the title before filming.', 'Make the first 30 seconds say exactly what the viewer will get.', 'Use chapters and a clear end screen; link to one next step.', 'Shorts can feed viewers to long videos and your site.'],
    note: 'YouTube is a search engine too. Keyword-rich titles and helpful descriptions beat clickbait.',
  },
  {
    id: 'pinterest', name: 'Pinterest', aliases: ['pin', 'pins'],
    bestDays: ['Sat', 'Sun', 'Tue', 'Wed'], bestDaysText: 'Saturday, Sunday, Tuesday and Wednesday.',
    bestTimes: ['8:00 AM', '1:00 PM', '8:00 PM'], postingWindow: '8-11 PM and 1-3 PM local time; evenings tend to work well.',
    cadence: 'Start with 3-5 fresh pins per week (and spread them over days), not dozens of duplicate pins.',
    formats: ['Vertical infographic', 'How-to pin', 'Checklist', 'Product photo with text overlay', 'Idea pin'],
    contentMix: ['Step-by-step guide', 'Seasonal checklist', 'Local guide', 'Product use ideas', 'Inspiration board'],
    tips: ['Make vertical pins (2:3) with a readable headline.', 'Use keywords in the pin title, description and board name.', 'Link every pin to the most relevant page, not only the home page.', 'Pinterest is a long-life planner: seasonal content should go up 30-60 days early.'],
    note: 'Pinterest drives planned purchases and how-to searches; it is more evergreen than other feeds.',
  },
  {
    id: 'threads', name: 'Threads', aliases: ['threads app'],
    bestDays: ['Tue', 'Wed', 'Thu'], bestDaysText: 'Tuesday, Wednesday and Thursday.',
    bestTimes: ['8:00 AM', '12:00 PM', '7:00 PM'], postingWindow: '8-10 AM, 12 PM and 7-9 PM local time.',
    cadence: 'Start with 1 short post per day or 4-5 per week; join conversations in replies.',
    formats: ['Short text post', 'Question', 'Photo with a short caption', 'Conversation starter'],
    contentMix: ['Quick opinion or lesson', 'Question to the audience', 'Behind-the-scenes thought', 'Poll-style prompt', 'Repurposed short video clip'],
    tips: ['Keep it conversational and human.', 'Reply to comments and to relevant posts.', 'Use 1-2 topics/hashtags at most.', 'Reuse the same copy ideas as X and Instagram Stories if useful.'],
    note: 'Threads rewards genuine conversation over polished ads.',
  },
  {
    id: 'reddit', name: 'Reddit', aliases: ['subreddit', 'subreddits', 'r/'],
    bestDays: ['Tue', 'Wed', 'Thu'], bestDaysText: 'Tuesday to Thursday for discussion-heavy posts; check each subreddit\'s activity peaks.',
    bestTimes: ['8:00 AM', '12:00 PM', '1:00 PM'], postingWindow: '8-10 AM and 12-2 PM local time; smaller communities differ.',
    cadence: 'Be a helpful member first. Post occasionally (about 1-2 times per week per community at most) and only when the post genuinely fits.',
    formats: ['Helpful answer', 'Detailed guide', 'Question', 'Transparent case study', 'AMAs if allowed'],
    contentMix: ['Answer an unanswered question completely', 'Share a checklist or template', 'Ask for specific feedback', 'Show real before/after with permission'],
    tips: ['Read the subreddit rules and pinned posts before posting.', 'No link-dropping; ask moderators if promotion is allowed.', 'Disclose your connection to the business.', 'Use search and the community wiki before asking a common question.'],
    note: 'Reddit penalizes self-promotion. Build trust by being useful; occasional honest mentions then work.',
  },
  {
    id: 'email', name: 'Email newsletter', aliases: ['newsletter', 'mailchimp', 'email marketing'],
    bestDays: ['Tue', 'Thu'], bestDaysText: 'Tuesday and Thursday; Wednesday can work for some audiences.',
    bestTimes: ['9:00 AM', '10:00 AM', '1:00 PM'], postingWindow: '9-11 AM local time.',
    cadence: 'Aim for 1 valuable email per week or every two weeks on a predictable day.',
    formats: ['Short story + one tip', 'Roundup of resources', 'Offer or launch', 'Behind-the-scenes update'],
    contentMix: ['One useful tip or story', 'Customer result', 'Upcoming event or offer', 'Question asking what they need'],
    tips: ['Write one clear subject line and one primary call to action.', 'Send from a real person\'s name, not only a brand name.', 'Clean your list and ask permission before adding people.', 'Test send time with a small segment before choosing a fixed slot.'],
    note: 'Email is owned by you, unlike social followers. Ask for replies; they improve delivery and build trust.',
  },
  {
    id: 'google_business', name: 'Google Business Profile', aliases: ['gbp', 'google maps', 'google business'],
    bestDays: ['Wed', 'Thu'], bestDaysText: 'Wednesday and Thursday; seasonal or local updates can go any day.',
    bestTimes: ['9:00 AM', '12:00 PM'], postingWindow: '9 AM-12 PM local time.',
    cadence: 'Start with 1-2 updates per week and keep hours/contact details current.',
    formats: ['Offer', 'Event', 'What\'s new', 'Photo post', 'Q&A answer'],
    contentMix: ['New service or product', 'Local event', 'Helpful tip tied to your service', 'Team photo', 'Seasonal hours reminder'],
    tips: ['Fill out every profile field and keep hours accurate.', 'Ask happy customers for reviews and reply to every review.', 'Use real photos; avoid stock images.', 'Use the Q&A section for common questions.'],
    note: 'For local businesses, Google Business Profile often drives more calls and visits than social media. Claim it first.',
  },
];

export const MARKETING_DISCLAIMER = `Posting days and times are general starting points from common industry benchmarks, not guarantees. Your audience, time zone, industry and season change what works. Each timing line names its source, publication or update date, audience, region and time zone, and says whether it is a benchmark starting point or your own account analytics. Never call a window universally "best". Prefer your own account analytics when provided. Test for 4-6 weeks with a small schedule and keep what your own analytics show works. Benchmark baseline reviewed ${TIMING_BENCHMARK_UPDATED}.`;

function normalize(value: string): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function findPlatformPlaybook(query: string): PlatformPlaybook | undefined {
  const key = normalize(query);
  if (!key) return undefined;
  return PLATFORM_PLAYBOOKS.find((platform) =>
    normalize(platform.id) === key || normalize(platform.name) === key || platform.aliases.some((alias) => normalize(alias) === key))
    ?? PLATFORM_PLAYBOOKS.find((platform) => normalize(`${platform.id} ${platform.name} ${platform.aliases.join(' ')}`).includes(key));
}

export function resolvePlatforms(input?: string): PlatformPlaybook[] {
  const text = String(input ?? '').trim();
  if (!text) return [...PLATFORM_PLAYBOOKS];
  const parts = text.split(/[,;/|]+/).map((part) => part.trim()).filter(Boolean);
  const found: PlatformPlaybook[] = [];
  for (const part of parts) {
    const match = findPlatformPlaybook(part);
    if (!match) throw new Error(`Unknown platform "${part}". Use one of: ${PLATFORM_PLAYBOOKS.map((p) => p.id).join(', ')}.`);
    if (!found.some((p) => p.id === match.id)) found.push(match);
  }
  return found.length ? found : [...PLATFORM_PLAYBOOKS];
}

export function platformGuide(input?: string, timing: TimingOptions = {}): string {
  const platforms = resolvePlatforms(input);
  const lines: string[] = [];
  for (const platform of platforms) {
    lines.push(
      `## ${platform.name}`,
      `Suggested days (benchmark starting point, not universal): ${platform.bestDaysText}`,
      `Suggested posting windows (benchmark starting point, local time): ${platform.postingWindow}`,
      ...timingGuidanceLines(platform.name, timing),
      `Cadence: ${platform.cadence}`,
      `Formats: ${platform.formats.join(', ')}.`,
      `Content mix: ${platform.contentMix.join('; ')}.`,
      `Tips: ${platform.tips.join(' ')}`,
      `Note: ${platform.note}`,
      '',
    );
  }
  return `${lines.join('\n').trim()}\n\n${MARKETING_DISCLAIMER}`;
}

function nearestWeekdayIndexes(platform: PlatformPlaybook, postsPerWeek: number): number[] {
  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const wanted = platform.bestDays.map((day) => dayMap[day]).filter((value) => value !== undefined);
  const fallback = [2, 4, 3, 0, 5, 1, 6];
  const picked: number[] = [];
  for (const day of [...wanted, ...fallback]) {
    if (!picked.includes(day)) picked.push(day);
    if (picked.length >= Math.max(1, Math.min(7, postsPerWeek))) break;
  }
  return picked.slice(0, Math.max(1, Math.min(7, postsPerWeek)));
}

function formatShortDate(iso: string): string {
  const date = requireIsoDate(iso);
  return `${MONTH_NAMES[date.month - 1].slice(0, 3)} ${date.day}`;
}

export interface SocialCalendarInput {
  platform?: string;
  weeks?: number;
  startDate?: string;
  /** Last day in YYYY-MM-DD form; overrides weeks when given. */
  endDate?: string;
  postsPerWeek?: number;
  /** Content pillars, comma or newline separated, or a list. */
  pillars?: string | string[];
  /** Campaign objective; used as the goal when goal is not given. */
  objective?: string;
  niche?: string;
  audience?: string;
  voice?: string;
  goal?: string;
  region?: string;
  timezone?: string;
  /** Owner-provided account analytics. Takes priority over benchmark starting points. */
  accountAnalytics?: string;
  includeHolidays?: boolean;
  /** Saved Business Profile: supplies defaults, allowed and forbidden claims, visual direction and exclusions. */
  profile?: Partial<BusinessProfile>;
}

/** Builds a week-by-week posting calendar with exact dates, suggested times, post ideas and seasonal hooks. */
export function buildSocialCalendar(input: SocialCalendarInput = {}): string {
  const platforms = resolvePlatforms(input.platform);
  const rawStart = input.startDate ? String(input.startDate).trim() : localTodayIso();
  const startText = rawStart.toLowerCase() === 'today' ? localTodayIso() : rawStart;
  const start = parseIsoDate(startText);
  if (!start) throw new Error(`start_date must be a real date in YYYY-MM-DD form, not "${rawStart}".`);
  const startIso = startText;
  let weeks = Math.max(1, Math.min(12, Math.trunc(Number(input.weeks) || 4)));
  let endIso = addDays(startIso, weeks * 7 - 1);
  const rawEnd = String(input.endDate ?? '').trim();
  if (rawEnd) {
    if (!parseIsoDate(rawEnd)) throw new Error(`end_date must be a real date in YYYY-MM-DD form, not "${rawEnd}".`);
    const span = Math.round((Date.UTC(requireIsoDate(rawEnd).year, requireIsoDate(rawEnd).month - 1, requireIsoDate(rawEnd).day) - Date.UTC(start.year, start.month - 1, start.day)) / 86400000);
    if (span < 0) throw new Error('The end date must be on or after the start date.');
    if (span > 91) throw new Error('Choose a date range of 12 weeks or less.');
    weeks = Math.ceil((span + 1) / 7);
    endIso = rawEnd;
  }
  const profile = sanitizeBusinessProfile(input.profile);
  const niche = String(input.niche ?? '').trim() || profile.services[0] || profile.businessName;
  const audience = String(input.audience ?? '').trim() || profile.idealClients[0] || '';
  const voice = String(input.voice ?? '').trim() || profile.brandVoice;
  const goal = String(input.goal ?? input.objective ?? '').trim() || profile.goals[0] || '';
  const pillars = (Array.isArray(input.pillars) ? input.pillars : String(input.pillars ?? '').split(/[\n,;]+/)).map((item) => item.trim()).filter(Boolean);
  const subject = niche || 'your offer';
  const timezone = String(input.timezone ?? '').trim() || profile.timezone || 'not set (local time)';
  const timing: TimingOptions = { timezone, region: input.region ?? 'all', audience, analytics: input.accountAnalytics };
  const lines: string[] = [
    `# ${weeks}-week social media content calendar`,
    `Dates: ${startIso} to ${endIso}. Suggested times use time zone: ${timezone}.`,
    goal ? `Goal: ${goal}.` : 'Goal: choose one measurable outcome (for example 10 booked calls or 50 email sign-ups) and track it weekly.',
    audience ? `Audience: ${audience}.` : 'Audience: write down exactly who you help and the problem they want solved.',
    voice ? `Brand voice: ${voice}. Follow it in every hook, caption and call to action.` : 'Brand voice: add your brand voice on the Business Profile so captions sound like you.',
    ...(profile.canClaim ? [`Allowed claim from Business Profile: ${profile.canClaim}.`] : []),
    ...(profile.cannotClaim ? [`Do not claim (Business Profile rule): ${profile.cannotClaim}.`] : []),
    ...(profile.visualDirection ? [`Visual direction: ${profile.visualDirection}.`] : []),
    ...(profile.exclusions.length ? [`Excluded clients or work: ${profile.exclusions.join(', ')}.`] : []),
    'Use calendar_helper for exact local holiday dates. Adjust every date and time to your own audience analytics.',
    'For a downloadable CSV (exact columns for date, time, platform, hook, caption, call to action, visual prompt, hashtags, source, status and results to review), call business_playbook action calendar_csv or use the Social calendar tab.',
    '',
  ];
  const warnings: string[] = [];
  for (const platform of platforms) {
    const perWeek = Math.max(1, Math.min(7, Math.trunc(Number(input.postsPerWeek) || (platform.id === 'google_business' || platform.id === 'email' ? 2 : 3))));
    const days = nearestWeekdayIndexes(platform, perWeek);
    lines.push(`## ${platform.name}`, `Suggested days (benchmark starting point, not universal): ${platform.bestDaysText}`, `Suggested posting windows (benchmark starting point): ${platform.postingWindow}`, ...timingGuidanceLines(platform.name, timing), `Suggested frequency: ${perWeek} post${perWeek === 1 ? '' : 's'} per week for this plan (general starting range: ${platform.cadence})`, '');
    let postIndex = 0;
    for (let weekIndex = 0; weekIndex < weeks; weekIndex += 1) {
      const weekStart = addDays(startIso, weekIndex * 7);
      const weekEnd = addDays(weekStart, 6);
      const entries: string[] = [];
      for (const day of days) {
        const delta = (day - weekdayIso(weekStart) + 7) % 7;
        const date = addDays(weekStart, delta);
        if (date < startIso || date > endIso) continue;
        const mix = pillars.length ? pillars[postIndex % pillars.length] : platform.contentMix[postIndex % platform.contentMix.length];
        const format = platform.formats[postIndex % platform.formats.length];
        const time = platform.bestTimes[postIndex % platform.bestTimes.length];
        const idea = mix.includes('customer') || mix.includes('result') || mix.includes('story')
          ? `${mix}: show a real result for ${subject}${audience ? ` for ${audience}` : ''} (get permission first).`
          : mix.includes('question') || mix.includes('Question')
            ? `${mix}: ask ${audience || 'your audience'} about their biggest challenge with ${subject}.`
            : `${mix}: give one practical tip about ${subject}.`;
        const cta = goal ? ` One call to action tied to your goal: ${goal}.` : ' One clear call to action.';
        entries.push(`- ${weekdayName(date).slice(0, 3)} ${formatShortDate(date)} at ${time} — ${format}: ${idea}${cta}`);
        postIndex += 1;
      }
      if (entries.length) {
        lines.push(`Week ${weekIndex + 1} (${formatShortDate(weekStart)}-${formatShortDate(weekEnd)}):`, ...entries, '');
      }
    }
    warnings.push(`${platform.name}: verify audience time zone and test one variable at a time.`);
  }
  if (input.includeHolidays !== false) {
    let holidays: HolidayOccurrence[] = [];
    try {
      holidays = holidaysBetween(startIso, endIso, { region: input.region ?? 'all' });
    } catch {
      holidays = [];
    }
    const hooks = holidays.filter((holiday) => ['retail', 'marketing', 'public', 'observance'].includes(holiday.category));
    const chosen = hooks.slice(0, 12);
    lines.push('## Seasonal hooks in this period (from the holiday database)', 'Use only the ones that fit your brand and audience; do not post about every holiday.');
    if (chosen.length) {
      for (const holiday of chosen) lines.push(`- ${holiday.date} (${holiday.weekday.slice(0, 3)}): ${holiday.name} [${holiday.region}, ${holiday.category}${holiday.approximate ? ', approximate' : ''}]`);
    } else {
      lines.push('- No matching holidays in this date range; consider a customer story or a seasonal back-to-school/work theme of your own.');
    }
    lines.push('');
  }
  lines.push('## How to use this calendar', '1. Fill in the exact post copy and create the image or video for each slot the week before.', '2. Post at the suggested time, then check reach, saves, comments and clicks after 24-48 hours.', '3. After 4-6 weeks, keep the two best days and times and drop the rest.', '4. For holidays, use calendar_helper and confirm local dates; mark approximate or regional dates.', `\n${MARKETING_DISCLAIMER}\nNotes: ${warnings.join(' ')}`);
  return lines.join('\n');
}

export interface CommunitySearchInput {
  niche?: string;
  location?: string;
  platforms?: string;
}

/** Builds exact site-search queries and links for finding subreddits and Facebook groups (and LinkedIn groups). */
export function buildCommunitySearchPlan(input: CommunitySearchInput = {}): string {
  const niche = String(input.niche ?? '').trim();
  if (!niche) throw new Error('Give niche (the topic or industry, for example "bookkeeping for restaurants") to build community searches.');
  const location = String(input.location ?? '').trim();
  const platformText = normalize(input.platforms ?? 'reddit, facebook');
  const wantReddit = platformText.includes('reddit') || platformText.includes('all');
  const wantFacebook = platformText.includes('facebook') || platformText.includes('fb') || platformText.includes('all');
  const wantLinkedin = platformText.includes('linkedin') || platformText.includes('all');
  const place = location ? ` ${location}` : '';
  const queries: string[] = [];
  const add = (query: string) => { if (!queries.includes(query)) queries.push(query); };
  if (wantReddit) {
    add(`site:reddit.com/r ${niche}`);
    add(`site:reddit.com/r ${niche}${place}`);
    add(`site:reddit.com "${niche}" recommendations`);
    add(`best subreddits for ${niche}`);
  }
  if (wantFacebook) {
    add(`site:facebook.com/groups ${niche}`);
    add(`site:facebook.com/groups ${niche}${place}`);
    add(`site:facebook.com/groups "${niche}" join`);
    if (location) add(`site:facebook.com/groups ${location} small business owners`);
  }
  if (wantLinkedin) {
    add(`site:linkedin.com/groups ${niche}`);
    add(`site:linkedin.com/groups ${niche}${place}`);
  }
  const encoded = encodeURIComponent(`${niche}${place}`);
  const links: string[] = [];
  if (wantReddit) {
    links.push(`Reddit community search: https://www.reddit.com/search/?q=${encoded}&type=sr`);
    links.push(`Reddit post search: https://www.reddit.com/search/?q=${encoded}`);
  }
  if (wantFacebook) links.push(`Facebook group search (sign in to view some results): https://www.facebook.com/search/groups/?q=${encoded}`);
  if (wantLinkedin) links.push(`LinkedIn group search: https://www.linkedin.com/search/results/groups/?keywords=${encoded}`);
  return [
    `# Find communities for: ${niche}${location ? ` in ${location}` : ''}`,
    '',
    '## Search queries to run with web_search',
    ...queries.map((query, index) => `${index + 1}. ${query}`),
    '',
    'Press or call web_search for each query, then read the best 3-5 results. Also open the direct searches below in a browser if needed.',
    '',
    '## Direct search links',
    ...links.map((link) => `- ${link}`),
    '',
    '## How to choose and join (for the person)',
    '1. List each community with its link, size/activity if shown, and one sentence on why it fits.',
    '2. Read the rules and pinned posts. Reject groups that are only ads, inactive for months, or have rules against promotion.',
    '3. Join as yourself and spend time answering questions usefully before mentioning the business.',
    '4. Never spam the same post across groups; disclose your connection and follow each group\'s promotion rules.',
    '5. Check any group or subreddit name the search returns before joining; names and moderation policies change.',
  ].join('\n');
}

export interface BusinessTopic {
  id: string;
  aliases?: string[];
  title: string;
  summary: string;
  sections: Array<{ heading: string; points: string[] }>;
  caution?: string;
}

const NOT_ADVICE = 'This is general practical guidance, not legal, tax, accounting or financial advice. Rules vary by country, state and business type; check current local rules and use a licensed professional for your situation.';

export const BUSINESS_TOPICS: readonly BusinessTopic[] = [
  {
    id: 'startup', aliases: ['start', 'start_business', 'starting_a_business', 'checklist', 'overview'],
    title: 'Starting a business: practical checklist',
    summary: 'A clear order of steps from idea to first customer, with the records to keep from day one.',
    sections: [
      { heading: '1. Define the offer and customer', points: ['Write one sentence: "I help [specific customer] get [specific result] by [service/product]."', 'List the 10-20 people or businesses most likely to buy and how you will reach them.', 'Talk to 5-10 potential customers before spending on ads or inventory. Ask what they use now and what it costs them.'] },
      { heading: '2. Choose a simple legal and tax setup', points: ['Decide the business structure (sole proprietor, LLC/limited company, partnership or corporation) with a local advisor.', 'Register the business name and any required licences or permits for your city and industry.', 'Get a business bank account and keep business money separate from personal money from day one.', 'Register for taxes as required (sales/use tax, VAT/GST, payroll, business tax).'] },
      { heading: '3. Set up money and records', points: ['Open a business bank account and a business credit/debit card if helpful.', 'Pick one bookkeeping system (software or a simple ledger) and record every sale and expense weekly.', 'Set prices from real costs (materials, time, fees, overhead) plus a margin; write down the maths.', 'Make a 13-week cash-flow forecast and keep a 1-3 month expense reserve when possible.'] },
      { heading: '4. Protect the business', points: ['Get the insurance your industry needs (general liability, professional, property, workers\' compensation).', 'Use written contracts or clear proposals for every client: scope, price, payment dates, revisions and cancellation.', 'Keep business and customer data private; use passwords and back up records.', 'Check whether you need a business licence for each city where you work.'] },
      { heading: '5. Marketing and sales from day one', points: ['Pick one primary channel where your customers already are, plus a simple website or Google Business Profile.', 'Create a 4-week social calendar with business_playbook action social_calendar and calendar_helper for holidays.', 'Ask every happy customer for a review and a referral.', 'Track leads, conversations, sales and where each customer came from in one simple list or CRM.'] },
      { heading: '6. Run a weekly rhythm', points: ['Monday: check cash, invoices and the week\'s priorities.', 'Wednesday: follow up with leads and ask for reviews.', 'Friday: record expenses, reconcile bank activity and review one number (sales, leads or margin).', 'Review monthly: profit, cash, taxes set aside, best/worst marketing channel and one change for next month.'] },
    ],
    caution: NOT_ADVICE,
  },
  {
    id: 'marketing', aliases: ['social', 'social_media', 'social_calendar', 'content', 'content_calendar', 'social_media_marketing'],
    title: 'Marketing and social-media planning',
    summary: 'Positioning, a 90-day plan, content pillars and how to use the social calendar and community search tools.',
    sections: [
      { heading: 'Positioning and offer', points: ['Name the customer, the problem they feel and the result you deliver.', 'Write one clear offer: what is included, price (or price range), timeline and next step.', 'List 3-5 reasons a customer should choose you over doing nothing or a competitor.'] },
      { heading: 'Choose channels', points: ['Pick 2-3 platforms where your audience already spends time instead of trying every platform.', 'Use business_playbook action social_media for best days/times and formats.', 'Use business_playbook action social_calendar for a week-by-week calendar with exact dates and seasonal hooks.', 'Use business_playbook action find_communities and then web_search to find active subreddits and Facebook groups; read rules before posting.'] },
      { heading: 'Content pillars (repeat weekly)', points: ['Teach: one useful tip or how-to in your area.', 'Show: behind the scenes, process or a real result (with permission).', 'Trust: answer an objection, review or common mistake.', 'Invite: a clear call to action at least once or twice a week.'] },
      { heading: 'Simple 90-day plan', points: ['Days 1-30: set up profiles, publish 3 posts a week, join 3 communities and collect 5 reviews.', 'Days 31-60: double down on the best-performing format and test one new format or time slot.', 'Days 61-90: run one small offer or event, measure leads and sales per channel, and cut what does not work.'] },
      { heading: 'Measure', points: ['Track reach, saves/comments, link clicks, leads and sales, not likes alone.', 'Use one simple spreadsheet or the business CRM: date, channel, post, leads, sales, notes.', 'Keep a post for 4-6 weeks before judging a time slot.'] },
    ],
    caution: MARKETING_DISCLAIMER,
  },
  {
    id: 'bookkeeping', aliases: ['books', 'accounting', 'record_keeping', 'reconciliation'],
    title: 'Bookkeeping: clean records without a headache',
    summary: 'A weekly and monthly routine that keeps the books accurate and tax time calm.',
    sections: [
      { heading: 'Set up', points: ['Keep one business bank account and one business card. Never mix personal and business spending.', 'Create a simple chart of accounts: Income, Cost of goods sold, Rent, Utilities, Software, Contractors, Advertising, Fees, Taxes, Owner draws/equity, Other.', 'Choose cash or accrual accounting with your accountant; use one method consistently.', 'Keep every receipt and invoice in one folder or app, named by date and vendor.'] },
      { heading: 'Weekly (20-30 minutes)', points: ['Download or connect bank and card statements.', 'Categorize every transaction; mark uncertain ones with a question instead of guessing.', 'Match receipts to transactions; record cash sales and mileage.', 'Send invoices and log payments received.'] },
      { heading: 'Monthly close', points: ['Reconcile every bank and card account: opening balance + transactions = closing balance.', 'Review unpaid invoices and bills; follow up on overdue invoices.', 'Check sales tax/VAT collected and set aside income tax and payroll taxes.', 'Review profit and loss, balance sheet and cash flow against the budget.', 'Record owner contributions/draws correctly and lock the month after review.'] },
      { heading: 'Tax-time handoff', points: ['Export a trial balance, profit and loss, balance sheet and general ledger for the year.', 'Give your accountant the list of large purchases, loans, inventory counts and home-office details.', 'Keep records for the retention period required in your country.'] },
    ],
    caution: NOT_ADVICE,
  },
  {
    id: 'taxes', aliases: ['tax', 'tax_prep', 'taxes_and_bookkeeping'],
    title: 'Taxes: organize, estimate and meet deadlines',
    summary: 'A checklist to work with a tax professional and avoid surprises.',
    sections: [
      { heading: 'Know your obligations', points: ['Confirm your business structure and tax registrations (income tax, sales/use tax or VAT/GST, payroll, local business tax).', 'List every filing deadline for the year in a calendar and set reminders 2-4 weeks early.', 'Check whether you must make quarterly estimated income tax payments or payroll deposits.'] },
      { heading: 'Keep records all year', points: ['Separate business and personal money; pay yourself through a clear owner draw, salary or dividend.', 'Save receipts and invoices for every business expense, including mileage logs.', 'Track sales tax collected separately from income; do not spend it as revenue.', 'If you have staff or contractors, collect the right forms and keep payroll records.'] },
      { heading: 'Before filing', points: ['Reconcile bank, card and loan accounts; explain every difference.', 'Compare income reported on forms (1099/W-2/statements) with your books.', 'List deductible expenses by category with evidence; do not claim personal costs as business costs.', 'Ask a qualified professional about home office, vehicle, equipment, retirement and credits before claiming them.'] },
      { heading: 'Set money aside', points: ['Move a set percentage of each payment to a separate tax savings account.', 'Review estimates after a big month or a change in profit.', 'Keep a calendar of estimated payments and annual filings.'] },
    ],
    caution: 'Tax rules, rates and deadlines depend on your country, state and business type and can change. Use this checklist to get organized and ask a qualified tax professional; it is not tax advice.',
  },
  {
    id: 'procurement', aliases: ['purchasing', 'vendors', 'suppliers', 'supply_chain'],
    title: 'Procurement: buy consistently and avoid vendor risk',
    summary: 'A simple process from need to payment with approvals, quotes and vendor checks.',
    sections: [
      { heading: 'Define and approve the need', points: ['Write what is needed, quantity, quality standard, delivery date and budget.', 'Use approval thresholds: for example, owner approves purchases under a set amount; get 2-3 quotes above a higher threshold.', 'Check whether an existing supplier or contract already covers it.'] },
      { heading: 'Choose the vendor', points: ['Compare at least 2-3 quotes on total cost (delivery, fees, taxes, warranty, support), not price alone.', 'Check references, business registration, insurance and delivery track record.', 'Read contract terms: payment, late delivery, returns, liability, confidentiality and exit.'] },
      { heading: 'Order and receive', points: ['Issue a written purchase order or written confirmation with specs, price and date.', 'Match invoice, purchase order and delivery receipt (three-way match) before paying.', 'Record supplier performance: on-time delivery, defects, responsiveness and price changes.'] },
      { heading: 'Pay and review', points: ['Pay only approved, matched invoices; keep proof of payment and receipts.', 'Keep at least two reliable sources for critical supplies when practical.', 'Review supplier spend quarterly and negotiate renewals using real usage data.'] },
    ],
  },
  {
    id: 'finance', aliases: ['finances', 'cash_flow', 'budget', 'pricing', 'money'],
    title: 'Business finance: cash, pricing and profit',
    summary: 'The numbers to check every week and month so the business stays healthy.',
    sections: [
      { heading: 'Cash flow', points: ['Forecast cash by week for the next 13 weeks: expected receipts, payroll, rent, suppliers, loan payments and taxes.', 'Collect receivables faster: deposits up front, short payment terms, automatic reminders.', 'Keep a reserve for at least 1-3 months of fixed costs when possible.'] },
      { heading: 'Pricing and margin', points: ['Calculate true cost per unit or service: materials + direct labour + fees + overhead allocation.', 'Set price = cost / (1 - target margin) for a margin target, or use markup carefully; know which one you mean.', 'Compute break-even: fixed costs / (price - variable cost per unit).', 'Review prices at least twice a year and when supplier costs rise.'] },
      { heading: 'Budgets and scenarios', points: ['Make a monthly budget for sales, variable costs, fixed costs, owner pay and profit.', 'Test a best, base and worst case: what if sales are 20% lower or a big client leaves?', 'Track gross margin, net margin, cash balance, receivables and top 3 expenses.'] },
      { heading: 'Funding and reserves', points: ['Keep business credit and personal credit separate.', 'Borrow or raise money only against a clear plan for repayment and a realistic cash forecast.', 'Put taxes and large known bills in a separate savings account.'] },
    ],
    caution: NOT_ADVICE,
  },
  {
    id: 'management', aliases: ['team', 'leadership', 'operations', 'hiring', 'sops'],
    title: 'Management and operations',
    summary: 'Simple systems for delegating, tracking work and running the team.',
    sections: [
      { heading: 'Roles and expectations', points: ['Write a one-page role card for each person: outcomes they own, decisions they can make and who they ask.', 'Set weekly priorities instead of a long task list.', 'Use one shared place for tasks, files and decisions; avoid scattered messages.'] },
      { heading: 'Weekly rhythm', points: ['Weekly check-in (30-45 min): what moved, what is blocked, top 3 priorities, risks.', 'Daily stand-up (10 min) or written update for operational teams.', 'Monthly review: numbers vs plan, one process to improve, one thing to stop.'] },
      { heading: 'Delegate and document', points: ['Delegate the outcome, deadline and budget, not just tasks.', 'Write a short checklist for any task done more than twice (SOP).', 'Train by showing, doing together, then observing; check understanding with a question.', 'Keep a decision log: date, decision, reason, owner and follow-up.'] },
      { heading: 'Hiring and performance', points: ['Hire against the role card and test a real work sample.', 'Give feedback soon, specific and private: what happened, the impact and the change needed.', 'Recognize good work in public; address repeated problems early with a clear improvement plan.'] },
    ],
  },
  {
    id: 'planning', aliases: ['strategy', 'goal', 'okr', 'swot', 'roadmap'],
    title: 'Planning: from yearly vision to weekly priorities',
    summary: 'A practical annual and 90-day planning routine that fits a small business.',
    sections: [
      { heading: 'Where you are', points: ['Review the last 12 months: revenue, profit, customers, cash and biggest problems.', 'Run a quick SWOT: strengths, weaknesses, opportunities and threats (be honest; list evidence).', 'Choose 2-3 things that matter most this year, not 20.'] },
      { heading: 'Goals and measures', points: ['Turn each priority into a measurable goal with a deadline and one owner.', 'Example OKR: objective "Make marketing predictable", key results "25 qualified leads/month, 2 channels with positive ROI, 10 reviews".', 'Break yearly goals into quarterly rocks and weekly actions.'] },
      { heading: '90-day plan', points: ['Each quarter choose 1-3 priorities and the key results that prove progress.', 'List projects and owners, then block time on the calendar.', 'Hold a monthly scorecard review: green on track, amber at risk, red off track; set one correction.'] },
      { heading: 'Weekly and daily', points: ['Monday: pick the 3 most important outcomes for the week.', 'Each day: schedule the one task that moves a quarterly priority first.', 'Friday: review what moved and decide next week\'s three outcomes.'] },
    ],
  },
  {
    id: 'problem_solving', aliases: ['problems', 'decision', 'decision_making', 'root_cause'],
    title: 'Problem solving and decisions',
    summary: 'Structured methods to find the real cause and choose an action with evidence.',
    sections: [
      { heading: 'Define the problem', points: ['Write one specific problem statement with what happens, where, when, who is affected and the size of the gap.', 'State what "fixed" would look like as a number or observable result.', 'Separate symptoms from causes.'] },
      { heading: 'Find the cause', points: ['5 Whys: ask "why?" five times, grounding each answer in evidence.', 'Fishbone: list possible causes under People, Process, Equipment, Materials, Environment, Management.', 'Test the most likely cause with a small check or data before changing the whole process.'] },
      { heading: 'Generate and choose options', points: ['List at least 3 options, including doing nothing.', 'Score options in a small decision matrix: cost, speed, risk, impact, reversibility.', 'Prefer reversible, small tests when uncertainty is high.'] },
      { heading: 'Act and check', points: ['Use PDCA: Plan a small change, Do it, Check the result against the measure, Act (keep, adjust or discard).', 'Name one owner and a review date for every action.', 'Write down the decision and the reason so it is not relitigated without new evidence.'] },
    ],
  },
];

export function findBusinessTopic(topic: string): BusinessTopic | undefined {
  const key = normalize(topic);
  if (!key) return undefined;
  return BUSINESS_TOPICS.find((item) => normalize(item.id) === key || (item.aliases ?? []).some((alias) => normalize(alias) === key))
    ?? BUSINESS_TOPICS.find((item) => normalize(item.title).includes(key))
    ?? BUSINESS_TOPICS.find((item) => normalize(item.summary).includes(key));
}

export function renderBusinessTopic(topic: BusinessTopic): string {
  const lines = [`# ${topic.title}`, topic.summary, ''];
  for (const section of topic.sections) {
    lines.push(`## ${section.heading}`);
    for (const point of section.points) lines.push(`- ${point}`);
    lines.push('');
  }
  if (topic.caution) lines.push(topic.caution);
  return lines.join('\n').trim();
}

export function businessOverview(): string {
  return [
    '# Business playbook',
    'Use business_playbook for the topic you need. Use calendar_helper for exact dates, weekdays and holidays (including Administrative Professionals Day/Secretary\'s Day, Black Friday, Cyber Monday, Thanksgiving, Easter and global holidays). Use web_search with the queries from action find_communities to check live subreddits and Facebook groups.',
    '',
    'Available actions:',
    '- social_media: suggested posting days and windows (benchmark starting points with source, date, audience, region and time zone, or the owner\'s account analytics), cadence, formats and content mix for Instagram, TikTok, Facebook, LinkedIn, X, YouTube, Pinterest, Threads, Reddit, email and Google Business Profile.',
    '- social_calendar: a readable week-by-week calendar preview with exact dates, platform-specific post ideas, CTAs and seasonal holiday hooks, plus guidance to export the CSV.',
    '- calendar_csv: the same dated, platform-specific calendar as valid UTF-8 CSV text with the exact header date,day,local_time,timezone,platform,audience_segment,content_pillar,funnel_stage,format,hook,caption,call_to_action,visual_prompt,hashtags,source_or_claim,status,results_to_review. Use the saved Business Profile for defaults.',
    '- profile: read the saved Business Profile (audience, services, offers, pricing boundaries, claims, brand voice, platforms, goals, lead rules) and the list of facts not saved yet.',
    '- save_profile: update the saved Business Profile for this project (only facts the owner confirmed; never invent them).',
    '- find_communities: exact web_search queries and direct links for finding subreddits, Facebook groups and LinkedIn groups.',
    '- startup (or start_business): checklist from idea to first customer.',
    '- marketing: positioning, 90-day marketing plan, content pillars and metrics.',
    '- bookkeeping: setup, weekly routine, monthly close and tax-time handoff.',
    '- taxes: obligations, records, quarterly estimates and filing preparation.',
    '- procurement: need definition, quotes, vendor checks, purchase orders and three-way match.',
    '- finance: cash flow, pricing, margins, budgets and reserves.',
    '- management: roles, weekly rhythm, delegation, SOPs and performance.',
    '- planning: SWOT, goals/OKRs, 90-day plan and weekly priorities.',
    '- problem_solving: 5 Whys, fishbone, decision matrix and PDCA.',
    '- overview: this menu.',
    '',
    `Useful facts the model should know: ${MARKETING_DISCLAIMER}`,
    'Tax, legal and accounting points are general guidance, not professional advice.',
  ].join('\n');
}

/** A compact reference for skill prompts and business project instructions. */
export const BUSINESS_GROWTH_REFERENCE = [
  '# Business and social media growth reference',
  '',
  `## Social posting starting points (benchmark starting points, local time; source: Atlantis benchmark baseline reviewed ${TIMING_BENCHMARK_UPDATED}; prefer the owner's account analytics; test with analytics)`,
  ...PLATFORM_PLAYBOOKS.map((platform) => `- **${platform.name}**: ${platform.bestDaysText} ${platform.postingWindow} ${platform.cadence}`),
  '',
  MARKETING_DISCLAIMER,
  '',
  '## Finding communities',
  '- Search: `site:reddit.com/r <niche>`, `site:reddit.com/r <niche> <location>`, `site:reddit.com "<niche>" recommendations`, `site:facebook.com/groups <niche>`, `site:facebook.com/groups <niche> <location>`, `site:facebook.com/groups "<niche>" join`.',
  '- Use web_search, read the rules, join as yourself and help before promoting. Never spam groups.',
  '',
  '## Business routine',
  '- Start: define offer and customer, choose legal/tax setup, separate bank account, bookkeeping, insurance, contracts, one marketing channel, weekly money review.',
  '- Bookkeeping: weekly categorization and receipts; monthly bank reconciliation, receivables, tax set-aside, P&L/balance sheet/cash-flow review.',
  '- Taxes: confirm registrations and deadlines, keep records, set aside tax money, reconcile forms before filing, ask a qualified tax professional.',
  '- Procurement: written need and approval limit, 2-3 quotes on total cost, vendor checks, PO, three-way match before payment, supplier review.',
  '- Finance: 13-week cash forecast, true cost and margin, break-even, budget vs actual, 1-3 month reserve.',
  '- Planning and problems: SWOT, 2-3 measurable goals/OKRs, 90-day priorities, weekly review; 5 Whys/fishbone for causes, decision matrix for options, PDCA for small tests.',
  '',
  'Use calendar_helper for all holiday and date calculations; never calculate Easter, Thanksgiving, Black Friday or Administrative Professionals Day in your head.',
].join('\n');
