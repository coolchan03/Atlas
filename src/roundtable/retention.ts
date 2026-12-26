/**
 * Roundtable retention without silent loss. Active lists stay small for fast opening; when an active limit is reached,
 * older sessions move to the archive, where they stay until the person restores or permanently deletes them.
 */
import type { Session } from './engine';

export const ROUNDTABLE_ACTIVE_LIMIT = 40;
export const PROJECT_ROUNDTABLE_ACTIVE_LIMIT = 8;
export const ROUNDTABLE_RETENTION_POLICY =
  'Up to 40 active roundtables and up to 8 active project roundtables are kept ready to open. Older ones move to Archived and are never deleted automatically. Delete removes a roundtable permanently only after you confirm.';

export interface RoundtableLibrary {
  sessions: Session[];
  archived: Session[];
}

const uniqueById = (items: Session[]): Session[] => {
  const seen = new Set<string>();
  const out: Session[] = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
};

const archiveCopy = (session: Session, now: number): Session => ({ ...session, archivedAt: session.archivedAt ?? now });

const restoreCopy = (session: Session): Session => {
  const { archivedAt: _archivedAt, ...rest } = session;
  return rest;
};

function limitActive(active: Session[], archived: Session[], opts: { limit: number; now: number }): RoundtableLibrary {
  if (active.length <= opts.limit) return { sessions: active, archived };
  const keep = active.slice(0, opts.limit);
  const overflow = active.slice(opts.limit).map((session) => archiveCopy(session, opts.now));
  return { sessions: keep, archived: [...overflow, ...archived] };
}

/** Migrate a stored v1 list or an untrusted shape into an active and an archived list without dropping sessions. */
export function normalizeLibrary(raw: unknown, opts: { limit?: number; now?: number } = {}): RoundtableLibrary {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<RoundtableLibrary>;
  const limit = opts.limit ?? ROUNDTABLE_ACTIVE_LIMIT;
  const now = opts.now ?? Date.now();
  const active = uniqueById(Array.isArray(value.sessions) ? value.sessions : []);
  const activeIds = new Set(active.map((session) => session.id));
  const archived = uniqueById(Array.isArray(value.archived) ? value.archived : [])
    .filter((session) => !activeIds.has(session.id))
    .map((session) => archiveCopy(session, now));
  return limitActive(active, archived, { limit, now });
}

/** Saves a session as active (or updates its archived entry when it carries an archive timestamp). Never drops a session. */
export function saveSessionAt(library: RoundtableLibrary, session: Session, opts: { limit?: number; now?: number } = {}): RoundtableLibrary {
  const limit = opts.limit ?? ROUNDTABLE_ACTIVE_LIMIT;
  const now = opts.now ?? Date.now();
  const normalized = session.status === 'running' ? { ...session, status: 'stopped' as const } : session;
  const { sessions, archived } = normalizeLibrary(library, { limit, now });
  if (normalized.archivedAt) {
    const nextArchived = [normalized, ...archived.filter((item) => item.id !== normalized.id)];
    return { sessions: sessions.filter((item) => item.id !== normalized.id), archived: nextArchived };
  }
  const withoutOld = sessions.filter((item) => item.id !== normalized.id);
  const withoutArchived = archived.filter((item) => item.id !== normalized.id);
  return limitActive([normalized, ...withoutOld], withoutArchived, { limit, now });
}

export function archiveSessionAt(library: RoundtableLibrary, id: string, now = Date.now()): RoundtableLibrary {
  const { sessions, archived } = normalizeLibrary(library, { now });
  const found = sessions.find((item) => item.id === id);
  if (!found) return { sessions, archived };
  return { sessions: sessions.filter((item) => item.id !== id), archived: [archiveCopy(found, now), ...archived] };
}

export function restoreSessionAt(library: RoundtableLibrary, id: string, opts: { limit?: number; now?: number } = {}): RoundtableLibrary {
  const limit = opts.limit ?? ROUNDTABLE_ACTIVE_LIMIT;
  const now = opts.now ?? Date.now();
  const { sessions, archived } = normalizeLibrary(library, { limit, now });
  const found = archived.find((item) => item.id === id);
  if (!found) return { sessions, archived };
  const rest = archived.filter((item) => item.id !== id);
  return limitActive([restoreCopy(found), ...sessions.filter((item) => item.id !== id)], rest, { limit, now });
}

export function deleteSessionAt(library: RoundtableLibrary, id: string): RoundtableLibrary {
  return {
    sessions: library.sessions.filter((item) => item.id !== id),
    archived: library.archived.filter((item) => item.id !== id),
  };
}

/** Split the flat project list (which embeds archived entries by timestamp) into active and archived lists. */
export function splitProjectSessions(list: Session[] | undefined): RoundtableLibrary {
  const all = uniqueById(Array.isArray(list) ? list : []);
  return {
    sessions: all.filter((item) => !item.archivedAt),
    archived: all.filter((item) => !!item.archivedAt),
  };
}

export function combineProjectSessions(library: RoundtableLibrary): Session[] {
  return [...library.sessions, ...library.archived];
}

export function roundtableStorageNote(counts: { active: number; archived: number }): string | undefined {
  if (counts.archived > 0) {
    return `${counts.archived} archived roundtable${counts.archived === 1 ? '' : 's'} kept. Archived sessions still use storage; delete ones you no longer need.`;
  }
  if (counts.active + counts.archived >= 30) {
    return `${counts.active} active roundtables. The oldest active one moves to Archived when the limit is reached; nothing is deleted automatically.`;
  }
  return undefined;
}
