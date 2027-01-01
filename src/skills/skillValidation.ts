/**
 * Deep skill validation: dependency graph, permission manifest and a smoke test of the operations a skill
 * needs. The format checks in skillReview.ts stay as they are; this module adds the checks that decide
 * whether a skill is functional (its required operations actually pass) or blocked (a dependency is missing).
 * Pure except for the optional async tool invocation the caller supplies, so tests need no device.
 */
import { parseSkill, SkillFormatError, type ParsedSkill } from './parseSkill';
import { reviewSkill, type SkillCheck } from './skillReview';
import {
  analyzeSkillCapability, defaultSkillRuntime,
  type SkillCapability, type SkillRuntime,
} from './skillCapabilities';

export interface SkillDependencyNode { id: string; kind: 'instructions' | 'file' | 'program' | 'script' | 'tool' | 'mcp'; label: string; available: boolean }
export interface SkillDependencyGraph { nodes: SkillDependencyNode[]; edges: Array<{ from: string; to: string }> }

export type SkillPermissionKind = 'read-instructions' | 'execute' | 'filesystem' | 'network' | 'send' | 'payments';
export interface SkillPermission { kind: SkillPermissionKind; detail: string }

export interface SkillSmokeRuntime extends SkillRuntime {
  /** Runs one required operation for the smoke test. It must be a harmless check or dry run, never a real send or payment. */
  invokeTool?: (tool: string, args: Record<string, unknown>, skill: ParsedSkill) => Promise<{ ok: boolean; detail?: string }>;
  /** Known safe arguments for each required tool. Nothing is guessed: a tool without sample args gets {}. */
  sampleArgs?: Record<string, Record<string, unknown>>;
}

export interface SkillSmokeResult {
  functional: boolean;
  status: 'functional' | 'blocked' | 'failed';
  capability: SkillCapability;
  graph: SkillDependencyGraph;
  permissions: SkillPermission[];
  checks: SkillCheck[];
  invokedTools: string[];
  reason: string;
}

export interface SkillDeepReview { checks: SkillCheck[]; smoke: SkillSmokeResult | null; functional: boolean; error?: string }

/** The skill's dependencies as a graph: instructions at the root, then every reference file and required executable thing. */
export function skillDependencyGraph(skill: ParsedSkill, runtime: SkillRuntime = {}): SkillDependencyGraph {
  const capability = analyzeSkillCapability(skill, runtime);
  const rootId = `instructions:${skill.name}`;
  const root: SkillDependencyNode = { id: rootId, kind: 'instructions', label: `SKILL.md (${skill.name})`, available: true };
  const nodes: SkillDependencyNode[] = [root];
  for (const file of skill.resources ?? []) nodes.push({ id: `file:${file.name}`, kind: 'file', label: file.name, available: true });
  for (const name of capability.programs) nodes.push({ id: `program:${name}`, kind: 'program', label: `program ${name}`, available: !capability.missingPrograms.includes(name) });
  for (const name of capability.scripts) nodes.push({ id: `script:${name}`, kind: 'script', label: name, available: capability.scriptsRun });
  for (const name of capability.tools) nodes.push({ id: `tool:${name}`, kind: 'tool', label: `tool ${name}`, available: !capability.missingTools.includes(name) });
  for (const name of capability.mcpServers) nodes.push({ id: `mcp:${name}`, kind: 'mcp', label: `MCP ${name}`, available: !capability.missingMcp });
  const edges = nodes.slice(1).map((node) => ({ from: rootId, to: node.id }));
  return { nodes, edges };
}

/** What the skill asks the session to do, grouped so the person can review it before enabling the skill. */
export function skillPermissionManifest(skill: ParsedSkill, runtime: SkillRuntime = defaultSkillRuntime()): SkillPermission[] {
  const capability = analyzeSkillCapability(skill, runtime);
  const body = skill.body ?? '';
  const out: SkillPermission[] = [
    { kind: 'read-instructions', detail: `Follow the text instructions in SKILL.md (${skill.name}) for this request.` },
  ];
  const runs = [...capability.programs.map((p) => `program ${p}`), ...capability.scripts.map((s) => s)];
  if (runs.length) out.push({ kind: 'execute', detail: `Run: ${runs.join(', ')}.` });
  const files = skill.resources?.map((r) => r.name) ?? [];
  if (files.length || capability.scripts.length || /\b(file|folder|save|write to|read the file)\b/i.test(body)) {
    out.push({ kind: 'filesystem', detail: files.length ? `Use its reference files (${files.join(', ')}).` : 'Read or save files as the steps direct.' });
  }
  const networkTools = capability.tools.filter((t) => /search|url|browse|http|github|fetch|research|x_search|email/i.test(t));
  if (networkTools.length || /\b(https?:\/\/|web ?search|search the web|website|api endpoint|api|curl|wget)\b/i.test(body)) {
    out.push({ kind: 'network', detail: networkTools.length ? `Use network tools: ${networkTools.join(', ')}.` : 'Read web pages or call a web API as the steps direct.' });
  }
  if (/\b(send|e-?mail|message|post|publish|submit|upload)\b/i.test(body)) {
    out.push({ kind: 'send', detail: 'May prepare or send a message, post or upload only through actions the person approves.' });
  }
  if (/\b(payment|pay|bank transfer|invoice|credit card)\b/i.test(body)) {
    out.push({ kind: 'payments', detail: 'Mentions payments or banking; no payment is made without explicit person approval.' });
  }
  return out;
}

