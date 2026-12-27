/**
 * Durable artifact files for Teams (audit N05). Team artifacts used to live only as text in the Team store. This module
 * writes them atomically to a scoped workspace folder, returns file handles that can be opened and diffed on disk, and
 * keeps a backup of every replaced file so an export can be rolled back.
 *
 * The file system is injected so every path, backup and rollback rule is testable without a device.
 */
import type { TeamArtifact, TeamArtifactExport, TeamArtifactFileHandle } from './types';

export interface ArtifactWorkspaceFs {
  DocumentDirectoryPath?: string;
  mkdir(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  readFile(path: string, encoding: string): Promise<string>;
  writeFile(path: string, contents: string, encoding: string): Promise<void>;
  moveFile?(from: string, to: string): Promise<void>;
  unlink(path: string): Promise<void>;
}

/** Plain non-cryptographic content id for file handles, stable across runs. */
export function artifactChecksum(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}-${text.length.toString(16)}`;
}

/** Makes a relative path safe for a scoped workspace. Rejects absolute paths, drive letters and parent steps. */
export function safeArtifactPath(raw: string): string {
  const clean = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!clean || clean.startsWith('/') || /^[a-zA-Z]:/.test(clean)) throw new Error(`Artifact path "${raw}" must stay inside the team workspace.`);
  const parts = clean.split('/').filter((p) => p && p !== '.');
  if (parts.length === 0 || parts.some((p) => p === '..')) throw new Error(`Artifact path "${raw}" must stay inside the team workspace.`);
  return parts.join('/');
}

const safeSegment = (raw: string): string => raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'team';

/** One simple line diff count for the on-disk preview. */
export function diffSummary(before: string | null, after: string): { status: 'added' | 'changed' | 'unchanged'; linesAdded: number; linesRemoved: number; before: string | null; after: string } {
  if (before === after) return { status: 'unchanged', linesAdded: 0, linesRemoved: 0, before, after };
  if (before === null) {
    const lines = after.split('\n');
    return { status: 'added', linesAdded: lines.length, linesRemoved: 0, before: null, after };
  }
  const oldLines = before.split('\n');
  const newLines = after.split('\n');
  const counts = new Map<string, number>();
  for (const line of oldLines) counts.set(line, (counts.get(line) ?? 0) + 1);
  let kept = 0;
  for (const line of newLines) {
    const n = counts.get(line) ?? 0;
    if (n > 0) { counts.set(line, n - 1); kept += 1; }
  }
  return {
    status: 'changed',
    linesAdded: Math.max(0, newLines.length - kept),
    linesRemoved: Math.max(0, oldLines.length - kept),
    before, after,
  };
}

function liveFs(): ArtifactWorkspaceFs {
  const mod = require('react-native-fs') as { default?: ArtifactWorkspaceFs } & ArtifactWorkspaceFs;
  const fs = mod.default ?? mod;
  if (!fs?.DocumentDirectoryPath || typeof fs.writeFile !== 'function') throw new Error('Team artifact files need a document folder on this device.');
  return fs;
}

async function ensureDir(fs: ArtifactWorkspaceFs, dir: string): Promise<void> {
  const parts = dir.split('/');
  let path = parts[0] === '' ? '' : parts[0];
  for (let i = parts[0] === '' ? 1 : 0; i < parts.length; i++) {
    path = path ? `${path}/${parts[i]}` : parts[i];
    if (!path) continue;
    await fs.mkdir(path).catch(() => undefined);
  }
}

async function writeAtomic(input: { fs: ArtifactWorkspaceFs; target: string; text: string; stamp: string }): Promise<void> {
  const { fs, target, text, stamp } = input;
  const tmp = `${target}.tmp-${stamp}`;
  await fs.writeFile(tmp, text, 'utf8');
  const check = await fs.readFile(tmp, 'utf8');
  if (check !== text) throw new Error('The artifact file could not be verified after writing.');
  if (await fs.exists(target)) await fs.unlink(target).catch(() => undefined);
  if (fs.moveFile) await fs.moveFile(tmp, target);
  else {
    await fs.writeFile(target, check, 'utf8');
    await fs.unlink(tmp).catch(() => undefined);
  }
}

export interface ExportArtifactsInput {
  teamId: string;
  revision: number;
  artifacts: TeamArtifact[];
  fs?: ArtifactWorkspaceFs;
  /** Optional root override (default: DocumentDirectoryPath/team-workspaces/<teamId>). */
  workspaceRoot?: string;
}

/**
 * Writes every artifact atomically into a scoped workspace. Existing files are backed up first. A failure while
 * staging restores the workspace and returns no half-written export.
 */
export async function exportTeamArtifacts(input: ExportArtifactsInput): Promise<TeamArtifactExport> {
  const { teamId, revision, artifacts } = input;
  const fs = input.fs ?? liveFs();
  const root = (input.workspaceRoot ?? `${fs.DocumentDirectoryPath ?? ''}/team-workspaces/${safeSegment(teamId)}`).replace(/\/+$/, '');
  if (!root) throw new Error('Team artifact export needs a workspace folder.');
  const stamp = `${Date.now()}`;
  const exportRoot = `${root}/.atlasexports/${safeSegment(teamId)}-r${Math.max(1, revision)}-${stamp}`;
  const handles: TeamArtifactFileHandle[] = [];
  const staged: Array<{ handle: TeamArtifactFileHandle; text: string; target: string; backup?: string }> = [];
  try {
    await ensureDir(fs, root);
    await ensureDir(fs, `${exportRoot}/backups`);
    for (const artifact of artifacts) {
      const relativePath = safeArtifactPath(artifact.path);
      const target = `${root}/${relativePath}`;
      const parent = target.slice(0, target.lastIndexOf('/'));
      await ensureDir(fs, parent);
      const existed = await fs.exists(target);
      const before = existed ? await fs.readFile(target, 'utf8') : null;
      let backupPath: string | undefined;
      if (existed) {
        backupPath = `${exportRoot}/backups/${relativePath}`;
        await ensureDir(fs, backupPath.slice(0, backupPath.lastIndexOf('/')));
        await fs.writeFile(backupPath, before ?? '', 'utf8');
      }
      const handle: TeamArtifactFileHandle = {
        workspaceRoot: root, relativePath, absolutePath: target, checksum: artifactChecksum(artifact.content),
        bytes: artifact.content.length, exportedAt: new Date().toISOString(), replaced: existed,
        ...(backupPath ? { backupPath } : {}),
      };
      staged.push({ handle, text: artifact.content, target, backup: backupPath });
    }
    for (const item of staged) {
      await writeAtomic({ fs, target: item.target, text: item.text, stamp });
      handles.push(item.handle);
    }
    return {
      id: `artifact-export-${safeSegment(teamId)}-r${Math.max(1, revision)}-${stamp}`,
      workspaceRoot: root, exportRoot, exportedAt: new Date().toISOString(), handles,
    };
  } catch (error) {
    // Undo anything already committed so a failed export cannot leave a mix of old and new files.
    const partial: TeamArtifactExport = { id: 'partial', workspaceRoot: root, exportRoot, exportedAt: new Date().toISOString(), handles };
    await rollbackTeamArtifacts(partial, fs).catch(() => undefined);
    throw error;
  }
}

/** Reads one exported artifact back from disk, so the UI opens the real file, not the store copy. */
export async function readTeamArtifact(handle: TeamArtifactFileHandle, fs: ArtifactWorkspaceFs = liveFs()): Promise<string> {
  return fs.readFile(handle.absolutePath, 'utf8');
}

/** Compares the exported file on disk with the artifact text and returns a line diff preview for each path. */
export async function previewTeamArtifactDiff(
  artifacts: TeamArtifact[],
  record: TeamArtifactExport,
  fs: ArtifactWorkspaceFs = liveFs(),
): Promise<Array<ReturnType<typeof diffSummary> & { path: string; absolutePath: string }>> {
  const out: Array<ReturnType<typeof diffSummary> & { path: string; absolutePath: string }> = [];
  for (const handle of record.handles) {
    const artifact = artifacts.find((a) => safeArtifactPath(a.path) === handle.relativePath);
    const disk = (await fs.exists(handle.absolutePath)) ? await fs.readFile(handle.absolutePath, 'utf8') : null;
    const want = artifact?.content ?? '';
    out.push({ path: handle.relativePath, absolutePath: handle.absolutePath, ...diffSummary(disk, want) });
  }
  return out;
}

/** Reverses an export: replaces files from their backup and removes files the export created. */
export async function rollbackTeamArtifacts(record: TeamArtifactExport, fs: ArtifactWorkspaceFs = liveFs()): Promise<{ restored: number; removed: number }> {
  let restored = 0;
  let removed = 0;
  for (const handle of [...record.handles].reverse()) {
    if (handle.replaced && handle.backupPath && await fs.exists(handle.backupPath)) {
      const old = await fs.readFile(handle.backupPath, 'utf8');
      await writeAtomic({ fs, target: handle.absolutePath, text: old, stamp: `rollback-${Date.now()}` });
      restored += 1;
    } else if (!handle.replaced && await fs.exists(handle.absolutePath)) {
      await fs.unlink(handle.absolutePath);
      removed += 1;
    }
  }
  record.rolledBackAt = new Date().toISOString();
  return { restored, removed };
}

/** Exports artifacts and returns copies carrying their durable file handles. */
export async function exportArtifactsWithHandles(input: ExportArtifactsInput): Promise<{ artifacts: TeamArtifact[]; exportRecord: TeamArtifactExport }> {
  const exportRecord = await exportTeamArtifacts(input);
  const byPath = new Map(exportRecord.handles.map((h) => [h.relativePath, h]));
  const artifacts = input.artifacts.map((artifact) => {
    const handle = byPath.get(safeArtifactPath(artifact.path));
    return handle ? { ...artifact, fileHandle: handle } : artifact;
  });
  return { artifacts, exportRecord };
}
