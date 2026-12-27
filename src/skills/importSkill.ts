import { logIgnored } from '../utils/logIgnored';
import { safeUnzip } from '../utils/safeExtract';
import RNFS from 'react-native-fs';
import { pick, types } from '@react-native-documents/picker';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { limitResources, parseSkill, SkillFormatError, type ParsedSkill, type SkillResource } from './parseSkill';
import { analyzeSkillCapability, defaultSkillRuntime, type SkillCapability, type SkillRuntime } from './skillCapabilities';
import { skillActivationCheck } from './skillGate';

/** A skill is instructions: anything bigger than this is not one. */
const MAX_BYTES = 200 * 1024;
/** A skill pack can bring many skills at once; enough for a whole folder of third-party skills. */
const MAX_PACK = 300;

/** The shallowest SKILL.md in an unzipped folder. */
async function findSkillFile(dir: string, depth = 0): Promise<string | null> {
  const entries = await RNFS.readDir(dir);
  const here = entries.find((e) => e.isFile() && e.name.toLowerCase() === 'skill.md');
  if (here) return here.path;
  if (depth >= 3) return null;
  for (const e of entries.filter((x) => x.isDirectory() && !x.name.startsWith('.') && x.name !== '__MACOSX')) {
    const found = await findSkillFile(e.path, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Every SKILL.md in an unzipped folder, up to MAX_PACK, shallowest first. */
async function findSkillFiles(dir: string, out: string[] = [], depth = 0): Promise<string[]> {
  if (out.length >= MAX_PACK) return out;
  const entries = await RNFS.readDir(dir);
  const here = entries.find((e) => e.isFile() && e.name.toLowerCase() === 'skill.md');
  if (here) out.push(here.path);
  if (depth >= 3) return out;
  for (const e of entries.filter((x) => x.isDirectory() && !x.name.startsWith('.') && x.name !== '__MACOSX')) {
    await findSkillFiles(e.path, out, depth + 1);
    if (out.length >= MAX_PACK) break;
  }
  return out;
}

async function readText(path: string): Promise<string> {
  const stat = await RNFS.stat(path);
  if (Number(stat.size) > MAX_BYTES) throw new SkillFormatError('That file is too big to be a skill (over 200 KB). A skill is a short set of instructions.');
  return RNFS.readFile(path, 'utf8');
}

/** Every text file under the skill's folder (not SKILL.md itself), with its path relative to the folder; the files that are too big are not read. */
async function readResources(dir: string, root = dir, depth = 0): Promise<SkillResource[]> {
  const out: SkillResource[] = [];
  for (const e of await RNFS.readDir(dir)) {
    if (e.name.startsWith('.') || e.name === '__MACOSX') continue;
    if (e.isDirectory() && depth < 3) out.push(...await readResources(e.path, root, depth + 1));
    else if (e.isFile() && Number(e.size) <= 40 * 1024 && !/^skill\.md$/i.test(e.name)) {
      try { out.push({ name: e.path.slice(root.length + 1), text: await RNFS.readFile(e.path, 'utf8') }); } catch (skippedError) { /* not text: left out */ logIgnored('importSkill.ts line 36')(skippedError); }
    }
  }
  return out;
}

export interface SkillImportReadiness {
  skill: string;
  label: string;
  blocked: boolean;
  instructionOnly: boolean;
  capability: SkillCapability;
  /** Plain lines to show before the skill is added or switched on. */
  notes: string[];
}

/**
 * What an imported skill can really do in this session. Importing a SKILL.md brings text only: scripts, programs,
 * MCP servers and tools named in it are not installed. A missing dependency blocks the skill with a concrete note.
 */
export function skillImportReadiness(skill: ParsedSkill, runtime: SkillRuntime = defaultSkillRuntime()): SkillImportReadiness {
  const capability = analyzeSkillCapability(skill, runtime);
  const gate = skillActivationCheck(skill, runtime);
  const blocked = capability.blocked || !gate.allowed;
  const notes = [
    'Imported SKILL.md text is instructions only. Atlantis does not install or run scripts, programs or MCP servers named in it.',
    capability.explanation,
  ];
  if (!gate.allowed) notes.push(gate.reason);
  if (blocked) notes.push('This skill stays off until its missing requirement is available.');
  return {
    skill: skill.name,
    label: capability.label,
    blocked,
    instructionOnly: capability.instructionOnly,
    capability,
    notes,
  };
}

/** The skill in a picked SKILL.md (or any .md / .txt) file, or in a zipped skill folder with the text files that sit with it. Scripts are not run; check skillImportReadiness before promising it can run. */
async function readSkillFile(uri: string, name: string): Promise<ParsedSkill> {
  const local = (await resolvePickedFileUri(uri, name || 'skill.md')).replace(/^file:\/\//, '');
  if (!/\.zip$/i.test(name)) return parseSkill(await readText(local));
  const dir = `${RNFS.CachesDirectoryPath}/skill-import-${Date.now()}`;
  try {
    await safeUnzip(local, dir);
    const found = await findSkillFile(dir);
    if (!found) throw new SkillFormatError('There is no SKILL.md in that zip.');
    const skill = parseSkill(await readText(found));
    const { kept } = limitResources(await readResources(found.slice(0, found.lastIndexOf('/'))));
    return kept.length ? { ...skill, resources: kept } : skill;
  } finally {
    RNFS.unlink(dir).catch(() => undefined);
  }
}

/** Reads every skill in an unzipped skill pack (a zip with one or more SKILL.md files), each with the reference files beside it. */
async function skillsFromZip(local: string): Promise<{ skills: ParsedSkill[]; skipped: number }> {
  const dir = `${RNFS.CachesDirectoryPath}/skill-pack-${Date.now()}`;
  try {
    await safeUnzip(local, dir);
    const files = await findSkillFiles(dir);
    if (!files.length) throw new SkillFormatError('There is no SKILL.md in that zip.');
    const skills: ParsedSkill[] = [];
    let skipped = 0;
    for (const file of files) {
      try {
        const skill = parseSkill(await readText(file));
        const folder = file.slice(0, file.lastIndexOf('/'));
        const { kept } = limitResources(await readResources(folder));
        skills.push(kept.length ? { ...skill, resources: kept } : skill);
      } catch (skippedError) { /* one bad skill in a pack does not stop the rest */ skipped++; logIgnored('importSkill.ts skill pack')(skippedError); }
    }
    if (!skills.length) throw new SkillFormatError('None of the SKILL.md files in that zip could be read.');
    return { skills, skipped };
  } finally {
    RNFS.unlink(dir).catch(() => undefined);
  }
}

/**
 * Reads one skill from a web address that returns the text of a SKILL.md (for example a raw GitHub file). Only the text is taken;
 * scripts from the address are never run, and the person still sees the preview before adding it.
 */
export async function skillFromUrl(raw: string): Promise<ParsedSkill> {
  const url = (raw || '').trim();
  if (!/^https:\/\/\S+$/i.test(url)) throw new SkillFormatError('Enter a full https:// address for a SKILL.md file.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'text/plain, text/markdown, */*' } });
    if (!response.ok) throw new SkillFormatError(`The address answered with status ${response.status}. Check the link.`);
    const text = await response.text();
    if (text.length > MAX_BYTES) throw new SkillFormatError('That file is too big to be a skill (over 200 KB). A skill is a short set of instructions.');
    return parseSkill(text);
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw new SkillFormatError('The address did not answer in time.');
    throw error;
  } finally { clearTimeout(timer); }
}

/**
 * Opens the file picker and reads one or more skills: every SKILL.md in a zip (a skill pack, up to 100), or each chosen file
 * that is a skill. Other chosen text files come with the first skill as its references. Null when the picker is closed.
 */
export async function pickSkills(): Promise<{ skills: ParsedSkill[]; skipped: number } | null> {
  let files;
  try { files = await pick({ mode: 'open', type: [types.allFiles], allowMultiSelection: true }); } catch { return null; }
  if (!files?.length) return null;
  const local = async (uri: string, name: string) => (await resolvePickedFileUri(uri, name)).replace(/^file:\/\//, '');
  if (files.length === 1) {
    const name = files[0].name || 'skill.md';
    if (/\.zip$/i.test(name)) return skillsFromZip(await local(files[0].uri, name));
    return { skills: [parseSkill(await readText(await local(files[0].uri, name)))], skipped: 0 };
  }
  const read = await Promise.all(files.map(async (f) => {
    const name = f.name || 'file.txt';
    return { name, text: await readText(await local(f.uri, name)) };
  }));
  const skills: ParsedSkill[] = [];
  const extras: SkillResource[] = [];
  let skipped = 0;
  let lastError: unknown;
  for (const f of read) {
    const looksLikeSkill = /^skill\.md$/i.test(f.name) || /^---\n/.test(f.text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'));
    if (!looksLikeSkill) { extras.push(f); continue; }
    try { skills.push(parseSkill(f.text)); } catch (e) { skipped++; lastError = e; }
  }
  if (!skills.length) throw lastError instanceof Error ? lastError : new SkillFormatError('None of those files is a SKILL.md (a file that starts with a header between two --- lines).');
  const { kept } = limitResources(extras);
  if (kept.length) skills[0] = { ...skills[0], resources: kept };
  return { skills, skipped };
}

/**
 * Opens the file picker and reads the chosen skill; null when the person closes the picker. Several files can be chosen at once: the one with
 * a skill header is the skill and the other text files come with it as its references.
 */
export async function pickSkill(): Promise<ParsedSkill | null> {
  let files;
  try { files = await pick({ mode: 'open', type: [types.allFiles], allowMultiSelection: true }); } catch { return null; }
  if (!files?.length) return null;
  if (files.length === 1) return readSkillFile(files[0].uri, files[0].name || 'skill.md');
  const read = await Promise.all(files.map(async (f) => {
    const local = (await resolvePickedFileUri(f.uri, f.name || 'file.txt')).replace(/^file:\/\//, '');
    return { name: f.name || 'file.txt', text: await readText(local) };
  }));
  const main = read.find((f) => /^skill\.md$/i.test(f.name)) ?? read.find((f) => /^---\n/.test(f.text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')));
  if (!main) throw new SkillFormatError('None of those files is a SKILL.md (a file that starts with a header between two --- lines).');
  const { kept } = limitResources(read.filter((f) => f !== main));
  const skill = parseSkill(main.text);
  return kept.length ? { ...skill, resources: kept } : skill;
}
