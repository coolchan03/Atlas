/**
 * Honest skill health (audit AG-015). A skill catalog entry is not proof that an integration can run.
 * This evaluator checks the runtime facts a skill needs: license, platform, programs/Python, tools,
 * MCP connection and tool schema, sign-in/secrets, action approval, model size and the last live receipt.
 * Pure, deterministic and fail-closed: unknown facts are reported as unknown, never as ready.
 */
import type { McpRequirement, ParsedSkill } from './parseSkill';
import {
  analyzeSkillCapability, defaultSkillRuntime,
  type SkillCapability, type SkillMcpConnectionRuntime, type SkillModelRuntime, type SkillReceiptRuntime, type SkillRuntime,
} from './skillCapabilities';
import { skillPermissionManifest, type SkillPermissionKind } from './skillValidation';
import { isApiKeyName } from './skillGate';
import { buildSkillSetup, type SkillExecutionClass, type SkillSetupPlan } from './skillSetup';

export type SkillHealthStatus = 'ready' | 'needs-setup' | 'needs-auth' | 'needs-key' | 'needs-approval' | 'unavailable' | 'recipe-only';
export const SKILL_HEALTH_LABEL: Record<SkillHealthStatus, string> = {
  ready: 'Ready',
  'needs-setup': 'Needs setup',
  'needs-auth': 'Needs sign-in',
  'needs-key': 'Needs API key',
  'needs-approval': 'Needs approval',
  unavailable: 'Unavailable',
  'recipe-only': 'Recipe only',
};

/** SPDX licenses accepted for bundled skill text. Extra licenses can be supplied only by explicit policy. */
export const SKILL_LICENSE_ALLOWLIST: readonly string[] = [
  'MIT', 'Apache-2.0', 'AGPL-3.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'CC0-1.0', 'LicenseRef-Atlas',
];

export type SkillHealthCheckId =
  | 'license' | 'platform' | 'programs' | 'python' | 'scripts' | 'tools' | 'mcp' | 'mcp-schema'
  | 'secrets' | 'approval' | 'model' | 'receipt';
export interface SkillHealthCheck { id: SkillHealthCheckId; ok: boolean | 'unknown'; detail: string }
export type SkillModelFit = 'fit' | 'too-small' | 'unknown';

export interface SkillHealth {
  skill: string;
  status: SkillHealthStatus;
  statusLabel: string;
  summary: string;
  /** True when the skill needs at least one executable thing (tool, program, MCP server or secret). */
  executable: boolean;
  recipeOnly: boolean;
  /** Dependencies and approvals are present. This does not prove a live run. */
  canRunNow: boolean;
  /** True only when a passed live dry-run/run receipt is recorded. */
  verifiedLive: boolean;
  capability: SkillCapability;
  reasons: string[];
  checks: SkillHealthCheck[];
  missing: string[];
  missingText: string;
  lastReceipt: SkillReceiptRuntime | null;
  modelFit: SkillModelFit;
  requiredActions: string[];
  approvedActions: string[];
  license: { id: string | null; allowlisted: boolean };
  /** Plain class that separates a text recipe from executable or blocked skills (audit A12). */
  executionClass: SkillExecutionClass;
  executionLabel: string;
  /** Missing programs, consent rules and script references for this skill. */
  setup: SkillSetupPlan;
}

type BlockingStatus = Exclude<SkillHealthStatus, 'ready' | 'recipe-only'>;
interface Finding extends SkillHealthCheck { status?: BlockingStatus; reason?: string; missing?: string | string[] }

const ACTIONS_NEEDING_APPROVAL: readonly SkillPermissionKind[] = ['execute', 'filesystem', 'send', 'payments'];
const ACTION_LABEL: Record<string, string> = {
  execute: 'run commands', filesystem: 'change files', send: 'send or publish', payments: 'make payments', approval: 'run',
};
const PYTHON_NAMES = new Set(['python', 'python3']);
const PLATFORM_ALIASES: Record<string, string> = { win32: 'windows', windows: 'windows', android: 'android', web: 'web', browser: 'web' };
const STATUS_ORDER: readonly BlockingStatus[] = ['unavailable', 'needs-key', 'needs-auth', 'needs-setup', 'needs-approval'];

