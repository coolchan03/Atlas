/**
 * Skill retention helpers (audit A13). Exceeding the active limit archives the oldest skills instead of deleting
 * them. Export and import keep both active and archived skills in one versioned JSON document.
 */
import type { ParsedSkill } from './parseSkill';

/** The stored shape of one active skill; skillsStore exports this as Skill. */
export type SkillRecord = ParsedSkill & { enabled: boolean; addedAt: number };
export interface ArchivedSkill extends SkillRecord { archivedAt: number; archiveReason: 'retention' | 'manual' }
export interface SkillRetention { maxActive: number; autoArchive: boolean }
export interface SkillArchiveNotice { at: number; moved: string[] }

export const DEFAULT_SKILL_RETENTION: SkillRetention = { maxActive: 600, autoArchive: true };
export const SKILL_RETENTION_LIMITS = { min: 1, max: 5000 } as const;

export function normalizeRetention(value: unknown): SkillRetention {
  const input = (value && typeof value === 'object' ? value : {}) as Partial<SkillRetention>;
  const raw = Number(input.maxActive);
  const maxActive = Number.isFinite(raw)
    ? Math.min(SKILL_RETENTION_LIMITS.max, Math.max(SKILL_RETENTION_LIMITS.min, Math.floor(raw)))
    : DEFAULT_SKILL_RETENTION.maxActive;
  return { maxActive, autoArchive: input.autoArchive !== false };
}

export interface RetentionEnvelope {
  active: SkillRecord[];
  archived: ArchivedSkill[];
  moved: string[];
}

/** Moves the oldest overflow skills into the archive. Never drops a skill. */
export function enforceSkillRetention(input: { skills: SkillRecord[]; archived: ArchivedSkill[]; retention: SkillRetention; now?: number }): RetentionEnvelope {
  const { skills, archived, retention } = input;
  const now = input.now ?? Date.now();
  const limit = normalizeRetention(retention).maxActive;
  if (skills.length <= limit) return { active: skills, archived, moved: [] };
  const split = skills.length - limit;
  const overflow = skills.slice(0, split);
  const active = skills.slice(split);
  const merged = new Map(archived.map((item) => [item.name, item] as const));
  for (const skill of overflow) merged.set(skill.name, { ...skill, enabled: false, archivedAt: now, archiveReason: 'retention' });
  return { active, archived: [...merged.values()], moved: overflow.map((skill) => skill.name) };
}

export interface SkillsExport {
  schema: 'atlas-skills-export';
  version: 1;
  exportedAt: string;
  retention: SkillRetention;
  skills: SkillRecord[];
  archived: ArchivedSkill[];
}

export function serializeSkillsExport(input: { skills: SkillRecord[]; archived: ArchivedSkill[]; retention: SkillRetention }): string {
  const payload: SkillsExport = {
    schema: 'atlas-skills-export', version: 1, exportedAt: new Date().toISOString(),
    retention: normalizeRetention(input.retention), skills: input.skills, archived: input.archived,
  };
  return JSON.stringify(payload, null, 2);
}

const validSkill = (value: unknown): value is ParsedSkill & { enabled?: boolean } => {
  const record = value as Record<string, unknown> | null;
  return !!record && typeof record.name === 'string' && record.name.trim().length > 0
    && typeof record.description === 'string' && typeof record.body === 'string';
};

export interface SkillsImportResult { skills: SkillRecord[]; archived: ArchivedSkill[]; retention: SkillRetention; imported: number; skipped: number }

/** Reads an export made by serializeSkillsExport. Invalid input throws a plain error; bad entries are skipped. */
export function parseSkillsExport(raw: string, existing: { skills: SkillRecord[]; archived: ArchivedSkill[]; retention: SkillRetention }): SkillsImportResult {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('That file is not a JSON skill export.'); }
  const doc = parsed as Partial<SkillsExport> | null;
  if (!doc || doc.schema !== 'atlas-skills-export' || doc.version !== 1) throw new Error('That file is not an Atlantis skills export.');
  const activeByName = new Map(existing.skills.map((item) => [item.name, item] as const));
  const archivedByName = new Map(existing.archived.map((item) => [item.name, item] as const));
  let imported = 0;
  let skipped = 0;
  const now = Date.now();
  for (const item of Array.isArray(doc.skills) ? doc.skills : []) {
    if (!validSkill(item)) { skipped += 1; continue; }
    const old = activeByName.get(item.name);
    activeByName.set(item.name, {
      ...(item as ParsedSkill), enabled: item.enabled !== false && (old?.enabled ?? true), addedAt: Number(item.addedAt) || old?.addedAt || now,
    });
    imported += 1;
  }
  for (const item of Array.isArray(doc.archived) ? doc.archived : []) {
    if (!validSkill(item)) { skipped += 1; continue; }
    if (activeByName.has(item.name)) { skipped += 1; continue; }
    const archivedAt = Number(item.archivedAt) || now;
    archivedByName.set(item.name, {
      ...(item as ArchivedSkill), enabled: false, archivedAt,
      archiveReason: item.archiveReason === 'manual' ? 'manual' : 'retention',
    });
    imported += 1;
  }
  const retention = normalizeRetention(doc.retention ?? existing.retention);
  const enforced = enforceSkillRetention({ skills: [...activeByName.values()], archived: [...archivedByName.values()], retention, now });
  return { skills: enforced.active, archived: enforced.archived, retention, imported, skipped };
}

/** Restores one archived skill into the active list. Refuses with a plain reason when it cannot. */
export function restoreArchivedSkill(input: { skills: SkillRecord[]; archived: ArchivedSkill[]; retention: SkillRetention; name: string; now?: number }): RetentionEnvelope & { restored: boolean; reason?: string } {
  const { skills, archived, retention, name } = input;
  const target = archived.find((item) => item.name === name);
  if (!target) return { active: skills, archived, moved: [], restored: false, reason: 'That skill is not in the archive.' };
  if (skills.some((item) => item.name === name)) {
    return { active: skills, archived, moved: [], restored: false, reason: 'A skill with that name is already installed. Rename or remove it first.' };
  }
  const limit = normalizeRetention(retention).maxActive;
  if (skills.length >= limit) {
    return { active: skills, archived, moved: [], restored: false, reason: `The active list is full (${limit}). Raise the limit or archive another skill first.` };
  }
  const { archivedAt: _at, archiveReason: _reason, ...base } = target;
  return { active: [...skills, { ...base, enabled: false }], archived: archived.filter((item) => item.name !== name), moved: [], restored: true };
}
