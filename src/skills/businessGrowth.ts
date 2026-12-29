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
  description: 'Build an editable, platform-specific social media calendar from the saved Business Profile, with honest sourcing labels, a readable preview and a real downloadable UTF-8 CSV.',
  body: [
    'Use business_playbook and calendar_helper tools first; never invent posting times, holidays, client results or platform best practices.',
    'Step 1: read the saved Business Profile (business_playbook action profile) and ask only for missing or conflicting facts: business, ideal client, main goal, platforms, date range, cadence and time zone.',
    'Step 2: call business_playbook action social_media for the chosen platforms. Report suggested days and posting windows with their source, publication or update date, audience, region and time zone. Say clearly that benchmark windows are general starting points, not universally best and not account analytics, and prefer the owner\'s account analytics when provided. Never promise reach or leads.',
    'Step 3: call calendar_helper for the exact start date, weekdays and holidays in the period, and use business_playbook action social_calendar or calendar_csv for dated slots. Vary format, hook, creative and call to action by platform instead of cloning one caption everywhere. Keep holiday hooks only where they fit the brand and audience; mark approximate or regional dates.',
    'Step 4: give a readable preview and a valid downloadable UTF-8 CSV (business_playbook action calendar_csv or the Practice > Social calendar tab) with a header row and this stable column order: date,day,local_time,timezone,platform,audience_segment,content_pillar,funnel_stage,format,hook,caption,call_to_action,visual_prompt,hashtags,source_or_claim,status,results_to_review. Quote commas, quotes and multiline content correctly. Let the owner edit the calendar before export, then save the CSV to the project.',
    'Step 5: to find communities, call business_playbook action find_communities, then run its queries with web_search. List real candidate subreddits and Facebook groups with links and why they fit. Remind the user to read rules, join as themselves and help before promoting.',
    'Step 6: after the campaign, compare the scheduled time and format with the results the owner enters (results_to_review) and suggest controlled adjustments: repeat what worked and test one variable at a time. Use only the owner\'s numbers and never promise reach or leads.',
    'Do not post, send, join or message anyone yourself. Never fabricate history, outcomes, pricing, credentials, statistics, testimonials or claims.',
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
    'Use business_playbook and calendar_helper before giving specific business or calendar advice. Read the saved Business Profile (business_playbook action profile) and use it automatically; ask only for missing or conflicting information. Never fabricate business history, client outcomes, pricing, credentials, statistics, testimonials or service claims.',
    'For marketing and social media: call business_playbook action social_media, then social_calendar or calendar_csv when the user wants a schedule. Label every posting window with source, date, audience, region and time zone, and say whether it is a benchmark starting point or the owner\'s account analytics. Deliver a readable preview plus a valid downloadable UTF-8 CSV that the owner can edit before export. Never calculate holidays or weekdays in your head; use calendar_helper for Easter, Thanksgiving, Black Friday, Cyber Monday, Giving Tuesday, Administrative Professionals Day/Secretary\'s Day and all other dates.',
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
