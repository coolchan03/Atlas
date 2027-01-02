/**
 * Tools added in the December 2026 feature round, gathered here so registry.ts and handlers.ts each carry one line for all of
 * them. Each tool's behaviour lives in its own module; this file only lists the specs and sends a call to the right runner.
 */
import type { ToolDefinition, ToolOutput } from './types';
import { SCREEN_TOOL_SPECS, SCREEN_TOOL_IDS } from '../../windowsHost/screenTools';
import { VSCODE_TOOL_SPECS } from '../../windowsHost/vscodeTool';
import { YOUTUBE_WATCH_TOOL_SPECS } from '../../youtube/channelWatch';
import { VERCEL_TOOL_SPECS } from '../../devlinks/vercel';
import { REVERSE_TOOL_SPECS } from '../../devlinks/reverseEngineer';
import { CODING_TASKS_TOOL_SPECS } from '../../coding/codingTaskList';
import { WORK_PLAN_TOOL_SPECS } from '../../plans/workPlan';
import { SEARCH_CHATS_TOOL_SPECS } from '../../search/chatRecall';
import { READ_TOOL_OUTPUT_SPECS } from './outputStash';
import { DEBUG_TOOL_SPECS } from '../../coding/debugToolSpecs';
import { SEARCH_CODE_TOOL_SPECS } from '../../coding/searchCode';
import { CANVAS_TOOL_SPECS } from '../../widgets/canvas/canvasTool';
import { PDF_FORM_TOOL_SPECS } from '../../pdfForms/pdfFormTool';
import { ONTOLOGY_TOOL_SPECS } from '../../ontology/ontologyTool';
import { HOW_TO_TOOL_SPECS } from '../../howto/howToGuide';
import { SAVE_LINK_TOOL_SPECS } from '../../knowledge/saveLink';
import { COMPANY_WATCH_TOOL_SPECS } from '../../watch/companyWatchTool';
import { JOB_TOOL_SPECS } from '../../jobs/jobTool';
import { PRACTICE_TOOL_SPECS } from '../../practice/practiceTool';
import { WIDGET_TOOL_SPECS } from '../../widgets/host/widgetTool';
import { SALES_OUTREACH_TOOL_SPECS } from '../../outreach/outreachTool';
import { DEEP_RESEARCH_TOOL_SPECS } from '../deepResearchToolSpec';
import { GOAL_TOOL_SPECS } from '../../goals/goal';
import { LONG_TASK_TOOL_SPECS } from '../../assistant/longTaskSpecs';
import { LEAD_TOOL_SPECS } from '../../leads/leadTool';
import { BUSINESS_DESK_TOOL_SPECS, runBusinessDeskTool } from './businessDeskTools';
import { MAIL_TOOL_SPECS } from '../../mail/mailTool';
import { APP_TOOL_SPECS } from '../../connect/appToolSpecs';
import { WINDOWS_FILE_TOOL_SPECS } from '../../windowsHost/fileTools';

export const EXTRA_TOOL_SPECS: ToolDefinition[] = [
  ...APP_TOOL_SPECS,
  ...SCREEN_TOOL_SPECS,
  ...VSCODE_TOOL_SPECS,
  ...YOUTUBE_WATCH_TOOL_SPECS,
  ...ONTOLOGY_TOOL_SPECS,
  ...HOW_TO_TOOL_SPECS,
  ...SAVE_LINK_TOOL_SPECS,
  ...COMPANY_WATCH_TOOL_SPECS,
  ...VERCEL_TOOL_SPECS,
  ...REVERSE_TOOL_SPECS,
  ...CODING_TASKS_TOOL_SPECS,
  ...WORK_PLAN_TOOL_SPECS,
  ...SEARCH_CHATS_TOOL_SPECS,
  ...READ_TOOL_OUTPUT_SPECS,
  ...DEBUG_TOOL_SPECS,
  ...SEARCH_CODE_TOOL_SPECS,
  ...CANVAS_TOOL_SPECS,
  ...PDF_FORM_TOOL_SPECS,
  ...JOB_TOOL_SPECS,
  ...PRACTICE_TOOL_SPECS,
  ...WIDGET_TOOL_SPECS,
  ...SALES_OUTREACH_TOOL_SPECS,
  ...DEEP_RESEARCH_TOOL_SPECS,
  ...GOAL_TOOL_SPECS,
  ...LONG_TASK_TOOL_SPECS,
  ...LEAD_TOOL_SPECS,
  ...BUSINESS_DESK_TOOL_SPECS,
  ...MAIL_TOOL_SPECS,
  ...WINDOWS_FILE_TOOL_SPECS,
];

