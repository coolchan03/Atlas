/* eslint-disable complexity -- one small dispatcher routes all playbook actions. */
/**
 * AI tool: Atlantis business, marketing and social-media playbooks, the saved Business Profile,
 * structured social calendar CSV export, and community search planning. The knowledge lives in
 * businessPlaybook.ts so the tool and tests share one source.
 */
import type { ToolDefinition } from './types';
import {
  buildCommunitySearchPlan, buildSocialCalendar, BUSINESS_TOPICS, businessOverview, findBusinessTopic,
  platformGuide, renderBusinessTopic,
} from './businessPlaybook';
import { localTodayIso } from '../../calendar/gregorian';
import {
  EMPTY_BUSINESS_PROFILE, getBusinessProfile, missingProfileFields, profileGuidance, useBusinessProfiles,
  type BusinessProfile,
} from '../../business/businessProfile';
import { buildSocialCalendarRows } from '../../business/socialCalendar';
import { calendarRowsToCsv } from '../../business/socialCalendarCsv';

export const BUSINESS_TOOL_IDS = new Set(['business_playbook']);

const TOPIC_ACTIONS = [
  'overview', 'profile', 'save_profile', 'social_media', 'social_calendar', 'calendar_csv', 'find_communities',
  'startup', 'marketing', 'bookkeeping', 'taxes', 'procurement', 'finance', 'management', 'planning', 'problem_solving',
];

export const BUSINESS_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'business_playbook',
    name: 'business_playbook',
    displayName: 'Business and marketing playbook',
    icon: 'briefcase',
    description: "ALWAYS use this tool for business help, the saved Business Profile, social media calendars with CSV export, starting a business, best posting days and times, finding subreddits or Facebook groups, bookkeeping, taxes, procurement, finance, management, planning or problem solving. Actions: profile reads the saved Business Profile; save_profile saves facts the owner confirmed; social_media gives platform guides whose posting windows name their source, date, audience, region and time zone and say whether they are benchmark starting points or account analytics; social_calendar builds a readable, platform-specific dated calendar and explains CSV export; calendar_csv returns valid UTF-8 CSV text with the exact columns date,day,local_time,timezone,platform,audience_segment,content_pillar,funnel_stage,format,hook,caption,call_to_action,visual_prompt,hashtags,source_or_claim,status,results_to_review; find_communities gives web_search queries and links for subreddits, Facebook groups and LinkedIn groups. Never fabricate business history, client outcomes, pricing, credentials, statistics, testimonials or service claims. Ask only for missing or conflicting profile information. Never describe a generic posting window as universally best, and never promise reach or leads. Tax, legal and finance points are general guidance, not professional advice.",
    parameters: {
      action: {
        type: 'string',
        description: 'Which playbook or builder to use',
        required: true,
        enum: TOPIC_ACTIONS,
      },
      platform: { type: 'string', description: 'Platforms for social_media, social_calendar or calendar_csv, comma separated: instagram, tiktok, facebook, linkedin, x, youtube, pinterest, threads, reddit, email, google_business (defaults to the saved Business Profile platforms, then sensible defaults)' },
      weeks: { type: 'string', description: 'For social_calendar and calendar_csv: number of weeks, 1-12 (default 4)' },
      start_date: { type: 'string', description: 'For social_calendar and calendar_csv: first day in YYYY-MM-DD form (default today)' },
      end_date: { type: 'string', description: 'For calendar_csv: last day in YYYY-MM-DD form (optional; use instead of weeks)' },
      posts_per_week: { type: 'string', description: 'For social_calendar and calendar_csv: posts per week per platform, 1-7 (default about 3)' },
      pillars: { type: 'string', description: 'For social_calendar and calendar_csv: content pillars, comma or newline separated' },
      objective: { type: 'string', description: 'For social_calendar and calendar_csv: campaign objective or measurable goal' },
      niche: { type: 'string', description: 'Topic, industry or offer, for social_calendar, calendar_csv and find_communities' },
      location: { type: 'string', description: 'City, state or country for local calendars and community searches' },
      audience: { type: 'string', description: 'Who the business serves' },
      voice: { type: 'string', description: 'For social_calendar and calendar_csv: brand voice the drafts should follow, for example friendly and plain-spoken' },
      goal: { type: 'string', description: 'Measurable goal for the calendar, for example 10 booked calls or 50 email sign-ups' },
      region: { type: 'string', description: 'Holiday region for seasonal hooks: all, global, US, UK, CA, AU, IN, CN, JP, KR, MX, BR, DE, FR, ES, IT' },
      timezone: { type: 'string', description: 'Time zone for local_time values, for example America/Chicago or local time' },
      analytics: { type: 'string', description: 'Owner-provided account analytics or performance notes; when given they take priority over benchmark windows' },
      platforms: { type: 'string', description: 'For find_communities: reddit, facebook, linkedin or all (default reddit, facebook)' },
      topic: { type: 'string', description: 'Alternative to action: business topic such as bookkeeping, taxes or marketing' },
      profile: { type: 'string', description: 'For save_profile: a JSON object of Business Profile fields to save (for example {"businessName":"...","services":["..."],"brandVoice":"..."}). Only facts the owner confirmed.' },
      patch: { type: 'string', description: 'For save_profile: a JSON object of Business Profile fields to update, merged with the saved profile.' },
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

function parseDate(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const text = String(value).trim();
  if (text.toLowerCase() === 'today') return localTodayIso();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`${label} must be a real date in YYYY-MM-DD form.`);
  const ms = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== text) throw new Error(`${label} must be a real date in YYYY-MM-DD form.`);
  return text;
}

