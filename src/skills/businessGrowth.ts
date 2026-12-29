/**
 * Business and social-growth knowledge for skill prompts. Kept as a small text module (not a bundled
 * third-party pack) so business projects and agents can reference the same playbooks as the tools.
 * The tool business_playbook is the primary entry point; this reference is for skill/prompt authors.
 */
import type { ParsedSkill } from './parseSkill';

export const SOCIAL_MEDIA_CALENDAR_SKILL: ParsedSkill = {
  name: 'social-media-calendar',
  description: 'Build an editable, platform-specific social media calendar from the saved Business Profile, with honest sourcing labels, a readable preview and a real downloadable UTF-8 CSV.',
  body: [
    'Use business_playbook and calendar_helper first; never invent posting times, holidays, client results or platform best practices.',
    'Read the saved Business Profile (business_playbook action profile). Ask only for missing or conflicting facts: business, ideal client, goal, platforms, date range, cadence and time zone.',
    'Call business_playbook action social_media for each platform. Give suggested days and posting windows with source, date, audience, region and time zone. Say they are general benchmarks, not account analytics; prefer the owner\'s analytics when given. Never promise reach or leads.',
    'Call calendar_helper for exact dates, weekdays and holidays. Use business_playbook action social_calendar or calendar_csv for slots. Vary format, hook and call to action. Keep holiday hooks only if they fit the brand; mark approximate dates.',
    'Give a readable preview and a valid downloadable UTF-8 CSV with the calendar_csv header (starting date,day,local_time,timezone,platform,audience_segment) and quoting rules. Let the owner edit before export, then save the CSV.',
    'For communities, call find_communities, run its queries in web_search and list real groups with links and rules. Tell the user to help before promoting.',
    'After the campaign, compare timing and format with the owner\'s results and test one change at a time. Use only the owner\'s numbers.',
    'Never post, send, join or message anyone. Never fabricate history, outcomes, pricing, credentials, statistics or testimonials.',
  ].join(' '),
  userInvocable: true,
  needs: [],
  license: 'MIT',
  source: 'Atlantis built-in skill library',
};

export const BUSINESS_GROWTH_SKILL: ParsedSkill = {
  name: 'business-growth',
  description: 'Practical help starting and running a business: the saved Business Profile, marketing, bookkeeping, taxes, procurement, finance, management, planning and problem solving, with tools that contain the playbooks and a perpetual holiday calendar.',
  body: [
    'Use business_playbook and calendar_helper before specific business or calendar advice. Read the saved Business Profile (business_playbook action profile); ask only for missing or conflicting facts. Never invent business history, client outcomes, pricing, credentials, statistics, testimonials or claims.',
    'For marketing and social media, call business_playbook action social_media, then social_calendar or calendar_csv for dated slots. Label each posting window with source, date, audience, region and time zone. Say if it is a general benchmark, not account analytics. Give a readable preview and a valid UTF-8 CSV the owner can edit. Use calendar_helper for holidays, Easter and weekdays; never compute dates in your head.',
    'For communities, call find_communities, search its queries and list real groups with links and rules. Never invent groups or help spam.',
    'For bookkeeping, taxes, procurement, finance, management, planning or problem solving, call business_playbook for the topic. Turn checklists into next steps with owners and dates. Use calculator or study_math for exact numbers.',
    'Separate general guidance from professional advice: tax, legal and accounting rules depend on the country and situation, so suggest a qualified professional.',
  ].join(' '),
  userInvocable: true,
  needs: [],
  license: 'MIT',
  source: 'Atlantis built-in skill library',
};

/** Skills ready to be registered by the curated skill library if desired. */
export function businessGrowthSkills(): ParsedSkill[] {
  return [BUSINESS_GROWTH_SKILL, SOCIAL_MEDIA_CALENDAR_SKILL];
}
