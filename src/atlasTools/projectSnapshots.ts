/**
 * Named snapshots of a project's documents: save the project before a big change, roll back to it later. A snapshot
 * is one JSON file in the app's own documents folder, built from the same manifest the portable backup uses
 * (collectProjectFiles / restoreProjectFiles), so a rollback puts back the saved bytes and the searchable text.
 * Nothing leaves the phone.
 */
import RNFS from 'react-native-fs';
import { localUniqueId } from '../utils/uniqueId';
import { collectProjectFiles, restoreProjectFiles, validateProjectFiles, type ProjectBackupFile } from './projectBackupFiles';
import { parseRecord } from '../utils/parseRecord';

export interface ProjectSnapshotInfo { id: string; projectId: string; name: string; createdAt: string; documents: number }
interface ProjectSnapshot extends ProjectSnapshotInfo { files: ProjectBackupFile[] }

const DIR = () => `${RNFS.DocumentDirectoryPath}/atlas-project-snapshots`;
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const infoOf = ({ files: _files, ...info }: ProjectSnapshot): ProjectSnapshotInfo => info;

/** Saves the project's documents under a name. Returns the snapshot's details (not its contents). */
export async function takeProjectSnapshot(projectId: string, name: string): Promise<ProjectSnapshotInfo> {
  const files = await collectProjectFiles([projectId]);
  const snapshot: ProjectSnapshot = {
    id: localUniqueId('snap'),
    projectId,
    name: name.trim().slice(0, 80) || 'Snapshot',
    createdAt: new Date().toISOString(),
    documents: files.length,
    files,
  };
  await RNFS.mkdir(DIR());
  await RNFS.writeFile(`${DIR()}/${snapshot.id}.json`, JSON.stringify(snapshot), 'utf8');
  return infoOf(snapshot);
}

/** Reads one snapshot back and checks it before anything is used. */
async function loadSnapshot(snapshotId: string): Promise<ProjectSnapshot> {
  if (!SAFE_ID.test(snapshotId)) throw new Error('That snapshot does not exist.');
  const path = `${DIR()}/${snapshotId}.json`;
  if (!(await RNFS.exists(path))) throw new Error('That snapshot no longer exists.');
  const snapshot = parseRecord(await RNFS.readFile(path, 'utf8'), 'The project snapshot') as ProjectSnapshot;
  if (!snapshot || snapshot.id !== snapshotId || typeof snapshot.projectId !== 'string') throw new Error('This snapshot is damaged and cannot be used.');
  validateProjectFiles(snapshot.files, [snapshot.projectId]);
  return snapshot;
}

/** The snapshots of one project, newest first. */
export async function listProjectSnapshots(projectId: string): Promise<ProjectSnapshotInfo[]> {
  if (!(await RNFS.exists(DIR()))) return [];
  const entries = await RNFS.readDir(DIR());
  const infos: ProjectSnapshotInfo[] = [];
  for (const entry of entries) {
    if (!entry.name.endsWith('.json')) continue;
    const snapshot = parseRecord(await RNFS.readFile(entry.path, 'utf8'), 'A project snapshot') as ProjectSnapshot;
    if (snapshot.projectId === projectId) infos.push(infoOf(snapshot));
  }
  return infos.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Puts the project's documents back to what they were when the snapshot was taken. Documents added since are removed from the project. */
export async function rollbackProjectSnapshot(snapshotId: string): Promise<number> {
  const snapshot = await loadSnapshot(snapshotId);
  return restoreProjectFiles(snapshot.files, [snapshot.projectId], false);
}

export async function deleteProjectSnapshot(snapshotId: string): Promise<void> {
  if (!SAFE_ID.test(snapshotId)) return;
  await RNFS.unlink(`${DIR()}/${snapshotId}.json`).catch(() => undefined);
}
