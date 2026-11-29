/** Skills grouped by what they are for, so the list reads as a handful of choices instead of thirty names. */
export interface SkillCategory { id: string; title: string; hint: string; names: string[] }

export const SKILL_CATEGORIES: SkillCategory[] = [
  { id: 'explain', title: 'Explain and teach', hint: 'Make something clear',
    names: ['summarize', 'explain-simply', 'code-explainer', 'socratic-method'] },
  { id: 'make', title: 'Make something', hint: 'Quizzes, flashcards, tables, notes and ideas',
    names: ['study-quiz', 'flashcards', 'text-to-table', 'meeting-notes', 'meeting-prep-brief', 'brainstorm'] },
  { id: 'pictures', title: 'Pictures', hint: 'Describe image styles in detail and write image prompts',
    names: ['photo-styles'] },
  { id: 'rewrite', title: 'Rewrite and fix writing', hint: 'Proofread, change the tone, answer messages',
    names: ['proofread', 'rewrite-tone', 'email-reply', 'cut-ai-slop', 'humanize-writing', 'novel-workflow', 'continuity-editor'] },
  { id: 'language', title: 'Change how it is written', hint: 'Plain, simple or controlled language and special styles',
    names: ['simplified-technical-english', 'basic-english', 'plain-legal-language', 'special-english-voa', 'procedure-controlled-language',
      'zero-adjective', 'phenomenological-description', 'historical-era-voice', 'pseudocode-to-prose'] },
  { id: 'think', title: 'Think and decide', hint: 'Careful reasoning, checking facts, solving problems',
    names: ['math-steps', 'decision-helper', 'fact-check-careful', 'grounded-answers', 'first-principles', 'steelman-redteam', 'morphological-analysis', 'stress-test-decision', 'devils-advocate', 'pre-mortem'] },
  { id: 'cpa', title: 'CPA exam', hint: 'Tutor, practice questions, simulations and tax research for the CPA exam',
    names: ['cpa-exam-tutor', 'cpa-mcq-coach', 'cpa-tbs-coach', 'cpa-tax-research', 'journal-entry-checker', 'financial-statement-reader'] },
  { id: 'bar', title: 'Bar exam', hint: 'Rules, essays, multiple-choice and performance tests for the bar exam',
    names: ['bar-exam-tutor', 'irac-essay-coach', 'mbe-question-coach', 'bar-issue-spotter', 'bar-rule-statements', 'mpt-coach', 'case-brief'] },
  { id: 'study', title: 'Study methods', hint: 'Spaced review, learning from mistakes, explaining it back and exam day',
    names: ['spaced-review-plan', 'error-log-review', 'explain-it-back', 'exam-countdown', 'interleaved-practice', 'drill-maker', 'learning-recap'] },
  { id: 'work', title: 'Tax, law and project work', hint: 'Memos, legal research, citation checks and long projects',
    names: ['tax-position-memo', 'legal-research-plan', 'citation-checker', 'project-plan-files', 'reconciliation-checker', 'audit-risk-assessment', 'irs-notice-triage', 'basis-tracker', 'redline-explainer', 'deadline-calculator', 'client-intake'] },
  { id: 'support', title: 'Talking things through', hint: 'A gentler way to look at another side of a personal decision, when you ask for it',
    names: ['perspective-check'] },
  { id: 'founder', title: 'Founders and small business', hint: 'Test an idea, check the numbers, the offer and the price, then plan the launch',
    names: ['founder-board-memo', 'unit-economics-check', 'offer-value-check', 'price-corridor-test', 'buyer-reality-check', 'founder-launch-steps'] },
  { id: 'web', title: 'Websites, design and documents', hint: 'Build a page, pick a style, check accessibility, tidy a document or turn pasted text into Markdown',
    names: ['website-single-page', 'ui-style-picker', 'design-tokens-spec', 'ui-critique-hierarchy', 'accessibility-page-check', 'landing-copy-sections', 'deck-outline-brief', 'document-structure-pass', 'convert-to-markdown', 'table-to-markdown'] },
  { id: 'marketing', title: 'Marketing and search', hint: 'Search audits, copy, emails, ads, launches and social posts',
    names: ['seo-page-audit', 'keyword-topic-plan', 'meta-tags-writer', 'schema-jsonld-writer', 'answer-ready-content', 'content-brief-seo', 'cro-page-review', 'positioning-statement', 'cold-email-draft', 'email-sequence-plan', 'ad-copy-variants', 'launch-plan-marketing', 'competitor-compare-page', 'brand-voice-profile', 'social-post-pack', 'hook-first-line', 'content-calendar-month', 'short-video-script'] },
  { id: 'code', title: 'Code quality', hint: 'Review, refactor, find bugs and write specs and pull request texts',
    names: ['clean-code-review', 'small-step-refactor', 'legacy-safe-change', 'deep-module-review', 'ubiquitous-language', 'failure-modes-review', 'data-system-tradeoffs', 'boundary-review', 'bug-root-cause', 'pr-description-writer', 'spec-first-plan'] },
  { id: 'research', title: 'Research', hint: 'Plan a search, sharpen a question, design and check experiments, draft and review a paper',
    names: ['literature-search-plan', 'research-question-sharpener', 'experiment-design-plan', 'results-analysis-check', 'paper-section-writer', 'figure-table-brief', 'prereview-checklist', 'journal-fit-check'] },
  { id: 'memory', title: 'Memory', hint: 'Write down decisions and facts with their source, and look them up later',
    names: ['memory-capture', 'memory-recall'] },
  { id: 'life', title: 'Plan your life', hint: 'Trips, meals and your day',
    names: ['trip-planner', 'recipe-from-ingredients', 'daily-planner'] },
  { id: 'jobs', title: 'Multi-step jobs', hint: 'Work through a job step by step: statements, repairs, dinner, letters, contracts and more',
    names: ['bank-statement-to-csv', 'repair-helper', 'dinner-from-what-i-have', 'explain-this-letter', 'writing-coach', 'how-does-this-work', 'contract-reader', 'meeting-followups', 'bill-and-warranty-reminders'] },
];

/** Skills the person added themselves, which belong to no ready-made group. */
export const OWN_CATEGORY: SkillCategory = { id: 'own', title: 'My own skills', hint: 'Skills you added from a file or pasted text', names: [] };

/** The group a skill belongs to; anything not in a ready-made group is the person's own. */
export function categoryOf(name: string): SkillCategory {
  return SKILL_CATEGORIES.find((c) => c.names.includes(name)) ?? OWN_CATEGORY;
}
