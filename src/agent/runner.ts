/**
 * Does an approved plan one step at a time. For each step the model is shown the goal, what the earlier steps produced, and a few tools that
 * fit the step. It answers with the result, or with a single tool call ({"tool": name, "args": {...}}) which goes through the tool registry
 * (checked arguments, permissions, the person's yes where one is needed, loop guard), after which it answers again with the tool's result in
 * hand. A step may use a few tools. A failed step stops the run and stays "failed", so the run can be resumed from it. The person can stop at any time.
 */
import { describeTool, findTools } from '../aitools/registry';
import type { ToolContext, ToolOutcome } from '../aitools/types';
import { parseJsonLoose } from '../study/games/json';
import { counts, nextStep, type AgentPlan, type AgentStep } from './plan';

const MAX_TOOL_CALLS = 3;
const MAX_RESULT = 1200;

export interface RunDeps {
  ask: (system: string, user: string, label: string) => Promise<string>;
  callTool: (name: string, args: unknown, ctx?: ToolContext) => Promise<ToolOutcome>;
  confirm?: ToolContext['confirm'];
  shouldStop?: () => boolean;
  onChange: (plan: AgentPlan) => void;
}

const SYSTEM = 'You carry out ONE step of a plan for the person. Be exact and brief. Use only what the step needs. If a tool fits, reply with ONLY {"tool": "<name>", "args": {...}} and nothing else; when you have what you need, reply with the result of the step in plain text. Never claim a tool did something it did not.';

const clip = (s: string, n = MAX_RESULT): string => (s.length > n ? `${s.slice(0, n)}...` : s);

/** A tool call in the model's reply, or null when the reply is the step's result. */
export function toolCallIn(reply: string): { name: string; args: unknown } | null {
  const d = parseJsonLoose<any>(reply.trim());
  return d && typeof d === 'object' && typeof d.tool === 'string' ? { name: d.tool, args: d.args ?? {} } : null;
}

function stepPrompt(plan: AgentPlan, step: AgentStep, notes: { earlier: string; trail: string[] }): string {
  const { earlier, trail } = notes;
  // The step decides which tools fit, not the goal's wording.
  const tools = findTools(step.text, 3).map(describeTool);
  return `Goal: ${plan.goal}\n${earlier ? `Done so far:\n${earlier}\n` : ''}This step: ${step.text}\n${tools.length ? `Tools that may help:\n${tools.join('\n')}\n` : ''}${trail.length ? `Tool results so far in this step:\n${trail.join('\n')}\n` : ''}Reply now.`;
}

async function doStep(plan: AgentPlan, step: AgentStep, deps: RunDeps): Promise<{ result: string; used: string[] }> {
  const earlier = plan.steps.filter((s) => s.status === 'done' && s.result).map((s) => `- ${s.text}: ${clip(s.result!, 300)}`).join('\n');
  const [trail, used]: [string[], string[]] = [[], []];
  for (let turn = 0; turn <= MAX_TOOL_CALLS; turn++) {
    const reply = (await deps.ask(SYSTEM, stepPrompt(plan, step, { earlier, trail }), `Step ${step.id}: ${step.text.slice(0, 60)}`)).trim();
    const call = toolCallIn(reply);
    if (!call) { if (!reply) throw new Error('The AI gave no answer for this step.'); return { result: clip(reply), used }; }
    if (turn === MAX_TOOL_CALLS) throw new Error(`The step needed more than ${MAX_TOOL_CALLS} tool calls. Reword it, or split it into two steps.`);
    const outcome = await deps.callTool(call.name, call.args, { confirm: deps.confirm });
    const line = outcome.ok ? `${call.name} -> ${clip(JSON.stringify(outcome.result), 700)}` : `${call.name} failed: ${outcome.error}`;
    used.push(line.slice(0, 200));
    trail.push(line);
  }
  throw new Error('The step did not finish.');
}

/** Runs from the first step that is not done. Returns the plan as it ended (done, stopped by the person, or stopped at a failed step). Never throws. */
export async function runPlan(start: AgentPlan, deps: RunDeps): Promise<AgentPlan> {
  // A step left "running" was interrupted (the app closed): it is tried again.
  let plan: AgentPlan = { ...start, state: 'running', steps: start.steps.map((s) => (s.status === 'running' ? { ...s, status: 'waiting' as const } : s)) };
  deps.onChange(plan);
  const update = (id: number, patch: Partial<AgentStep>): void => { plan = { ...plan, steps: plan.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) }; deps.onChange(plan); };
  for (let step = nextStep(plan); step; step = nextStep(plan)) {
    if (deps.shouldStop?.()) { plan = { ...plan, state: 'stopped' }; deps.onChange(plan); return plan; }
    update(step.id, { status: 'running', error: undefined });
    try {
      const { result, used } = await doStep(plan, step, deps);
      update(step.id, { status: 'done', result, used });
    } catch (e) {
      update(step.id, { status: 'failed', error: String((e as Error)?.message || e).slice(0, 300) });
      plan = { ...plan, state: 'stopped' };
      deps.onChange(plan);
      return plan;
    }
  }
  plan = { ...plan, state: counts(plan).failed ? 'stopped' : 'done' };
  deps.onChange(plan);
  return plan;
}
