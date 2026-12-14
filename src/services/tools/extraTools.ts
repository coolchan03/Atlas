/**
 * Tools added in the December 2026 feature round, gathered here so registry.ts and handlers.ts each carry one line for all of
 * them. Each tool's behaviour lives in its own module; this file only lists the specs and sends a call to the right runner.
 */
import type { ToolDefinition } from './types';
import { SCREEN_TOOL_SPECS, SCREEN_TOOL_IDS } from '../../windowsHost/screenTools';
import { VSCODE_TOOL_SPECS } from '../../windowsHost/vscodeTool';
import { YOUTUBE_WATCH_TOOL_SPECS } from '../../youtube/channelWatch';
import { VERCEL_TOOL_SPECS } from '../../devlinks/vercel';
import { REVERSE_TOOL_SPECS } from '../../devlinks/reverseEngineer';
import { CODING_TASKS_TOOL_SPECS } from '../../coding/codingTaskList';
import { WORK_PLAN_TOOL_SPECS } from '../../plans/workPlan';
import { CANVAS_TOOL_SPECS } from '../../widgets/canvas/canvasTool';
import { PDF_FORM_TOOL_SPECS } from '../../pdfForms/pdfFormTool';
import { ONTOLOGY_TOOL_SPECS } from '../../ontology/ontologyTool';
import { HOW_TO_TOOL_SPECS } from '../../howto/howToGuide';
import { SAVE_LINK_TOOL_SPECS } from '../../knowledge/saveLink';
import { COMPANY_WATCH_TOOL_SPECS } from '../../watch/companyWatchTool';
import { JOB_TOOL_SPECS } from '../../jobs/jobTool';
import { PRACTICE_TOOL_SPECS } from '../../practice/practiceTool';

export const EXTRA_TOOL_SPECS: ToolDefinition[] = [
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
  ...CANVAS_TOOL_SPECS,
  ...PDF_FORM_TOOL_SPECS,
  ...JOB_TOOL_SPECS,
  ...PRACTICE_TOOL_SPECS,
];

/** Permission groups for these tools, shown with the other groups on the tools screen (chatTools.ts). */
export const EXTRA_TOOL_GROUPS: Array<{ id: string; label: string; hint: string; tools: string[] }> = [
  { id: 'screen', label: 'Screen control', hint: 'Windows app only: look at the screen, click, type and press keys. Turn on Screen control under Coding rules too. Each chat asks for your yes before it can act', tools: ['screen_look', 'screen_click', 'screen_type', 'screen_key'] },
  { id: 'devlinks', label: 'Developer links', hint: 'Open files in VS Code (Windows app), read Vercel deploy status (read only), and reverse engineering helpers: API calls from a HAR file, decode tokens, JSON to types, what a file is', tools: ['open_in_vscode', 'vercel_status', 'reverse_engineer'] },
  { id: 'workplan', label: 'Work plan', hint: 'A written goal, steps and notes for a long task, kept outside the chat so nothing is lost', tools: ['work_plan'] },
  { id: 'tasklist', label: 'Task list', hint: 'A short list of steps for a coding job, ticked off as the work goes, shown in the chat', tools: ['coding_tasks'] },
  { id: 'canvaswidget', label: 'Canvas widget', hint: 'Design the free-form home-screen widget: shapes, text, icons, pictures, rings, gradients and live values. Asks before saving a design', tools: ['canvas_widget_show', 'design_canvas_widget'] },
  { id: 'pdfforms', label: 'PDF forms', hint: 'Read the fields of a PDF form and save a filled copy; the original is kept and signatures are left to you. Asks before saving', tools: ['pdf_form_fields', 'pdf_form_fill'] },
  { id: 'companywatch', label: 'Watch companies', hint: 'Follow a company\'s results (SEC filings) or the news about a competitor', tools: ['watch_company'] },
  { id: 'savelink', label: 'Save links', hint: 'Save a web page into the project so its chats can search it', tools: ['save_link'] },
  { id: 'ontology', label: 'People and projects', hint: 'Remember the people, projects and places from your chats and how they connect', tools: ['ontology'] },
  { id: 'howto', label: 'How-to steps', hint: 'Your steps for pushing code, building the APK or Windows app, and publishing a site', tools: ['how_to'] },
  { id: 'jobs', label: 'Job applications', hint: 'Save job postings, track each application\'s stage, and get follow-up and interview reminders. Atlas never applies or sends anything for you', tools: ['job_applications'] },
  { id: 'practice', label: 'My practice', hint: 'Your consulting, bookkeeping and tax clients: deadlines, logged time and what is due', tools: ['practice_clients'] },
  { id: 'watchers', label: 'Watch channels', hint: 'Watch a YouTube channel and get notes on each new video from its captions', tools: ['watch_youtube_channel'] },
];

