/**
 * Mini-app prototypes: a short brief goes in, one self-contained web page comes out, checked before it is shown. The model writes the page,
 * the page is checked for structure problems and then loaded in the code sandbox (network allowed) for runtime errors, and when either finds a
 * problem the model gets one chance to fix it. The page is saved either way, and the reply says whether the checks passed, so a page that
 * still has a problem is never presented as working.
 */
import { completeSmallTask } from '../services/engines';
import { checkHtml } from '../services/sandbox/markupCheck';
import { codeSandbox } from '../services/sandbox/codeSandbox';
import { createWebPage } from '../atlasTools/deviceTools';
import type { ToolDefinition } from '../services/tools/types';

const BUSY = 'The model is busy writing a chat answer. Try the mini-app again when it is free.';
const MAX_BRIEF = 1200;

const ask = (prompt: string): Promise<string> =>
  completeSmallTask([{ id: `miniapp-${Date.now()}`, role: 'user', content: prompt, timestamp: Date.now() }], BUSY);

/** The page inside a model reply: the fenced block when there is one, else the text from the first tag. Empty when there is no page. */
export function extractPage(reply: string): string {
  const fenced = /```(?:html)?\s*\n([\s\S]*?)```/i.exec(reply)?.[1];
  const text = (fenced ?? reply).trim();
  const start = text.search(/<!doctype|<html|<body|<div|<main|<section/i);
  return start === -1 ? '' : text.slice(start).trim();
}

const writePrompt = (brief: string): string => [
  'Write one small web page that does this:',
  brief.slice(0, MAX_BRIEF),
  'Rules: one single HTML file with its CSS in a <style> tag and its script in a <script> tag. No network, no outside libraries, no images from the internet. It must work on a phone screen.',
  'Reply with only the HTML.',
].join('\n');

const fixPrompt = (html: string, problems: string): string =>
  `This web page has problems:\n${problems}\n\nFix them and reply with only the full corrected HTML.\n\n${html}`;

/** What is wrong with a page, as plain lines. Empty when both checks pass. */
export async function pageProblems(html: string): Promise<string> {
  const lines = checkHtml(html).map((i) => `line ${i.line}: ${i.message}`);
  const loaded = await codeSandbox.checkPage(html).catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : 'The page could not be checked.' }));
  if (!loaded.ok && loaded.error) lines.push(loaded.error);
  return lines.join('\n');
}

/** Builds, checks, fixes once if needed, and saves the page. Returns what to tell the person. */
export async function buildMiniApp(name: string, brief: string): Promise<string> {
  if (!brief.trim()) return 'Say what the mini-app should do.';
  let html = extractPage(await ask(writePrompt(brief)));
  if (!html) return 'The model did not write a page. Try again, or say it in more detail.';
  let problems = await pageProblems(html);
  let fixed = false;
  if (problems) {
    const again = extractPage(await ask(fixPrompt(html, problems)));
    if (again) { html = again; problems = await pageProblems(html); fixed = true; }
  }
  const saved = await createWebPage(name || 'mini-app', html);
  if (!problems) return `${fixed ? 'The first try had problems, and the second passed the checks. ' : 'The page passed the checks. '}${saved}`;
  return `The page still has problems after one fix, so it may not work yet:\n${problems}\n\nIt was saved anyway so you can look at it. ${saved}`;
}

export const MINI_APP_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'build_mini_app', name: 'build_mini_app', displayName: 'Build a mini-app', icon: 'smartphone',
    description: 'Write a small one-page web app from a short brief, check it in the code sandbox, fix it once if it has problems, and save it. The reply says whether the checks passed.',
    parameters: {
      name: { type: 'string', description: 'A short name for the page' },
      brief: { type: 'string', description: 'What the mini-app should do', required: true },
    },
  },
];

export async function runMiniAppTool(args: Record<string, unknown>): Promise<string> {
  const brief = typeof args.brief === 'string' ? args.brief.trim() : '';
  if (!brief) throw new Error('Missing required parameter: brief');
  return buildMiniApp(typeof args.name === 'string' ? args.name : '', brief);
}
