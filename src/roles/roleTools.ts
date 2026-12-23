/**
 * Role tools: start a role with a list of tasks, see its status, answer a task that is waiting, and stop it. The work is done
 * by the role runner (roleRunner.ts) and its saved state (roleStore.ts). Each tool returns plain text for the model; the
 * status card under the tool call shows the same state.
 */
import { roleRunner, useRoleRunState } from './roleStore';
import { makeRoleProfile, type RoleProfile } from './roleProfile';
import type { RoleRunState } from './roleRunner';

export const ROLE_TOOL_IDS = new Set(['start_role', 'role_status', 'answer_role', 'stop_role', 'needs_person']);

/** The role's own hand-off tool: a step calls it to ask the person. Offered to every step; see roleStep.ts. */
export const ROLE_QUESTION_TOOL = 'needs_person';

/** Tools a role may use when the person does not list any. Only read-class tools are offered to a step (see roleStep.ts). */
const DEFAULT_ROLE_TOOLS = ['calculator', 'get_current_datetime'];
const DEFAULT_LIMITS = { maxMinutes: 30, maxActions: 20, maxSpendCents: 100 };

import { REFACTOR_ROLE_ID } from './refactorStep';

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** A number from a tool argument, or the default when the argument is left out. NaN when it is not a number (the profile then refuses it). */
const numberArg = (v: unknown, fallback: number): number => {
  if (v === undefined || v === null || v === '') return fallback;
  return Number(String(v).trim());
};

const splitTasks = (raw: string): string[] => raw.split(/\n|;/).map((s) => s.trim()).filter(Boolean);

/** Tools from a start_role argument: a list, or a comma/newline separated string. Unset = the safe default tools. */
function toolsFrom(raw: unknown): string[] {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_ROLE_TOOLS;
  if (Array.isArray(raw)) return raw.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean);
  if (typeof raw === 'string') return raw.split(/[\n,;]/).map((t) => t.trim()).filter(Boolean);
  return [];
}

/** The mode from a start_role argument. Every role is read-only unless the caller asks for "action". */
function modeFrom(raw: unknown): 'read-only' | 'action' | string {
  const textValue = text(raw).toLowerCase();
  if (!textValue || textValue === 'read-only' || textValue === 'readonly') return 'read-only';
  if (textValue === 'action') return 'action';
  return textValue;
}

function profileFrom(args: Record<string, unknown>): RoleProfile {
  const result = makeRoleProfile({
    id: text(args.kind) === REFACTOR_ROLE_ID ? REFACTOR_ROLE_ID : 'role',
    name: text(args.role) || 'Helper',
    limits: {
      maxMinutes: numberArg(args.max_minutes, DEFAULT_LIMITS.maxMinutes),
      maxActions: numberArg(args.max_actions, DEFAULT_LIMITS.maxActions),
      maxSpendCents: numberArg(args.max_spend_cents, DEFAULT_LIMITS.maxSpendCents),
    },
    tools: toolsFrom(args.tools),
    mode: modeFrom(args.mode),
  });
  if (!result.ok) throw new Error(result.error);
  return result.profile;
}

/** The status as the person and the model read it: the role, each task, the limits used, and why it stopped. */
export function roleStatusText(state: RoleRunState | null): string {
  if (!state) return 'No role has been started.';
  const s = state;
  const phase = s.running ? 'running' : s.stopReason ? 'stopped' : 'not running';
  const used = `Steps used: ${s.usage.actions} of ${s.profile.limits.maxActions}. Minutes used: ${Math.round(s.usage.elapsedMs / 60_000)} of ${s.profile.limits.maxMinutes}. Spending: ${s.usage.spendCents} of ${s.profile.limits.maxSpendCents} cents.`;
  const tasks = s.queue.tasks.map((t) => {
    const goal = s.goals[t.id] ?? '';
    const extra = t.status === 'waiting' && t.question ? ` (asks: ${t.question})` : t.status === 'failed' && t.error ? ` (${t.error})` : '';
    const kept = s.results?.[t.id];
    const result = kept ? [`  Result: ${kept}`] : [];
    return [`- ${t.id} [${t.status}] ${goal}${extra}`, ...result].join('\n');
  });
  const lines = [`Role ${s.profile.name}: ${phase}.`, `Mode: ${s.profile.mode === 'action' ? 'action' : 'read-only'}. ${used}`, ...tasks];
  if (s.stopReason) lines.push(`Why it stopped: ${s.stopReason}`);
  if (s.lastTool) lines.push(`Last tool used: ${s.lastTool}.`);
  return lines.join('\n');
}

async function startRole(args: Record<string, unknown>): Promise<string> {
  await roleRunner.load();
  const goals = splitTasks(text(args.tasks));
  if (goals.length === 0) throw new Error('Missing required parameter: tasks (one task per line)');
  const profile = profileFrom(args);
  await roleRunner.start(profile, goals);
  const warning = gradeWarning();
  await roleRunner.run();
  const status = roleStatusText(roleRunner.current());
  return warning ? `${warning}\n\n${status}` : status;
}

/** A warning when the active model is weak at roles, or was never checked (see roleBenchmark.ts). */
function gradeWarning(): string | null {
  try {
    const { roleGradeWarning } = require('../learning/roleBenchmark') as typeof import('../learning/roleBenchmark');
    const { useRoleBenchmarks } = require('../learning/roleBenchmarkStore') as typeof import('../learning/roleBenchmarkStore');
    const { useAppStore } = require('../stores') as typeof import('../stores');
    return roleGradeWarning('role', useRoleBenchmarks.getState().results.role, useAppStore.getState().activeModelId);
  } catch {
    return null;
  }
}

async function answerRole(args: Record<string, unknown>): Promise<string> {
  await roleRunner.load();
  const task = text(args.task);
  const answer = text(args.answer);
  if (!task || !answer) throw new Error('Missing required parameter: task and answer');
  await roleRunner.answer(task, answer);
  await roleRunner.run();
  return roleStatusText(roleRunner.current());
}

/** Dispatch for the role tools. Returns the status text; the card reads the same state. */
export async function runRoleTool(name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'start_role': return startRole(args);
    case 'answer_role': return answerRole(args);
    case 'stop_role': {
      await roleRunner.load();
      await roleRunner.stop();
      return roleStatusText(roleRunner.current());
    }
    case 'role_status':
      await roleRunner.load();
      return roleStatusText(roleRunner.current());
    case ROLE_QUESTION_TOOL:
      // Only a role step can call this; the step reads the question from the call itself and ends there.
      return 'Recorded. Waiting for the person\'s answer.';
    default:
      throw new Error(`Unknown role tool: ${name}`);
  }
}

/** The status the card shows, from the store (the runner keeps it up to date). */
export const useRoleStatus = (): RoleRunState | null => useRoleRunState((s) => s.state);