const normalPlatform = (value: string | undefined): string => {
  const raw = String(value ?? '').trim().toLowerCase();
  return PLATFORM_ALIASES[raw] ?? raw;
};

function modelName(model: SkillModelRuntime | undefined): string {
  if (!model) return 'unknown model';
  if (typeof model.parameterBillions === 'number') return `${model.parameterBillions}B model`;
  return model.tier ? `${model.tier} model` : 'unknown model';
}

/** Model fit for executable skills: 1B/2B-class models are not trusted to drive tools or MCP schemas. */
export function modelFitFor(executable: boolean, model?: SkillModelRuntime): SkillModelFit {
  if (!executable) return 'fit';
  if (!model) return 'unknown';
  if (typeof model.parameterBillions === 'number' && model.parameterBillions < 3) return 'too-small';
  if (model.tier === 'tiny' || model.tier === 'small') return 'too-small';
  if (typeof model.contextTokens === 'number' && model.contextTokens < 4096) return 'too-small';
  if (typeof model.parameterBillions === 'number' || model.tier || typeof model.contextTokens === 'number') return 'fit';
  return 'unknown';
}

/** A bounded list of tool schemas the model should receive for a skill. Small models get fewer. */
export interface SkillToolPlan { skill: string; toolIds: string[]; omitted: number; limit: number; fullSchemaInjected: false; note: string }
export function toolLimitForModel(model?: SkillModelRuntime): number {
  if (!model) return 6;
  if (typeof model.contextTokens === 'number' && model.contextTokens < 4096) return 2;
  if (typeof model.parameterBillions === 'number') return model.parameterBillions < 3 ? 2 : model.parameterBillions < 8 ? 4 : 8;
  if (model.tier === 'tiny' || model.tier === 'small') return 2;
  if (model.tier === 'medium') return 4;
  if (model.tier === 'large') return 8;
  return 6;
}
export function planSkillTools(skill: ParsedSkill, runtime: SkillRuntime = {}): SkillToolPlan {
  const capability = analyzeSkillCapability(skill, runtime);
  const limit = toolLimitForModel(runtime.model);
  const toolIds = capability.tools.slice(0, limit);
  return {
    skill: skill.name, toolIds, omitted: Math.max(0, capability.tools.length - toolIds.length), limit,
    fullSchemaInjected: false,
    note: toolIds.length
      ? `Load schemas only for ${toolIds.length} referenced tool${toolIds.length === 1 ? '' : 's'} (${toolIds.join(', ')}).`
      : 'No tool schemas are needed for this skill.',
  };
}

function liveRuntime(runtime: SkillRuntime): SkillRuntime {
  const out: SkillRuntime = { ...runtime };
  const connections = runtime.mcpConnections ?? {};
  if (!out.hasMcp && Object.values(connections).some((conn) => conn?.connected === true)) out.hasMcp = true;
  const basePrograms = (runtime.availablePrograms ?? []).filter((name) => !(PYTHON_NAMES.has(name) && runtime.python?.available === false));
  if (runtime.python?.available === true) {
    out.availablePrograms = Array.from(new Set([...basePrograms, ...(runtime.availablePrograms ?? []), 'python', 'python3']));
  } else if (runtime.python?.available === false) {
    out.availablePrograms = basePrograms.filter((name) => !PYTHON_NAMES.has(name));
  }
  return out;
}

