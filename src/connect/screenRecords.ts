/**
 * The records each screen holds, and what can be done with them from that screen: save them to a file, load such a file back,
 * and put them in front of a model. A loaded file is merged by the same code as sync, so nothing on the device is dropped.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { liveStoreState, rehydrateStores } from '../atlasTools/storeRegistry';
import { livePinScope, publicPinStorage, recoveryScopeAllowed } from '../pins/privacy';
import { BUSINESS_STORES, mergePractice } from '../services/nearbySync/businessMerge';
import { LIST_STORES } from '../services/nearbySync/listMerge';
import { keepConflictCopy } from '../services/nearbySync/conflictCopies';
import { combine, shareable } from '../services/nearbySync/stores';
import { useProjectStore } from '../stores/projectStore';
import { provideRecords } from './appTools';

/** Screens, then the saved stores whose records they show. */
const RECORDS: Array<[routes: string, keys: string]> = [
  ['MyPractice', 'atlas-practice atlas-business-profiles atlas-letters atlas-leads'],
  ['Outreach', 'atlas-outreach'],
  ['People', 'atlas-contacts'],
  ['Jobs', 'atlas-jobs atlas-job-preferences'],
  ['Journal', 'atlas-journal'],
  ['Planner', 'atlas-study-plan'],
  ['Study', 'atlas-study atlas-study-progress'],
  ['Practice', 'atlas-exercises'],
  ['CpaPrep CpaExam', 'atlas-cpa-prep atlas-exercises'],
  ['ExamMaterials', 'atlas-exam-materials-saved-v1'],
  ['Topics TopicBoard TopicSquare', 'atlas-topics'],
  ['Learning TeachList TeachBack LearningPath', 'atlas-learning'],
  ['Language Lesson Listening WordBook Crossword WordSearch Phrases', 'atlas-language'],
  ['LessonCards', 'atlas-review-cards'],
  ['VacationBasics', 'atlas-language-trips'],
  ['VacationGame', 'atlas-vacation'],
  ['LiteratureReview', 'atlas-literature-reviews'],
  ['VisualNovel', 'atlas-visual-novel-v1'],
  ['Statistics HypothesisLab', 'atlas-hypothesis-lab-v1'],
  ['Teams TeamDetail', 'atlas-teams-storage'],
  ['Roundtable', 'atlas-roundtable'],
  ['Skills', 'atlas-skills'],
  ['Workflows', 'atlas-custom-helpers'],
  ['Watchers Schedule TaskCenter', 'atlas-schedule'],
  ['Maps Compass', 'atlas-maps'],
  ['Trip', 'atlas-trips'],
  ['Trail', 'atlas-trails'],
  ['TimeCapsule', 'atlas-capsules'],
  ['SurvivalManual', 'atlas-survival-manual'],
  ['Pins', 'atlas-pins'],
  ['GameSheets', 'atlas-game-sheets'],
  ['Ontology', 'atlas-ontology'],
  ['CanvasWidget WidgetStudio WidgetDesigner', 'atlas-canvas-widget atlas-canvas-library atlas-custom-widget'],
  ['AboutYou MemoryProvider', 'atlas-about-me'],
  ['Translator', 'atlas-translator'],
  ['Emergency', 'atlas-checklists'],
  ['Approvals', 'atlas-approvals'],
];

export const recordKeys = (route: string | undefined): string[] =>
  RECORDS.find(([routes]) => !!route && routes.split(' ').includes(route))?.[1].split(' ') ?? [];

/** Stores that know how to join two copies item by item. */
const hasOwnMerge = (key: string): boolean => LIST_STORES.has(key) || BUSINESS_STORES.has(key) || ['atlas-language', 'atlas-exercises', 'atlas-about-me'].includes(key);

const FORMAT = 'atlas-records';
const VERSION = 1;
/** Kept beside the stores for a project's own business desk, whose records live on the project. */
const PROJECT_DESK = 'project-practice';

export interface RecordsFile { format: typeof FORMAT; version: number; screen: string; projectId?: string; createdAt: string; stores: Record<string, string> }

type Obj = Record<string, any>;

