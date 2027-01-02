/**
 * Plain lines for what a tool call is doing and how it went, so the chat says "Searching the web for train times" and then
 * "Found 6 results" instead of a tool's id and a bare spinner. Each line is short, in everyday words, and never holds the
 * full arguments (a file's content or a password field stays out). Pure, apart from the lookup of a tool's display name.
 */
import type { ToolResult } from '../tools/types';

type Args = Record<string, unknown>;
interface Lines { now: (a: Args) => string; done: (a: Args) => string }

const MAX = 90;

/** A value from the arguments, on one line and cut short, or '' when it is missing. */
export function argText(value: unknown, max = 60): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const one = String(value).replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 3)}...` : one;
}

const quoted = (value: unknown): string => { const t = argText(value); return t ? ` "${t}"` : ''; };
const named = (value: unknown, fallback: string): string => argText(value) || fallback;
const fileName = (value: unknown): string => { const t = argText(value, 200); return t ? t.split(/[\\/]/).filter(Boolean).pop() || t : 'a file'; };
const host = (value: unknown): string => {
  const t = argText(value, 300);
  const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(t);
  return m ? m[1].replace(/^www\./, '') : t || 'a page';
};

const LINES: Record<string, Lines> = {
  web_search: { now: (a) => `Searching the web for${quoted(a.query)}`, done: (a) => `Searched the web for${quoted(a.query)}` },
  read_url: { now: (a) => `Reading ${host(a.url)}`, done: (a) => `Read ${host(a.url)}` },
  browse_open: { now: (a) => `Opening ${host(a.url)} in the browser`, done: (a) => `Opened ${host(a.url)}` },
  browse_read: { now: () => 'Reading the page in the browser', done: () => 'Read the page' },
  browse_click: { now: () => 'Clicking on the page', done: () => 'Clicked on the page' },
  browse_click_text: { now: (a) => `Looking for${quoted(a.text)} on the page`, done: (a) => `Pressed${quoted(a.text)}` },
  browse_type: { now: () => 'Typing into a field on the page', done: () => 'Typed into a field' },
  browse_fill: { now: (a) => `Filling the field${quoted(a.label)}`, done: (a) => `Filled${quoted(a.label)}` },
  browse_wait: { now: (a) => `Waiting for ${named(a.text ?? a.url_contains, 'the page')}`, done: () => 'Checked the page' },
  read_file: { now: (a) => `Reading ${fileName(a.path)}`, done: (a) => `Read ${fileName(a.path)}` },
  write_file: { now: (a) => `Writing ${fileName(a.path)}`, done: (a) => `Wrote ${fileName(a.path)}` },
  create_web_page: { now: (a) => `Building the web page${quoted(a.name)}`, done: (a) => `Built the web page${quoted(a.name)}` },
  check_page: { now: () => 'Checking the web page', done: () => 'Checked the web page' },
  list_files: { now: (a) => `Looking at the files in ${named(a.path ?? a.folder, 'the folder')}`, done: () => 'Listed the files' },
  open_file: { now: (a) => `Opening ${fileName(a.path)}`, done: (a) => `Opened ${fileName(a.path)}` },
  manage_document: { now: (a) => `${String(a.action ?? 'Working with')} ${fileName(a.path ?? a.title ?? 'document')}`, done: (a) => `${String(a.action ?? 'Finished')} ${fileName(a.path ?? a.title ?? 'document')}` },
  coding_task: { now: (a) => `Writing code:${quoted(a.task)}`, done: () => 'Finished the coding step' },
  coding_tasks: { now: () => 'Working through several coding tasks', done: () => 'Finished the coding tasks' },
  debug_code: { now: () => 'Looking for the cause of the bug', done: () => 'Finished looking into the bug' },
  search_code: { now: (a) => `Searching the code for${quoted(a.pattern ?? a.query)}`, done: (a) => `Searched the code for${quoted(a.pattern ?? a.query)}` },
  run_shell: { now: (a) => `Running${quoted(a.command)}`, done: (a) => `Ran${quoted(a.command)}` },
  run_code: { now: (a) => (a.suite ? `Running the saved tests${quoted(a.suite)}` : a.tests ? 'Running the test cases' : 'Running the code'), done: (a) => (a.suite || a.tests ? 'Ran the tests' : 'Ran the code') },
  run_checks: { now: () => 'Running the checks', done: () => 'Ran the checks' },
  work_plan: { now: (a) => (a.action === 'set' ? 'Writing the plan' : a.action === 'done' || a.action === 'tick' ? 'Ticking off a step of the plan' : 'Updating the plan'), done: (a) => (a.action === 'set' ? 'Wrote the plan' : 'Updated the plan') },
  step_plan: { now: () => 'Planning the steps', done: () => 'Planned the steps' },
  work_in_steps: { now: () => 'Doing the job in steps', done: () => 'Did the job in steps' },
  ask_specialist: { now: (a) => `Asking ${named(a.specialist ?? a.agent, 'another agent')}`, done: (a) => `Asked ${named(a.specialist ?? a.agent, 'another agent')}` },
  calculator: { now: (a) => `Working out${quoted(a.expression)}`, done: (a) => `Worked out${quoted(a.expression)}` },
  get_current_datetime: { now: () => 'Checking the date and time', done: () => 'Checked the date and time' },
  query_database: { now: (a) => (a.sql ? 'Querying the database' : `Reading the table ${named(a.table, 'list')}`), done: (a) => (typeof a.sql === 'string' && /^\s*(insert|update|delete|replace|create|alter|drop)\b/i.test(a.sql) ? 'Asked to change the database' : 'Read the database') },
  read_spreadsheet: { now: (a) => `Reading ${fileName(a.path ?? a.file)}`, done: (a) => `Read ${fileName(a.path ?? a.file)}` },
  public_data: { now: (a) => `Looking up${quoted(a.query)}`, done: (a) => `Looked up${quoted(a.query)}` },
  find_image: { now: (a) => `Looking for a picture of${quoted(a.query ?? a.subject)}`, done: () => 'Looked for a picture' },
  search_knowledge_base: { now: (a) => `Searching your documents for${quoted(a.query)}`, done: (a) => `Searched your documents for${quoted(a.query)}` },
  search_chats: { now: (a) => `Searching past chats for${quoted(a.query)}`, done: (a) => `Searched past chats for${quoted(a.query)}` },
  library_search: { now: (a) => `Searching the library for${quoted(a.query)}`, done: (a) => `Searched the library for${quoted(a.query)}` },
  github_read: { now: () => 'Reading from GitHub', done: () => 'Read from GitHub' },
  github_open_pr: { now: () => 'Opening a pull request', done: () => 'Opened a pull request' },
  capture_api: { now: () => 'Recording the site\'s network traffic and writing an API client', done: () => 'Recorded the site and wrote an API client' },
  git_pull_request: { now: () => 'Pushing the branch and opening a pull request', done: () => 'Opened the pull request step' },
  edit_pdf: { now: (a) => `Changing ${fileName(a.path)}`, done: (a) => `Changed ${fileName(a.path)}` },
  create_document: { now: (a) => `Making the Word document${quoted(a.title)}`, done: (a) => `Made the Word document${quoted(a.title)}` },
  create_spreadsheet: { now: (a) => `Making the spreadsheet${quoted(a.title)}`, done: (a) => `Made the spreadsheet${quoted(a.title)}` },
  create_presentation: { now: (a) => `Making the slides${quoted(a.title)}`, done: (a) => `Made the slides${quoted(a.title)}` },
  edit_document: { now: (a) => `Editing ${fileName(a.path ?? a.file)}`, done: (a) => `Edited ${fileName(a.path ?? a.file)}` },
  edit_spreadsheet: { now: (a) => `Editing ${fileName(a.path ?? a.file)}`, done: (a) => `Edited ${fileName(a.path ?? a.file)}` },
  edit_presentation: { now: (a) => `Editing ${fileName(a.path ?? a.file)}`, done: (a) => `Edited ${fileName(a.path ?? a.file)}` },
  schedule_task: { now: () => 'Scheduling the task', done: () => 'Scheduled the task' },
  add_calendar_event: { now: (a) => `Adding${quoted(a.title)} to the calendar`, done: (a) => `Added${quoted(a.title)} to the calendar` },
  move_file: { now: (a) => `Moving ${fileName(a.from)}`, done: (a) => `Moved ${fileName(a.from)}` },
  copy_file: { now: (a) => `Copying ${fileName(a.from)}`, done: (a) => `Copied ${fileName(a.from)}` },
  create_folder: { now: (a) => `Making the folder ${fileName(a.path)}`, done: (a) => `Made the folder ${fileName(a.path)}` },
};

/** The tool's display name, lowercased, or its id in words. */
function toolWords(name: string): string {
  try {
    const { AVAILABLE_TOOLS } = require('../tools/registry') as { AVAILABLE_TOOLS: { id: string; displayName?: string }[] };
    const found = AVAILABLE_TOOLS.find((t) => t.id === name)?.displayName;
    if (found) return found.charAt(0).toLowerCase() + found.slice(1);
  } catch { /* the registry is not loaded in some tests */ }
  return name.replace(/^mcp__[^_]+__/, '').replace(/_/g, ' ');
}

const cap = (line: string): string => (line.length > MAX ? `${line.slice(0, MAX - 3)}...` : line);

/** What the call is doing now, as one short line: "Searching the web for "train times"". */
export function describeToolCall(name: string, args: Args = {}): string {
  const lines = LINES[name];
  return cap(lines ? lines.now(args) : `Using ${toolWords(name)}`);
}

/** The first sentence of a tool's text, on one line, cut short. */
export function firstSentence(text: string, max = 110): string {
  const one = text.replace(/\s+/g, ' ').trim();
  const end = one.search(/(?<=[.!?])\s/);
  const sentence = end > 0 ? one.slice(0, end) : one;
  return sentence.length > max ? `${sentence.slice(0, max - 3)}...` : sentence;
}

/** A count the result itself states, such as "6 results" or "3 failed", to add to the line. Pure. */
function resultCount(content: string): string {
  const tests = /(\d+)\s+(?:tests?\s+)?(passed|failed)/i.exec(content);
  if (tests) return `${tests[1]} ${tests[2].toLowerCase()}`;
  const results = /(\d+)\s+(results?|matches?|rows?|files?|lines?)/i.exec(content);
  return results ? `${results[1]} ${results[2].toLowerCase()}` : '';
}

export interface ToolOutcomeLine { ok: boolean; text: string; why?: string }

/**
 * How the call went: "Searched the web for "x": 6 results", or a failure with its reason in plain words. An empty result is
 * said as such, so nothing reads as a success that found nothing.
 */
export function describeToolResult(name: string, args: Args, result: Pick<ToolResult, 'status' | 'error' | 'content'>): ToolOutcomeLine {
  const lines = LINES[name];
  const done = cap(lines ? lines.done(args) : `Used ${toolWords(name)}`);
  if (result.status === 'error' || result.error) {
    const now = describeToolCall(name, args);
    return { ok: false, text: cap(`Could not finish ${now.charAt(0).toLowerCase()}${now.slice(1)}`), why: firstSentence(result.error || 'It stopped with an error.') };
  }
  if (result.status === 'empty' || !String(result.content ?? '').trim()) return { ok: true, text: `${done}: nothing came back` };
  const content = String(result.content);
  // A tool that reports a failure in its text (a test run, a refused step) is not a success, whatever its status says.
  if (/^(Stopped|Refused|Not run|The .{0,40} (?:was|were) not run|Failed|Error)\b/i.test(content.trim()) || /\b\d+\s+(?:tests?\s+)?failed\b/i.test(content) && !/\b0\s+(?:tests?\s+)?failed\b/i.test(content)) {
    return { ok: false, text: done, why: firstSentence(content) };
  }
  const count = resultCount(content);
  return { ok: true, text: count ? `${done}: ${count}` : done };
}
