/**
 * What an imported skill really needs: plain instructions, app tools, programs, scripts or MCP servers.
 * A SKILL.md file is text. It cannot bring a program, a script or a server with it, so a skill is labelled
 * "instructions only" unless the things it needs are present in the running session. A skill with a missing
 * dependency is blocked with a concrete reason instead of being promised as runnable. Pure, no device access.
 */
import type { ParsedSkill } from './parseSkill';
import { knownToolIds } from '../services/tools/toolIdRegistry';
import { getGitHubTokenReady } from '../services/github/githubToken';
import { serverHasStoredApiKey } from '../services/remoteServerManagerUtils';
import { hostedProviderForEndpoint } from '../services/remoteServerKeys';
import { useSearchSettings } from '../services/tools/webSearchProviders';
import { useXSearchSettings } from '../services/tools/xSearch';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { currentTarget } from '../platform/featureSupport';
import { toolHostReady } from '../platform/toolAvailability';
import { canCheckProgramsOnHost, verifiedProgramNames } from './programChecks';
import { runsInApp, shipsItsScripts } from './skillScripts';

/** Status of one MCP tool the skill needs: schema hash and required inputs reported by the live server. */
export interface SkillMcpToolRuntime { schemaHash?: string; requiredParams?: readonly string[] }
export interface SkillMcpConnectionRuntime { connected: boolean; tools?: Record<string, SkillMcpToolRuntime> }
export type SkillSecretRuntime = 'ready' | 'missing' | 'expired' | 'revoked';
export interface SkillModelRuntime { parameterBillions?: number; contextTokens?: number; tier?: 'tiny' | 'small' | 'medium' | 'large' }
export interface SkillReceiptRuntime { status: 'pass' | 'fail' | 'not-run'; at?: string; detail?: string; reference?: string }

/** What the current session can actually run. Unknown fields mean "not confirmed". */
export interface SkillRuntime {
  availableTools?: readonly string[];
  availablePrograms?: readonly string[];
  hasMcp?: boolean;
  platform?: string;
  /** True in the Windows app, which can run the scripts a skill brings with it, after approval. */
  runsScripts?: boolean;
  /** Live MCP connections and the tools/schema each server reports. */
  mcpConnections?: Record<string, SkillMcpConnectionRuntime>;
  /** OAuth and API-key state keyed by the name the skill requires. */
  secretStates?: Record<string, SkillSecretRuntime>;
  /** Python runtime probe; do not infer it from a shell being present. */
  python?: { available: boolean; version?: string };
  /** Actions the person already allowed for this session (execute, filesystem, send, payments). */
  approvedActions?: readonly string[];
  /** Selected model size and context, for model-fit checks. */
  model?: SkillModelRuntime;
  /** Last harmless dry-run or run receipt keyed by skill name. */
  receipts?: Record<string, SkillReceiptRuntime>;
  /** Extra SPDX licenses allowed for packaged skills. */
  licensePolicy?: readonly string[];
}

export type SkillCapabilityKind = 'instructions-only' | 'tool-assisted' | 'blocked';

/** Plain status shown in the Skills screen (audit NBUG-06). */
export type SkillRunStatus = 'ready' | 'needs-setup' | 'instruction-only' | 'unavailable';
export const SKILL_STATUS_LABEL: Record<SkillRunStatus, string> = {
  ready: 'Ready',
  'needs-setup': 'Needs setup',
  'instruction-only': 'Instruction-only',
  unavailable: 'Unavailable',
};

/** The concrete way a skill runs: app tools, an MCP service, a Windows sandbox command, a manual workflow or nothing. */
export type SkillAdapterKind = 'built-in-tool' | 'mcp-service' | 'windows-sandbox' | 'manual-workflow' | 'unsupported';
export interface SkillRuntimeAdapter { kind: SkillAdapterKind; label: string; detail: string }