function licenseFinding(skill: ParsedSkill, runtime: SkillRuntime, executable: boolean): { finding: Finding; info: SkillHealth['license'] } {
  const id = typeof skill.license === 'string' ? skill.license.trim() : '';
  if (!id) {
    return {
      info: { id: null, allowlisted: false },
      finding: executable
        ? {
          id: 'license', ok: false, detail: 'No license is recorded for this skill text; verify its source before its tools run.',
          status: 'needs-setup', reason: 'No license is recorded for this skill text; verify its source before its tools run.', missing: 'license',
        }
        : { id: 'license', ok: 'unknown', detail: 'No license is recorded for this skill text.' },
    };
  }
  const allow = new Set([...SKILL_LICENSE_ALLOWLIST, ...(runtime.licensePolicy ?? [])]);
  const allowlisted = allow.has(id);
  return {
    info: { id, allowlisted },
    finding: allowlisted
      ? { id: 'license', ok: true, detail: `License ${id} is on the allowlist.` }
      : { id: 'license', ok: false, detail: `License ${id} is not on the bundled allowlist.`, status: 'unavailable', reason: `License ${id} is not verified.` },
  };
}

function platformFinding(skill: ParsedSkill, capability: SkillCapability, runtime: SkillRuntime): Finding | null {
  const wants = (skill.platforms ?? []).map(normalPlatform).filter(Boolean);
  const needsWindows = capability.adapters.some((adapter) => adapter.kind === 'windows-sandbox');
  if (!needsWindows && !wants.length) return null;
  const required = needsWindows ? Array.from(new Set([...wants, 'windows'])) : wants;
  const current = normalPlatform(runtime.platform);
  if (!current || current === 'current session' || current === 'unknown') {
    return { id: 'platform', ok: 'unknown', detail: `Platform was not confirmed; needs ${required.join(' or ')}.` };
  }
  if (required.includes(current)) return { id: 'platform', ok: true, detail: `Supported on ${current}.` };
  return {
    id: 'platform', ok: false, detail: `Needs ${required.join(' or ')}; this session is ${current}.`,
    status: 'unavailable', reason: `Needs the ${required.join(' or ')} app; not available in this session.`,
  };
}

function programFindings(capability: SkillCapability, runtime: SkillRuntime): Finding[] {
  const out: Finding[] = [];
  for (const name of capability.missingPrograms) {
    if (PYTHON_NAMES.has(name)) {
      out.push({
        id: 'python', ok: false, detail: `Python runtime was not found (needed for "${name}").`,
        status: 'needs-setup', reason: 'Python runtime was not found.', missing: `program ${name}`,
      });
    } else {
      out.push({
        id: 'programs', ok: false, detail: `Program ${name} is not installed or verified on this device.`,
        status: 'needs-setup', reason: `Needs program ${name}.`, missing: `program ${name}`,
      });
    }
  }
  const usesPython = capability.programs.some((name) => PYTHON_NAMES.has(name)) || capability.scripts.some((name) => name.endsWith('.py'));
  if (usesPython && !out.some((item) => item.id === 'python')) {
    const version = runtime.python?.version;
    out.push({ id: 'python', ok: true, detail: version ? `Python ${version} is available.` : 'Python runtime is available.' });
  }
  for (const name of capability.scriptsRun ? [] : capability.scripts) {
    out.push({
      id: 'scripts', ok: false, detail: `Needs its own script (${name}), which Atlantis does not install or run.`,
      status: 'unavailable', reason: `Script ${name} cannot be run by Atlantis.`, missing: `script ${name}`,
    });
  }
  for (const name of capability.missingTools) {
    out.push({
      id: 'tools', ok: false, detail: `App tool "${name}" is not available in this chat.`,
      status: 'needs-setup', reason: `Needs app tool ${name}.`, missing: `tool ${name}`,
    });
  }
  return out;
}

function findMcpConnection(connections: Record<string, SkillMcpConnectionRuntime>, server: string): SkillMcpConnectionRuntime | undefined {
  const direct = connections[server];
  if (direct) return direct;
  const found = Object.entries(connections).find(([key]) => key.toLowerCase() === server.toLowerCase());
  return found ? found[1] : undefined;
}