function structureCheck(skill: ParsedSkill): SkillCheck {
  const ok = /^[a-z0-9][a-z0-9-]{1,63}$/.test(skill.name) && skill.description.trim().length >= 10 && skill.body.trim().length > 0;
  return { id: 'structure', ok, reason: ok ? 'Parsed name, description and instructions.' : 'The skill is missing a valid name, description or instruction body.' };
}

function permissionCheck(permissions: SkillPermission[]): SkillCheck {
  const kinds = permissions.map((p) => p.kind).join(', ');
  return { id: 'permissions', ok: true, reason: `Permission manifest: ${kinds}.` };
}

/** Checks the skill's structure and runs its required operations when a smoke-test runner is supplied. */
async function checkOperations(
  skill: ParsedSkill,
  capability: SkillCapability,
  runtime: SkillSmokeRuntime,
): Promise<{ checks: SkillCheck[]; invoked: string[] }> {
  const checks: SkillCheck[] = [];
  const invoked: string[] = [];
  for (const tool of capability.tools) {
    if (!runtime.invokeTool) {
      checks.push({ id: `tool:${tool}`, ok: false, reason: `No smoke test runner is available to verify the required tool "${tool}", so the skill is not marked functional yet.` });
      continue;
    }
    invoked.push(tool);
    try {
      const result = await runtime.invokeTool(tool, runtime.sampleArgs?.[tool] ?? {}, skill);
      const detail = result.detail ? ` ${result.detail}` : '';
      const reason = result.ok ? `Smoke test passed for "${tool}".${detail}` : `Smoke test failed for "${tool}": ${result.detail ?? 'the check did not pass'}.`;
      checks.push({ id: `tool:${tool}`, ok: result.ok === true, reason });
    } catch (error) {
      checks.push({ id: `tool:${tool}`, ok: false, reason: `Smoke test failed for "${tool}": ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  if (!checks.length) checks.push({ id: 'smoke', ok: true, reason: 'No executable operations to run: the instructions can be followed directly.' });
  return { checks, invoked };
}

/**
 * Runs the full validation: dependency checks, permission manifest and a smoke test of each required tool.
 * A skill is functional only when nothing is missing and every required operation passes (or when it has none).
 */
export async function runSkillSmokeTest(skill: ParsedSkill, runtime: SkillSmokeRuntime = {}): Promise<SkillSmokeResult> {
  const base = defaultSkillRuntime();
  const merged: SkillSmokeRuntime = {
    ...runtime,
    availableTools: runtime.availableTools ?? base.availableTools,
    availablePrograms: runtime.availablePrograms ?? base.availablePrograms,
    hasMcp: runtime.hasMcp ?? base.hasMcp,
  };
  const capability = analyzeSkillCapability(skill, merged);
  const graph = skillDependencyGraph(skill, merged);
  const permissions = skillPermissionManifest(skill, merged);
  const checks: SkillCheck[] = [structureCheck(skill), permissionCheck(permissions)];
  if (capability.blocked) {
    checks.push({ id: 'dependencies', ok: false, reason: capability.explanation });
    return { functional: false, status: 'blocked', capability, graph, permissions, checks, invokedTools: [], reason: capability.explanation };
  }
  checks.push({ id: 'dependencies', ok: true, reason: capability.instructionOnly ? capability.explanation : `Required app tools exist: ${capability.tools.join(', ') || 'none'}.` });
  const ops = await checkOperations(skill, capability, merged);
  checks.push(...ops.checks);
  const failed = ops.checks.filter((c) => !c.ok);
  const blocked = failed.some((c) => c.reason.startsWith('No smoke test runner'));
  const functional = failed.length === 0;
  const status = functional ? 'functional' : blocked ? 'blocked' : 'failed';
  const reason = functional
    ? capability.instructionOnly ? 'Functional: instructions only, no extra dependency.' : `Functional: all required operations passed (${ops.invoked.join(', ')}).`
    : failed.map((c) => c.reason).join(' ');
  return { functional, status, capability, graph, permissions, checks, invokedTools: ops.invoked, reason };
}

/** Format checks first, then dependency, permission and smoke-test results. */
export async function reviewSkillDeep(text: string, runtime: SkillSmokeRuntime = {}): Promise<SkillDeepReview> {
  const baseChecks = reviewSkill(text);
  let skill: ParsedSkill;
  try {
    skill = parseSkill(text);
  } catch (error) {
    const message = error instanceof SkillFormatError ? error.message : `The skill could not be parsed: ${String(error)}`;
    return { checks: [...baseChecks, { id: 'parse', ok: false, reason: message }], smoke: null, functional: false, error: message };
  }
  const smoke = await runSkillSmokeTest(skill, runtime);
  return { checks: [...baseChecks, ...smoke.checks], smoke, functional: baseChecks.every((c) => c.ok) && smoke.functional };
}

/** Plain-text report for the model or a preview screen. Each line starts with PASS or FAIL. */
export function formatSkillValidation(review: SkillDeepReview): string {
  const lines = review.checks.map((check) => `${check.ok ? 'PASS' : 'FAIL'} ${check.id}: ${check.reason}`);
  if (review.smoke) {
    lines.push(`STATUS: ${review.smoke.status}${review.smoke.functional ? '' : ' (not functional)'}`);
    const dependencies = review.smoke.graph.nodes.map((n) => (n.available ? n.label : `${n.label} [missing]`)).join(', ');
    lines.push(`DEPENDENCIES: ${dependencies}`);
  }
  return lines.join('\n');
}
