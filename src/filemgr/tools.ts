/**
 * The AI's file manager tools, limited to the Atlas workspace folder: look at what is there, plan a tidy (by type or by month) and spot
 * likely copies without changing anything, apply the plan only after the person says yes, and undo it. Nothing is deleted or overwritten.
 */
import RNFS from 'react-native-fs';
import { useArtifacts, type Artifact } from '../artifacts/store';
import type { ToolSpec } from '../aitools/types';
import { workspaceDir } from '../atlasTools/deviceTools';
import { likelyCopies, planOrganize, undoMoves, type Entry, type Move, type Plan } from './plan';

interface Saved extends Plan { applied: Move[] | null }

/** A folder inside the workspace (never outside it). */
async function folderIn(sub: unknown): Promise<string> {
  const root = (await workspaceDir()).replace(/\/+$/, '');
  const parts = String(sub ?? '').split('/').map((p) => p.trim()).filter(Boolean);
  if (parts.some((p) => p === '..' || p === '.' || /[\\\u0000-\u001f%]/.test(p))) throw new Error('The folder must stay inside the Atlas workspace.');
  return [root, ...parts].join('/');
}

async function entriesOf(dir: string): Promise<Entry[]> {
  if (!(await RNFS.exists(dir))) throw new Error('That folder does not exist in the workspace.');
  return (await RNFS.readDir(dir)).map((f: any) => ({ name: f.name, size: Number(f.size) || 0, mtime: f.mtime ? new Date(f.mtime).getTime() : 0, isDirectory: f.isDirectory() }));
}

const find = (id: unknown): { art: Artifact; plan: Saved } => {
  const art = useArtifacts.getState().get(String(id ?? ''));
  if (!art || art.kind !== 'other' || !art.title.startsWith('File plan: ')) throw new Error(`There is no file plan with the id "${String(id)}".`);
  return { art, plan: JSON.parse(art.data) as Saved };
};

async function doMoves(dir: string, moves: Move[]): Promise<{ done: Move[]; failed: string[] }> {
  const done: Move[] = [];
  const failed: string[] = [];
  for (const m of moves) {
    const [from, to] = [`${dir}/${m.from}`, `${dir}/${m.to}`];
    try {
      if (!(await RNFS.exists(from))) { failed.push(`${m.from}: not found`); continue; }
      if (await RNFS.exists(to)) { failed.push(`${m.to}: already exists, left alone`); continue; }
      await RNFS.mkdir(to.slice(0, to.lastIndexOf('/')));
      await RNFS.moveFile(from, to);
      done.push(m);
    } catch (e) { failed.push(`${m.from}: ${(e as Error).message}`); }
  }
  return { done, failed };
}

export const FILE_TOOLS: ToolSpec[] = [
  { name: 'files_plan', description: 'Plan a tidy of a workspace folder WITHOUT changing anything: files grouped into folders by type (Documents, Images...) or by month, plus files that look like copies of each other. Returns a plan id to apply or discard.', tags: ['organize files', 'tidy', 'clean up folder', 'sort files', 'duplicates', 'file manager', 'downloads', 'rename', 'declutter'],
    input: { folder: { type: 'string', description: 'Folder inside the workspace (blank for the workspace itself)' }, mode: { type: 'string', description: 'type (default) or month', enum: ['type', 'month'] } },
    output: 'The plan id, the moves (first 40), likely copies and how many files are left alone.', permissions: ['files.read'], ownConfirm: true,
    run: async (a) => {
      const dir = await folderIn(a.folder);
      const entries = await entriesOf(dir);
      const plan = planOrganize(String(a.folder ?? ''), entries, a.mode ?? 'type');
      plan.duplicates = likelyCopies(entries);
      const art = useArtifacts.getState().create({ kind: 'other', title: `File plan: ${plan.folder || 'workspace'} (${plan.mode})`, data: JSON.stringify({ ...plan, applied: null }) });
      return { id: art.id, files: plan.moves.length, moves: plan.moves.slice(0, 40).map((m) => `${m.from} -> ${m.to}`), more: Math.max(0, plan.moves.length - 40), likelyCopies: plan.duplicates, leftAlone: plan.skipped.length, note: 'Nothing has moved. Use files_apply to carry it out (the person is asked first).' };
    } },
  { name: 'files_apply', description: 'Carry out a file plan: move the files. The person is asked first. Nothing is overwritten or deleted, and files_undo puts everything back.', tags: ['organize files', 'apply plan', 'move files', 'file manager'],
    input: { id: { type: 'string', description: 'The plan id', required: true } }, output: 'How many files moved and any that were left alone.', permissions: ['files.write'], confirm: true,
    run: async (a) => {
      const { art, plan } = find(a.id);
      if (plan.applied) throw new Error('This plan was already applied. Use files_undo to put the files back, or plan again.');
      const dir = await folderIn(plan.folder);
      const { done, failed } = await doMoves(dir, plan.moves);
      useArtifacts.getState().update(art.id, { data: JSON.stringify({ ...plan, applied: done }), note: 'applied' });
      return { moved: done.length, leftAlone: failed.slice(0, 20) };
    } },
  { name: 'files_undo', description: 'Put the files of an applied plan back where they were. The person is asked first.', tags: ['undo', 'file manager', 'restore files'],
    input: { id: { type: 'string', description: 'The plan id', required: true } }, output: 'How many files went back.', permissions: ['files.write'], confirm: true,
    run: async (a) => {
      const { art, plan } = find(a.id);
      if (!plan.applied) throw new Error('This plan has not been applied, so there is nothing to undo.');
      const { done, failed } = await doMoves(await folderIn(plan.folder), undoMoves(plan.applied));
      useArtifacts.getState().update(art.id, { data: JSON.stringify({ ...plan, applied: null }), note: 'undone' });
      return { restored: done.length, leftAlone: failed.slice(0, 20) };
    } },
];

