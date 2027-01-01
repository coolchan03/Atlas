/**
 * Skill setup classification (audit A12). A skill is either a text recipe, executable with present dependencies,
 * or blocked by a missing program, script, tool, MCP server or credential. Scripts are never run automatically.
 * Program verification on Windows needs explicit consent and never installs anything.
 */
import type { ParsedSkill } from './parseSkill';
import type { SkillCapability, SkillRuntime } from './skillCapabilities';

export type SkillExecutionClass = 'recipe-only' | 'executable' | 'needs-binary' | 'needs-script' | 'blocked';

export interface SkillScriptInfo {
  /** Script path as written in the skill text, such as scripts/fetch.py. */
  path: string;
  /** True when a text resource with this path is attached to the skill. It is still not run. */
  bundled: boolean;
  /** Resource name to open when the file was kept as text. */
  resourceName?: string;
  /** True in the Windows app when the skill includes it. It still runs only after approval. */
  runnable: boolean;
  note: string;
}

export interface SkillProgramInfo {
  name: string;
  present: boolean;
  /** A check needs the person's consent in the Windows app. */
  verifyRequiresConsent: boolean;
  installSupported: boolean;
  note: string;
}

export interface SkillSetupPlan {
  executionClass: SkillExecutionClass;
  executionLabel: string;
  programs: SkillProgramInfo[];
  scripts: SkillScriptInfo[];
  missingPrograms: string[];
  missingScripts: string[];
  /** True when the skill needs a program check that requires consent on Windows. */
  needsConsentToCheckPrograms: boolean;
  note: string;
}

const normalizePath = (value: string): string => value.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
const baseName = (value: string): string => normalizePath(value).split('/').pop() ?? '';

function scriptResource(skill: ParsedSkill, path: string): string | undefined {
  const wanted = normalizePath(path);
  const wantedBase = baseName(path);
  const matches = (skill.resources ?? []).filter((resource) => {
    const name = normalizePath(resource.name);
    return name === wanted || name.endsWith(`/${wanted}`) || (wantedBase && baseName(name) === wantedBase);
  });
  return matches[0]?.name;
}

function scriptPlan(skill: ParsedSkill, capability: SkillCapability): SkillScriptInfo[] {
  return capability.scripts.map((path) => {
    const resourceName = scriptResource(skill, path);
    return {
      path,
      bundled: !!resourceName,
      ...(resourceName ? { resourceName } : {}),
      runnable: capability.scriptsRun,
      note: capability.scriptsRun
        ? 'Included with the skill. It runs in your work folder after you approve the command.'
        : resourceName
        ? `Found as a text reference (${resourceName}). Atlantis shows it but does not run it.`
        : 'Referenced in the instructions but not bundled. Atlantis does not install or run it.',
    };
  });
}

function programPlan(capability: SkillCapability, runtime: SkillRuntime): SkillProgramInfo[] {
  const platform = String(runtime.platform ?? '').trim().toLowerCase();
  const isWindows = platform === 'windows' || platform === 'win32';
  const missing = new Set(capability.missingPrograms);
  return capability.programs.map((name) => ({
    name,
    present: !missing.has(name),
    verifyRequiresConsent: true,
    installSupported: isWindows,
    note: missing.has(name)
      ? isWindows
        ? `Program ${name} is not verified. Check it only after you agree; Atlantis does not install programs by itself.`
        : `Program ${name} is not available here. Program checks run only in the Windows app, with your consent.`
      : `Program ${name} is reported available.`,
  }));
}

