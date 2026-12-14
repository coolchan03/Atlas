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

/** Writes an approved draft into the workspace and drops it from the stored list. */
export async function approveStoredChange(id: string): Promise<string[]> {
  await ready();
  try {
    return await approveHeldChange(id, async (path, content) => {
      const reply = await DT.writeFile(path, content, false);
      if (/^The user declined/.test(String(reply))) throw new Error('the save was declined or not answered in time.');
    });
  } finally {
    await save();
  }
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