/** Permission groups for these tools, shown with the other groups on the tools screen (chatTools.ts). */
export const EXTRA_TOOL_GROUPS: Array<{ id: string; label: string; hint: string; tools: string[] }> = [
  { id: 'screen', label: 'Screen control', hint: 'Windows app only: look at the screen (numbered controls, screen text and a screenshot a vision model can see), click, type, press keys (including Win shortcuts and volume/media keys), scroll, drag, open apps with arguments, control windows, and read or set the clipboard. Turn on Screen control under Coding rules first. Looking and waiting are read-only and run without asking; each click, type, scroll, drag, launch, window change or clipboard change still asks for your yes', tools: ['screen_look', 'screen_launch', 'screen_focus', 'screen_window', 'screen_wait', 'screen_click', 'screen_type', 'screen_key', 'screen_scroll', 'screen_drag', 'screen_clipboard'] },
  { id: 'devlinks', label: 'Developer links', hint: 'Open files in VS Code (Windows app) and read Vercel deploy status (read only)', tools: ['open_in_vscode', 'vercel_status'] },
  { id: 'reverse', label: 'Reverse engineering', hint: 'Coding mode helpers: read API calls from a HAR file, decode tokens, turn JSON into types, identify a file from its header, and on Windows capture a site\'s API to a client with reverse-api-engineer (asks first). Coder chats always include both', tools: ['reverse_engineer', 'capture_api'] },
  { id: 'searchcode', label: 'Search code', hint: 'Finds a name or message in the project files, like grep (reads only)', tools: ['search_code'] },
  { id: 'debug', label: 'Debug code', hint: 'Reproduces a bug, lists likely causes with evidence, fixes one at a time and proves the fix with your tests (asks first)', tools: ['debug_code'] },
  { id: 'longresults', label: 'Long results', hint: 'Keeps a result that is too long to show and lets the AI search or page through it', tools: ['read_tool_output'] },
  { id: 'recall', label: 'Search earlier chats', hint: 'The AI looks through your earlier chats for past work and decisions (never locked or private ones)', tools: ['search_chats'] },
  { id: 'workplan', label: 'Work plan', hint: 'A written goal, steps and notes for a long task, kept outside the chat so nothing is lost', tools: ['work_plan'] },
  { id: 'longtasks', label: 'Long tasks', hint: 'Start a whole book in the background, or a Long run over a project\'s documents. Both work in every mode and show in Long tasks. Agent mode always includes them. Asks first', tools: ['write_book', 'start_long_run'] },
  { id: 'tasklist', label: 'Task list', hint: 'A short list of steps for a coding job, ticked off as the work goes, shown in the chat', tools: ['coding_tasks'] },
  { id: 'app', label: 'The app itself', hint: 'The AI can open any screen for you and, after you say yes, read what you saved on it', tools: ['open_screen', 'read_screen_records'] },
  { id: 'widgets', label: 'Open tools', hint: 'The AI can open a tool such as the calculator in the chat for you to use with its own controls. It cannot press anything in it', tools: ['open_widget'] },
  { id: 'canvaswidget', label: 'Canvas widget', hint: 'Design the free-form home-screen widget: shapes, text, icons, pictures, rings, gradients and live values. Asks before saving a design', tools: ['canvas_widget_show', 'design_canvas_widget'] },
  { id: 'pdfforms', label: 'PDF forms', hint: 'Read the fields of a PDF form and save a filled copy; the original is kept and signatures are left to you. Asks before saving', tools: ['pdf_form_fields', 'pdf_form_fill'] },
  { id: 'companywatch', label: 'Watch companies', hint: 'Follow a company\'s results (SEC filings) or the news about a competitor', tools: ['watch_company'] },
  { id: 'savelink', label: 'Save links', hint: 'Save a web page into the project so its chats can search it', tools: ['save_link'] },
  { id: 'ontology', label: 'People and projects', hint: 'Remember the people, projects and places from your chats and how they connect', tools: ['ontology'] },
  { id: 'howto', label: 'How-to steps', hint: 'Your steps for pushing code, building the APK or Windows app, and publishing a site', tools: ['how_to'] },
  { id: 'jobs', label: 'Job applications', hint: 'Save job postings, track each application\'s stage, and get follow-up and interview reminders. Atlantis never applies or sends anything unless you allow it for that site', tools: ['job_applications'] },
  { id: 'outreach', label: 'Sales outreach', hint: 'Prospects, drafts and replies for this Business project. Never approves or sends: you approve and send in the Sales outreach screen', tools: ['sales_outreach'] },
  { id: 'practice', label: 'My practice', hint: 'Your consulting, bookkeeping and tax clients: deadlines, logged time and what is due', tools: ['practice_clients'] },
  { id: 'email', label: 'Email (Windows)', hint: 'Read your inbox, summarize and answer messages, draft replies and send after your yes. Connect your mailbox under Coding rules, Email account', tools: ['email'] },
  { id: 'winfiles', label: 'Files on this PC (Windows)', hint: 'Move, copy or create folders on this PC inside the Atlas folder, the work folder or folders you picked in a dialog. Never overwrites; asks before each change', tools: ['move_file', 'copy_file', 'create_folder'] },
  { id: 'leads', label: 'Find clients and job leads', hint: 'Search public posts and listings on Reddit, Hacker News, Craigslist and job boards, plus public Facebook and LinkedIn results. Save a lead as a client, prospect or job, and set a daily check. Never logs in or contacts anyone', tools: ['find_leads'] },
  { id: 'businessdesk', label: 'Business desk', hint: 'Repurpose an approved post, build a campaign link, fill a client template from the Business Profile, review a campaign with your own numbers, and make a monthly snapshot. Nothing is posted or sent', tools: ['business_desk'] },
  { id: 'watchers', label: 'Watch channels', hint: 'Watch a YouTube channel and get notes on each new video from its captions', tools: ['watch_youtube_channel'] },
  { id: 'deepresearch', label: 'Deep research', hint: 'The AI searches the web many times, reads the best pages and writes an answer with numbered sources. Needs internet', tools: ['deep_research'] },
  { id: 'goal', label: 'Goal mode', hint: 'Set a goal the AI keeps working at until it is reached or truly blocked. It does not stop early; you can press Stop at any time', tools: ['goal'] },
  { id: 'science', label: 'Science, maths and study', hint: 'Offline science and maths calculators across chemistry, physics, astronomy, biology, meteorology and earth science, plus study helpers and statistics tests. The Analysis tools screen has every method with examples', tools: ['analysis', 'science_data', 'study_math', 'study_helpers', 'test_hypothesis'] },
];

