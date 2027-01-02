/* eslint-disable complexity -- Contract status maps setup, permission, offline, model and platform checks in one order. */
/**
 * Executable contract for every skill. It reuses the existing capability and health checks, then states one stable id,
 * platform support, inputs, required/optional tools, permissions, project scope, network and model needs, executor,
 * output validator, recovery path and one exact status with a remedy. Pure; the same resolver is used before a skill
 * is shown and immediately before it runs.
 */
import type { ParsedSkill } from './parseSkill';
import { skillSlug } from './parseSkill';
import { defaultSkillRuntime, type SkillRuntime } from './skillCapabilities';
import { evaluateSkillHealth, type SkillHealth } from './skillHealth';
import { skillPermissionManifest } from './skillValidation';
import type { BuildTarget } from '../platform/capabilities';

export type SkillContractStatus = 'Ready' | 'Setup required' | 'Permission required' | 'Offline unavailable' | 'Limited' | 'Unsupported' | 'Failed';

export interface SkillContract {
  skillId: string;
  name: string;
  description: string;
  platformSupport: Record<BuildTarget, 'supported' | 'limited' | 'unsupported'>;
  inputTypes: string[];
  requiredTools: string[];
  optionalTools: string[];
  permissions: string[];
  projectScope: 'selected-project' | 'global';
  network: 'none' | 'optional' | 'required';
  modelRequirement: { tier: string; contextTokens: number };
  executor: { kind: 'shared-skill-executor'; entry: 'executeSkillContract'; instructions: string };
  outputValidator: string;
  recoveryPath: string;
  status: SkillContractStatus;
  remedy: string;
  missing: string[];
  health: SkillHealth;
}

export interface SkillContractOptions {
  offline?: boolean;
  projectId?: string | null;
}

function platformSupportFor(skill: ParsedSkill, executable: boolean): Record<BuildTarget, 'supported' | 'limited' | 'unsupported'> {
  const allowed = (skill.platforms ?? []).map((p) => p.trim().toLowerCase()).filter(Boolean);
  const aliases: Record<string, string> = { win32: 'windows', windows: 'windows', android: 'android', web: 'web', browser: 'web' };
  const normalized = new Set(allowed.map((p) => aliases[p] ?? p));
  const support = (target: BuildTarget) => {
    if (normalized.size && !normalized.has(target)) return 'unsupported' as const;
    if (skill.needs?.length || skill.resources?.length || executable) return 'limited' as const;
    return 'supported' as const;
  };
  return { android: support('android'), windows: support('windows'), web: support('web') };
}

function networkNeedFor(skill: ParsedSkill, health: SkillHealth): 'none' | 'optional' | 'required' {
  const text = `${skill.body} ${skill.description}`.toLowerCase();
  const needsNet = /https?:\/\/|\bapi\b|\bweb\b|\bsearch\b|\bdownload\b|\bmcp\b|online|server/.test(text) || !!skill.mcpRequirements?.length;
  if (!needsNet) return 'none';
  const networkTool = (health.capability.tools ?? []).some((tool) => /search|url|web|http|browser|fetch|github|email/i.test(tool));
  const explicit = !!skill.mcpRequirements?.length || /https?:\/\/|\b(?:web_search|read_url|browse|search the web|online|mcp)\b/i.test(text) || networkTool;
  return explicit ? 'required' : 'optional';
}

