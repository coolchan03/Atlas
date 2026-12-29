/**
 * Business and social-growth knowledge for skill prompts. Kept as a small text module (not a bundled
 * third-party pack) so business projects and agents can reference the same playbooks as the tools.
 * The tool business_playbook is the primary entry point; this reference is for skill/prompt authors.
 */
import type { ParsedSkill } from './parseSkill';
import { BUSINESS_GROWTH_REFERENCE } from '../services/tools/businessPlaybook';

export const BUSINESS_GROWTH_REFERENCE_TEXT = BUSINESS_GROWTH_REFERENCE;

export const SOCIAL_MEDIA_CALENDAR_SKILL: ParsedSkill = {
  name: 'social-media-calendar',
  description: 'Build a social media marketing calendar with the best posting days and times per platform, a 4-week schedule, content mix, holiday hooks and places to find subreddits and Facebook groups.',
  body: [
    'Use the business_playbook and calendar_helper tools first; never invent posting times, holidays or platform best practices.',
    'Step 1: ask for the business, ideal customer, main goal and 2-3 platforms if missing. Pick only platforms where the audience already spends time.',
    'Step 2: call business_playbook action social_media for the chosen platforms. Report best days, posting windows, cadence, formats and content mix. Say clearly that times are general starting points and must be tested with the user\'s own analytics for 4-6 weeks.',
    'Step 3: call calendar_helper for the exact start date, weekdays and holidays in the period. Use business_playbook action social_calendar with the user\'s platform, start date, weeks, niche, audience and goal to get exact dated slots.',
    'Step 4: present the calendar as a clean table (date, day, time, platform, format, post idea, call to action). Keep holiday hooks only where they fit the brand. Mark approximate or regional dates.',
    'Step 5: to find communities, call business_playbook action find_communities, then run its queries with web_search. List real candidate subreddits and Facebook groups with links and why they fit. Remind the user to read rules, join as themselves and help before promoting.',
    'Never promise results, invent statistics, or claim a posting time guarantees reach. Do not post or join anything yourself.',
  ].join(' '),
  userInvocable: true,
  needs: [],
  license: 'MIT',
  source: 'Atlantis built-in skill library',
};

export const BUSINESS_GROWTH_SKILL: ParsedSkill = {
  name: 'business-growth',
  description: 'Practical help starting and running a business: marketing, bookkeeping, taxes, procurement, finance, management, planning and problem solving, with tools that contain the playbooks and a perpetual holiday calendar.',
  body: [
    'Use business_playbook and calendar_helper before giving specific business or calendar advice.',
    'For marketing and social media: call business_playbook action social_media, then social_calendar when the user wants a schedule. Never calculate holidays or weekdays in your head; use calendar_helper for Easter, Thanksgiving, Black Friday, Cyber Monday, Giving Tuesday, Administrative Professionals Day/Secretary\'s Day and all other dates.',
    'For finding communities: call business_playbook action find_communities, then web_search its queries, read results and list real groups with links and rules. Never invent communities or encourage spam.',
    'For bookkeeping, taxes, procurement, finance, management, planning or problem solving: call business_playbook for the matching topic and turn the checklist into next steps with owners and dates. Use calculator or study_math for exact numbers instead of guessing.',
    'Always separate general guidance from professional advice. Say plainly that tax, legal and accounting rules depend on the user\'s country and situation, and suggest a qualified professional for decisions.',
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
