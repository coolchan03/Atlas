/**
 * A skill's own scripts, which only the Windows app can run. Loading such a skill writes its files into the work
 * folder the person chose, and the model runs them with run_shell, which asks before every command. Nothing is run
 * here, and a skill whose scripts are not all included with it is not offered at all.
 */
import type { ParsedSkill } from './parseSkill';
import { useWorkFolder, virtualFolder } from '../coding/workFolder';

const RUNNABLE = /\.(py|ps1)$/i;
const tail = (path: string): string => path.replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '').toLowerCase();
const safeName = (name: string): boolean => !!name && !/^[\\/]|^[a-z]:|(^|[\\/])\.\.([\\/]|$)/i.test(name);

/** True when every script the text names is one the app can run and is included with the skill. */
export function shipsItsScripts(skill: ParsedSkill, scripts: readonly string[]): boolean {
  const files = (skill.resources ?? []).map((r) => tail(r.name));
  return scripts.length > 0 && scripts.every((s) => RUNNABLE.test(s) && files.some((f) => f === tail(s) || f.endsWith(`/${tail(s)}`)));
}

interface FileHost { mkdir: (path: string) => Promise<unknown>; write: (path: string, data: Uint8Array) => Promise<unknown> }
const files = (): FileHost | undefined => (globalThis as { atlasHost?: { fsRaw?: FileHost } }).atlasHost?.fsRaw;

/** Writes the skill's files under the work folder and says where they are and how to run them. */
export async function prepareSkillScripts(skill: ParsedSkill): Promise<string> {
  const host = files();
  const folder = useWorkFolder.getState().folder;
  if (!host || !folder) {
    return 'THIS SKILL\'S SCRIPTS ARE NOT IN PLACE: no work folder is chosen. Ask the person to choose one in Coding rules, then load the skill again. Do not claim a script ran.';
  }
  const relative = `.atlantis-skills/${skill.name.replace(/[^a-z0-9_-]+/gi, '_')}`;
  const root = `${virtualFolder(folder)}/${relative}`;
  const written: string[] = [];
  for (const file of skill.resources ?? []) {
    const name = file.name.replace(/\\/g, '/');
    if (!safeName(name)) continue;
    const slash = name.lastIndexOf('/');
    await host.mkdir(slash < 0 ? root : `${root}/${name.slice(0, slash)}`);
    await host.write(`${root}/${name}`, new TextEncoder().encode(file.text));
    written.push(name);
  }
  return `THIS SKILL'S FILES ARE IN ${folder}\\${relative.replace(/\//g, '\\')} (${written.join(', ')}). Run its scripts with run_shell, with that folder as "folder", using "python" (not "python3"). The person approves each command. If a script reports a missing Python package, say which and offer "python -m pip install <package>". Report only output a command really gave.`;
}