export interface SkillCapability {
  kind: SkillCapabilityKind;
  /** True only for text-only instructions with no programs, scripts, tools or servers needed. */
  instructionOnly: boolean;
  programs: string[];
  scripts: string[];
  /** True when this version can run those scripts, because all of them are included with the skill. */
  scriptsRun: boolean;
  /** Where they run: in the app's own Python on every version, or on this computer in the Windows app. */
  scriptHost?: 'app' | 'computer';
  tools: string[];
  mcpServers: string[];
  missingPrograms: string[];
  missingTools: string[];
  missingMcp: boolean;
  blocked: boolean;
  /** Short label for lists (catalog, import preview). */
  label: string;
  /** One or more full sentences for the model or the person. */
  explanation: string;
  /** Ready, Needs setup, Instruction-only or Unavailable. Never calls an instruction pack a working integration. */
  status: SkillRunStatus;
  statusLabel: string;
  /** Where the skill can run, or why it cannot. */
  adapters: SkillRuntimeAdapter[];
  /** Exact missing dependencies: program curl, script scripts/x.py, tool web_search, MCP server x. */
  missing: string[];
  missingText: string;
}

const SCRIPT_PATTERN = /\bscripts\/[\w./-]+\.(?:py|sh|js|mjs|cjs|ts|rb|pl|ps1|bat|cmd)\b/gi;
const MCP_PATTERN = /\bmcp__([a-z0-9_-]+)|(\bMCP\s+(?:server|tool|connector)\b)/i;
const SCRIPT_LABELS = new Set(['its scripts', 'scripts', 'script']);

function registryToolIds(): string[] { return knownToolIds(); }

const baseName = (program: string): string => program.trim().toLowerCase().replace(/^.*[\\/]/, '').replace(/\.exe$/, '');

/**
 * The runtime of this session: tools in the app registry, and only programs the host has actually verified.
 * A shell being present is not proof that node, git, curl, python or any other program is installed (audit F14),
 * so no program is claimed until the host reports it.
 */
/** Live credential readiness from the real app stores, keyed by the env name a skill declares. */
function liveSecretStates(): Record<string, SkillSecretRuntime> {
  const keys = useSearchSettings.getState().keys;
  const remoteServers = useRemoteServerStore.getState().servers;
  const hasServerKey = (providerId: string) => remoteServers.some((server) =>
    serverHasStoredApiKey(server.id) && hostedProviderForEndpoint(server.endpoint)?.id === providerId);
  const ready = (value: boolean): SkillSecretRuntime => (value ? 'ready' : 'missing');
  return {
    GITHUB_TOKEN: ready(getGitHubTokenReady()),
    GH_TOKEN: ready(getGitHubTokenReady()),
    XAI_API_KEY: ready(useXSearchSettings.getState().apiKey.trim().length > 0),
    EXA_API_KEY: ready(!!keys.exa?.trim()),
    PARALLEL_API_KEY: ready(!!keys.parallel?.trim()),
    TAVILY_API_KEY: ready(!!keys.tavily?.trim()),
    OPENAI_API_KEY: ready(hasServerKey('openai')),
    OPENROUTER_API_KEY: ready(hasServerKey('openrouter')),
    GROQ_API_KEY: ready(hasServerKey('groq')),
    ANTHROPIC_API_KEY: ready(hasServerKey('anthropic')),
    GEMINI_API_KEY: ready(hasServerKey('gemini')),
    GOOGLE_API_KEY: ready(hasServerKey('gemini')),
    MISTRAL_API_KEY: ready(hasServerKey('mistral')),
  };
}

export function defaultSkillRuntime(): SkillRuntime {
  const host = (globalThis as { atlasHost?: Record<string, unknown> }).atlasHost;
  const hostPrograms = Array.isArray(host?.availablePrograms) ? host.availablePrograms.filter((name): name is string => typeof name === 'string' && name.trim().length > 0) : [];
  // Persisted Windows checks only count while this build has the Windows host; other builds cannot run those programs.
  const checkedPrograms = canCheckProgramsOnHost() ? verifiedProgramNames() : [];
  const verified = Array.from(new Set([...hostPrograms, ...checkedPrograms]));
  const flag = (key: string): boolean => !!host && host[key] === true;
  const target = currentTarget();
  const registry = registryToolIds().filter((toolId) => toolHostReady(toolId, target));
  const hostSecrets = host?.secretStates && typeof host.secretStates === 'object' ? host.secretStates as SkillRuntime['secretStates'] : undefined;
  return {
    availableTools: Array.isArray(host?.availableTools) ? host.availableTools.filter((name): name is string => typeof name === 'string') : registry,
    availablePrograms: verified,
    hasMcp: flag('hasMcp'),
    platform: typeof host?.platform === 'string' ? host.platform : 'current session',
    runsScripts: target === 'windows',
    ...(host?.mcpConnections && typeof host.mcpConnections === 'object' ? { mcpConnections: host.mcpConnections as SkillRuntime['mcpConnections'] } : {}),
    secretStates: { ...liveSecretStates(), ...(hostSecrets ?? {}) },
    ...(host?.python && typeof host.python === 'object' ? { python: host.python as SkillRuntime['python'] } : {}),
    ...(Array.isArray(host?.approvedActions) ? { approvedActions: host.approvedActions as string[] } : {}),
    ...(host?.model && typeof host.model === 'object' ? { model: host.model as SkillRuntime['model'] } : {}),
    ...(host?.receipts && typeof host.receipts === 'object' ? { receipts: host.receipts as SkillRuntime['receipts'] } : {}),
  };
}