function statusFor(skill: ParsedSkill, health: SkillHealth, context: { offline?: boolean; runtime: SkillRuntime }): { status: SkillContractStatus; remedy: string } {
  const { offline, runtime } = context;
  const target = (offline ? 'offline' : String(runtime.platform ?? defaultRuntimePlatform())) as string;
  const platforms = platformSupportFor(skill, health.executable);
  if (platforms.android === 'unsupported' && platforms.windows === 'unsupported' && platforms.web === 'unsupported') {
    return { status: 'Unsupported', remedy: `This skill runs only on: ${(skill.platforms ?? []).join(', ')}. Use a supported build.` };
  }
  const platformCheck = health.checks.find((check) => check.id === 'platform' && check.ok === false);
  const namedTarget = target.toLowerCase() === 'win32' ? 'windows' : target.toLowerCase();
  const targetSupport = namedTarget === 'android' || namedTarget === 'windows' || namedTarget === 'web'
    ? platforms[namedTarget as BuildTarget]
    : undefined;
  if (targetSupport === 'unsupported' || platformCheck) {
    const supported = (Object.keys(platforms) as BuildTarget[]).filter((key) => platforms[key] !== 'unsupported');
    const detail = platformCheck?.detail || `This skill runs only on: ${supported.join(', ') || (skill.platforms ?? []).join(', ')}.`;
    return { status: 'Unsupported', remedy: `This skill cannot run on this build. ${detail}` };
  }
  const lastReceipt = health.lastReceipt;
  if (lastReceipt?.status === 'fail' && health.executable) {
    return { status: 'Failed', remedy: lastReceipt.detail ? `The last run failed: ${lastReceipt.detail}. Fix it, then run again.` : 'The last run failed. Check the setup, then run again.' };
  }
  if (offline && networkNeedFor(skill, health) === 'required') {
    return { status: 'Offline unavailable', remedy: 'This skill needs the internet. Connect to a network, or keep the same input for when you are online.' };
  }
  switch (health.status) {
    case 'ready': {
      if (health.recipeOnly || !health.executable) {
        return { status: 'Limited', remedy: 'This is an instruction-only skill. It guides the model but has no separate tool action.' };
      }
      return { status: 'Ready', remedy: '' };
    }
    case 'recipe-only':
      return { status: 'Limited', remedy: 'This is an instruction-only skill. It guides the model but has no separate tool action.' };
    case 'needs-approval':
      return { status: 'Permission required', remedy: health.reasons[0] || `Allow these actions before running: ${health.requiredActions.join(', ')}.` };
    case 'needs-key':
    case 'needs-auth':
    case 'needs-setup':
      return { status: 'Setup required', remedy: health.reasons[0] || health.missingText || 'Finish the skill setup, then run again.' };
    case 'unavailable':
    default:
      if (health.missing.some((item) => /platform|build|windows|android|web/i.test(item)) || target === 'unsupported') {
        return { status: 'Unsupported', remedy: health.reasons[0] || 'This skill is not supported on this build.' };
      }
      return { status: 'Setup required', remedy: health.reasons[0] || health.missingText || 'A needed dependency is missing.' };
  }
}

function defaultRuntimePlatform(): string {
  const host = (globalThis as { atlasHost?: { platform?: string } }).atlasHost;
  if (host?.platform) return host.platform === 'win32' ? 'windows' : host.platform;
  return defaultSkillRuntime().platform ?? 'current session';
}

/** Resolves the entire executable contract for one skill against the live runtime. Pure. */
export function resolveSkillContract(skill: ParsedSkill, runtime: SkillRuntime = defaultSkillRuntime(), options: SkillContractOptions = {}): SkillContract {
  const health = evaluateSkillHealth(skill, runtime);
  const state = statusFor(skill, health, { offline: options.offline, runtime });
  const permissions = skillPermissionManifest(skill, runtime).map((item) => item.kind);
  const network = networkNeedFor(skill, health);
  return {
    skillId: skillSlug(skill.name) || 'skill',
    name: skill.name,
    description: skill.description,
    platformSupport: platformSupportFor(skill, health.executable),
    inputTypes: ['text-request', 'selected-files', 'project-context'],
    requiredTools: health.capability.tools,
    optionalTools: skill.mcpRequirements?.map((item) => (item.tool ? `${item.server}:${item.tool}` : item.server)) ?? [],
    permissions,
    projectScope: options.projectId ? 'selected-project' : 'global',
    network,
    modelRequirement: {
      tier: runtime.model?.tier ?? 'small',
      contextTokens: runtime.model?.contextTokens ?? 4096,
    },
    executor: { kind: 'shared-skill-executor', entry: 'executeSkillContract', instructions: 'activate_skill' },
    outputValidator: 'Checks that the output is non-empty, matches the requested form and cites the selected source passages where the skill makes a claim.',
    recoveryPath: state.status === 'Ready' || state.status === 'Limited'
      ? 'Keep the input and checkpoint. Retry once from the last step after a failure; ask for a missing file instead of guessing.'
      : 'Keep the input, fix the one listed prerequisite, then run the same request again.',
    status: state.status,
    remedy: state.remedy,
    missing: health.missing,
    health,
  };
}

/** Contracts for a list of skills (the catalog or the skills enabled for a chat). */
export function buildSkillContracts(skills: readonly ParsedSkill[], runtime: SkillRuntime = defaultSkillRuntime(), options: SkillContractOptions = {}): SkillContract[] {
  return skills.map((skill) => resolveSkillContract(skill, runtime, options));
}