const openProject = (id: unknown): boolean => typeof id !== 'string' || id === 'device' || recoveryScopeAllowed({ kind: 'course', projectId: id }, livePinScope());

const isObject = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** Drops, at any depth, what belongs to a locked project: records naming it and entries filed under it. */
function unlocked(value: unknown, locked: Set<string>): unknown {
  const shown = (v: unknown) => !isObject(v) || openProject(v.projectId);
  if (Array.isArray(value)) return value.filter(shown).map((item) => unlocked(item, locked));
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([key, v]) => !locked.has(key) && shown(v)).map(([key, v]) => [key, unlocked(v, locked)]));
}

/** Only what this screen shows: the named project's slice on a project screen, and nothing from a locked project. */
function onlyShown(raw: string, projectId: string | undefined): string {
  const root = JSON.parse(raw) as { state?: Obj };
  const locked = new Set(useProjectStore.getState().projects.filter((p) => !openProject(p.id)).map((p) => p.id));
  const state = unlocked(root.state ?? {}, locked) as Obj;
  if (isObject(state.byProject)) {
    const mine = projectId ?? 'device';
    state.byProject = Object.fromEntries(Object.entries(state.byProject).filter(([id]) => id === mine));
  }
  return JSON.stringify({ ...root, state });
}

async function readStore(key: string, projectId: string | undefined): Promise<string | null> {
  // A project's business desk keeps its clients on the project, not in the device-wide store.
  if (key === 'atlas-practice' && projectId) return null;
  const raw = await AsyncStorage.getItem(key);
  if (raw == null) return null;
  const open = key === 'atlas-pins' ? publicPinStorage(raw, livePinScope()) : raw;
  const clean = open === null ? null : shareable(key, open);
  return clean === null ? null : onlyShown(clean, projectId);
}

export async function readRecords(route: string, projectId?: string): Promise<RecordsFile> {
  const stores: Record<string, string> = {};
  for (const key of recordKeys(route)) {
    const value = await readStore(key, projectId);
    if (value !== null) stores[key] = value;
  }
  if (projectId && openProject(projectId) && recordKeys(route).includes('atlas-practice')) {
    const desk = useProjectStore.getState().getProject(projectId)?.practiceWorkspace;
    if (desk) stores[PROJECT_DESK] = JSON.stringify(desk);
  }
  return { format: FORMAT, version: VERSION, screen: route, ...(projectId ? { projectId } : {}), createdAt: new Date().toISOString(), stores };
}

export function parseRecordsFile(text: string): RecordsFile {
  let data: Partial<RecordsFile> | null = null;
  try { data = JSON.parse(text); } catch { /* reported below */ }
  if (data?.format !== FORMAT || !data.stores || typeof data.stores !== 'object') throw new Error('This is not a file saved from an Atlantis screen.');
  if (data.version !== VERSION) throw new Error('This file was saved by a different version of Atlantis. Update the app and try again.');
  return data as RecordsFile;
}

const hasId = (v: unknown): boolean => isObject(v) && (typeof v.id === 'string' || typeof v.name === 'string');
const isEmpty = (v: unknown): boolean => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (isObject(v) && !Object.keys(v).length);

const kind = (v: unknown): string => (Array.isArray(v) ? 'array' : typeof v);

/** A damaged or hand-edited file must not put the wrong shape into a saved store, where it would break the screen for good. */
function fits(live: Obj | null, incoming: unknown): boolean {
  return isObject(incoming) && Object.entries(incoming).every(([field, value]) => {
    if (Array.isArray(value) && value.some((item) => item === null)) return false;
    const now = live?.[field];
    if (now === undefined || now === null) return true;
    if (value === null) return typeof now !== 'object';
    return kind(now) === kind(value);
  });
}

const parsed = (text: string): Obj | null => { try { return JSON.parse(text) as Obj; } catch { return null; } };

/** Checked for every store before any is written, so a bad file changes nothing. */
function checkShapes(entries: Array<[string, string]>, projectId: string | undefined): void {
  const sound = entries.every(([key, value]) => (key === PROJECT_DESK
    ? fits((projectId ? useProjectStore.getState().getProject(projectId)?.practiceWorkspace : null) as Obj | null ?? null, parsed(value))
    : fits(liveStoreState(key), parsed(value)?.state)));
  if (!sound) throw new Error('That file is damaged, so nothing was changed. Save it again from the screen it came from.');
}

