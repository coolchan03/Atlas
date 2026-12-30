/**
 * Item-by-item merge for the business records: practice clients, leads, outreach prospects, contacts and business profiles.
 * "The newest copy wins" for a whole store lost a client added on one device as soon as the other device changed anything.
 * Every item from either device is kept. For an item on both, the one edited last wins, and its deadlines and time are
 * merged one by one. A deletion is recorded in the data (`removed`), so it holds across any number of devices and files.
 */
import { parseRecord } from '../../utils/parseRecord';

type Obj = Record<string, any>;
const MAX_REMOVED = 5000;

const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x): x is Obj => !!x && typeof x === 'object') : []);
const removedOf = (a: Obj, b: Obj): string[] => [...new Set<string>([...(a.removed ?? []), ...(b.removed ?? [])])].slice(-MAX_REMOVED);

interface ItemRules { removed: Set<string>; join?: (winner: Obj, other: Obj) => Obj }

/** Both lists by id, without removed ids. `newer` breaks a tie where neither item says when it was edited. */
function mergeItems(newer: unknown, older: unknown, { removed, join }: ItemRules): Obj[] {
  const out = new Map<string, Obj>(list(newer).map((x) => [x.id, x]));
  for (const other of list(older)) {
    const mine = out.get(other.id);
    if (!mine) { out.set(other.id, other); continue; }
    const [winner, loser] = (other.updatedAt ?? 0) > (mine.updatedAt ?? 0) ? [other, mine] : [mine, other];
    out.set(other.id, join ? join(winner, loser) : winner);
  }
  return [...out.values()].filter((x) => !removed.has(x.id));
}

/** Objects field by field: the winner's value, or the other's where the winner's is empty. */
function fill(winner: Obj = {}, other: Obj = {}): Obj {
  const empty = (v: unknown) => v === undefined || v === '' || (Array.isArray(v) && !v.length);
  return Object.fromEntries([...new Set([...Object.keys(other), ...Object.keys(winner)])]
    .map((k) => [k, empty(winner[k]) ? other[k] ?? winner[k] : winner[k]]));
}

function joinClient(removed: Set<string>) {
  return (winner: Obj, other: Obj): Obj => {
    const received = new Map<string, Obj>([...list(other.intake), ...list(winner.intake)].map((d) => [d.name, d]));
    const invoices = mergeItems(winner.invoices, other.invoices, { removed }).sort((a, b) => b.day - a.day);
    // The later contact counts, whichever device noted it.
    const contacted = Math.max(winner.contactedAt ?? 0, other.contactedAt ?? 0);
    return {
      ...fill(winner, other),
      ...(contacted ? { contactedAt: contacted } : {}),
      deadlines: mergeItems(winner.deadlines, other.deadlines, { removed }).sort((a, b) => a.due - b.due),
      // Time billed on either device stays billed, so it is not invoiced twice (unless that invoice was removed).
      hours: mergeItems(winner.hours, other.hours, { removed, join: (w, o) => ({ ...w, billed: !!(w.billed || (o.billed && !removed.has(o.invoiceId))) }) }),
      // Absent stays absent, so merging the same file again changes nothing.
      ...(invoices.length ? { invoices } : {}),
      intake: [...received.values()],
    };
  };
}

export function mergePractice<T extends object>(newer: T, older: T): T {
  const a = newer as Obj;
  const b = older as Obj;
  const removed = removedOf(a, b);
  const gone = new Set(removed);
  return {
    ...fill(a, b),
    clients: mergeItems(a.clients, b.clients, { removed: gone, join: joinClient(gone) }).sort((x, y) => (y.createdAt ?? 0) - (x.createdAt ?? 0)),
    // Absent stays absent, so merging the same file again changes nothing.
    ...(a.records || b.records ? { records: mergeItems(a.records, b.records, { removed: gone }) } : {}),
    setupDone: [...new Set([...(a.setupDone ?? []), ...(b.setupDone ?? [])])],
    ...(removed.length ? { removed } : {}),
  } as T;
}

/** A store kept apart for each project: every project from either device, each project's list merged by id. */
function byProject(a: Obj, b: Obj, removed: Set<string>): Obj {
  const keys = new Set([...Object.keys(a.byProject ?? {}), ...Object.keys(b.byProject ?? {})]);
  return Object.fromEntries([...keys].map((k) => [k, mergeItems(a.byProject?.[k], b.byProject?.[k], { removed })]));
}

const latest = (a: Obj = {}, b: Obj = {}, when: (v: any) => number): Obj => {
  const out: Obj = { ...b };
  for (const [k, v] of Object.entries(a)) if (!(k in out) || when(v) >= when(out[k])) out[k] = v;
  return out;
};

const STATE_MERGES: Record<string, (newer: Obj, older: Obj) => Obj> = {
  'atlas-practice': (a, b) => mergePractice(a, b),
  'atlas-letters': (a, b) => ({ ...a, letters: mergeItems(a.letters, b.letters, { removed: new Set(removedOf(a, b)) }), removed: removedOf(a, b) }),
  'atlas-leads': (a, b) => ({
    ...a, byProject: byProject(a, b, new Set(removedOf(a, b))), removed: removedOf(a, b),
    lastCheckedAt: latest(a.lastCheckedAt, b.lastCheckedAt, Number),
    searchRuns: latest(a.searchRuns, b.searchRuns, (run) => run?.updatedAt ?? 0),
  }),
  'atlas-outreach': (a, b) => ({ ...a, byProject: byProject(a, b, new Set(removedOf(a, b))), removed: removedOf(a, b) }),
  'atlas-contacts': (a, b) => ({ ...a, contacts: mergeItems(a.contacts, b.contacts, { removed: new Set(removedOf(a, b)) }), removed: removedOf(a, b) }),
  'atlas-business-profiles': (a, b) => {
    const keys = new Set([...Object.keys(b.byProject ?? {}), ...Object.keys(a.byProject ?? {})]);
    return { ...a, byProject: Object.fromEntries([...keys].map((k) => [k, fill(a.byProject?.[k], b.byProject?.[k])])) };
  },
};

export const BUSINESS_STORES = new Set(Object.keys(STATE_MERGES));

export function mergeBusinessStore(key: string, o: { local: string; remote: string; remoteNewer: boolean }): string {
  const local = parseRecord(o.local, `Saved ${key}`);
  const remote = parseRecord(o.remote, `Shared ${key}`);
  const [newer, older] = o.remoteNewer ? [remote, local] : [local, remote];
  return JSON.stringify({ ...local, state: STATE_MERGES[key](newer.state ?? {}, older.state ?? {}), version: Math.max(local.version ?? 0, remote.version ?? 0) });
}
