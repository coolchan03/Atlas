/** The browse_* tools the model calls. Each one delegates to browserService; this file only shapes arguments and replies. */
import { navigationRef } from '../../utils/navigationRef';
import { askChoice } from '../confirmChoice';
import { browserService, normalizeBrowseUrl, Decision } from './browserService';
import { formatSnapshot } from './pageSnapshot';
import { CLICK_TEXT_KINDS, parseKind } from './browserMatch';
import { planAutofill } from './autofillPlan';
import { useAutofillProfile } from './autofillProfile';
import { withActivity } from '../agentActivity';
import { useResumeFiles, resumeNote } from '../../resume/resumeStore';
import { findJob } from '../../jobs/jobTool';
import { useJobs } from '../../jobs/jobStore';

const requestOpen = (url: string): void => {
  if (!navigationRef.isReady()) throw new Error('Atlantis cannot open the browser right now. Ask the person to open Atlantis and try again.');
  navigationRef.navigate('Browser', { url });
};

/** One line for the activity log. Typed text is never logged: it can be a card number or a password. */
function browserSummary(name: string, args: Record<string, unknown>): string {
  if (name === 'browse_open') return String(args.url ?? '');
  if (name === 'browse_type') return `typed into [${String(args.id ?? '?')}]`;
  if (name === 'browse_click') return `pressed [${String(args.id ?? '?')}]`;
  if (name === 'browse_autofill') return 'filled the autofill profile into the page';
  if (name === 'browse_scroll') return `scrolled ${String(args.direction ?? 'down')}`;
  if (name === 'browse_back') return 'went back one page';
  if (name === 'browse_key') return `pressed ${String(args.key ?? '?')}`;
  if (name === 'browse_resume') return 'resumed after the person acted';
  if (name === 'browse_tabs') return 'managed the browser tabs';
  if (name === 'browse_click_text') return `looked for a control named "${String(args.text ?? '').slice(0, 80)}"`;
  if (name === 'browse_fill') return `looked for a field labeled "${String(args.label ?? '').slice(0, 80)}"`;
  if (name === 'browse_wait') return 'waited for the page';
  return 'read the page';
}

/** The browser's question: may this press or entry go ahead, and may the site be remembered. */
function askPerson(title: string, message: string, options: { allowSite: boolean }): Promise<Decision> {
  return askChoice(title, message, { allowAlways: options.allowSite });
}

export function runBrowserTool(name: string, args: Record<string, unknown>): Promise<string> {
  return withActivity({ area: 'browser', tool: name, summary: browserSummary(name, args), run: () => dispatchBrowserTool(name, args) });
}

/** Fills the empty fields of the open page from the person's autofill profile, and a cover letter field from a saved job when `job` is given. Each field is asked about first; nothing is submitted. */
async function autofill(jobName = ''): Promise<string> {
  let coverLetter: string | undefined;
  if (jobName) {
    const job = findJob(useJobs.getState().jobs, jobName);
    if (!job) return `No single saved job matches "${jobName}". Use job_applications list to see them, or leave out job to fill only your profile.`;
    coverLetter = job.coverLetter;
  }
  const page = await browserService.read();
  if (page.handoff?.active && page.handoff.blocking) return `${page.handoff.message} Nothing was filled.`;
  const plan = planAutofill(page.elements, useAutofillProfile.getState().profile, { coverLetter });
  if (plan.length === 0) return 'No empty field on this page matches the autofill profile. Type into the fields with browse_type instead.';
  const filled: string[] = [];
  const declined: string[] = [];
  for (const step of plan) {
    const shown = step.value.length > 80 ? `${step.value.slice(0, 77)}...` : step.value;
    const decision = await askChoice('Fill in this field?', `Fill "${step.label}" with "${shown}"?`, { allowAlways: false });
    if (decision === 'deny') { declined.push(step.label); continue; }
    await browserService.type({ id: step.id, text: step.value, submit: false }, askPerson);
    filled.push(step.label);
  }
  const parts = [`Filled: ${filled.join(', ') || 'nothing'}.`];
  if (declined.length > 0) parts.push(`Not filled, the person said no: ${declined.join(', ')}.`);
  const resumeLine = resumeNote(useResumeFiles.getState().files);
  if (resumeLine) parts.push(resumeLine);
  parts.push('Nothing was submitted. Call browse_read to check the page, and ask the person before pressing any send or submit button.');
  return parts.join(' ');
}