/**
 * Adds what only the file has, for stores with no merge of their own: missing records in a list, missing entries in a map.
 * A single record (a draft, a data set) is never mixed field by field with the file's one.
 */
function addMissing(mine: unknown, theirs: unknown): unknown {
  if (isEmpty(mine)) return theirs ?? mine;
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    if (![...mine, ...theirs].every(hasId)) return mine;
    const id = (x: unknown) => String((x as Obj).id ?? (x as Obj).name);
    const have = new Set(mine.map(id));
    return [...mine, ...theirs.filter((x) => !have.has(id(x)))];
  }
  const isMap = (v: unknown): v is Obj => isObject(v) && Object.values(v).every((x) => !!x && typeof x === 'object');
  if (!isMap(mine) || !isMap(theirs)) return mine;
  return Object.fromEntries([...new Set([...Object.keys(mine), ...Object.keys(theirs)])].map((k) => [k, addMissing(mine[k], theirs[k])]));
}

function idsIn(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => idsIn(item, into));
  else if (isObject(value)) {
    if (typeof value.id === 'string') into.add(value.id);
    Object.values(value).forEach((item) => idsIn(item, into));
  }
  return into;
}

/** Loading a file brings its records back and never deletes: a record the file holds is no longer marked as removed here. */
function forLoading(mine: Obj, theirs: Obj): [mine: Obj, theirs: Obj] {
  const { removed: _theirDeletions, ...incoming } = theirs;
  if (!Array.isArray(mine.removed)) return [mine, incoming];
  const returning = idsIn(incoming);
  return [{ ...mine, removed: mine.removed.filter((id: string) => !returning.has(id)) }, incoming];
}

function loadProjectDesk(value: string, projectId: string): boolean {
  const project = useProjectStore.getState().getProject(projectId);
  if (!project || !openProject(projectId)) throw new Error('Those records belong to a project that is not on this device, or is locked.');
  const incoming = JSON.parse(value) as Obj;
  const before = project.practiceWorkspace;
  const next = before ? mergePractice(...forLoading(before as Obj, incoming)) : incoming;
  if (JSON.stringify(next) === JSON.stringify(before)) return false;
  useProjectStore.getState().updateProject(projectId, { practiceWorkspace: next as typeof before });
  return true;
}

type Item = { id: string; done?: boolean; expires?: string };
type Listed = { id: string; items: Item[] };

/** Every phone starts with the same checklists, so it is their items that are brought back: a tick on either side stays. */
function mergeChecklists(mine: Listed[], theirs: Listed[]): Listed[] {
  const combined = (a: Item[], b: Item[]): Item[] => [
    ...a.map((x) => { const y = b.find((i) => i.id === x.id); return y ? { ...x, done: !!(x.done || y.done), expires: x.expires ?? y.expires } : x; }),
    ...b.filter((y) => !a.some((x) => x.id === y.id)),
  ];
  return [
    ...mine.map((list) => { const other = theirs.find((l) => l.id === list.id); return other ? { ...list, items: combined(list.items, other.items) } : list; }),
    ...theirs.filter((l) => !mine.some((m) => m.id === l.id)),
  ];
}

/** The store's own merge where it has one, with this device winning; otherwise only what is missing is added. */
function merged(key: string, localRaw: string, incomingRaw: string): string {
  const local = JSON.parse(localRaw) as { state?: Obj; version?: number };
  const incoming = JSON.parse(incomingRaw) as { state?: Obj };
  const [mine, theirs] = forLoading(local.state ?? {}, incoming.state ?? {});
  // Sync's rule for checklists keeps this device's ticks; a file is for bringing ticks back.
  if (key === 'atlas-checklists') {
    return JSON.stringify({ ...local, state: { ...mine, lists: mergeChecklists((mine.lists ?? []) as Listed[], (theirs.lists ?? []) as Listed[]) } });
  }
  if (!hasOwnMerge(key)) {
    const state = Object.fromEntries([...new Set([...Object.keys(mine), ...Object.keys(theirs)])].map((k) => [k, addMissing(mine[k], theirs[k])]));
    return JSON.stringify({ ...local, state });
  }
  return combine(key, { local: JSON.stringify({ ...local, state: mine }), remote: JSON.stringify({ ...incoming, state: theirs }), remoteNewer: false }) ?? localRaw;
}