/**
 * Tool names the skill's text points at: backticked ids, or plain snake_case tool ids. Ordinary prose words
 * such as "email" are not tool calls, so a text recipe stays a recipe instead of looking like an integration.
 */
function referencedTools(body: string, known: string[]): string[] {
  const found = new Set<string>();
  const knownSet = new Set(known);
  for (const match of body.matchAll(/`([a-z][a-z0-9_]{2,})`/g)) {
    if (knownSet.has(match[1])) found.add(match[1]);
  }
  for (const match of body.matchAll(/\b([a-z][a-z0-9]*_[a-z0-9_]+)\b/g)) {
    if (knownSet.has(match[1])) found.add(match[1]);
  }
  return [...found].sort();
}

function scriptsIn(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(SCRIPT_PATTERN)) found.add(match[0].toLowerCase());
  return [...found].sort();
}

function mcpServersIn(body: string): string[] {
  const names = new Set<string>();
  for (const match of body.matchAll(/\bmcp__([a-z0-9_-]+)/gi)) names.add(match[1].toLowerCase());
  if (!names.size && MCP_PATTERN.test(body)) names.add('MCP server');
  return [...names];
}

function requiredMcpServers(skill: ParsedSkill): string[] {
  return (skill.mcpRequirements ?? []).map((item) => item.server?.trim()).filter((name): name is string => !!name);
}

function connectedMcp(runtime: SkillRuntime): boolean {
  return runtime.hasMcp === true || Object.values(runtime.mcpConnections ?? {}).some((connection) => connection?.connected === true);
}

const PYTHON_NAMES = new Set(['python', 'python3', 'py', 'pip', 'pip3']);
/** Windows names Python "python" or "py", so any of them answers a skill that asks for "python3" or "pip". */
const programPresent = (name: string, available: string[]): boolean =>
  available.includes(name) || (PYTHON_NAMES.has(name) && available.some((p) => PYTHON_NAMES.has(p)));

const SCRIPT_RUNTIMES: ReadonlyArray<readonly [RegExp, string]> = [[/\.(?:js|mjs|cjs|ts)$/i, 'node'], [/\.sh$/i, 'bash']];

/** Where the skill's scripts would run, and the programs that then have to be on the computer. */
function scriptNeeds(skill: ParsedSkill, scripts: string[], computer: boolean): { scriptHost?: 'app' | 'computer'; programs: string[] } {
  if (runsInApp(skill, scripts)) {
    // The app brings its own Python, so a script that runs in it asks for no Python at all.
    return { scriptHost: 'app', programs: programsIn(skill).filter((p) => !PYTHON_NAMES.has(p)) };
  }
  const named = programsIn(skill);
  if (!computer || !shipsItsScripts(skill, scripts)) return { programs: named };
  const programs = [...named];
  if (scripts.some((s) => s.endsWith('.py')) && !named.some((p) => PYTHON_NAMES.has(p))) programs.push('python');
  for (const [pattern, runtime] of SCRIPT_RUNTIMES) if (scripts.some((s) => pattern.test(s)) && !programs.includes(runtime)) programs.push(runtime);
  return { scriptHost: 'computer', programs };
}

function programsIn(skill: ParsedSkill): string[] {
  const found = new Set<string>();
  for (const raw of skill.needs ?? []) {
    const name = baseName(String(raw));
    if (name && !SCRIPT_LABELS.has(name)) found.add(name);
  }
  return [...found].sort();
}

