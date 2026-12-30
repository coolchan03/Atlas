/**
 * A skill's own scripts. Most run inside the app's Python on every version (see runSkillScript.ts). One that needs the
 * internet, other programs or a library the app does not have runs on the person's computer instead, in the Windows
 * app: loading the skill writes its files into the work folder and the model runs them with run_shell, which asks
 * before every command. A skill whose scripts are not all included with it is not offered at all.
 */
import type { ParsedSkill } from './parseSkill';
import { useWorkFolder, virtualFolder } from '../coding/workFolder';

// What the Windows app can run. Python, Node or Bash has to be on the computer for the kinds that need it.
const RUNNABLE = /\.(py|ps1|js|mjs|cjs|ts|sh)$/i;
const tail = (path: string): string => path.replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '').toLowerCase();
const safeName = (name: string): boolean => !!name && !/^[\\/]|^[a-z]:|(^|[\\/])\.\.([\\/]|$)/i.test(name);

/** True when every script the text names is one the app can run and is included with the skill. */
export function shipsItsScripts(skill: ParsedSkill, scripts: readonly string[]): boolean {
  const files = (skill.resources ?? []).map((r) => tail(r.name));
  return scripts.length > 0 && scripts.every((s) => RUNNABLE.test(s) && files.some((f) => f === tail(s) || f.endsWith(`/${tail(s)}`)));
}

/** Modules the in-app Python cannot use: network, other programs, and libraries it does not have. */
const NOT_IN_APP = new Set(['requests', 'urllib3', 'httpx', 'aiohttp', 'socket', 'http', 'ftplib', 'smtplib', 'websocket', 'websockets', 'openai', 'anthropic', 'mcp', 'playwright', 'yt_dlp', 'edge_tts', 'subprocess', 'multiprocessing', 'faster_whisper', 'whisper', 'torch', 'cv2', 'fitz', 'rembg', 'onnxruntime', 'soundfile', 'librosa', 'moviepy', 'pdfplumber', 'jieba', 'snownlp', 'zhconv']);
const IMPORTS = /^[ \t]*(?:from[ \t]+([\w.]+)[ \t]+import\b|import[ \t]+([\w.]+(?:[ \t]*,[ \t]*[\w.]+)*))/gm;
const REACHES_OUT = /\burlopen\(|\bos\.system\(|\bfrom urllib import request\b/;

/** The bundled file a script name means, such as scripts/a.py for skills/shared/scripts/a.py. */
export function scriptFile(skill: ParsedSkill, script: string): { name: string; text: string } | undefined {
  const wanted = tail(script).replace(/^skills\//, '');
  const files = skill.resources ?? [];
  return files.find((r) => tail(r.name) === wanted)
    ?? files.find((r) => tail(r.name).endsWith(`/${wanted}`))
    ?? files.find((r) => tail(r.name).endsWith(`/${wanted.split('/').pop()}`) && /\.py$/i.test(wanted));
}

const modulesIn = (text: string): string[] =>
  [...text.matchAll(IMPORTS)].flatMap((m) => (m[1] ?? m[2]).split(',').map((s) => s.trim()).filter(Boolean));

/** True when these scripts, and the skill's own modules they import, need nothing the in-app Python lacks. */
export function runsInApp(skill: ParsedSkill, scripts: readonly string[]): boolean {
  if (!shipsItsScripts(skill, scripts) || !scripts.every((s) => /\.py$/i.test(s))) return false;
  const todo = scripts.map((s) => scriptFile(skill, s)!);
  const seen = new Set<string>();
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file.name)) continue;
    seen.add(file.name);
    if (REACHES_OUT.test(file.text)) return false;
    for (const module of modulesIn(file.text)) {
      const own = scriptFile(skill, `scripts/${module.split('.')[0]}.py`);
      if (own) todo.push(own);
      else if (NOT_IN_APP.has(module.split('.')[0]) || module.startsWith('urllib.request')) return false;
    }
  }
  return true;
}

/**
 * Where a skill's file sits for a run inside the app: the layout the scripts were written for, with shared files
 * beside the skill, so a script that finds its neighbours from its own path still finds them.
 */
export function appPath(skillName: string, resourceName: string): string {
  if (resourceName.startsWith('shared/')) return `skills/${resourceName}`;
  return `skills/builtin/${skillName.replace(/[^a-z0-9_-]+/gi, '_')}/${resourceName}`;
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
    // Shared files are named "shared/…" here and "skills/shared/…" in the instructions.
    const at = name.startsWith('shared/') ? `skills/${name}` : name;
    const slash = at.lastIndexOf('/');
    await host.mkdir(slash < 0 ? root : `${root}/${at.slice(0, slash)}`);
    await host.write(`${root}/${at}`, new TextEncoder().encode(file.text));
    written.push(at);
  }
  return `THIS SKILL'S FILES ARE IN ${folder}\\${relative.replace(/\//g, '\\')} (${written.join(', ')}). Run its scripts with run_shell, with that folder as "folder": "python" (not "python3") for .py, "node" for .js, .mjs, .cjs and .ts, "bash" for .sh. The person approves each command. If a script reports a missing Python package, say which and offer "python -m pip install <package>". Report only output a command really gave.`;
}
