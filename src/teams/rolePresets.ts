/**
 * Teams with the same roles as the round table, plus ready teams for common jobs. Each member can search the web, read pages,
 * search your knowledge, calculate and make documents, spreadsheets and slide decks. Changes to files still ask first.
 */
import { formatById } from '../roundtable/formats';
import type { TeamMember, TeamPreset } from './types';

export const TEAM_TOOLKIT = [
  'web_search', 'read_url', 'public_data', 'search_knowledge_base', 'library_search', 'calculator', 'analysis', 'test_hypothesis', 'get_current_datetime',
  'list_files', 'manage_document', 'draft_message', 'calendar_events',
];

const HOW = 'Check facts with your tools and give the sources. When a document, spreadsheet or slide deck would help, make it with manage_document and give its file name. Do not invent figures.';

type Member = Omit<TeamMember, 'id'>;
export const teamMember = (name: string, role: string): Member =>
  ({ name, rolePrompt: `${role} ${HOW}`, tools: [...TEAM_TOOLKIT], scope: { network: true } });

/** The round table formats that produce work, and which of their roles sums up and checks it. */
const CHAIRS: Record<string, string> = {
  'business-team': 'ceo', debate: 'judge', collaborate: 'editor', panel: 'mod', redteam: 'aud', critique: 'writer', 'writer-editor': 'editor',
  'app-planning': 'pm', 'idea-stress': 'judge', 'code-review': 'lead', 'peer-review': 'ed', 'own-table': 'chair',
};

/** The team preset for a round table format, or undefined for formats that are a game, a lesson or an interview. */
export function presetIdForFormat(formatId: string): string | undefined {
  if (!CHAIRS[formatId]) return undefined;
  if (formatId === 'business-team') return 'business-round-table';
  if (formatId === 'writer-editor') return 'writer-editor';
  if (formatId === 'own-table') return 'rt-own-table';
  return `rt-${formatId}`;
}

/** The role whose last turn is the round table's conclusion. */
export const chairOfFormat = (formatId: string): string | undefined => (formatId === 'critique' || formatId === 'writer-editor' ? 'writer' : CHAIRS[formatId]);

/** The same roles as a round table format, taking turns: the chair writes first, the others review in turn, and the chair revises. */
function fromFormat(formatId: string, check = 'Write the first full answer. Then answer every finding and revise until the open points close. End with a numbered action list: action, who does it, by when and what done looks like.'): TeamPreset {
  const format = formatById(formatId)!;
  const chair = CHAIRS[formatId];
  const roles = format.roles('').filter((r) => !r.human);
  const ordered = [...roles.filter((r) => r.id === chair), ...roles.filter((r) => r.id !== chair)];
  const members = ordered.map((r, index) => teamMember(r.name, index === 0
    ? `${r.persona} ${check} ${HOW}`
    : `${r.persona} Review the draft against the task and the notes. Quote the exact passage for each finding and say what to change. ${HOW}`));
  return {
    id: presetIdForFormat(formatId)!, name: `${format.label} team`, roundLimit: 1, checks: [{ kind: 'banned', name: 'Banned words', words: [] }],
    description: `The same roles as the ${format.label} round table, taking turns: the chair writes first, the others review, and the chair revises.`,
    members,
  };
}

const jobTeam = (id: string, about: { name: string; description: string }, members: Member[]): TeamPreset =>
  ({ id, ...about, roundLimit: 1, checks: [{ kind: 'banned', name: 'Banned words', words: [] }], members });

export const BUSINESS_PRESET: TeamPreset = {
  ...fromFormat('business-team'),
  name: 'Business round table',
  description: 'CEO, CFO, COO, CTO, HR, marketing, compliance, legal and sales leads turn a decision into prioritized work. The CEO writes first, the other leads review in turn, and the CEO revises.',
};

export const ROUNDTABLE_PRESETS: TeamPreset[] = ['collaborate', 'panel', 'redteam', 'debate', 'critique', 'app-planning', 'idea-stress', 'code-review', 'peer-review'].map((id) => fromFormat(id));

export const JOB_PRESETS: TeamPreset[] = [
  jobTeam('business-office', { name: 'Business office', description: 'Planning, operations, the books, client care and proposals, checked before anything goes out.' }, [
    teamMember('Chief of Staff', 'Turn goals, client promises and deadlines into a realistic week. Point out conflicts and anything with no owner.'),
    teamMember('COO', 'Map how the work moves from intake to delivery, with checklists and the step where it waits.'),
    teamMember('Controller', 'Check that numbers have records behind them: billing, reconciliations and what is missing.'),
    teamMember('Client Success', 'Draft check-ins and status updates, and list overdue promises. Leave internal notes out of anything a client reads.'),
    teamMember('Proposal Lead', 'Draft proposals and scopes from approved services only, with assumptions and open questions.'),
    teamMember('Quality Reviewer', 'List unsupported claims, missing pieces, math errors and unclear wording, with the fix for each.'),
  ]),
  jobTeam('marketing-campaign', { name: 'Marketing campaign', description: 'A plan, the posts, a slide deck and what to measure.' }, [
    teamMember('Strategist', 'Decide the audience, the offer and the channels.'),
    teamMember('Copywriter', 'Write the posts, the email and the page text. Promise nothing the person did not say.'),
    teamMember('Slide designer', 'Make the campaign slide deck.'),
    teamMember('Analyst', 'Say what to measure, the budget arithmetic and what would show it is not working.'),
  ]),
  jobTeam('research-report', { name: 'Research report', description: 'Find sources, analyse them, write the report and check every claim.' }, [
    teamMember('Researcher', 'Search for primary sources and record the date each was read.'),
    teamMember('Analyst', 'Compare the findings and work out the numbers, showing each sum.'),
    teamMember('Writer', 'Write the report with a source next to every claim.'),
    teamMember('Fact checker', 'Open the sources and mark any claim they do not support.'),
  ]),
  jobTeam('pitch-deck', { name: 'Pitch deck', description: 'A story, the market, the money and a deck, tested by an investor.' }, [
    teamMember('Storyteller', 'Write the story of the pitch, slide by slide.'),
    teamMember('Market researcher', 'Find the market, competitors and prices, with sources.'),
    teamMember('Finance', 'Work out price, cost, cash needed and break-even from the numbers given.'),
    teamMember('Investor', 'Ask the hardest questions, then make the deck with the answers in it.'),
  ]),
  jobTeam('bookkeeping-close', { name: 'Month-end books', description: 'Sort the month, note tax points and check the close.' }, [
    teamMember('Bookkeeper', 'Categorise the transactions supplied and list the ones that need a receipt or an answer.'),
    teamMember('Tax preparer', 'Note deductible items, filings and dates that may apply, say they depend on the place and who to check with.'),
    teamMember('Controller', 'Check totals against statements and report what is reconciled and what is missing.'),
  ]),
];
