/**
 * Pure data builders for the Agent editor's searchable tool and skill pickers (audit AG09, AG10).
 * Tools come from the real registry with platform availability and permission scope; unavailable tools are
 * listed with the reason. Skills show whether they are instructions only or need programs that Atlantis cannot run,
 * their prerequisites, version label and honest test state.
 */
import type { ToolDefinition } from '../services/tools/types';
import type { ParsedSkill } from '../skills/parseSkill';
import type { Skill } from '../skills/skillsStore';
import { classifyTool, type ToolRiskClass } from '../services/tools/toolPolicy';
import { skillActivationCheck } from '../skills/skillGate';
import { packTitleForLoadedSkill } from '../skills/catalog';

const SCOPE_LABEL: Record<ToolRiskClass, string> = {
  read: 'Reads only',
  edit: 'Changes project files (no approval)',
  network: 'Uses the internet (no approval)',
  execute: 'Runs code or commands (asks first)',
  write: 'Changes saved data (asks first)',
  'sensitive-read': 'Reads private data (asks first)',
  send: 'Sends or acts on a page (asks first)',
};

/** Plain-language permission scope for one tool. Uses the same classifier as the approval gate. */
export function toolScopeLabel(toolId: string): string {
  return SCOPE_LABEL[classifyTool(toolId)] ?? SCOPE_LABEL.write;
}

/** Why this build does not offer the tool, or null when it is offered here. */
export function unavailableReason(tool: ToolDefinition, offered: boolean): string | null {
  if (offered) return null;
  if (tool.windowsOnly) return 'Windows app only';
  if (tool.needsWebView) return 'Needs the in-app browser (not offered on the web build)';
  if (tool.deviceCalendar) return 'Phone calendar only (not offered on the web or Windows build)';
  return 'Not available on this build';
}

export interface ToolPickerItem { id: string; name: string; description: string; scope: string; risk: ToolRiskClass }
export interface ToolPickerGroup { id: string; label: string; tools: ToolPickerItem[] }
export interface ToolPickerView { available: ToolPickerGroup[]; unavailable: Array<ToolPickerItem & { reason: string }>; total: number }

const GROUP_OF: Record<string, string> = {};

function matchesQuery(text: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || text.toLowerCase().includes(q);
}

/** Build the searchable tool picker. Hidden legacy tools are never listed. Pure. */
export function buildToolPicker(tools: ToolDefinition[], query: string, offered: (tool: ToolDefinition) => boolean): ToolPickerView {
  const shown = tools.filter((t) => !t.hidden);
  const available = shown.filter((t) => offered(t));
  const unavailable = shown.filter((t) => !offered(t));
  const sections: ToolPickerGroup[] = [];
  for (const tool of available) {
    const groupId = toolGroupOf(tool.id);
    let section = sections.find((s) => s.id === groupId.id);
    if (!section) { section = { id: groupId.id, label: groupId.label, tools: [] }; sections.push(section); }
    section.tools.push({ id: tool.id, name: tool.displayName || tool.id, description: tool.description, scope: toolScopeLabel(tool.id), risk: classifyTool(tool.id) });
  }
  const filtered = sections
    .map((section) => ({ ...section, tools: section.tools.filter((t) => matchesQuery(`${t.id} ${t.name} ${t.description} ${t.scope} ${section.label}`, query)) }))
    .filter((section) => section.tools.length > 0);
  const missing = unavailable
    .map((t) => ({ id: t.id, name: t.displayName || t.id, description: t.description, scope: toolScopeLabel(t.id), risk: classifyTool(t.id), reason: unavailableReason(t, false) ?? 'Not available' }))
    .filter((t) => matchesQuery(`${t.id} ${t.name} ${t.description} ${t.reason}`, query));
  return { available: filtered, unavailable: missing, total: shown.length };
}