/** Press by words, fill by label and wait share one path so the main dispatcher stays simple. */
async function wordControl(name: string, args: Record<string, unknown>): Promise<string | null> {
  if (name === 'browse_click_text') {
    const text = String(args.text ?? '').trim();
    if (!text) throw new Error('Missing required parameter: text');
    const kind = parseKind(args.kind, CLICK_TEXT_KINDS);
    return browserService.clickByText(text, kind, askPerson);
  }
  if (name === 'browse_fill') {
    const label = String(args.label ?? '').trim();
    if (!label) throw new Error('Missing required parameter: label');
    if (typeof args.text !== 'string') throw new Error('Missing required parameter: text');
    const submit = args.submit === true || args.submit === 'true';
    return browserService.typeByLabel({ label, text: args.text, submit }, askPerson);
  }
  if (name === 'browse_wait') {
    const text = typeof args.text === 'string' ? args.text.trim() : '';
    const urlContains = typeof args.url_contains === 'string' ? args.url_contains.trim() : (typeof args.urlContains === 'string' ? args.urlContains.trim() : '');
    if (!text && !urlContains) throw new Error('Give text or url_contains: what to wait for.');
    const rawTimeout = args.timeout_ms ?? args.timeoutMs;
    const timeoutMs = typeof rawTimeout === 'number' || typeof rawTimeout === 'string' ? Number(rawTimeout) : undefined;
    return browserService.waitFor({ text, urlContains, ...(timeoutMs !== undefined && Number.isFinite(timeoutMs) ? { timeoutMs } : {}) });
  }
  return null;
}

/** Scroll, back and key controls share one small path so the main dispatcher stays simple. */
async function browserPageControl(name: string, args: Record<string, unknown>): Promise<string | null> {
  if (name === 'browse_scroll') {
    const direction = String(args.direction ?? '').toLowerCase();
    if (direction !== 'up' && direction !== 'down') throw new Error('Say up or down for the scroll direction.');
    return browserService.scroll(direction, Number(args.amount ?? 700));
  }
  if (name === 'browse_back') return browserService.back();
  if (name === 'browse_key') return browserService.pressKey(String(args.key ?? ''), askPerson);
  return null;
}

const tabLine = (tabs: Array<{ id: string; url: string; title: string; active: boolean }>): string =>
  tabs.map((t) => `${t.active ? '*' : '-'} ${t.id} ${t.title || t.url || '(blank)'}`).join('\n') || 'No tabs are open.';

async function openPage(args: Record<string, unknown>): Promise<string> {
  const raw = String(args.url ?? '').trim();
  if (!raw) throw new Error('Missing required parameter: url');
  const newTab = args.newTab === true || args.newTab === 'true';
  const url = normalizeBrowseUrl(raw);
  const snap = newTab ? await browserService.openTab(url) : await browserService.open(url, requestOpen);
  return formatSnapshot(snap);
}

async function tabControl(args: Record<string, unknown>): Promise<string> {
  const action = String(args.action ?? 'list');
  if (action === 'list') return tabLine(browserService.listTabs());
  const id = String(args.id ?? '').trim();
  if (!id) throw new Error('Give the id of the tab from browse_tabs list.');
  if (action === 'close') return tabLine(await browserService.closeTab(id));
  if (action === 'switch') return tabLine(await browserService.switchTab(id));
  throw new Error('Say list, switch or close for the tab action.');
}

async function dispatchBrowserTool(name: string, args: Record<string, unknown>): Promise<string> {
  const pageControl = await browserPageControl(name, args);
  if (pageControl !== null) return pageControl;
  const word = await wordControl(name, args);
  if (word !== null) return word;
  switch (name) {
    case 'browse_autofill':
      return autofill(String(args.job ?? '').trim());
    case 'browse_open':
      return openPage(args);
    case 'browse_tabs':
      return tabControl(args);
    case 'browse_read': {
      const page = Number(args.page);
      const find = String(args.find ?? '').trim();
      const options = { page: Number.isInteger(page) && page > 0 ? page : undefined, find };
      return formatSnapshot(await browserService.read(options), options);
    }
    case 'browse_resume':
      return browserService.resumeHandoff();
    case 'browse_click': {
      const id = Number(args.id);
      if (!Number.isInteger(id)) throw new Error('Give the number of the thing to press, from the page you read.');
      return browserService.click(id, askPerson);
    }
    case 'browse_type': {
      const id = Number(args.id);
      if (!Number.isInteger(id)) throw new Error('Give the number of the field to type into, from the page you read.');
      const submit = args.submit === true || args.submit === 'true';
      return browserService.type({ id, text: String(args.text ?? ''), submit }, askPerson);
    }
    default:
      throw new Error(`Unknown browser tool: ${name}`);
  }
}