/** Classifies a skill for display and workflow safety. Pure and fail-closed. */
export function buildSkillSetup(skill: ParsedSkill, runtime: SkillRuntime, capability: SkillCapability): SkillSetupPlan {
  const scripts = scriptPlan(skill, capability);
  const programs = programPlan(capability, runtime);
  const missingScripts = scripts.filter((item) => !item.runnable).map((item) => item.path);
  const missingPrograms = [...capability.missingPrograms];
  const secretMissing = (skill.requiresSecrets ?? []).some((name) => runtime.secretStates?.[name] !== 'ready');
  const mcpMissing = (skill.mcpRequirements ?? []).some((requirement) => {
    const connections = runtime.mcpConnections ?? {};
    const connection = connections[requirement.server]
      ?? Object.entries(connections).find(([key]) => key.toLowerCase() === requirement.server.toLowerCase())?.[1];
    if (!connection || connection.connected !== true) return true;
    if (!requirement.tool) return false;
    const tool = connection.tools?.[requirement.tool];
    if (!tool) return true;
    if (requirement.schemaHash && tool.schemaHash !== requirement.schemaHash) return true;
    const have = tool.requiredParams ?? [];
    return (requirement.requiredParams ?? []).some((param) => !have.includes(param));
  });
  const externalRequirement = (skill.requiresSecrets?.length ?? 0) > 0 || (skill.mcpRequirements?.length ?? 0) > 0 || skill.requiresApproval === true;
  const recipeOnly = capability.instructionOnly && !externalRequirement && missingScripts.length === 0 && missingPrograms.length === 0;
  let executionClass: SkillExecutionClass;
  if (recipeOnly) executionClass = 'recipe-only';
  else if (missingScripts.length) executionClass = 'needs-script';
  else if (missingPrograms.length) executionClass = 'needs-binary';
  else if (capability.blocked || secretMissing || mcpMissing) executionClass = 'blocked';
  else executionClass = 'executable';
  const labels: Record<SkillExecutionClass, string> = {
    'recipe-only': 'Recipe only: text instructions, nothing is run',
    executable: 'Executable: its present tools or program can run',
    'needs-binary': 'Needs a program (binary) before it can run',
    'needs-script': 'Needs its own script; blocked because scripts are not run',
    blocked: 'Blocked by a missing dependency',
  };
  const executionLabel = labels[executionClass];
  const note = executionClass === 'recipe-only'
    ? 'Follows the written instructions directly.'
    : executionClass === 'needs-script'
      ? 'A referenced script is missing from the app. Do not claim its workflow result.'
      : executionClass === 'needs-binary'
        ? 'A required program is not available. Check or install it only on Windows with your consent.'
        : executionClass === 'blocked'
          ? 'A required tool, MCP server, sign-in or key is missing.'
          : 'Dependencies reported present. A live test is still needed for a pass receipt.';
  return {
    executionClass, executionLabel, programs, scripts, missingPrograms, missingScripts,
    needsConsentToCheckPrograms: programs.some((item) => !item.present),
    note,
  };
}

export interface ProgramCheckResult { name: string; status: 'present' | 'missing' | 'error'; detail: string }
export interface ProgramCheckOutcome { allowed: boolean; reason: string; results: ProgramCheckResult[] }

interface ConsentCheckInput {
  plan: SkillSetupPlan;
  consent: boolean;
  platform: string;
  probe: (program: string) => Promise<boolean | { available: boolean; detail?: string }>;
}

/**
 * Verifies programs only in the Windows app and only after explicit consent. It never installs anything and
 * returns no result when consent or platform does not allow the check.
 */
export async function checkSkillProgramsWithConsent(input: ConsentCheckInput): Promise<ProgramCheckOutcome> {
  const { plan, consent, platform, probe } = input;
  if (!consent) return { allowed: false, reason: 'Program checks need your explicit consent first.', results: [] };
  const normalized = String(platform || '').trim().toLowerCase();
  if (normalized !== 'windows' && normalized !== 'win32') {
    return { allowed: false, reason: 'Program checks run only in the Windows app.', results: [] };
  }
  const results: ProgramCheckResult[] = [];
  for (const program of plan.programs) {
    try {
      const value = await probe(program.name);
      const available = typeof value === 'boolean' ? value : value.available;
      const detail = typeof value === 'boolean' ? (available ? 'Reported present.' : 'Not found.') : (value.detail ?? (available ? 'Reported present.' : 'Not found.'));
      results.push({ name: program.name, status: available ? 'present' : 'missing', detail });
    } catch (error) {
      results.push({ name: program.name, status: 'error', detail: error instanceof Error ? error.message : String(error) });
    }
  }
  return { allowed: true, reason: 'Program check ran with your consent.', results };
}