/** When each tool is worth sending with a message (relevantTools.ts). */
export const EXTRA_TRIGGERS: Record<string, RegExp> = {
  screen_look: /\b(screen|window|click|press|button|desktop|app on (my|the) (pc|computer)|open .{0,30}(app|program|settings)|what('s| is) (open|on))\b/i,
  screen_click: /\b(screen|window|click|press|button|desktop)\b/i,
  screen_type: /\b(type|enter|fill|write) .{0,40}\b(in|into)\b|\bscreen\b/i,
  screen_key: /\b(press|shortcut|ctrl|alt|enter|tab|escape|key)\b/i,
  open_in_vscode: /\b(vs ?code|visual studio code|open .{0,30}(editor|file|line))\b/i,
  vercel_status: /\b(vercel|deploy(ed|ment|ments|s)?|preview url|production build)\b/i,
  reverse_engineer: /\b(reverse[- ]?engineer\w*|har file|\.har\b|api (calls|endpoints)|endpoints|jwt|decode|base64|hex|json (to )?types?|typescript types?|what (kind of )?file|magic bytes|strings in)\b/i,
  work_plan: /\b(plan|steps?|long|research|project|build|write|organi[sz]e|step by step|first|then|todo|to-do|checklist|keep track)\b/i,
  coding_tasks: /\b(code|coding|build|implement|refactor|fix|feature|app|steps?|task list|todo|plan)\b/i,
  canvas_widget_show: /\b(widgets?|home ?screen|kwgt|clock face)\b/i,
  design_canvas_widget: /\b(widgets?|home ?screen|kwgt|clock face)\b/i,
  pdf_form_fields: /\b(pdf|forms?|fill(able)?|fields?)\b/i,
  pdf_form_fill: /\b(pdf|forms?|fill(able)? (in|out)?)\b/i,
  watch_company: /\b(earnings|results|quarterly|10-?[qk]|sec filings?|competitors?|rivals?|news about|keep an eye on|track)\b/i,
  how_to: /\b(how (do|can|to) i? ?(push|pull|commit|merge|rebase|update|build|publish|deploy|release)|build (an? |the )?(apk|exe|installer)|publish (a |the |my )?(site|website|page|release)|github pages|git (push|pull))\b/i,
  save_link: /\b(save|keep|add|store)\b.*\b(link|page|article|url|this)\b|https?:\/\//i,
  ontology: /\b(who is|works? (on|at|with)|my (boss|friend|colleague|partner|client|sister|brother|mum|mom|dad)|remember (that|him|her|them)|project|people)\b/i,
  job_applications: /\b(jobs?|applications?|applied|apply|posting|interviews?|recruiter|hiring|offer|resume|cv|cover letter)\b/i,
  practice_clients: /\b(clients?|leads?|practice|bookkeeping|engagement|billable|hours? (for|on)|log(ged)? \d+|deadlines?|due|filing|invoice)\b/i,
  watch_youtube_channel: /\b(youtube|channel|new videos?|subscribe|uploads?)\b/i,
};

export const EXTRA_TOOL_IDS = new Set(EXTRA_TOOL_SPECS.map((s) => s.id));

/** Runs one of the tools above. Each runner is required on first use (require, not import(), so Jest runs it too). */
export async function runExtraTool(name: string, args: Record<string, unknown>, context?: { projectId?: string; conversationId?: string }): Promise<string> {
  if (name === 'work_plan') return (require('../../plans/workPlan') as typeof import('../../plans/workPlan')).runWorkPlanTool(args, context);
  if (name === 'coding_tasks') return (require('../../coding/codingTaskList') as typeof import('../../coding/codingTaskList')).runCodingTasksTool(args, context?.conversationId);
  if (SCREEN_TOOL_IDS.has(name)) return (require('../../windowsHost/screenTools') as typeof import('../../windowsHost/screenTools')).runScreenTool(name, args);
  if (name === 'watch_company') return (require('../../watch/companyWatchTool') as typeof import('../../watch/companyWatchTool')).runCompanyWatchTool(args);
  if (name === 'save_link') return (require('../../knowledge/saveLink') as typeof import('../../knowledge/saveLink')).saveLinkToProject(context?.projectId, String(args.url ?? ''));
  if (name === 'how_to') return (require('../../howto/howToGuide') as typeof import('../../howto/howToGuide')).howToText(typeof args.topic === 'string' ? args.topic : undefined);
  if (name === 'ontology') return (require('../../ontology/ontologyTool') as typeof import('../../ontology/ontologyTool')).runOntologyTool(args);
  if (name === 'watch_youtube_channel') return (require('../../youtube/channelWatch') as typeof import('../../youtube/channelWatch')).runYoutubeWatchTool(args);
  if (name === 'vercel_status') return (require('../../devlinks/vercel') as typeof import('../../devlinks/vercel')).vercelStatus(args);
  if (name === 'reverse_engineer') return (require('../../devlinks/reverseEngineer') as typeof import('../../devlinks/reverseEngineer')).runReverseTool(args);
  if (name === 'design_canvas_widget' || name === 'canvas_widget_show') return (require('../../widgets/canvas/canvasTool') as typeof import('../../widgets/canvas/canvasTool')).runCanvasTool(args);
  if (name === 'pdf_form_fields' || name === 'pdf_form_fill') return (require('../../pdfForms/pdfFormTool') as typeof import('../../pdfForms/pdfFormTool')).runPdfFormTool(name, args);
  if (name === 'job_applications') return (require('../../jobs/jobTool') as typeof import('../../jobs/jobTool')).runJobTool(args);
  if (name === 'practice_clients') return (require('../../practice/practiceTool') as typeof import('../../practice/practiceTool')).runPracticeTool(args);
  if (name === 'open_in_vscode') return (require('../../windowsHost/vscodeTool') as typeof import('../../windowsHost/vscodeTool')).runVscodeTool(args);
  throw new Error(`Unknown tool: ${name}`);
}
