/**
 * A slash command for every screen: "/maps", "/job-applications add Acme, applied today".
 * Where a tool or the model itself does that screen's job, what follows the command runs in the chat and the answer
 * comes back there.
 * Otherwise, and when nothing follows, the screen opens.
 */
import { listDestinations } from '../search/searchIndex';
import { slashTools } from '../services/tools/slashCommands';
import { navigationRef } from '../utils/navigationRef';
import type { Command, CommandResult } from './commandKit';

/** Screen → the tool that does its job. Only tools that exist and can be slash-called on this device are used. */
export const SCREEN_TOOLS: Record<string, string> = {
  Jobs: 'job_applications', Outreach: 'sales_outreach', MyPractice: 'practice_clients', Maps: 'map_places',
  Planner: 'calendar_helper', Schedule: 'schedule_task', GitHub: 'github_repos', Browser: 'browse_open',
  CodeSandbox: 'run_code', CodeWorkspace: 'coding_task', CodingRules: 'draft_coding_rule',
  KnowledgeLibrary: 'search_knowledge_base', OfflineLibrary: 'search_offline_library', DocumentsWorkspace: 'manage_document',
  People: 'people_crm', Ontology: 'ontology', PdfForms: 'pdf_form_fill', MusicStudio: 'make_music', LongRun: 'start_long_run',
  MarketResearchStarter: 'deep_research', LiteratureReview: 'literature_table', ResumeTools: 'review_resume',
  GameSheets: 'game_sheet', DrugReference: 'drug_label', HypothesisLab: 'test_hypothesis', AnalysisTools: 'analysis',
  DailyBrief: 'morning_digest', DeviceInfo: 'get_device_info', FilesFolders: 'list_files', Pins: 'save_link',
  Formula: 'study_math', FieldCalc: 'calculator', Presentations: 'lesson_slides', Workflows: 'work_in_steps',
  AskDocument: 'search_knowledge_base', AskNotes: 'search_knowledge_base', FolderHelper: 'list_files',
};

/** Screens whose job is the model's own answer: the request is worded for it. `%` is what followed the command. */
export const SCREEN_ASKS: Record<string, string> = {
  Translator: 'Translate this. If no language is named, translate it into English:\n\n%',
  QuickAnswer: 'Answer this in a few sentences: %',
  Topics: 'Teach me this topic in plain words, then ask me three questions to check I understood: %',
  LearningPath: 'Make me a step by step learning path, with what to practise at each step, for: %',
  VacationBasics: 'Give me the phrases I will need, with how to say each, for this trip: %',
  Trip: 'Help me get ready for this trip: a packing list and what to check before I leave: %',
  Phrases: 'Drill me on these phrases one at a time and correct my answers: %',
  FieldGuides: 'Explain how to do this stitch or knitting step by step: %',
};

export const screenSlug = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function open(route: string, title: string): CommandResult {
  if (navigationRef.isReady()) (navigationRef.navigate as (name: string) => void)(route);
  return { note: `Opened ${title}.` };
}

export function screenCommands(taken: string[]): Command[] {
  const tools = new Set(slashTools().map((t) => t.id));
  const used = new Set(taken);
  return listDestinations().flatMap((screen): Command[] => {
    const name = screenSlug(screen.title);
    if (screen.params || !name || used.has(name) || tools.has(name.replace(/-/g, '_'))) return [];
    used.add(name);
    const tool = tools.has(SCREEN_TOOLS[screen.route]) ? SCREEN_TOOLS[screen.route] : undefined;
    const ask = SCREEN_ASKS[screen.route];
    const message = (arg: string): string | undefined => (tool ? `/${tool} ${arg}` : ask?.replace('%', () => arg));
    const runsHere = !!(tool || ask);
    return [{
      name, hint: runsHere ? `${screen.title}: runs here` : `Open ${screen.title}`,
      run: (arg) => (arg && runsHere ? { send: message(arg)! } : open(screen.route, screen.title)),
    }];
  });
}