function toolGroupOf(id: string): { id: string; label: string } {
  if (GROUP_OF[id]) return { id: GROUP_OF[id], label: GROUP_OF[id] };
  try {
    const { TOOL_GROUPS } = require('../services/tools/chatTools') as typeof import('../services/tools/chatTools');
    const group = TOOL_GROUPS.find((g: { tools: string[] }) => g.tools.includes(id));
    if (group) return { id: group.id, label: group.label };
  } catch { /* group list unavailable */ }
  return { id: 'other', label: 'Other tools' };
}

export interface SkillPickerItem {
  name: string;
  description: string;
  assigned: boolean;
  version: string;
  prerequisites: string[];
  /** instructions-only: text the model follows; needs-programs: blocked until the listed programs exist on a host that can run them. */
  status: 'instructions-only' | 'needs-programs';
  statusLabel: string;
  testState: string;
  /** True when the skill needs a missing program, tool, sign-in or API key before it may be assigned. */
  blocked: boolean;
  blockReason: string;
  keyName?: string;
  keyUrl?: string;
  /** Bundled pack title when the skill comes from a pack. */
  packTitle?: string;
  /** Where the skill text came from, when known. */
  source?: string;
}

function skillVersion(skill: ParsedSkill & { addedAt?: number }, packTitle?: string): string {
  if (skill.addedAt) return `Installed ${new Date(skill.addedAt).toISOString().slice(0, 10)}`;
  return packTitle ? `Bundled pack: ${packTitle}` : 'Built-in';
}

export interface SkillPickerInput { installed: Skill[]; library: ParsedSkill[]; assigned: string[]; query: string }

/** Build the searchable skill picker from installed skills and library skills. Pure. */
export function buildSkillPicker(input: SkillPickerInput): SkillPickerItem[] {
  const { installed, library, assigned, query } = input;
  const byName = new Map<string, Skill | ParsedSkill>();
  for (const skill of library) byName.set(skill.name, skill);
  for (const skill of installed) byName.set(skill.name, skill);
  const items: SkillPickerItem[] = [];
  for (const skill of byName.values()) {
    if (!matchesQuery(`${skill.name} ${skill.description}`, query)) continue;
    const prerequisites = [...(skill.needs ?? [])];
    const needs = prerequisites.length > 0;
    const gate = skillActivationCheck(skill);
    const packTitle = packTitleForLoadedSkill(skill.name);
    items.push({
      name: skill.name,
      description: skill.description,
      assigned: assigned.includes(skill.name),
      version: skillVersion(skill, packTitle),
      prerequisites,
      status: needs ? 'needs-programs' : 'instructions-only',
      statusLabel: needs ? `Needs programs: ${prerequisites.join(', ')}` : gate.allowed ? 'Instructions only' : 'Needs setup',
      testState: 'Not tested on this device',
      blocked: !gate.allowed,
      blockReason: gate.reason,
      ...(gate.keyName ? { keyName: gate.keyName } : {}),
      ...(gate.keyUrl ? { keyUrl: gate.keyUrl } : {}),
      ...(packTitle ? { packTitle } : {}),
      ...(skill.source ? { source: skill.source } : {}),
    });
  }
  return items.sort((a, b) => Number(b.assigned) - Number(a.assigned) || a.name.localeCompare(b.name));
}

/**
 * Installed skills plus the library for the agent picker. The curated library is loaded without the pack data
 * when includePacks is false (the first light render); the full catalog, including bundled packs, is loaded
 * lazily when a search needs it. Other callers get the full catalog by default.
 */
export function editorSkills(installed: Skill[], options: { includePacks?: boolean } = {}): { installed: Skill[]; library: ParsedSkill[] } {
  try {
    if (options.includePacks === false) {
      const { SKILL_LIBRARY } = require('../skills/library') as typeof import('../skills/library');
      return { installed, library: SKILL_LIBRARY };
    }
    const { catalogSkills } = require('../skills/catalog') as typeof import('../skills/catalog');
    return { installed, library: catalogSkills() };
  } catch {
    try {
      const { SKILL_LIBRARY } = require('../skills/library') as typeof import('../skills/library');
      return { installed, library: SKILL_LIBRARY };
    } catch { return { installed, library: [] }; }
  }
}
