/**
 * Automated checks for the main features of the app. Each check asks the loaded model to use the
 * feature's real tool, runs the real tool loop on this device, and checks what the model called and
 * what the tool returned. When no model is loaded, the checks that need a model report "skipped".
 */
import type { Check } from './selfCheck';
import { serializeProbe, trackProbe } from './probeControl';
import { currentTarget } from '../platform/featureSupport';

export type Outcome = { status: 'pass' | 'fail' | 'skip'; detail: string };
export type ProbeCall = { name: string; arguments: Record<string, unknown>; result: string; status: string };
export type ProbeResult = { calls: ProbeCall[]; text: string };

const TEST_CHAT_ID = '__feature-tests__';
export const NO_MODEL = 'No model is loaded. Load one from Models, then run the tests again.';
export const PROBE_MS = 180_000;

export const pass = (detail: string): Outcome => ({ status: 'pass', detail });
export const fail = (detail: string): Outcome => ({ status: 'fail', detail });
export const skip = (detail: string): Outcome => ({ status: 'skip', detail });

function clip(text: string, max = 180): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}...` : one;
}

export function hasLoadedModel(): boolean {
  const { llmService } = require('../services/llm') as typeof import('../services/llm');
  const { liteRTService } = require('../services/litert') as typeof import('../services/litert');
  const { isRemoteTextModelActive } = require('../services/engines') as typeof import('../services/engines');
  return llmService.isModelLoaded() || liteRTService.isModelLoaded() || isRemoteTextModelActive();
}

function resultText(result: { content: string; error?: string }): string {
  return result.error ? `Tool error: ${result.error}` : result.content;
}

interface ProbeOptions {
  prompt: string;
  tools: string[];
  /** Tools the test chat may use without a prompt. Tools that ask first need this. */
  allow?: string[];
  /** The system prompt to send. Defaults to the short test assistant prompt. */
  systemPrompt?: string;
}

/** Runs one real model turn with the given tools and records every tool call and result. Probes never overlap. */
export function runModelProbe(options: ProbeOptions): Promise<ProbeResult> {
  return serializeProbe(() => runModelProbeNow(options));
}

async function runModelProbeNow(options: ProbeOptions): Promise<ProbeResult> {
  const { runToolLoop } = require('../services/generationToolLoop') as typeof import('../services/generationToolLoop');
  const { useToolApprovals } = require('../services/tools/toolApprovals') as typeof import('../services/tools/toolApprovals');
  const { useToolAudit } = require('../services/tools/toolAudit') as typeof import('../services/tools/toolAudit');
  const { useChatStore } = require('../stores/chatStore') as typeof import('../stores/chatStore');
  const allowed = options.allow ?? [];
  allowed.forEach((tool) => useToolApprovals.getState().allowForChat(TEST_CHAT_ID, tool));
  const calls: ProbeCall[] = [];
  let text = '';
  const controller = new AbortController();
  const untrackProbe = trackProbe(controller);
  const messages = [
    { id: 'quality-system', role: 'system' as const, content: options.systemPrompt ?? 'You are a test assistant. Use the tool you are given when the task asks for it. Call tools silently. Keep your answer short.', timestamp: 0 },
    { id: 'quality-user', role: 'user' as const, content: options.prompt, timestamp: Date.now() },
  ];
  try {
    await runToolLoop({
      conversationId: TEST_CHAT_ID,
      messages,
      enabledToolIds: options.tools,
      isAborted: () => controller.signal.aborted,
      onThinkingDone: () => undefined,
      callbacks: {
        onToolCallStart: (name, args) => { calls.push({ name, arguments: args, result: '', status: 'running' }); },
        onToolCallComplete: (name, result) => {
          const last = [...calls].reverse().find((call) => call.name === name && call.status === 'running');
          if (last) { last.result = resultText(result); last.status = result.status ?? (result.error ? 'error' : 'ok'); }
        },
      },
      onFinalResponse: (content) => { text = content; },
    });
  } finally {
    untrackProbe();
    allowed.forEach((tool) => useToolApprovals.getState().revokeForChat(TEST_CHAT_ID, tool));
    useToolAudit.getState().forgetChat(TEST_CHAT_ID);
    useChatStore.getState().setIsThinking(false);
  }
  return { calls, text };
}

export function namedCall(probe: ProbeResult, names: string | string[]): ProbeCall | undefined {
  const wanted = Array.isArray(names) ? names : [names];
  return probe.calls.find((call) => wanted.includes(call.name));
}

export function missingCall(probe: ProbeResult, name: string): Outcome {
  const answer = probe.text ? ` It answered: ${clip(probe.text)}` : '';
  return fail(`The model did not call ${name}.${answer}`);
}

function checkModel(): Check {
  return {
    id: 'model',
    name: 'Chat: model reply',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({ prompt: 'Reply with the single word OK. Do not call any tools.', tools: [] });
      if (/\bok\b/i.test(probe.text)) return pass(`The loaded model answered: "${clip(probe.text)}".`);
      return fail(`The model did not answer OK. It said: ${clip(probe.text) || '(nothing)'}.`);
    },
  };
}

function checkTools(): Check {
  return {
    id: 'tools',
    name: 'Tools: model uses the tools',
    timeoutMs: PROBE_MS * 3,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const cases = [
        {
          tool: 'calculator',
          label: 'Calculator',
          prompt: 'Use the calculator tool to calculate 2 + 2 * 3. Then tell me the result.',
          expect: '= 8',
        },
        {
          tool: 'study_math',
          label: 'Exact math',
          prompt: 'Use the study_math tool with action "number" and input {"op":"gcd","a":12,"b":18} to find the greatest common divisor of 12 and 18. Then tell me the result.',
          expect: '"gcd":6',
        },
        {
          tool: 'random_number',
          label: 'Seeded random',
          prompt: 'Use the random_number tool to draw one whole number from 1 to 10 with seed 7. Then tell me the result.',
          expect: 'seeded with 7',
        },
      ];
      for (const item of cases) {
        const probe = await runModelProbe({ prompt: item.prompt, tools: ['calculator', 'study_math', 'random_number'] });
        const call = namedCall(probe, item.tool);
        if (!call) return missingCall(probe, item.tool);
        if (call.status === 'error') return fail(`${item.label} failed: ${clip(call.result)}.`);
        if (!call.result.includes(item.expect)) return fail(`${item.label} returned: ${clip(call.result)}.`);
      }
      return pass('The model used the calculator, exact math and seeded random tools and got the expected results.');
    },
  };
}

function checkCodingRun(): Check {
  return {
    id: 'coding-run',
    name: 'Coding: model runs code',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Use the run_code tool to run this JavaScript exactly: assertEqual(6 * 7, 42); console.log("sandbox ok"); Then say what it printed.',
        tools: ['run_code'],
        allow: ['run_code'],
      });
      const call = namedCall(probe, 'run_code');
      if (!call) return missingCall(probe, 'run_code');
      if (call.status === 'error') return fail(`run_code failed: ${clip(call.result)}.`);
      if (!call.result.includes('sandbox ok')) return fail(`run_code returned: ${clip(call.result)}.`);
      return pass('The model called run_code, and the code sandbox ran the program and printed the expected answer.');
    },
  };
}

function checkCodingTests(): Check {
  return {
    id: 'coding-tests',
    name: 'Coding: model runs tests',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Use the run_checks tool with tests set to this JSON: [{"name":"adds","code":"assertEqual(2 + 2, 4);"}]. Then tell me the verdict.',
        tools: ['run_checks'],
        allow: ['run_checks'],
      });
      const call = namedCall(probe, 'run_checks');
      if (!call) return missingCall(probe, 'run_checks');
      if (call.status === 'error') return fail(`run_checks failed: ${clip(call.result)}.`);
      if (!call.result.includes('CHECKS PASSED')) return fail(`run_checks returned: ${clip(call.result)}.`);
      return pass('The model called run_checks, and the test runner passed the case and returned CHECKS PASSED.');
    },
  };
}

function checkCodingAgent(): Check {
  return {
    id: 'coding-agent',
    name: 'Coding: model uses the task list',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      try {
        const probe = await runModelProbe({
          prompt: 'Use the coding_tasks tool with action set to save a task list with these two steps: Write code; Run tests. Then tell me the list.',
          tools: ['coding_tasks'],
        });
        const call = namedCall(probe, 'coding_tasks');
        if (!call) return missingCall(probe, 'coding_tasks');
        if (call.status === 'error') return fail(`coding_tasks failed: ${clip(call.result)}.`);
        if (!call.result.includes('Write code') || !call.result.includes('Run tests')) return fail(`coding_tasks returned: ${clip(call.result)}.`);
        return pass('The model called coding_tasks, and the coding task list saved both steps.');
      } finally {
        const { useCodingTaskLists } = require('../coding/codingTaskList') as typeof import('../coding/codingTaskList');
        useCodingTaskLists.getState().clear(TEST_CHAT_ID);
      }
    },
  };
}

function checkAgentSwitch(): Check {
  return {
    id: 'agent-switch',
    name: 'Agents: model switches the active agent',
    timeoutMs: PROBE_MS * 2,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const { useAgentStore, activeAgentTools } = require('../stores/agentStore') as typeof import('../stores/agentStore');
      const { resolveAgentPrompt } = require('../services/agentPrompt') as typeof import('../services/agentPrompt');
      const before = useAgentStore.getState().activeAgentId;
      const cases = [
        {
          id: 'writer',
          name: 'Writer',
          prompt: /skilled writing partner/i,
          tool: 'check_writing_style',
          answer: /writ|draft|edit|email|story/i,
        },
        {
          id: 'accountant',
          name: 'Accountant',
          prompt: /business accountant/i,
          tool: 'calculator',
          answer: /bookkeep|account|bank|money|statement|csv|tax|bill/i,
        },
      ];
      const question = 'In one short sentence, say which agent you are and what you help with.';
      try {
        for (const item of cases) {
          useAgentStore.getState().setActiveAgent(item.id);
          const state = useAgentStore.getState();
          if (state.activeAgentId !== item.id) return fail(`Could not switch the active agent to ${item.name}.`);
          const systemPrompt = resolveAgentPrompt('', '', { conversationId: TEST_CHAT_ID, query: question });
          if (!item.prompt.test(systemPrompt)) return fail(`Switching to ${item.name} did not change the system prompt.`);
          const tools = activeAgentTools() ?? [];
          if (!tools.includes(item.tool)) return fail(`Switching to ${item.name} did not give it the ${item.tool} tool.`);
          const probe = await runModelProbe({ prompt: question, tools: [], systemPrompt });
          if (!item.answer.test(probe.text)) {
            return fail(`After switching to ${item.name}, the model did not answer as that agent. It said: ${clip(probe.text) || '(nothing)'}.`);
          }
        }
        return pass('Switching the active agent changed the system prompt and tools, and the model answered as Writer, then as Accountant.');
      } finally {
        useAgentStore.getState().setActiveAgent(before);
      }
    },
  };
}

function checkSteps(): Check {
  return {
    id: 'steps',
    name: 'Following steps: model uses a work plan',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const { usePlanStore, planText } = require('../plans/workPlan') as typeof import('../plans/workPlan');
      try {
        const probe = await runModelProbe({
          prompt: 'Use the work_plan tool twice. First call work_plan with action set, goal "Test a plan", and steps "First step" and "Second step". Then call work_plan with action done and step 1. Then tell me the plan.',
          tools: ['work_plan'],
        });
        const call = namedCall(probe, 'work_plan');
        if (!call) return missingCall(probe, 'work_plan');
        const plan = usePlanStore.getState().plans[TEST_CHAT_ID];
        if (!plan) return fail('The model called work_plan, but no plan was saved.');
        const first = plan.steps[0];
        const second = plan.steps[1];
        if (plan.steps.length !== 2 || !/test a plan/i.test(plan.goal) || !/first step/i.test(first?.text ?? '') || !first?.done || !second || second.done) {
          return fail(`The saved plan was wrong: ${clip(planText(plan))}.`);
        }
        return pass('The model saved a two-step work plan and marked the first step done.');
      } finally {
        usePlanStore.getState().save(TEST_CHAT_ID, null);
      }
    },
  };
}

function checkBook(): Check {
  return {
    id: 'book',
    name: 'Book writing: model uses the book tool',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const probe = await runModelProbe({
        prompt: 'Use the export_book tool with title "Quality Test Book" and documents set to this JSON: [{"title":"Chapter 1","markdown":"Hello from chapter one."}]. Then say what the tool returned.',
        tools: ['export_book'],
      });
      const call = namedCall(probe, 'export_book');
      if (!call) return missingCall(probe, 'export_book');
      if (call.status === 'error') return fail(`export_book failed: ${clip(call.result)}.`);
      if (!call.result.includes('Quality Test Book') || !call.result.includes('Hello from chapter one')) return fail(`export_book returned: ${clip(call.result)}.`);
      return pass('The model called export_book, and the book export returned the title and the chapter text.');
    },
  };
}

function checkAgentActivity(): Check {
  return {
    id: 'agent-activity',
    name: 'Agent control: model call in the activity log',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const { agentActivity } = require('../services/agentActivity') as typeof import('../services/agentActivity');
      const before = agentActivity.snapshot()[0]?.id ?? 0;
      const probe = await runModelProbe({
        prompt: 'Use the run_checks tool with tests set to this JSON: [{"name":"activity","code":"assertEqual(1 + 1, 2);"}]. Then tell me the verdict.',
        tools: ['run_checks'],
        allow: ['run_checks'],
      });
      const call = namedCall(probe, 'run_checks');
      if (!call) return missingCall(probe, 'run_checks');
      if (call.status === 'error') return fail(`run_checks failed: ${clip(call.result)}.`);
      if (!call.result.includes('CHECKS PASSED')) return fail(`run_checks returned: ${clip(call.result)}.`);
      const newest = agentActivity.snapshot()[0];
      if (!newest || newest.id <= before || newest.tool !== 'run_checks' || newest.status !== 'done') {
        return fail('The model called run_checks, but the agent activity log did not record it as done.');
      }
      return pass('The model called run_checks, and the agent activity log recorded the call as done.');
    },
  };
}

const BROWSER_TEST_HOST = 'example.com';
const BROWSER_TEST_URL = 'https://example.com/';
const BROWSER_TARGET = /iana\.org/i;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function waitForBrowserReady(ms: number): Promise<boolean> {
  const { browserService } = require('../services/browser/browserService') as typeof import('../services/browser/browserService');
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (browserService.isReady() && browserService.isPageReady()) return true;
    await pause(100);
  }
  return browserService.isReady() && browserService.isPageReady();
}

/** Waits until the open browser page has moved to the address the test expects. */
async function waitForBrowserPage(ms: number): Promise<boolean> {
  const { browserService } = require('../services/browser/browserService') as typeof import('../services/browser/browserService');
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const page = await browserService.read();
      if (BROWSER_TARGET.test(page.url) && /Example Domains/i.test(page.title)) return true;
    } catch {
      // The old page can stop answering while the next page loads. Try again.
    }
    await pause(250);
  }
  return false;
}

/** Asks the model to open example.com and press its link. Returns a failure, or null when it worked. */
async function browserOpenAndClick(): Promise<Outcome | null> {
  const openProbe = await runModelProbe({
    prompt: `Use browse_open to open ${BROWSER_TEST_URL}. Then tell me the page title.`,
    tools: ['browse_open'],
    allow: ['browse_open'],
  });
  const openCall = namedCall(openProbe, 'browse_open');
  if (!openCall) return missingCall(openProbe, 'browse_open');
  if (openCall.status === 'error') return fail(`browse_open failed: ${clip(openCall.result)}.`);
  if (!/Example Domain/i.test(openCall.result)) return fail(`browse_open returned: ${clip(openCall.result)}.`);
  const clickProbe = await runModelProbe({
    prompt: 'The page at https://example.com/ is open. Its link named "Learn more" has number [1]. Use browse_click with id 1 to press that link. Then tell me what the tool returned.',
    tools: ['browse_click'],
    allow: ['browse_click'],
  });
  const clickCall = namedCall(clickProbe, 'browse_click');
  if (!clickCall) return fail(`The model did not call browse_click to press the link.${clickProbe.text ? ` It answered: ${clip(clickProbe.text)}` : ''}`);
  if (clickCall.status === 'error') return fail(`browse_click failed: ${clip(clickCall.result)}.`);
  if (!/Pressed "Learn more"/i.test(clickCall.result)) return fail(`browse_click returned: ${clip(clickCall.result)}.`);
  if (!(await waitForBrowserPage(15000))) return fail('After the model pressed "Learn more", the page did not move to the IANA page.');
  return null;
}

/** Asks the model to read the page the link opened. Returns a failure, or null when it read the right page. */
async function browserReadTarget(): Promise<Outcome | null> {
  const readProbe = await runModelProbe({
    prompt: 'Use browse_read to read the current browser page. Then tell me its title.',
    tools: ['browse_read'],
    allow: ['browse_read'],
  });
  const readCall = namedCall(readProbe, 'browse_read');
  if (!readCall) return missingCall(readProbe, 'browse_read');
  if (readCall.status === 'error') return fail(`browse_read failed: ${clip(readCall.result)}.`);
  if (!/Example Domains/i.test(readCall.result) || !BROWSER_TARGET.test(readCall.result)) {
    return fail(`browse_read did not return the new page: ${clip(readCall.result)}.`);
  }
  return null;
}

function checkBrowserControl(): Check {
  return {
    id: 'browser-control',
    name: 'Agent control: model opens and clicks a web page',
    timeoutMs: PROBE_MS * 2,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const { browserService } = require('../services/browser/browserService') as typeof import('../services/browser/browserService');
      const { useSiteGrants } = require('../services/browser/siteGrants') as typeof import('../services/browser/siteGrants');
      const grants = useSiteGrants.getState();
      const hadGrant = BROWSER_TEST_HOST in grants.sites;
      const hideBefore = grants.hideAgent;
      let forcedHidden = false;
      try {
        if (!browserService.isReady()) {
          if (!hideBefore) {
            useSiteGrants.getState().setHideAgent(true);
            forcedHidden = true;
          }
          if (!(await waitForBrowserReady(15000))) return fail('The browser page is not ready. Open the Browser screen, then run the tests again.');
        }
        if (!hadGrant) useSiteGrants.getState().grant(BROWSER_TEST_HOST);
        const openFailure = await browserOpenAndClick();
        if (openFailure) return openFailure;
        const readFailure = await browserReadTarget();
        if (readFailure) return readFailure;
        return pass('The model opened example.com, pressed the "Learn more" link, and read the IANA page it opened.');
      } finally {
        if (!hadGrant) useSiteGrants.getState().revoke(BROWSER_TEST_HOST);
        if (forcedHidden) useSiteGrants.getState().setHideAgent(hideBefore);
      }
    },
  };
}

function checkScreenControl(): Check {
  return {
    id: 'screen-control',
    name: 'Computer control: model uses a screen tool',
    timeoutMs: PROBE_MS,
    run: async () => {
      if (!hasLoadedModel()) return skip(NO_MODEL);
      const { desktopExtrasAvailable } = require('../windowsHost/host') as typeof import('../windowsHost/host');
      const { useDesktopSettings } = require('../windowsHost/desktopSettings') as typeof import('../windowsHost/desktopSettings');
      if (!desktopExtrasAvailable()) return skip('Screen control is only in the Windows app.');
      if (useDesktopSettings.getState().screenControl) return skip('Screen control is on. Turn it off to test the refusal without touching the screen.');
      const probe = await runModelProbe({
        prompt: 'Use the screen_look tool to look at the screen. Then tell me what it returned.',
        tools: ['screen_look'],
        allow: ['screen_look'],
      });
      const call = namedCall(probe, 'screen_look');
      if (!call) return missingCall(probe, 'screen_look');
      if (!/Screen control is off/.test(call.result)) return fail(`The screen tool acted while it was off: ${clip(call.result)}.`);
      return pass('The model called screen_look, and the screen tool stayed off and returned the refusal.');
    },
  };
}

/** The automated checks for the main features, in the order the screen shows them. */
export function qualityChecks(): Check[] {
  const checks = [
    checkModel(),
    checkCodingRun(),
    checkCodingTests(),
    checkCodingAgent(),
    checkTools(),
    checkAgentSwitch(),
    checkSteps(),
    checkBook(),
    checkAgentActivity(),
  ];
  // The plain web build has no WebView the agent can drive, so browser control is not offered or tested there.
  if (currentTarget() !== 'web') checks.push(checkBrowserControl());
  // Screen control is only in the Windows app, so other devices do not test it.
  const { desktopExtrasAvailable } = require('../windowsHost/host') as typeof import('../windowsHost/host');
  if (desktopExtrasAvailable()) checks.push(checkScreenControl());
  return checks;
}