interface CapabilityTextParts { missing: string[]; tools: string[]; programs: string[]; instructionOnly: boolean; blocked: boolean }

function capabilityText(parts: CapabilityTextParts): { label: string; explanation: string } {
  if (parts.blocked) {
    return { label: `blocked: ${parts.missing.join('; ')}`, explanation: parts.missing.join(' ') };
  }
  if (parts.instructionOnly) {
    return {
      label: 'instructions only',
      explanation: 'Instructions only: plain text with no scripts, programs or extra tools required.',
    };
  }
  const uses = [
    parts.tools.length ? `app tools (${parts.tools.join(', ')})` : '',
    parts.programs.length ? `program (${parts.programs.join(', ')})` : '',
  ].filter(Boolean).join(' and ');
  return {
    label: `uses ${uses}`,
    explanation: `Instructions plus ${uses}. Use them only as the skill directs; the app still asks before gated actions.`,
  };
}

function statusFor(scripts: string[], blocked: boolean, instructionOnly: boolean): SkillRunStatus {
  if (scripts.length) return 'unavailable';
  if (blocked) return 'needs-setup';
  return instructionOnly ? 'instruction-only' : 'ready';
}

function missingLabels(input: {
  missingPrograms: string[]; scripts: string[]; missingTools: string[]; missingMcp: boolean; mcpServers: string[];
}): string[] {
  const labels = [
    ...input.missingPrograms.map((name) => `program ${name}`),
    ...input.scripts.map((name) => `script ${name}`),
    ...input.missingTools.map((name) => `tool ${name}`),
  ];
  if (input.missingMcp) {
    labels.push(...input.mcpServers.map((name) => (name === 'MCP server' ? 'MCP server connection' : `MCP server ${name}`)));
  }
  return labels;
}

function adaptersFor(parts: {
  tools: string[]; missingTools: string[]; programs: string[]; missingPrograms: string[];
  scripts: string[]; scriptHost?: 'app' | 'computer'; mcpServers: string[]; mcpReady: boolean; instructionOnly: boolean;
}): SkillRuntimeAdapter[] {
  const adapters: SkillRuntimeAdapter[] = [];
  const readyTools = parts.tools.filter((name) => !parts.missingTools.includes(name));
  if (readyTools.length) adapters.push({ kind: 'built-in-tool', label: 'Built-in app tools', detail: `Uses app tools: ${readyTools.join(', ')}.` });
  if (parts.missingTools.length) adapters.push({ kind: 'built-in-tool', label: 'Built-in app tools (not available here)', detail: `Needs app tools that are not available in this chat: ${parts.missingTools.join(', ')}.` });
  const readyPrograms = parts.programs.filter((name) => !parts.missingPrograms.includes(name));
  if (readyPrograms.length) adapters.push({ kind: 'windows-sandbox', label: 'Windows sandbox command', detail: `Runs ${readyPrograms.join(', ')} in the Windows app with approval.` });
  if (parts.missingPrograms.length) adapters.push({ kind: 'windows-sandbox', label: 'Windows sandbox command (needs setup)', detail: `Needs ${parts.missingPrograms.join(', ')} on a connected Windows computer.` });
  if (parts.mcpServers.length) {
    adapters.push({ kind: 'mcp-service', label: parts.mcpReady ? 'MCP service' : 'MCP service (not connected)', detail: parts.mcpReady ? `Uses the connected MCP server for ${parts.mcpServers.join(', ')}.` : `Needs an MCP server connection for ${parts.mcpServers.join(', ')}.` });
  }
  if (parts.scriptHost === 'app') adapters.push({ kind: 'built-in-tool', label: 'Its own scripts', detail: `Runs ${parts.scripts.join(', ')} in the app's own Python, with network access.` });
  else if (parts.scriptHost === 'computer') adapters.push({ kind: 'windows-sandbox', label: 'Its own scripts', detail: `Runs ${parts.scripts.join(', ')} in your work folder, asking before each command.` });
  else if (parts.scripts.length) adapters.push({ kind: 'unsupported', label: 'Skill script (not run)', detail: `Atlantis does not install or run skill scripts: ${parts.scripts.join(', ')}.` });
  if (parts.instructionOnly || adapters.length === 0) {
    adapters.push({ kind: 'manual-workflow', label: 'Manual workflow', detail: 'Follows the written instructions directly. No tool or script is run.' });
  }
  return adapters;
}

