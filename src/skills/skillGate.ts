/**
 * One gate for switching a skill on. A skill is instructions for how the model thinks or writes. It cannot
 * install programs, run scripts or supply an API key. A skill that still declares a missing dependency,
 * sign-in or API key stays off until the person supplies it, with a link to get the key when one is known.
 */
import type { ParsedSkill } from './parseSkill';
import { analyzeSkillCapability, defaultSkillRuntime, type SkillCapability, type SkillRuntime } from './skillCapabilities';

/** Known real key pages. Only add a link when the page is known to exist. */
const KEY_PAGES: Array<{ match: RegExp; url: string }> = [
  { match: /openai/i, url: 'https://platform.openai.com/api-keys' },
  { match: /anthropic|claude/i, url: 'https://console.anthropic.com/settings/keys' },
  { match: /openrouter/i, url: 'https://openrouter.ai/settings/keys' },
  { match: /groq/i, url: 'https://console.groq.com/keys' },
  { match: /gemini|google/i, url: 'https://aistudio.google.com/apikey' },
  { match: /mistral/i, url: 'https://console.mistral.ai/api-keys' },
  { match: /xai|x[_-]?ai/i, url: 'https://console.x.ai' },
  { match: /exa/i, url: 'https://dashboard.exa.ai' },
  { match: /parallel/i, url: 'https://platform.parallel.ai' },
  { match: /tavily/i, url: 'https://app.tavily.com' },
  { match: /github|gh[_-]?token/i, url: 'https://github.com/settings/tokens' },
  { match: /notion/i, url: 'https://www.notion.so/profile/integrations' },
  { match: /linear/i, url: 'https://linear.app/settings/api' },
  { match: /stripe/i, url: 'https://dashboard.stripe.com/apikeys' },
];

export interface SkillKeyLink { name: string; url: string }

export interface SkillActivationCheck {
  allowed: boolean;
  /** Plain sentence shown when the skill cannot be switched on. Empty when allowed. */
  reason: string;
  /** Missing dependencies in short form: "API key OPENAI_API_KEY", "program curl", "script scripts/x.py". */
  missing: string[];
  /** The missing sign-in or API key name, when there is one. */
  keyName?: string;
  /** Known page where the person can get the key. */
  keyUrl?: string;
  capability: SkillCapability;
}

/** True for credential names that hold an API key or token rather than a sign-in session. */
export function isApiKeyName(name: string): boolean {
  const text = name.trim();
  if (!text) return false;
  return /api[\s_-]?key|access[\s_-]?token|token|secret|(^|[\s_-])key$/i.test(text) || /_(API_KEY|TOKEN|SECRET|KEY)$/i.test(text);
}

/** Only an https link is accepted, so a skill file cannot inject another URL scheme. */
export function safeKeyUrl(value: string | undefined): string | undefined {
  const text = String(value ?? '').trim();
  return /^https:\/\/[^\s]+$/i.test(text) ? text : undefined;
}

/** The first known key page for a secret name, or undefined when no trusted page is known. */
export function keyUrlForSecret(name: string): string | undefined {
  return KEY_PAGES.find((page) => page.match.test(name))?.url;
}

/** The clickable key link for a skill: its own https key page first, else one known from the key name. */
export function skillKeyLink(skill: ParsedSkill): SkillKeyLink | undefined {
  const secrets = skill.requiresSecrets ?? [];
  for (const name of secrets) {
    const url = skill.keyUrl ?? keyUrlForSecret(name);
    if (url) return { name, url };
  }
  return undefined;
}

/** The first MCP requirement that the live connections do not satisfy, as a plain reason. */
function mcpRequirementProblem(skill: ParsedSkill, runtime: SkillRuntime): { reason: string; missing: string } | null {
  const connections = runtime.mcpConnections ?? {};
  for (const requirement of skill.mcpRequirements ?? []) {
    const found = connections[requirement.server] ?? Object.entries(connections).find(([key]) => key.toLowerCase() === requirement.server.toLowerCase())?.[1];
    if (!found || found.connected !== true) {
      return { reason: `Needs MCP server ${requirement.server}. Connect it before you switch the skill on.`, missing: `MCP server ${requirement.server}` };
    }
    if (!requirement.tool) continue;
    const tool = found.tools?.[requirement.tool];
    if (!tool) {
      return { reason: `Needs MCP tool ${requirement.server}.${requirement.tool}. Connect that server with this tool before you switch the skill on.`, missing: `MCP tool ${requirement.server}.${requirement.tool}` };
    }
    if (requirement.schemaHash && tool.schemaHash !== requirement.schemaHash) {
      return { reason: `The MCP tool ${requirement.server}.${requirement.tool} schema does not match. Update the server or the skill before you switch it on.`, missing: `MCP schema ${requirement.server}.${requirement.tool}` };
    }
    const have = tool.requiredParams ?? [];
    const absent = (requirement.requiredParams ?? []).filter((param) => !have.includes(param));
    if (absent.length) {
      return { reason: `The MCP tool ${requirement.server}.${requirement.tool} is missing fields: ${absent.join(', ')}.`, missing: `MCP fields ${requirement.server}.${requirement.tool}` };
    }
  }
  return null;
}

/** Whether one skill may be switched on in this runtime, and the exact reason when it may not. */
export function skillActivationCheck(skill: ParsedSkill, runtime: SkillRuntime = defaultSkillRuntime()): SkillActivationCheck {
  const capability = analyzeSkillCapability(skill, runtime);
  const secrets = skill.requiresSecrets ?? [];
  const missingSecrets = secrets.filter((name) => runtime.secretStates?.[name] !== 'ready');
  const keyName = missingSecrets.find(isApiKeyName) ?? missingSecrets[0];
  const keyUrl = keyName ? skill.keyUrl ?? keyUrlForSecret(keyName) : undefined;
  if (capability.blocked) {
    return {
      allowed: false, reason: capability.explanation || 'This skill needs something that is not available here.',
      missing: capability.missing, keyName, keyUrl, capability,
    };
  }
  if (missingSecrets.length) {
    const missing = missingSecrets.map((name) => `${isApiKeyName(name) ? 'API key' : 'sign-in'} ${name}`);
    const apiKey = keyName ? isApiKeyName(keyName) : false;
    const reason = apiKey
      ? `Needs API key ${keyName}. Skills are instructions only. Add this key in the matching tool settings (Web search, GitHub or Remote servers)${keyUrl ? ' from the key page below' : ''} before you switch the skill on.`
      : `Needs sign-in ${keyName}. Skills are instructions only, so connect the matching service before you switch the skill on.`;
    return { allowed: false, reason, missing, keyName, keyUrl, capability };
  }
  const mcpProblem = mcpRequirementProblem(skill, runtime);
  if (mcpProblem) {
    return { allowed: false, reason: mcpProblem.reason, missing: [mcpProblem.missing], keyName, keyUrl, capability };
  }
  return { allowed: true, reason: '', missing: [], capability };
}

/** The curated built-in library must stay text-only: no script, program, API key or MCP requirement. */
export function isInstructionSkill(skill: ParsedSkill): boolean {
  const check = skillActivationCheck(skill);
  return check.allowed && check.capability.instructionOnly;
}
