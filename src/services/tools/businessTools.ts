/* eslint-disable complexity -- one small dispatcher routes all playbook actions. */
/**
 * AI tool: Atlantis business, marketing and social-media playbooks, plus community search planning.
 * The knowledge lives in businessPlaybook.ts so the tool and tests share one source.
 */
import type { ToolDefinition } from './types';
import {
  buildCommunitySearchPlan, buildSocialCalendar, BUSINESS_TOPICS, businessOverview, findBusinessTopic,
  platformGuide, renderBusinessTopic,
} from './businessPlaybook';
import { localTodayIso } from '../../calendar/gregorian';

export const BUSINESS_TOOL_IDS = new Set(['business_playbook']);

const TOPIC_ACTIONS = ['overview', 'social_media', 'social_calendar', 'find_communities', 'startup', 'marketing', 'bookkeeping', 'taxes', 'procurement', 'finance', 'management', 'planning', 'problem_solving'];

export const BUSINESS_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'business_playbook',
    name: 'business_playbook',
    displayName: 'Business and marketing playbook',
    icon: 'briefcase',
    description: "ALWAYS use this tool for business help, starting a business, social media marketing calendars, best posting days and times, finding subreddits or Facebook groups, bookkeeping, taxes, procurement, finance, management, planning or problem solving. It already knows practical starting points: best days, times, cadence, formats and content mix for Instagram, TikTok, Facebook, LinkedIn, X/Twitter, YouTube, Pinterest, Threads, Reddit, email newsletters and Google Business Profile; a week-by-week social calendar with exact dates and seasonal hooks; web_search queries and direct links to find subreddits, Facebook groups and LinkedIn groups; and checklists for startup, marketing, bookkeeping, taxes, procurement, finance, management, planning and problem solving. Use calendar_helper together with it for exact holidays. Never invent posting times or say you do not know general best practices: call this tool first. Posting times are general starting points, not guarantees; tell the user to test with their own analytics. Tax, legal and finance points are general guidance, not professional advice.",
    parameters: {
      action: {
        type: 'string',
        description: 'Which playbook or builder to use',
        required: true,
        enum: TOPIC_ACTIONS,
      },
      platform: { type: 'string', description: 'Platforms for social_media or social_calendar, comma separated: instagram, tiktok, facebook, linkedin, x, youtube, pinterest, threads, reddit, email, google_business (default all for social_media; for a calendar default instagram, facebook, linkedin when omitted)' },
      weeks: { type: 'string', description: 'For social_calendar: number of weeks, 1-12 (default 4)' },
      start_date: { type: 'string', description: 'For social_calendar: first day in YYYY-MM-DD form (default today)' },
      posts_per_week: { type: 'string', description: 'For social_calendar: posts per week per platform, 1-7 (default about 3)' },
      niche: { type: 'string', description: 'Topic, industry or offer, for social_calendar and find_communities' },
      location: { type: 'string', description: 'City, state or country for local calendars and community searches' },
      audience: { type: 'string', description: 'Who the business serves' },
      goal: { type: 'string', description: 'Measurable goal for the calendar, for example 10 booked calls or 50 email sign-ups' },
      region: { type: 'string', description: 'Holiday region for seasonal hooks: all, global, US, UK, CA, AU, IN, CN, JP, KR, MX, BR, DE, FR, ES, IT' },
      platforms: { type: 'string', description: 'For find_communities: reddit, facebook, linkedin or all (default reddit, facebook)' },
      topic: { type: 'string', description: 'Alternative to action: business topic such as bookkeeping, taxes or marketing' },
    },
  },
];

function parseWeeks(value: unknown): number | undefined {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const parsed = Number(String(value).trim());
  if (!Number.isFinite(parsed)) throw new Error('weeks must be a number from 1 to 12.');
  return Math.max(1, Math.min(12, Math.round(parsed)));
}

function parsePosts(value: unknown): number | undefined {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const parsed = Number(String(value).trim());
  if (!Number.isFinite(parsed)) throw new Error('posts_per_week must be a number from 1 to 7.');
  return Math.max(1, Math.min(7, Math.round(parsed)));
}

function parseStartDate(value: unknown): string | undefined {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const text = String(value).trim();
  if (text.toLowerCase() === 'today') return localTodayIso();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error('start_date must be a real date in YYYY-MM-DD form.');
  return text;
}

/** Runs the business_playbook tool. */
export function runBusinessTool(_name: string, args: Record<string, unknown>): string {
  const rawAction = String(args.action ?? args.topic ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const aliases: Record<string, string> = {
    start: 'startup', start_business: 'startup', starting_a_business: 'startup', checklist: 'startup',
    social: 'social_media', social_media_marketing: 'social_media', content: 'social_media',
    social_media_calendar: 'social_calendar', calendar: 'social_calendar', content_calendar: 'social_calendar',
    communities: 'find_communities', community_search: 'find_communities', find_subreddits: 'find_communities',
    find_facebook_groups: 'find_communities', subreddits: 'find_communities', facebook_groups: 'find_communities',
    tax: 'taxes', tax_prep: 'taxes', book_keeping: 'bookkeeping', accounting: 'bookkeeping',
    purchasing: 'procurement', vendors: 'procurement', suppliers: 'procurement',
    finances: 'finance', cash_flow: 'finance', pricing: 'finance', budget: 'finance',
    team: 'management', operations: 'management', leadership: 'management',
    strategy: 'planning', swot: 'planning', okr: 'planning',
    problem: 'problem_solving', problems: 'problem_solving', decision: 'problem_solving',
  };
  const action = aliases[rawAction] ?? rawAction;
  if (!action) throw new Error(`business_playbook needs action: ${TOPIC_ACTIONS.join(', ')}.`);
  if (action === 'overview') return businessOverview();
  if (action === 'social_media') {
    const platform = args.platform === undefined ? '' : String(args.platform);
    return platform ? platformGuide(platform) : platformGuide('');
  }
  if (action === 'social_calendar') {
    return buildSocialCalendar({
      platform: args.platform === undefined ? 'instagram, facebook, linkedin' : String(args.platform),
      weeks: parseWeeks(args.weeks),
      startDate: parseStartDate(args.start_date),
      postsPerWeek: parsePosts(args.posts_per_week),
      niche: args.niche === undefined ? '' : String(args.niche),
      audience: args.audience === undefined ? '' : String(args.audience),
      goal: args.goal === undefined ? '' : String(args.goal),
      region: args.region === undefined ? 'all' : String(args.region),
    });
  }
  if (action === 'find_communities') {
    return buildCommunitySearchPlan({
      niche: args.niche === undefined ? (args.topic === undefined ? '' : String(args.topic)) : String(args.niche),
      location: args.location === undefined ? '' : String(args.location),
      platforms: args.platforms === undefined ? 'reddit, facebook' : String(args.platforms),
    });
  }
  const topic = findBusinessTopic(action)
    ?? (args.topic !== undefined ? findBusinessTopic(String(args.topic)) : undefined);
  if (!topic) {
    throw new Error(`Unknown business_playbook action "${rawAction}". Use one of: ${BUSINESS_TOPICS.map((item) => item.id).join(', ')}, social_media, social_calendar, find_communities, overview.`);
  }
  return renderBusinessTopic(topic);
}
