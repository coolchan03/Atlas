/**
 * Held coding changes kept on the device, so a draft waiting for approval survives an app restart.
 * The gate (dependencyGate.ts) keeps them in memory; this module loads them once and writes the whole list after each change.
 * The list lives in the app's own storage, not in the user's workspace, so saving it does not ask the user to approve a write.
 */
import RNFS from 'react-native-fs';
import * as DT from '../atlasTools/deviceTools';
import { logIgnored } from '../utils/logIgnored';
import type { CodedFile } from './codingRole';
import { recordRejection } from './rejectionRuleStore';
import { inUndoRun } from '../services/undo/undoLog';
import { changesText } from './lineDiff';
import { approveHeldChange, holdChange, listHeldChanges, rejectHeldChange, restoreHeldChanges, type HeldChange } from './dependencyGate';

const DIR = () => `${RNFS.DocumentDirectoryPath}/atlas-coding`;
const FILE = () => `${DIR()}/held-changes.json`;

function isFile(v: any): v is CodedFile {
  return !!v && typeof v.path === 'string' && typeof v.content === 'string';
}

/** Reads a stored list. Anything that is not a valid list gives no changes, so a damaged file cannot block the app. */
export function parseHeldChanges(text: string): HeldChange[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c: any) => !!c && typeof c.id === 'string' && /^held-\d+$/.test(c.id) && Array.isArray(c.reasons) && Array.isArray(c.files))
    .filter((c: any) => c.reasons.every((r: unknown) => typeof r === 'string') && c.files.every(isFile))
    .map((c: any) => ({
      id: c.id,
      reasons: c.reasons,
      files: c.files.map((f: any) => ({ path: f.path, content: f.content, summary: typeof f.summary === 'string' ? f.summary : '' })),
    }));
}

let loaded: Promise<void> | null = null;

/** Loads the stored list once per app run, before the first read or change. */
function ready(): Promise<void> {
  loaded ??= RNFS.exists(FILE())
    .then(async (exists) => { if (exists) restoreHeldChanges(parseHeldChanges(await RNFS.readFile(FILE(), 'utf8'))); })
    .catch(logIgnored('loading held coding changes'));
  return loaded;
}

async function save(): Promise<void> {
  await RNFS.mkdir(DIR());
  await RNFS.writeFile(FILE(), JSON.stringify(listHeldChanges()), 'utf8');
}

/** Holds a draft until the user decides, and keeps it on the device. */
export async function holdChangeStored(files: CodedFile[], reasons: string[], repo?: string): Promise<HeldChange> {
  await ready();
  const change = holdChange(files, reasons, repo);
  await save();
  return change;
}

export async function listStoredHeldChanges(): Promise<HeldChange[]> {
  await ready();
  return listHeldChanges();
}

/**
 * Writes an approved draft into the workspace and drops it from the stored list. One press of Approve covers every file in the
 * change, so the files are written without a second question each; together they form one run in Agent activity, so the whole
 * change can be undone at once.
 */
export async function approveStoredChange(id: string): Promise<string[]> {
  await ready();
  try {
    return await inUndoRun(id, () => approveHeldChange(id, async (path, content) => { await DT.writeApprovedFile(path, content); }));
  } finally {
    await save();
  }
}

/** What a held change would do to each file, line by line, against what the files say now. */
export async function heldChangeDiff(change: HeldChange, maxLines = 60): Promise<string> {
  const changes = await Promise.all(change.files.map(async (f) => ({
    path: f.path,
    before: await DT.readWholeText(f.path).catch(() => null),
    after: f.content,
  })));
  return changesText(changes, maxLines) || 'These files would stay as they are.';
}

/** Drops a refused draft from the stored list. A reason given by the person is saved as a rule for the change's repo. */
export async function rejectStoredChange(id: string, reason = ''): Promise<boolean> {
  await ready();
  const change = listHeldChanges().find((c) => c.id === id);
  const dropped = rejectHeldChange(id);
  if (dropped && change?.repo && reason.trim()) recordRejection(change.repo, reason);
  await save();
  return dropped;
}
