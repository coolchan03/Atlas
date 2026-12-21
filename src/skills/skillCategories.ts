/** Skills grouped by what they are for, so the list reads as a handful of choices instead of thirty names. */
import { EASEL_SKILL_NAMES, SELLBIRD_SKILL_NAMES, SOCIAL_SKILL_NAMES } from './packs';

export interface SkillCategory { id: string; title: string; hint: string; names: string[] }

export const SKILL_CATEGORIES: SkillCategory[] = [
  { id: 'explain', title: 'Explain and teach', hint: 'Make something clear',
    names: ['summarize', 'explain-simply', 'code-explainer', 'socratic-method'] },
  { id: 'make', title: 'Make something', hint: 'Quizzes, flashcards, tables, notes and ideas',
    names: ['study-quiz', 'flashcards', 'text-to-table', 'meeting-notes', 'brainstorm', 'frontend-design'] },
  { id: 'pictures', title: 'Pictures', hint: 'Describe image styles in detail and write image prompts',
    names: ['photo-styles'] },
  { id: 'rewrite', title: 'Rewrite and fix writing', hint: 'Proofread, change the tone, answer messages',
    names: ['proofread', 'rewrite-tone', 'email-reply'] },
  { id: 'language', title: 'Change how it is written', hint: 'Plain, simple or controlled language and special styles',
    names: ['simplified-technical-english', 'basic-english', 'plain-legal-language', 'special-english-voa', 'procedure-controlled-language',
      'zero-adjective', 'phenomenological-description', 'historical-era-voice', 'pseudocode-to-prose'] },
  { id: 'think', title: 'Think and decide', hint: 'Careful reasoning, checking facts, solving problems',
    names: ['math-steps', 'decision-helper', 'fact-check-careful', 'grounded-answers', 'first-principles', 'steelman-redteam', 'morphological-analysis'] },
  { id: 'life', title: 'Plan your life', hint: 'Trips, meals and your day',
    names: ['trip-planner', 'recipe-from-ingredients', 'daily-planner'] },
  { id: 'business', title: 'Marketing and business', hint: 'Copy, search listings, ads, prices and social posts',
    names: ['copywriting', 'seo-basics', 'ad-copy', 'pricing-page', 'social-posts'] },
  { id: 'channel', title: 'Skills channel', hint: 'Open packs for your business, magazine and social media: full lead finder, brand profile, content workflow and sales outreach',
    names: ['lead-finder', 'brand-profile', 'easel-content-workflow', 'sales-outreach'] },
  { id: 'social', title: 'Social media skills', hint: 'The full social-media-skills library: strategy, platform growth, writing, SEO, scheduling and analytics',
    names: SOCIAL_SKILL_NAMES.filter((n) => n !== 'brand-profile') },
  { id: 'sellbird', title: 'Sales playbooks (Sellbird)', hint: 'The full Sellbird library: qualification, research, email frameworks, objections, follow-up and agent prompts',
    names: SELLBIRD_SKILL_NAMES },
  { id: 'easel', title: 'Content studio (Easel)', hint: 'The full Easel library: writing, pictures, cards, short video, audio, publishing and growth for each platform',
    names: EASEL_SKILL_NAMES },
  { id: 'jobs', title: 'Multi-step jobs', hint: 'Work through a job step by step: statements, repairs, dinner, letters, contracts and more',
    names: ['bank-statement-to-csv', 'pain-point-mining', 'git-playbook', 'repair-helper', 'dinner-from-what-i-have', 'explain-this-letter', 'writing-coach', 'how-does-this-work', 'contract-reader', 'meeting-followups', 'bill-and-warranty-reminders', 'debug-code', 'review', 'test'] },
];

/** Skills the person added themselves, which belong to no ready-made group. */
export const OWN_CATEGORY: SkillCategory = { id: 'own', title: 'My own skills', hint: 'Skills you added from a file or pasted text', names: [] };

/** The group a skill belongs to; anything not in a ready-made group is the person's own. */
export function categoryOf(name: string): SkillCategory {
  return SKILL_CATEGORIES.find((c) => c.names.includes(name)) ?? OWN_CATEGORY;
}