function mcpRequirementFinding(requirement: McpRequirement, connection: SkillMcpConnectionRuntime | undefined): Finding {
  if (!connection || connection.connected !== true) {
    return {
      id: 'mcp', ok: false, detail: `MCP server ${requirement.server} is disconnected.`,
      status: 'needs-setup', reason: `MCP server ${requirement.server} is not connected.`, missing: `MCP server ${requirement.server}`,
    };
  }
  if (!requirement.tool) return { id: 'mcp', ok: true, detail: `MCP server ${requirement.server} is connected.` };
  const tool = connection.tools ? connection.tools[requirement.tool] : undefined;
  if (!tool) {
    const detail = `MCP server ${requirement.server} does not expose tool ${requirement.tool}.`;
    return { id: 'mcp-schema', ok: false, detail, status: 'unavailable', reason: detail, missing: `MCP tool ${requirement.server}.${requirement.tool}` };
  }
  const wrongSchema = !!requirement.schemaHash && tool.schemaHash !== requirement.schemaHash;
  const haveParams = tool.requiredParams ?? [];
  const absent = (requirement.requiredParams ?? []).filter((param) => !haveParams.includes(param));
  if (wrongSchema || absent.length) {
    const detail = wrongSchema
      ? `MCP tool ${requirement.server}.${requirement.tool} schema version does not match the expected schema.`
      : `MCP tool ${requirement.server}.${requirement.tool} is missing expected fields: ${absent.join(', ')}.`;
    return { id: 'mcp-schema', ok: false, detail, status: 'unavailable', reason: detail, missing: `MCP schema ${requirement.server}.${requirement.tool}` };
  }
  return { id: 'mcp', ok: true, detail: `MCP tool ${requirement.server}.${requirement.tool} matches the expected schema.` };
}

function mcpFindings(skill: ParsedSkill, capability: SkillCapability, runtime: SkillRuntime): Finding[] {
  const out: Finding[] = [];
  const connections = runtime.mcpConnections ?? {};
  const requirements = skill.mcpRequirements ?? [];
  for (const requirement of requirements) {
    out.push(mcpRequirementFinding(requirement, findMcpConnection(connections, requirement.server)));
  }
  const names = capability.mcpServers.filter((name) => name !== 'MCP server' && !requirements.some((item) => item.server.toLowerCase() === name.toLowerCase()));
  for (const name of names) {
    const connection = findMcpConnection(connections, name);
    const connected = connection ? connection.connected === true : runtime.hasMcp === true;
    if (connected) out.push({ id: 'mcp', ok: true, detail: `MCP server ${name} is connected.` });
    else {
      out.push({
        id: 'mcp', ok: false, detail: `MCP server ${name} is disconnected.`,
        status: 'needs-setup', reason: `MCP server ${name} is not connected.`, missing: `MCP server ${name}`,
      });
    }
  }
  if (!requirements.length && !names.length && capability.missingMcp) {
    out.push({
      id: 'mcp', ok: false, detail: 'The MCP server connection is not set up in this chat.',
      status: 'needs-setup', reason: 'An MCP server connection is required.', missing: 'MCP server connection',
    });
  }
  return out;
}

function secretFindings(skill: ParsedSkill, runtime: SkillRuntime): Finding[] {
  return (skill.requiresSecrets ?? []).map((name) => {
    const state = runtime.secretStates?.[name] ?? 'missing';
    const apiKey = isApiKeyName(name);
    if (state === 'ready') return { id: 'secrets' as const, ok: true, detail: apiKey ? `${name} is saved and ready.` : `${name} is signed in and ready.` };
    const detail = state === 'expired'
      ? apiKey ? `The API key ${name} is no longer valid. Replace it.` : `${name} sign-in expired. Reconnect it.`
      : state === 'revoked'
        ? apiKey ? `The API key ${name} was revoked. Replace it.` : `${name} access was revoked. Reconnect it.`
        : apiKey ? `Needs API key: ${name}.` : `Needs sign-in or secret: ${name}.`;
    return {
      id: 'secrets' as const, ok: false, detail, status: apiKey ? 'needs-key' as const : 'needs-auth' as const,
      reason: detail, missing: `${apiKey ? 'API key' : 'sign-in'} ${name}`,
    };
  });
}