/** When each tool is worth sending with a message (relevantTools.ts). */
export const EXTRA_TRIGGERS: Record<string, RegExp> = {
  open_screen: /\b(open|take me to|go to|launch|bring up|show me) (the |my )?[\w ]{2,30}(screen|page|app|studio|tab|settings)\b|\b(open|take me to|launch) (the |my )?\w+/i,
  read_screen_records: /\b(my|in the) (journal|clients?|leads?|letters?|contacts?|jobs?|trips?|trails?|stud(y|ies)|flash ?cards|goals?|schedule|watchers|teams?|records|saved|pins|checklists?|words|capsules?)\b/i,
  screen_look: /\b(screen|window|desktop|taskbar|tray|click|press|button|type|enter|scroll|drag|slider|minimi[sz]e|maximi[sz]e|restore|resize|close|clipboard|copy|paste|cut|volume|mute|play|pause|media|shortcut|ctrl|alt|win|windows key|keyboard)\b|\b(open|start|launch)\b.{0,40}\b(app|program|notepad|calculator|explorer|edge|chrome|folder|file|website|link)\b|\bwhat('s| is) (open|on)\b/i,
  screen_launch: /\b(open|start|launch) .{0,40}\b(app|program|notepad|calculator|explorer|edge|chrome|folder|file|website|link)\b|\b(notepad|calculator|explorer)\b|\b(working folder|command line arguments?|arguments?|args?)\b/i,
  screen_focus: /\b(switch|focus|go|bring) .{0,30}\b(window|app)\b|\bopen windows?\b/i,
  screen_window: /\b(minimi[sz]e|maximi[sz]e|restore|resize|set[- ]bounds|move)\b.{0,40}\b(window|app|it|this)\b|\b(window|app)\b.{0,40}\b(minimi[sz]e|maximi[sz]e|restore|close|resize|move)\b|\bclose\b.{0,30}\b(window|app)\b/i,
  screen_wait: /\b(wait|give it) .{0,20}(seconds?|load|open)|still loading|finish(ed)? opening\b/i,
  screen_click: /\b(screen|window|click|press|button|desktop)\b/i,
  screen_type: /\b(type|enter|fill|write) .{0,40}\b(in|into)\b|\bscreen\b/i,
  screen_key: /\b(press|shortcut|ctrl|alt|win|windows key|enter|tab|escape|key|keys|volume|volumedown|volumeup|mute|unmute|play|pause|next track|previous track|media)\b/i,
  screen_scroll: /\b(scroll|wheel|down the page|up the page)\b/i,
  screen_drag: /\b(drag|slider|move .{0,30} (window|to)|resize)\b/i,
  screen_clipboard: /\b(clipboard|copy|paste|cut)\b/i,
  open_in_vscode: /\b(vs ?code|visual studio code|open .{0,30}(editor|file|line))\b/i,
  vercel_status: /\b(vercel|deploy(ed|ment|ments|s)?|preview url|production build)\b/i,
  reverse_engineer: /\b(reverse[- ]?engineer\w*|har file|\.har\b|api (calls|endpoints)|endpoints|jwt|decode|base64|hex|json (to )?types?|typescript types?|what (kind of )?file|magic bytes|strings in)\b/i,
  capture_api: /\b(reverse[- ]?engineer\w*|capture (the |a |site'?s? |website'?s? )?(api|requests?|traffic)|har\b|api client|network traffic|browser devtools|devtools|curl)\b/i,
  debug_code: /\b(debug|bug|error|exception|traceback|stack trace|crash\w*|fails?|failing|broken|not working|doesn'?t work|wrong output|undefined is not|typeerror|null)\b/i,
  read_tool_output: /[\s\S]/,
  search_chats: /\b(earlier|before|last time|previous(ly)?|we (made|said|decided|talked|discussed|wrote|built)|you (said|told|made|wrote)|remember|that (plan|script|chat|idea|list)|again|recall|other chat)\b/i,
  work_plan: /\b(plan|steps?|long|research|project|build|write|organi[sz]e|step by step|first|then|todo|to-do|checklist|keep track)\b/i,
  coding_tasks: /\b(code|coding|build|implement|refactor|fix|feature|app|steps?|task list|todo|plan)\b/i,
  canvas_widget_show: /\b(widgets?|home ?screen|kwgt|clock face)\b/i,
  design_canvas_widget: /\b(widgets?|home ?screen|kwgt|clock face)\b/i,
  pdf_form_fields: /\b(pdf|forms?|fill(able)?|fields?)\b/i,
  pdf_form_fill: /\b(pdf|forms?|fill(able)? (in|out)?)\b/i,
  watch_company: /\b(earnings|results|quarterly|10-?[qk]|sec filings?|competitors?|rivals?|news about|keep an eye on|track)\b|\bwatch\b.{0,40}\b(for news|corp|inc|llc|company|competitor)\b/i,
  how_to: /\b(how (do|can|to) i? ?(push|pull|commit|merge|rebase|update|build|publish|deploy|release)|build (an? |the )?(apk|exe|installer)|publish (a |the |my )?(site|website|page|release)|github pages|git (push|pull))\b/i,
  save_link: /\b(save|keep|add|store)\b.*\b(link|page|article|url|this)\b|https?:\/\//i,
  ontology: /\b(who is|works? (on|at|with)|my (boss|friend|colleague|partner|client|sister|brother|mum|mom|dad)|remember (that|him|her|them)|project|people)\b/i,
  job_applications: /\b(jobs?|applications?|applied|apply|posting|interviews?|recruiter|hiring|offer|resume|cv|cover letter)\b|\bopenings?\b/i,
  practice_clients: /\b(clients?|leads?|practice|bookkeeping|engagement|billable|hours? (for|on)|log(ged)? \d+|deadlines?|due|filing|invoice)\b/i,
  find_leads: /\b(find|search|look(?:ing)? for|get|get me|more|new)\b[^.]{0,40}\b(clients?|customers?|leads?|prospects?|jobs?|hiring|work|gigs?)\b|\b(lead finder|lead generation|find clients|find leads|job leads|client leads)\b|\b(reddit|facebook|craigslist|linkedin|indeed|hacker news)\b[^.]{0,40}\b(clients?|customers?|leads?|jobs?|hiring)\b|\b(potential|possible) (customers?|clients?)\b|\bwho (may|might|would) need\b/i,
  business_desk: /\b(repurpose|variants?|utm|campaign link|tracking link|proposal|discovery call|onboarding|check[- ]?in template|client template|weekly (pipeline )?review|pipeline review|monthly snapshot|campaign review|after[- ]campaign)\b/i,
  email: /\b(e-?mails?|inbox|mailbox|unread (e-?mails?|messages?|mail)|check (my |the )?(e-?mails?|inbox|mail)|gmail|outlook|yahoo mail|icloud mail|reply to .{0,30}(e-?mail|message)|respond to .{0,20}(e-?mail|message))\b|\b(my|through|spam|new) mail\b/i,
  sales_outreach: /\b(outreach|cold email|cold emails|prospects?|prospecting|pipeline|sales list|follow[- ]?ups?|lead list|campaigns?|pitch(es|ing)?|opt(ed)?[- ]?out)\b/i,
  watch_youtube_channel: /\b(youtube|channel|new videos?|subscribe|uploads?)\b/i,
  open_widget: /\b(calculat\w*|calculator|add up|sum|total|work out|tool|widget)\b/i,
  deep_research: /\b(research|deep dive|investigat\w*|sources?|compare|comparison|pros and cons|report on|evidence|look (?:it |this )?up|find out|fact[- ]?check)\b/i,
  goal: /\b(goal|keep going|don't stop|do not stop|until (it|the|you)|work on .*until|keep working|finish (it|this) completely|no matter what)\b/i,
  write_book: /\b(book|novel|memoir|write a book|write me a book|whole book|chapters?|story bible|manuscript)\b/i,
  start_long_run: /\b(long run|all (the |my )?(documents|files)|every (document|file)|hundreds of|many documents|go through (the |all )?(documents|files)|summari[sz]e (each|all|every)|report at the end)\b/i,
  delegate_task: /\b(delegate|helper agents?|sub-?agents?|in parallel|side by side|several things at once|split (this|the) (work|task)|independent tasks?)\b/i,
  save_skill: /\b(save|make|write|create|turn|keep)\b[^.?!]{0,50}\bskills?\b|\bskills?\b[^.?!]{0,40}\b(save|remember|reuse|reusable)\b|\breusable skill\b/i,
  improve_skill: /\b(improve|update|train|teach)\b[^.?!]{0,40}\bskills?\b|\bskills?\b[^.?!]{0,30}\b(improve|update|learned|lesson)\b/i,
  x_search: /\b(x\.com|twitter|tweets?|posts? on x|search x|on x\b|\bx posts?\b)\b/i,
  list_checkpoints: /\b(checkpoints?|older version|previous version|file history|rollback|restore (a |the )?file|undo (the |a )?(change|edit|file))\b/i,
  checkpoint_diff: /\b(checkpoints?|older version|previous version|what changed|diff)\b/i,
  restore_checkpoint: /\b(checkpoints?|older version|previous version|rollback|restore (a |the )?file)\b/i,
  ssh_hosts: /\b(ssh|remote (server|host|machine|computer)|open ?ssh)\b/i,
  ssh_exec: /\b(ssh|remote (server|host|machine|computer)|open ?ssh)\b/i,
  ssh_transfer: /\b(ssh|sftp|remote (server|host|machine|computer)|open ?ssh)\b/i,
  export_trajectory: /\b(export|download|save|share)\b[^.?!]{0,40}\b(chat|conversation|trajectory|transcript|history|messages)\b/i,
  move_file: /\b(move|rename|tidy|organi[sz]e)\b[^.?!]{0,40}\b(file|folder|files|folders|downloads|documents|desktop|pictures|into)\b|\b(move|rename) (it|this|that|them)\b/i,
  copy_file: /\b(copy|duplicate)\b[^.?!]{0,40}\b(file|folder|files|folders|it|this|that|them)\b/i,
  create_folder: /\b(make|create|new)\b[^.?!]{0,30}\bfolder\b/i,
};

export const EXTRA_TOOL_IDS = new Set(EXTRA_TOOL_SPECS.map((s) => s.id));

type Ctx = { projectId?: string; conversationId?: string; taskId?: string };
type Runner = (args: Record<string, unknown>, context?: Ctx) => string | Promise<string>;
const canvas: Runner = (args) => (require('../../widgets/canvas/canvasTool') as typeof import('../../widgets/canvas/canvasTool')).runCanvasTool(args);

/** Each runner is required on first use (require, not import(), so Jest runs it too). */
const RUNNERS: Record<string, Runner> = {
  search_code: (args, c) => (require('../../coding/searchCode') as typeof import('../../coding/searchCode')).runSearchCodeTool(args, c),
  debug_code: (args, c) => {
    // Load the debug runner at call time; the runner uses the gate, so a static import would be circular.
    const moduleName = '../../coding/debug' + 'Mode';
    return (require(moduleName) as { runDebugTool: (a: Record<string, unknown>, ctx?: { projectId?: string; conversationId?: string }) => Promise<string> }).runDebugTool(args, c);
  },
  read_tool_output: (args) => (require('./outputStash') as typeof import('./outputStash')).runReadToolOutput(args),
  search_chats: (args, c) => (require('../../search/chatRecall') as typeof import('../../search/chatRecall')).runSearchChatsTool(args, c?.conversationId),
  work_plan: (args, c) => (require('../../plans/workPlan') as typeof import('../../plans/workPlan')).runWorkPlanTool(args, c),
  coding_tasks: (args, c) => (require('../../coding/codingTaskList') as typeof import('../../coding/codingTaskList')).runCodingTasksTool(args, c?.conversationId),
  watch_company: (args) => (require('../../watch/companyWatchTool') as typeof import('../../watch/companyWatchTool')).runCompanyWatchTool(args),
  save_link: (args, c) => (require('../../knowledge/saveLink') as typeof import('../../knowledge/saveLink')).saveLinkToProject(c?.projectId, String(args.url ?? '')),
  how_to: (args) => (require('../../howto/howToGuide') as typeof import('../../howto/howToGuide')).howToText(typeof args.topic === 'string' ? args.topic : undefined),
  ontology: (args) => (require('../../ontology/ontologyTool') as typeof import('../../ontology/ontologyTool')).runOntologyTool(args),
  watch_youtube_channel: (args) => (require('../../youtube/channelWatch') as typeof import('../../youtube/channelWatch')).runYoutubeWatchTool(args),
  vercel_status: (args) => (require('../../devlinks/vercel') as typeof import('../../devlinks/vercel')).vercelStatus(args),
  reverse_engineer: (args) => (require('../../devlinks/reverseEngineer') as typeof import('../../devlinks/reverseEngineer')).runReverseTool(args),
  design_canvas_widget: canvas,
  canvas_widget_show: canvas,
  pdf_form_fields: (args) => (require('../../pdfForms/pdfFormTool') as typeof import('../../pdfForms/pdfFormTool')).runPdfFormTool('pdf_form_fields', args),
  pdf_form_fill: (args) => (require('../../pdfForms/pdfFormTool') as typeof import('../../pdfForms/pdfFormTool')).runPdfFormTool('pdf_form_fill', args),
  job_applications: (args) => (require('../../jobs/jobTool') as typeof import('../../jobs/jobTool')).runJobTool(args),
  practice_clients: (args, c) => (require('../../practice/practiceTool') as typeof import('../../practice/practiceTool')).runPracticeTool(args, c?.projectId),
  sales_outreach: (args, c) => (require('../../outreach/outreachTool') as typeof import('../../outreach/outreachTool')).runOutreachTool(args, c?.projectId),
  open_widget: (args, c) => (require('../../widgets/host/widgetTool') as typeof import('../../widgets/host/widgetTool')).runWidgetTool(args, c),
  open_in_vscode: (args) => (require('../../windowsHost/vscodeTool') as typeof import('../../windowsHost/vscodeTool')).runVscodeTool(args),
  goal: (args, c) => (require('../../goals/goalStore') as typeof import('../../goals/goalStore')).useGoalStore.getState().run(c?.conversationId || 'no-chat', args).text,
  find_leads: (args, c) => (require('../../leads/leadTool') as typeof import('../../leads/leadTool')).runLeadTool(args, c?.projectId),
  business_desk: (args, c) => runBusinessDeskTool(args, c?.projectId),
  open_screen: (args) => (require('../../connect/appTools') as typeof import('../../connect/appTools')).openScreen(args),
  read_screen_records: (args, c) => (require('../../connect/appTools') as typeof import('../../connect/appTools')).readScreenRecords(args, c?.projectId),
  email: (args) => (require('../../mail/mailTool') as typeof import('../../mail/mailTool')).runMailTool(args),
  move_file: (args) => (require('../../windowsHost/fileTools') as typeof import('../../windowsHost/fileTools')).runWindowsFileTool('move_file', args),
  copy_file: (args) => (require('../../windowsHost/fileTools') as typeof import('../../windowsHost/fileTools')).runWindowsFileTool('copy_file', args),
  create_folder: (args) => (require('../../windowsHost/fileTools') as typeof import('../../windowsHost/fileTools')).runWindowsFileTool('create_folder', args),
};

/** Runs one of the tools above. */
export async function runExtraTool(name: string, args: Record<string, unknown>, context?: Ctx): Promise<string | ToolOutput> {
  if (SCREEN_TOOL_IDS.has(name)) {
    return (require('../../windowsHost/screenTools') as typeof import('../../windowsHost/screenTools'))
      .runScreenToolOutput(name, args, { taskId: context?.taskId, sessionId: context?.conversationId });
  }
  const run = RUNNERS[name];
  if (!run) throw new Error(`Unknown tool: ${name}`);
  return run(args, context);
}