async function loadStore(key: string, value: string): Promise<boolean> {
  const incoming = shareable(key, value);
  if (incoming === null) return false;
  const local = await AsyncStorage.getItem(key);
  const next = local === null ? incoming : merged(key, local, incoming);
  if (next === local) return false;
  if (local !== null) await keepConflictCopy(key, local);
  await AsyncStorage.setItem(key, next);
  await rehydrateStores([key]);
  return true;
}

/** Merges a saved file into this device. Only the stores of the screen it is loaded from are touched. */
export async function loadRecords(route: string, file: RecordsFile): Promise<number> {
  const allowed = new Set(recordKeys(route));
  const entries = Object.entries(file.stores).filter((e): e is [string, string] => typeof e[1] === 'string' && (allowed.has(e[0]) || (e[0] === PROJECT_DESK && allowed.has('atlas-practice'))));
  if (!entries.length) throw new Error(`This file holds records from another screen (${file.screen}). Open that screen and load it there.`);
  checkShapes(entries, file.projectId);
  let changed = 0;
  for (const [key, value] of entries) {
    if (key === PROJECT_DESK) changed += file.projectId && loadProjectDesk(value, file.projectId) ? 1 : 0;
    else changed += (await loadStore(key, value)) ? 1 : 0;
  }
  return changed;
}

const SKIP_FIELDS = /^(id|.*Id|.*At|createdAt|updatedAt|removed|hash|version|path|.*Path|uri|.*Uri|color|icon)$/;
const short = (v: unknown): string => String(v).replace(/\s+/g, ' ').slice(0, 200);

function lines(value: unknown, at: { label: string; depth: number }, out: string[]): void {
  const { label, depth } = at;
  if (out.length > 200 || depth > 4 || isEmpty(value)) return;
  const pad = '  '.repeat(Math.max(0, depth - 1));
  if (Array.isArray(value)) {
    out.push(`${pad}${label} (${value.length}):`);
    value.slice(0, 40).forEach((item) => lines(item, { label: '-', depth: depth + 1 }, out));
  } else if (isObject(value)) {
    const plain = Object.entries(value).filter(([k, v]) => !SKIP_FIELDS.test(k) && !isEmpty(v) && typeof v !== 'object' && typeof v !== 'boolean');
    const facts = plain.map(([k, v]) => [k, short(v)].join(': ')).join('; ');
    if (plain.length) out.push(`${pad}${label} ${facts}`);
    Object.entries(value).filter(([k, v]) => !SKIP_FIELDS.test(k) && typeof v === 'object').forEach(([k, v]) => lines(v, { label: k, depth: depth + 1 }, out));
  } else out.push(`${pad}${label} ${short(value)}`);
}

/** The records as short plain text a model can read, cut to fit a small model's context. */
export function describeRecords(file: RecordsFile, limit = 3000): string {
  const out: string[] = [];
  for (const raw of Object.values(file.stores)) {
    const data = JSON.parse(raw) as Obj;
    for (const [field, value] of Object.entries(isObject(data.state) ? data.state : data)) {
      if (!SKIP_FIELDS.test(field)) lines(value, { label: field === 'byProject' ? 'records' : field, depth: 1 }, out);
    }
  }
  const text = out.join('\n');
  return text.length > limit ? `${text.slice(0, limit).trimEnd()}\n[Shortened.]` : text;
}

// The model reads records through this (the read_screen_records tool). Cut to fit a small model's context.
provideRecords({
  routes: () => RECORDS.map(([routes]) => routes.split(' ')[0]),
  keeps: (route) => recordKeys(route).length > 0,
  read: async (route, projectId) => describeRecords(await readRecords(route, projectId), 3500),
});