const parseStartDate = (value: unknown): string | undefined => parseDate(value, 'start_date');
const parseEndDate = (value: unknown): string | undefined => parseDate(value, 'end_date');

const FLAT_PROFILE_KEYS: Record<string, keyof BusinessProfile> = {
  business_name: 'businessName', businessName: 'businessName', service_area: 'serviceArea', serviceArea: 'serviceArea',
  website: 'website', services: 'services', ideal_clients: 'idealClients', idealClients: 'idealClients',
  client_needs: 'clientNeeds', clientNeeds: 'clientNeeds', buying_signals: 'buyingSignals', buyingSignals: 'buyingSignals',
  exclusions: 'exclusions', disqualifiers: 'disqualifiers', offers: 'offers', pricing_boundaries: 'pricingBoundaries',
  pricingBoundaries: 'pricingBoundaries', capacity: 'capacity', can_claim: 'canClaim', canClaim: 'canClaim',
  cannot_claim: 'cannotClaim', cannotClaim: 'cannotClaim', brand_voice: 'brandVoice', brandVoice: 'brandVoice',
  tone: 'tone', reading_level: 'readingLevel', readingLevel: 'readingLevel', vocabulary: 'vocabulary',
  visual_direction: 'visualDirection', visualDirection: 'visualDirection', approved_copy: 'approvedCopy',
  approvedCopy: 'approvedCopy', platforms: 'platforms', goals: 'goals', timezone: 'timezone',
  posting_capacity: 'postingCapacity', postingCapacity: 'postingCapacity', analytics_notes: 'analyticsNotes',
  analyticsNotes: 'analyticsNotes', lead_sources: 'leadSources', leadSources: 'leadSources',
  contact_rules: 'contactRules', contactRules: 'contactRules', approval_actions: 'approvalActions', approvalActions: 'approvalActions',
};

function parseJsonObject(value: unknown, label: string): Partial<BusinessProfile> {
  if (value === undefined || value === null || value === '') return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value as Partial<BusinessProfile>;
  try {
    const parsed = JSON.parse(String(value));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    return parsed as Partial<BusinessProfile>;
  } catch {
    throw new Error(`${label} must be a JSON object of Business Profile fields.`);
  }
}

function profilePatchFromArgs(args: Record<string, unknown>): Partial<BusinessProfile> {
  const patch: Record<string, unknown> = {};
  for (const source of [parseJsonObject(args.profile, 'profile'), parseJsonObject(args.patch, 'patch')]) {
    for (const [key, value] of Object.entries(source)) {
      const mapped = FLAT_PROFILE_KEYS[key] ?? (key as keyof BusinessProfile);
      if (value !== undefined) patch[mapped] = value;
    }
  }
  for (const [rawKey, mapped] of Object.entries(FLAT_PROFILE_KEYS)) {
    if (args[rawKey] !== undefined) patch[mapped] = args[rawKey];
  }
  return patch as Partial<BusinessProfile>;
}

function profileFor(projectId?: string): BusinessProfile {
  return projectId ? getBusinessProfile(projectId) : EMPTY_BUSINESS_PROFILE;
}

function textArg(value: unknown): string | undefined {
  return value === undefined || value === null || String(value).trim() === '' ? undefined : String(value);
}

function pillarsArg(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter((item) => item.trim());
  if (typeof value === 'string' && value.trim()) return value.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean);
  return undefined;
}

