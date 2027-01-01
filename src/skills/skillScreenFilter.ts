/** Pure search, filter and needs-setup helpers for the Skills screen. */
import type { ParsedSkill } from './parseSkill';
import type { Skill as InstalledSkill } from './skillsStore';
import { skillActivationCheck, type SkillActivationCheck } from './skillGate';
import { evaluateSkillHealth } from './skillHealth';

export type SkillFilter = 'all' | 'installed' | 'ready' | 'needs-setup' | 'off';

export const SKILL_FILTER_OPTIONS: readonly { id: SkillFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'installed', label: 'Installed' },
  { id: 'ready', label: 'Ready' },
  { id: 'needs-setup', label: 'Needs setup' },
  { id: 'off', label: 'Off' },
];

export interface SkillScreenEntry {
  skill: ParsedSkill;
  installed?: InstalledSkill;
  packTitle?: string;
}

export interface SkillScreenState {
  installed: boolean;
  allowed: boolean;
  /** Installed and ready, but switched off. Blocked skills count as needs setup instead. */
  off: boolean;
  needsSetup: boolean;
  /** Can be used now, or can be added and used now. */
  ready: boolean;
}

export interface SetupNeededEntry {
  skill: ParsedSkill;
  installed?: InstalledSkill;
  missing: string[];
  reason: string;
  statusLabel: string;
}

/** True when search text or a filter other than All is active. */
export function skillFilterActive(query: string, filter: SkillFilter): boolean {
  return query.trim() !== '' || filter !== 'all';
}

/** A skill matches when every word typed is in its name, description or source pack title. */
export function matchesSkillQuery(skill: ParsedSkill, query: string, packTitle?: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = `${skill.name} ${skill.description ?? ''} ${packTitle ?? ''}`.toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

export function screenStateFor(entry: SkillScreenEntry, gate: SkillActivationCheck = skillActivationCheck(entry.skill)): SkillScreenState {
  const installed = !!entry.installed;
  const allowed = gate.allowed;
  const off = installed && !entry.installed!.enabled && allowed;
  return {
    installed,
    allowed,
    off,
    needsSetup: !allowed,
    ready: allowed && !off,
  };
}

export function matchesSkillFilter(entry: SkillScreenEntry, filter: SkillFilter, gate?: SkillActivationCheck): boolean {
  if (filter === 'all') return true;
  const state = screenStateFor(entry, gate);
  if (filter === 'installed') return state.installed;
  if (filter === 'ready') return state.ready;
  if (filter === 'needs-setup') return state.needsSetup;
  return state.off;
}

export function entryMatches(entry: SkillScreenEntry, query: string, filter: SkillFilter): boolean {
  if (!matchesSkillQuery(entry.skill, query, entry.packTitle)) return false;
  return matchesSkillFilter(entry, filter);
}

function setupNeededFor(skill: ParsedSkill, installed?: InstalledSkill): SetupNeededEntry | null {
  const gate = skillActivationCheck(skill);
  if (gate.allowed) return null;
  const health = evaluateSkillHealth(skill);
  const missing = gate.missing.length ? gate.missing : health.missing;
  return {
    skill,
    installed,
    missing,
    reason: gate.reason || health.summary,
    statusLabel: health.statusLabel,
  };
}

/** Installed skills and offered built-in library skills that cannot run until something is supplied. */
export function collectSetupNeeded(installed: InstalledSkill[], offered: ParsedSkill[]): SetupNeededEntry[] {
  const out: SetupNeededEntry[] = [];
  const seen = new Set<string>();
  for (const skill of installed) {
    if (seen.has(skill.name)) continue;
    seen.add(skill.name);
    const item = setupNeededFor(skill, skill);
    if (item) out.push(item);
  }
  for (const skill of offered) {
    if (seen.has(skill.name)) continue;
    seen.add(skill.name);
    const item = setupNeededFor(skill);
    if (item) out.push(item);
  }
  return out;
}

/** Filter a list of setup-needed entries with the shared search and filter rules. */
export function filterSetupNeeded(entries: SetupNeededEntry[], query: string, filter: SkillFilter): SetupNeededEntry[] {
  return entries.filter((entry) => entryMatches({ skill: entry.skill, installed: entry.installed }, query, filter));
}
