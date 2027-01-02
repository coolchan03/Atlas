/**
 * Runs one of a skill's scripts in the app's Python and reports what it printed and made. The script sees the
 * skill's files and the documents attached to the chat, can use the network, and cannot touch anything else on the
 * device. Files it creates are saved as new files in the workspace; nothing that exists is overwritten.
 */
import RNFS from 'react-native-fs';
import type { Conversation } from '../types';
import type { ParsedSkill } from './parseSkill';
import { analyzeSkillCapability } from './skillCapabilities';
import { appPath, scriptFile } from './skillScripts';
import { skillScriptPage } from './skillScriptPage';
import { pythonSandbox, type MadeFile } from '../services/sandbox/pythonSandbox';
import { documentService } from '../services/documentService';
import { workspaceDir } from '../atlasTools/deviceTools';
import { withActivity } from '../services/agentActivity';

const INPUT_CHARS = 400_000;
const PAGE = 40_000;

const plainName = (name: string): string => name.replace(/\\/g, '/').split('/').pop()!.replace(/[^\w .()-]+/g, '_').slice(0, 100) || 'file';

/** The documents of the chat, by file name, newest last so a later attachment of the same name wins. */
async function attachedFiles(conversation: Conversation): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const item of conversation.messages.flatMap((m) => m.attachments ?? [])) {
    if (item.type !== 'document' || !item.fileName) continue;
    let text = item.textContent ?? '';
    if (item.uri) {
      try {
        let all = '';
        for (let at = 0; at < INPUT_CHARS; at += PAGE) {
          const part = await documentService.readAttachmentChunk(item, at, PAGE);
          if (/^No (more|document)/.test(part)) break;
          all += part.replace(/\n\n\[Showing characters [^\]]*\]$/, '');
          if (part.length < PAGE) break;
        }
        if (all.length > text.length) text = all;
      } catch { /* the text kept with the message is used */ }
    }
    if (text) out[plainName(item.fileName)] = text.slice(0, INPUT_CHARS);
  }
  return out;
}

function argumentList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  const text = String(raw ?? '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try { return (JSON.parse(text) as unknown[]).map(String); } catch { /* read as words below */ }
  }
  return [...text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

function givenFiles(raw: unknown): Record<string, string> {
  let value = raw;
  if (typeof value === 'string' && value.trim()) {
    try { value = JSON.parse(value); } catch { throw new Error('"files" must be an object of file name to text.'); }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([name, text]) => [plainName(name), typeof text === 'string' ? text : JSON.stringify(text)]));
}

/** Writes each made file under Skill files/<skill>, adding a number rather than replacing one. */
async function saveMade(skill: ParsedSkill, made: readonly MadeFile[]): Promise<string[]> {
  if (!made.length) return [];
  const folder = `${await workspaceDir()}/Skill files/${plainName(skill.name.replace(/\//g, '-'))}`;
  await RNFS.mkdir(folder);
  const saved: string[] = [];
  for (const file of made) {
    const name = plainName(file.name);
    const dot = name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    let path = `${folder}/${name}`;
    for (let n = 2; await RNFS.exists(path); n += 1) path = `${folder}/${stem} (${n})${ext}`;
    await RNFS.writeFile(path, file.base64, 'base64');
    saved.push(path);
  }
  return saved;
}

/** The bundled wheels these scripts import, and the engine's own packages those wheels need. */
export function libraries(sources: readonly string[]): { wheels: string[]; packages: string[] } {
  const uses = (name: RegExp) => sources.some((text) => name.test(text));
  const slides = uses(/^[ \t]*(from|import) pptx\b/m);
  const names = [...(uses(/openpyxl/) ? ['openpyxl', 'et_xmlfile'] : []), ...(slides ? ['python-pptx', 'XlsxWriter'] : [])];
  if (!names.length) return { wheels: [], packages: [] };
  const all = require('./python/wheels.json') as Record<string, string>;
  return { wheels: names.map((name) => all[name]), packages: slides ? ['lxml', 'pillow', 'typing-extensions'] : [] };
}

async function run(skill: ParsedSkill, args: Record<string, unknown>, conversation: Conversation): Promise<string> {
  const capability = analyzeSkillCapability(skill);
  if (capability.scriptHost !== 'app') throw new Error(`The skill "${skill.name}" has no script that runs inside the app.`);
  const file = scriptFile(skill, String(args.script));
  if (!file || !/\.py$/i.test(file.name)) throw new Error(`"${String(args.script)}" is not one of this skill's scripts: ${capability.scripts.join(', ')}.`);
  const files = Object.fromEntries((skill.resources ?? []).filter((r) => !r.name.includes('..')).map((r) => [appPath(skill.name, r.name), r.text]));
  const inputs = { ...await attachedFiles(conversation), ...givenFiles(args.files) };
  const result = await pythonSandbox.runPage((id) => skillScriptPage(id, { files, inputs, ...libraries(Object.values(files)), script: appPath(skill.name, file.name), args: argumentList(args.arguments) }));
  const saved = await saveMade(skill, result.files ?? []);
  return [
    result.ok ? `${file.name} finished.` : `${file.name} did not finish successfully.`,
    result.output ? `Output:\n${result.output}` : 'It printed nothing.',
    result.error ? `Error: ${result.error}` : '',
    saved.length ? `Files it made, saved for the person:\n${saved.join('\n')}` : '',
    Object.keys(inputs).length ? `Input files it could read: ${Object.keys(inputs).join(', ')}.` : 'No input files were given to it.',
  ].filter(Boolean).join('\n');
}

export function runSkillScript(skill: ParsedSkill, args: Record<string, unknown>, conversation: Conversation): Promise<string> {
  return withActivity({ area: 'code', tool: 'activate_skill', summary: `${skill.name}: ${String(args.script).slice(0, 80)}`, run: () => run(skill, args, conversation), failed: (r: string) => r.includes('did not finish successfully') });
}