/**
 * The capability report of one skill in the given runtime. Missing dependencies block the skill; a skill that
 * needs no executable thing is labelled instruction-only. Checks are deterministic and never guess that a
 * missing program or script exists.
 */
export function analyzeSkillCapability(skill: ParsedSkill, runtime: SkillRuntime = {}): SkillCapability {
  const rt = { ...defaultSkillRuntime(), ...runtime };
  const availableTools = rt.availableTools ?? [];
  const availablePrograms = (rt.availablePrograms ?? []).map(baseName);
  const scripts = scriptsIn(skill.body ?? '');
  const { scriptHost, programs } = scriptNeeds(skill, scripts, rt.runsScripts === true);
  const scriptsRun = scriptHost !== undefined;
  const blockedScripts = scriptsRun ? [] : scripts;
  const known = Array.from(new Set([...registryToolIds(), ...availableTools]));
  const tools = referencedTools(skill.body ?? '', known);
  const mcpServers = Array.from(new Set([...mcpServersIn(skill.body ?? ''), ...requiredMcpServers(skill)]));
  const missingPrograms = programs.filter((name) => !programPresent(name, availablePrograms));
  const missingTools = tools.filter((name) => !availableTools.includes(name));
  const missingMcp = mcpServers.length > 0 && !connectedMcp(rt);
  const problems: string[] = [];
  if (missingPrograms.length) {
    const names = missingPrograms.map((p) => `"${p}"`).join(', ');
    problems.push(`This skill needs program ${names}, which this session cannot run.`);
  }
  if (blockedScripts.length) problems.push(`This skill needs its own script (${blockedScripts.join(', ')}), which Atlantis does not install or run.`);
  if (missingTools.length) {
    const names = missingTools.map((t) => `"${t}"`).join(', ');
    problems.push(`This skill needs tool ${names}, which is not available in this chat.`);
  }
  if (missingMcp) problems.push('This skill needs an MCP server connection, which is not set up in this chat.');
  const blocked = problems.length > 0;
  const instructionOnly = !blocked && tools.length === 0 && programs.length === 0 && scripts.length === 0 && mcpServers.length === 0;
  const kind: SkillCapabilityKind = blocked ? 'blocked' : instructionOnly ? 'instructions-only' : 'tool-assisted';
  const text = capabilityText({ missing: problems, tools, programs, instructionOnly, blocked });
  const missing = missingLabels({ missingPrograms, scripts: blockedScripts, missingTools, missingMcp, mcpServers });
  const status = statusFor(blockedScripts, blocked, instructionOnly);
  const adapters = adaptersFor({ tools, missingTools, programs, missingPrograms, scripts, scriptHost, mcpServers, mcpReady: !missingMcp, instructionOnly });
  return {
    kind, instructionOnly, programs, scripts, scriptsRun, ...(scriptHost ? { scriptHost } : {}), tools, mcpServers,
    missingPrograms, missingTools, missingMcp, blocked,
    label: text.label, explanation: text.explanation,
    status, statusLabel: SKILL_STATUS_LABEL[status], adapters, missing, missingText: missing.join(', '),
  };
}

/** One short tag for a skill list: instruction-only, the tools it uses, or what blocks it. */
export function shortCapabilityLabel(capability: SkillCapability): string {
  if (capability.kind === 'blocked') return `blocked: ${capability.missingPrograms.concat(capability.missingTools).join(', ') || 'missing dependency'}`;
  if (capability.instructionOnly) return 'instructions only';
  if (capability.tools.length) return `tools: ${capability.tools.join(', ')}`;
  return `program: ${capability.programs.join(', ')}`;
}

/** A note for the model when a blocked skill is the best match: it must not pretend the skill ran. */
export function blockedSkillNote(capability: SkillCapability): string {
  if (!capability.blocked) return '';
  return `[CAPABILITY: BLOCKED - ${capability.explanation} Do not claim this skill ran. Tell the person exactly what is missing. You may explain the instructions, but do not act as if the missing program, script or tool exists.]\n`;
}