/** Runs the business_playbook tool. projectId scopes profile reads and saves and calendar defaults. */
export function runBusinessTool(_name: string, args: Record<string, unknown>, projectId?: string): string {
  const rawAction = String(args.action ?? args.topic ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const aliases: Record<string, string> = {
    start: 'startup', start_business: 'startup', starting_a_business: 'startup', checklist: 'startup',
    social: 'social_media', social_media_marketing: 'social_media', content: 'social_media',
    social_media_calendar: 'social_calendar', calendar: 'social_calendar', content_calendar: 'social_calendar',
    business_profile: 'profile', get_profile: 'profile', read_profile: 'profile',
    set_profile: 'save_profile', update_profile: 'save_profile', profile_save: 'save_profile',
    csv: 'calendar_csv', export_csv: 'calendar_csv', social_calendar_csv: 'calendar_csv', calendar_export: 'calendar_csv',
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
  const profile = profileFor(projectId);
  if (action === 'profile') {
    const prefix = projectId
      ? profileGuidance(profile)
      : `No project is active, so the saved project Business Profile is empty. Open a Business project chat or the Practice > Business profile tab to save it.\n\n${profileGuidance(profile)}`;
    const missing = missingProfileFields(profile);
    if (!missing.length) return prefix;
    return `${prefix}\n\nMissing facts to ask about only when needed: ${missing.join(', ')}.`;
  }
  if (action === 'save_profile') {
    if (!projectId) throw new Error('The Business Profile is saved per project. Open a Business project chat to save it.');
    const patch = profilePatchFromArgs(args);
    if (!Object.keys(patch).length) throw new Error('save_profile needs Business Profile fields to save (profile, patch or named fields).');
    useBusinessProfiles.getState().updateProfile(projectId, patch);
    const saved = getBusinessProfile(projectId);
    return `Saved the Business Profile for this project.\n\n${profileGuidance(saved)}`;
  }
  if (action === 'social_media') {
    const platform = args.platform === undefined ? '' : String(args.platform);
    return platformGuide(platform, {
      timezone: textArg(args.timezone) ?? (profile.timezone || undefined),
      region: textArg(args.region),
      audience: textArg(args.audience) ?? profile.idealClients[0],
      analytics: textArg(args.analytics) ?? (profile.analyticsNotes || undefined),
    });
  }
  if (action === 'social_calendar') {
    const platform = textArg(args.platform) ?? (profile.platforms.join(', ') || 'instagram, facebook, linkedin');
    return buildSocialCalendar({
      platform,
      weeks: parseWeeks(args.weeks),
      startDate: parseStartDate(args.start_date),
      endDate: parseEndDate(args.end_date),
      postsPerWeek: parsePosts(args.posts_per_week),
      pillars: pillarsArg(args.pillars),
      objective: textArg(args.objective),
      niche: textArg(args.niche) ?? (profile.services[0] ?? ''),
      audience: textArg(args.audience) ?? (profile.idealClients[0] ?? ''),
      voice: textArg(args.voice) ?? textArg(args.brand_voice) ?? profile.brandVoice,
      goal: textArg(args.goal) ?? textArg(args.objective) ?? (profile.goals[0] ?? ''),
      region: textArg(args.region) ?? 'all',
      timezone: textArg(args.timezone) ?? (profile.timezone || undefined),
      accountAnalytics: textArg(args.analytics) ?? (profile.analyticsNotes || undefined),
      profile,
    });
  }
  if (action === 'calendar_csv') {
    const result = buildSocialCalendarRows({
      startDate: parseStartDate(args.start_date),
      endDate: parseEndDate(args.end_date),
      weeks: parseWeeks(args.weeks),
      platforms: textArg(args.platform),
      postsPerWeek: parsePosts(args.posts_per_week),
      pillars: pillarsArg(args.pillars),
      objective: textArg(args.objective) ?? textArg(args.goal),
      audience: textArg(args.audience),
      voice: textArg(args.voice) ?? textArg(args.brand_voice),
      niche: textArg(args.niche),
      region: textArg(args.region) ?? 'all',
      timezone: textArg(args.timezone),
      analytics: textArg(args.analytics),
      profile,
    });
    return calendarRowsToCsv(result.rows);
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
    throw new Error(`Unknown business_playbook action "${rawAction}". Use one of: ${BUSINESS_TOPICS.map((item) => item.id).join(', ')}, profile, save_profile, social_media, social_calendar, calendar_csv, find_communities, overview.`);
  }
  return renderBusinessTopic(topic);
}