interface ApprovalInput { skill: ParsedSkill; permissions: Array<{ kind: SkillPermissionKind }>; executable: boolean; runtime: SkillRuntime }
function approvalFindings(input: ApprovalInput): { findings: Finding[]; required: string[] } {
  const { skill, permissions, executable, runtime } = input;
  if (!executable) return { findings: [{ id: 'approval', ok: true, detail: 'No actions are run for a text recipe.' }], required: [] };
  const required = permissions.map((permission) => permission.kind).filter((kind): kind is SkillPermissionKind => ACTIONS_NEEDING_APPROVAL.includes(kind));
  if (skill.requiresApproval === true && required.length === 0) required.push('execute');
  if (!required.length) return { findings: [], required: [] };
  const approved = new Set(runtime.approvedActions ?? []);
  const missing = required.filter((action) => !approved.has(action));
  if (!missing.length) return { findings: [{ id: 'approval', ok: true, detail: `Approved actions: ${required.join(', ')}.` }], required };
  const detail = `Needs your approval before it can ${missing.map((action) => ACTION_LABEL[action] ?? action).join(', ')}.`;
  return {
    required,
    findings: [{ id: 'approval', ok: false, detail, status: 'needs-approval', reason: detail, missing: missing.map((action) => `approval: ${action}`) }],
  };
}

function receiptFinding(receipt: SkillReceiptRuntime | null, executable: boolean): Finding {
  if (!executable) return { id: 'receipt', ok: 'unknown', detail: 'Text recipe only; nothing is executed, so no live receipt is needed.' };
  if (!receipt) return { id: 'receipt', ok: 'unknown', detail: 'No live dry-run receipt is recorded for this skill.' };
  if (receipt.status === 'pass') {
    const when = receipt.at ? ` at ${receipt.at}` : '';
    const ref = receipt.reference ? ` (${receipt.reference})` : '';
    return { id: 'receipt', ok: true, detail: `Last dry run passed${when}${ref}.` };
  }
  if (receipt.status === 'fail') {
    const when = receipt.at ? ` at ${receipt.at}` : '';
    const why = receipt.detail ? `: ${receipt.detail}` : '.';
    const detail = `Last dry run failed${when}${why}`;
    return { id: 'receipt', ok: false, detail, status: 'needs-setup', reason: detail };
  }
  return { id: 'receipt', ok: 'unknown', detail: 'The last dry run was not completed.' };
}

function modelFinding(executable: boolean, runtime: SkillRuntime): { finding: Finding; fit: SkillModelFit } {
  const fit = modelFitFor(executable, runtime.model);
  if (!executable) return { fit, finding: { id: 'model', ok: true, detail: 'Text recipes fit small models; no tool calls are made.' } };
  if (fit === 'too-small') {
    const detail = `The ${modelName(runtime.model)} is too small for a tool-using skill. Pick a larger model (3B or more with 4096 context).`;
    return { fit, finding: { id: 'model', ok: false, detail, status: 'unavailable', reason: detail } };
  }
  if (fit === 'unknown') return { fit, finding: { id: 'model', ok: 'unknown', detail: 'Model size was not reported; model fit is not confirmed.' } };
  return { fit, finding: { id: 'model', ok: true, detail: `Model ${modelName(runtime.model)} fits this skill.` } };
}

function chooseStatus(findings: Finding[]): SkillHealthStatus {
  const statuses = new Set(findings.map((finding) => finding.status).filter(Boolean) as BlockingStatus[]);
  return STATUS_ORDER.find((status) => statuses.has(status)) ?? 'ready';
}

/**
 * The complete health report of one skill for the Skills screen and for model routing. Missing or unknown
 * runtime facts never produce a ready or operational claim.
 */
