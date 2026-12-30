/** Picks files or a zipped settings folder from another AI tool, and adds the parts the person chose. */
import RNFS from 'react-native-fs';
import { pick, types } from '@react-native-documents/picker';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { safeUnzip } from '../utils/safeExtract';
import { logIgnored } from '../utils/logIgnored';
import { useSkills } from '../skills/skillsStore';
import { usePromptLibrary } from '../prompts/store';
import { useAgentStore } from '../stores/agentStore';
import { useMcpStore } from '../stores/mcpStore';
import { planToolImport, type ImportFile, type ToolImportItem, type ToolImportPlan } from './toolImport';

const MAX_FILES = 600;
const MAX_BYTES = 200 * 1024;
const WANTED = /\.(md|markdown|txt|json|jsonc|json5|toml|py|js|ts|mjs|cjs|sh|ps1|bat|cmd|exe|rb)$/i;
const SKIP = new Set(['node_modules', '.git', '__MACOSX', 'sessions', 'logs', 'cache']);

async function walk(dir: string, out: ImportFile[], root = dir): Promise<void> {
  const depth = dir.slice(root.length).split('/').length - 1;
  for (const e of await RNFS.readDir(dir)) {
    if (out.length >= MAX_FILES) return;
    if (e.isDirectory()) { if (depth < 6 && !SKIP.has(e.name)) await walk(e.path, out, root); continue; }
    if (!WANTED.test(e.name) || Number(e.size) > MAX_BYTES) continue;
    try { out.push({ path: e.path.slice(root.length + 1), text: await RNFS.readFile(e.path, 'utf8') }); } catch (skippedError) { logIgnored('readToolImport.ts')(skippedError); }
  }
}

/** Null when the picker is closed. */
export async function pickToolImport(): Promise<ToolImportPlan | null> {
  let picked;
  try { picked = await pick({ mode: 'open', type: [types.allFiles], allowMultiSelection: true }); } catch { return null; }
  if (!picked?.length) return null;
  const files: ImportFile[] = [];
  for (const file of picked) {
    const name = file.name || 'file.txt';
    const local = (await resolvePickedFileUri(file.uri, name)).replace(/^file:\/\//, '');
    if (/\.zip$/i.test(name)) {
      const dir = `${RNFS.CachesDirectoryPath}/tool-import-${Date.now()}`;
      try { await safeUnzip(local, dir); await walk(dir, files); } finally { RNFS.unlink(dir).catch(() => undefined); }
    } else {
      if (Number((await RNFS.stat(local)).size) > MAX_BYTES) throw new Error(`${name} is over 200 KB, which is too big for a settings file.`);
      files.push({ path: name, text: await RNFS.readFile(local, 'utf8') });
    }
  }
  return planToolImport(files);
}

/** Adds the chosen parts. Servers arrive switched off, so nothing from the file runs until the person turns it on. */
export async function saveToolImport(items: ToolImportItem[]): Promise<{ added: number; failed: string[] }> {
  let added = 0;
  const failed: string[] = [];
  for (const item of items) {
    try {
      if (item.kind === 'skill') useSkills.getState().add(item.skill);
      else if (item.kind === 'prompt') usePromptLibrary.getState().save({ title: item.name.slice(0, 60), text: item.text });
      else if (item.kind === 'agent') useAgentStore.getState().createAgent({ name: item.name.slice(0, 60), description: item.description.slice(0, 200), systemPrompt: item.systemPrompt });
      else await useMcpStore.getState().addServer({ ...item.server, off: true });
      added++;
    } catch (e) { failed.push(`${item.name}: ${(e as Error).message}`); }
  }
  return { added, failed };
}
