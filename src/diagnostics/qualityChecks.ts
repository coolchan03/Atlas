/**
 * Automated checks for the main features of the app: coding, tools, following steps, writing a book,
 * and agent/computer control. Each check uses the real code path on this device. Checks that need a
 * model or the Windows app report "skipped" with the reason instead of failing.
 */
import type { Check } from './selfCheck';

type Outcome = { status: 'pass' | 'fail' | 'skip'; detail: string };

const pass = (detail: string): Outcome => ({ status: 'pass', detail });
const fail = (detail: string): Outcome => ({ status: 'fail', detail });
const skip = (detail: string): Outcome => ({ status: 'skip', detail });
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function checkCodingRun(): Check {
  return {
    id: 'coding-run',
    name: 'Coding: run code',
    timeoutMs: 45_000,
    run: async () => {
      const { runSandboxTool } = require('../services/sandbox/sandboxTools') as typeof import('../services/sandbox/sandboxTools');
      const output: string = await runSandboxTool({ code: 'assertEqual(6 * 7, 42); console.log("sandbox ok");' });
      if (/^The code failed\./.test(output.trim())) return fail(output.trim().slice(0, 180));
      return output.includes('sandbox ok') ? pass('The code sandbox ran JavaScript and returned the expected answer.') : fail(`Unexpected sandbox output: ${output.slice(0, 180)}`);
    },
  };
}

function checkCodingTests(): Check {
  return {
    id: 'coding-tests',
    name: 'Coding: test cases and verdict',
    timeoutMs: 45_000,
    run: async () => {
      const { runChecksTool } = require('../services/sandbox/sandboxTools') as typeof import('../services/sandbox/sandboxTools');
      const tests = JSON.stringify([{ name: 'adds', code: 'assertEqual(2 + 2, 4);' }]);
      const output: string = await runChecksTool({ tests });
      return output.trim().endsWith('CHECKS PASSED') ? pass('The test runner passed a small test case and returned CHECKS PASSED.') : fail(`Unexpected test output: ${output.slice(0, 180)}`);
    },
  };
}

function checkCodingAgent(): Check {
  return {
    id: 'coding-agent',
    name: 'Coding: Coder agent and tools',
    run: async () => {
      const { CODER_AGENT } = require('../coding/coderAgent') as typeof import('../coding/coderAgent');
      const { CODER_AGENT_ID, CODER_CORE_TOOLS, gateCodingTools } = require('../coding/codingChat') as typeof import('../coding/codingChat');
      const { AVAILABLE_TOOLS } = require('../services/tools/registry') as typeof import('../services/tools/registry');
      const listed = new Set(AVAILABLE_TOOLS.map((t) => t.id));
      const missing = CODER_CORE_TOOLS.filter((id) => !listed.has(id));
      if (missing.length) return fail(`The tool list is missing coding tools: ${missing.join(', ')}.`);
      if (CODER_AGENT.id !== CODER_AGENT_ID) return fail('The built-in Coder agent is not set up correctly.');
      const other = gateCodingTools(['run_code', 'calculator'], { agentId: 'other-agent' });
      if (other.includes('run_code') || !other.includes('calculator')) return fail('Coding tools are not blocked for an agent other than the Coder.');
      const coder = gateCodingTools(['calculator'], { agentId: CODER_AGENT_ID });
      if (!coder.includes('run_code')) return fail('The Coder agent does not get its coding tools.');
      return pass('The Coder agent is present, its tools are listed, and other agents cannot use coding tools.');
    },
  };
}

function checkTools(): Check {
  return {
    id: 'tools',
    name: 'Tools: real tool calls',
    run: async () => {
      const { executeToolCall } = require('../services/tools') as typeof import('../services/tools');
      const { runGatedTool } = require('../services/tools/toolGate') as typeof import('../services/tools/toolGate');
      const cases = [
        { label: 'Calculator', name: 'calculator', args: { expression: '2 + 2 * 3' }, expect: '= 8' },
        { label: 'Exact math', name: 'study_math', args: { action: 'number', input: JSON.stringify({ op: 'gcd', a: 12, b: 18 }) }, expect: '{"gcd":6}' },
        { label: 'Random number', name: 'random_number', args: { min: '1', max: '10', seed: '7' }, expect: 'seeded with 7' },
      ];
      for (const item of cases) {
        const call = { id: `quality-${item.name}`, name: item.name, arguments: item.args };
        const result = await runGatedTool(call, undefined, () => executeToolCall(call));
        if (result.error) return fail(`${item.label} failed: ${result.error}`);
        if (!result.content.includes(item.expect)) return fail(`${item.label} returned: ${result.content.slice(0, 120)}`);
      }
      return pass('Calculator, exact math and seeded random tools ran through the tool runner and returned the expected results.');
    },
  };
}