export function evaluateSkillHealth(skill: ParsedSkill, runtime: SkillRuntime = {}): SkillHealth {
  const merged: SkillRuntime = { ...defaultSkillRuntime(), ...runtime };
  const rt = liveRuntime(merged);
  const capability = analyzeSkillCapability(skill, rt);
  const executable = !capability.instructionOnly || (skill.mcpRequirements?.length ?? 0) > 0 || (skill.requiresSecrets?.length ?? 0) > 0 || skill.requiresApproval === true;
  const setup = buildSkillSetup(skill, rt, capability);
  const permissions = skillPermissionManifest(skill, rt);
  const license = licenseFinding(skill, rt, executable);
  const findings: Finding[] = [license.finding];
  const platform = platformFinding(skill, capability, rt);
  if (platform) findings.push(platform);
  findings.push(...programFindings(capability, rt));
  findings.push(...mcpFindings(skill, capability, rt));
  findings.push(...secretFindings(skill, rt));
  const approval = approvalFindings({ skill, permissions, executable, runtime: rt });
  findings.push(...approval.findings);
  const model = modelFinding(executable, rt);
  findings.push(model.finding);
  const lastReceipt = executable ? (rt.receipts?.[skill.name] ?? null) : null;
  findings.push(receiptFinding(lastReceipt, executable));

  if (!executable) {
    const recipeReasons = ['Text recipe only: Atlantis follows the writing. It does not run tools, programs, scripts or MCP calls for this skill.'];
    if (license.finding.ok === 'unknown') recipeReasons.push(license.finding.detail);
    return {
      skill: skill.name, status: 'recipe-only', statusLabel: SKILL_HEALTH_LABEL['recipe-only'],
      summary: recipeReasons.join(' '), executable: false, recipeOnly: true, canRunNow: false, verifiedLive: false,
      capability, reasons: recipeReasons, checks: findings.filter((item) => item.id !== 'platform' || item.ok !== 'unknown'),
      missing: [], missingText: '', lastReceipt: null, modelFit: model.fit,
      requiredActions: [], approvedActions: [...(rt.approvedActions ?? [])], license: license.info,
      executionClass: setup.executionClass, executionLabel: setup.executionLabel, setup,
    };
  }

  const status = chooseStatus(findings);
  const reasons = findings.map((finding) => finding.reason).filter((reason): reason is string => !!reason);
  if (!reasons.length) {
    reasons.push(lastReceipt?.status === 'pass'
      ? 'Dependencies and approvals are present, and the last live dry run passed.'
      : 'Dependencies and approvals are present. No live dry-run receipt is recorded yet.');
  }
  const missing = findings.flatMap((finding) => {
    if (!finding.missing) return [];
    return Array.isArray(finding.missing) ? finding.missing : [finding.missing];
  });
  return {
    skill: skill.name, status, statusLabel: SKILL_HEALTH_LABEL[status], summary: reasons.join(' '),
    executable: true, recipeOnly: false, canRunNow: status === 'ready', verifiedLive: lastReceipt?.status === 'pass',
    capability, reasons,
    checks: findings.map(({ id, ok, detail }) => ({ id, ok, detail })),
    missing, missingText: missing.join(', '), lastReceipt, modelFit: model.fit,
    requiredActions: approval.required, approvedActions: [...(rt.approvedActions ?? [])], license: license.info,
    executionClass: setup.executionClass, executionLabel: setup.executionLabel, setup,
  };
}

/** A one-line status for lists: the health label and, for executable skills, the live-receipt state. */
export function skillHealthLine(health: SkillHealth): string {
  if (health.recipeOnly) return `${health.statusLabel}: text instructions only, nothing is run.`;
  const when = health.lastReceipt?.at ? ` at ${health.lastReceipt.at}` : '';
  const receipt = health.lastReceipt?.status === 'pass'
    ? `Last dry run passed${when}.`
    : health.lastReceipt?.status === 'fail' ? 'Last dry run failed.' : 'No live dry-run receipt yet.';
  return `${health.statusLabel}. ${receipt}`;
}