function checkSteps(): Check {
  return {
    id: 'steps',
    name: 'Following steps: work plan',
    run: async () => {
      const { applyPlanAction, planText } = require('../plans/workPlan') as typeof import('../plans/workPlan');
      let plan = applyPlanAction(undefined, { action: 'set', goal: 'Test a plan', steps: 'First step\nSecond step' });
      if (!plan) return fail('The work plan did not save a goal and steps.');
      plan = applyPlanAction(plan, { action: 'done', step: 1 });
      const text = plan ? planText(plan) : '';
      if (!text.includes('Steps (1 of 2 done)') || !text.includes('[x] 1. First step') || !text.includes('[ ] 2. Second step')) {
        return fail('The work plan did not keep the steps in order or tick the first one.');
      }
      return pass('The work plan saved two steps and marked the first one done.');
    },
  };
}

function checkBook(): Check {
  return {
    id: 'book',
    name: 'Book writing: book stages',
    run: async () => {
      const { BOOK_STAGES, emptyPipeline, startStage, finishStage, nextStage } = require('../writing/bookPipeline') as typeof import('../writing/bookPipeline');
      let pipeline = emptyPipeline();
      if (startStage(pipeline, 'drafts').ok) return fail('The book pipeline let drafts start before the outline.');
      for (const stage of BOOK_STAGES) {
        const started = startStage(pipeline, stage);
        if (!started.ok) return fail(started.reason);
        const finished = finishStage(started.pipeline, stage);
        if (!finished.ok) return fail(finished.reason);
        pipeline = finished.pipeline;
      }
      if (nextStage(pipeline) !== null) return fail('The book pipeline did not finish every stage.');
      return pass(`All ${BOOK_STAGES.length} book stages ran in order and refused to skip ahead.`);
    },
  };
}

function checkAgentActivity(): Check {
  return {
    id: 'agent-activity',
    name: 'Agent control: activity log',
    run: async () => {
      const { withActivity, agentActivity } = require('../services/agentActivity') as typeof import('../services/agentActivity');
      const output = await withActivity({ area: 'code', tool: 'quality_check', summary: 'Quality check probe', run: async () => 'probe ok' });
      const newest = agentActivity.snapshot()[0];
      if (output !== 'probe ok' || newest?.tool !== 'quality_check' || newest.status !== 'done') return fail('The agent activity log did not record the test call.');
      return pass('The agent activity log recorded a tool call as done.');
    },
  };
}

function checkBrowserControl(): Check {
  return {
    id: 'browser-control',
    name: 'Agent control: browser tools',
    run: async () => {
      const { runBrowserTool } = require('../services/browser/browserTools') as typeof import('../services/browser/browserTools');
      const { AVAILABLE_TOOLS } = require('../services/tools/registry') as typeof import('../services/tools/registry');
      const wanted = ['browse_open', 'browse_read', 'browse_click', 'browse_type'];
      const missing = wanted.filter((id) => !AVAILABLE_TOOLS.some((t) => t.id === id));
      if (missing.length) return fail(`The browser control tools are missing: ${missing.join(', ')}.`);
      try {
        await runBrowserTool('browse_click', {});
        return fail('A browser click with no page element was accepted.');
      } catch (error) {
        const text = messageOf(error);
        if (!/Give the number of the thing to press/.test(text)) return fail(`The browser control check failed: ${text}`);
      }
      return pass('Browser control tools are listed, and a click with no page element is refused before it can act.');
    },
  };
}

function checkScreenControl(): Check {
  return {
    id: 'screen-control',
    name: 'Computer control: screen tools',
    run: async () => {
      const screen = require('../windowsHost/screenTools') as typeof import('../windowsHost/screenTools');
      const { desktopExtrasAvailable } = require('../windowsHost/host') as typeof import('../windowsHost/host');
      const { useDesktopSettings } = require('../windowsHost/desktopSettings') as typeof import('../windowsHost/desktopSettings');
      const wanted = ['screen_look', 'screen_click', 'screen_type', 'screen_key', 'screen_scroll', 'screen_drag'];
      const missing = wanted.filter((id) => !screen.SCREEN_TOOL_SPECS.some((tool) => tool.id === id));
      if (missing.length) return fail(`The screen control tools are missing: ${missing.join(', ')}.`);
      if (!desktopExtrasAvailable()) return skip('Screen control is only in the Windows app.');
      if (useDesktopSettings.getState().screenControl) return skip('Screen control is on. Turn it off to test the refusal without touching the screen.');
      const reply = await screen.runScreenTool('screen_look', {});
      if (!/Screen control is off/.test(reply)) return fail(`The screen tool acted while it was off: ${reply.slice(0, 120)}`);
      return pass('Screen control tools are present and stay off until you turn them on.');
    },
  };
}

function checkModel(): Check {
  return {
    id: 'model',
    name: 'Chat: local model',
    run: async () => {
      const { llmService } = require('../services/llm') as typeof import('../services/llm');
      return llmService.isModelLoaded() ? pass('A local model is loaded for chat, coding and book writing.') : skip('No model is loaded. Load one from Models, then run the tests again.');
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
    checkSteps(),
    checkBook(),
    checkAgentActivity(),
    checkBrowserControl(),
  ];
  // Screen control is only in the Windows app, so other devices do not test it.
  const { desktopExtrasAvailable } = require('../windowsHost/host') as typeof import('../windowsHost/host');
  if (desktopExtrasAvailable()) checks.push(checkScreenControl());
  return checks;
}
