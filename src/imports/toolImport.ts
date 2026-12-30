/**
 * Reads what other AI tools keep on disk and sorts it into what Atlantis can use: Claude Code and Codex skills, commands,
 * agents and instruction files, OpenClaw workspaces, and the MCP server lists of Claude, Cursor, VS Code, Codex and OpenClaw.
 * Pure: nothing is added, started or contacted here. What cannot work is listed with the reason.
 */
import { parseSkill, type ParsedSkill } from '../skills/parseSkill';
import type { McpServerInput } from '../stores/mcpStore';

export interface ImportFile { path: string; text: string }

export type ToolImportItem =
  | { kind: 'skill'; name: string; from: string; skill: ParsedSkill }
  | { kind: 'prompt'; name: string; from: string; text: string }
  | { kind: 'agent'; name: string; from: string; description: string; systemPrompt: string }
  | { kind: 'server'; name: string; from: string; server: McpServerInput; note?: string };

export interface ToolImportPlan { items: ToolImportItem[]; unsupported: { from: string; why: string }[] }

const base = (path: string) => path.split('/').pop() ?? path;
const stem = (path: string) => base(path).replace(/\.[^.]+$/, '');

/** A markdown file with an optional header between two --- lines. */
function splitHeader(text: string): { header: Record<string, string>; body: string } {
  const clean = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(clean);
  if (!m) return { header: {}, body: clean.trim() };
  const header: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (pair) header[pair[1].toLowerCase()] = pair[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return { header, body: m[2].trim() };
}

/** JSON as these tools write it: comments and trailing commas are allowed. */
export function parseLooseJson(text: string): unknown {
  const noComments = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_m, str) => str ?? '');
  return JSON.parse(noComments.replace(/("(?:\\.|[^"\\])*")|,(\s*[}\]])/g, (_m, str, close) => str ?? close));
}

const strings = (value: unknown): Record<string, string> | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const out = Object.entries(value as Record<string, unknown>).filter(([, v]) => typeof v === 'string') as [string, string][];
  return out.length ? Object.fromEntries(out) : undefined;
};

type RawServer = { command?: unknown; args?: unknown; env?: unknown; url?: unknown; headers?: unknown };

function serverItem(name: string, raw: RawServer, from: string): ToolImportItem | { from: string; why: string } {
  const command = typeof raw.command === 'string' ? raw.command.trim() : '';
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  if (!command && !/^https?:\/\//i.test(url)) return { from: `${from}: ${name}`, why: 'It has neither a program to run nor a web address.' };
  const headers = strings(raw.headers);
  const auth = headers && Object.keys(headers).find((k) => k.toLowerCase() === 'authorization');
  const token = auth ? /^Bearer\s+(.+)$/i.exec(headers![auth])?.[1] : undefined;
  if (token && auth) delete headers![auth];
  const env = strings(raw.env);
  const server: McpServerInput = command
    ? { name, command, args: Array.isArray(raw.args) ? raw.args.filter((a): a is string => typeof a === 'string') : [], env }
    : { name, url, token, headers: headers && Object.keys(headers).length ? headers : undefined };
  const note = command ? `Runs "${command}" on this PC once you switch it on.` : undefined;
  return { kind: 'server', name, from, server, note };
}

/** The server map in the JSON shapes of Claude, Cursor, Claude Code (.mcp.json), VS Code and OpenClaw. */
function serversIn(json: unknown): Record<string, RawServer> | null {
  const root = json as { mcpServers?: unknown; servers?: unknown; mcp?: { servers?: unknown } } | null;
  const map = root?.mcpServers ?? root?.mcp?.servers ?? root?.servers;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return null;
  return map as Record<string, RawServer>;
}

const tomlValue = (raw: string): unknown => {
  const v = raw.trim();
  if (v.startsWith("'")) return v.slice(1, v.lastIndexOf("'"));
  try { return JSON.parse(v.replace(/'([^']*)'/g, (_m, s) => JSON.stringify(s)).replace(/,(\s*])/, '$1')); } catch { return undefined; }
};

/** The [mcp_servers.*] tables of a Codex config.toml. Only the keys a server needs are read. */
export function codexServers(text: string): Record<string, RawServer> {
  const out: Record<string, Record<string, unknown>> = {};
  let target: Record<string, unknown> | null = null;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const table = /^\[([^\]]+)\]$/.exec(line);
    if (table) {
      const [root, name, sub] = table[1].split('.').map((p) => p.replace(/^"|"$/g, ''));
      target = root === 'mcp_servers' && name ? (out[name] ??= {}) : null;
      if (target && sub) target = (target[sub === 'http_headers' ? 'headers' : sub] ??= {}) as Record<string, unknown>;
      continue;
    }
    const pair = /^("?)([A-Za-z0-9_-]+)\1\s*=\s*(.*)$/.exec(line);
    if (!target || !pair) continue;
    let value = pair[3];
    while (value.startsWith('[') && !value.includes(']') && i + 1 < lines.length) value += lines[++i].trim();
    target[pair[2]] = tomlValue(value);
  }
  return out;
}

const INSTRUCTION_FILES: Record<string, string> = { 'claude.md': 'Claude project instructions', 'agents.md': 'Codex agent instructions', 'soul.md': 'OpenClaw persona', 'gemini.md': 'Gemini instructions' };
const PROGRAM = /\.(py|js|ts|mjs|cjs|sh|ps1|bat|cmd|exe|rb)$/i;

function addServers(plan: ToolImportPlan, map: Record<string, RawServer>, from: string) {
  for (const [name, raw] of Object.entries(map)) {
    const item = serverItem(name, raw ?? {}, from);
    if ('kind' in item) plan.items.push(item); else plan.unsupported.push(item);
  }
}

function readJson(plan: ToolImportPlan, file: ImportFile) {
  let json: any;
  try { json = parseLooseJson(file.text); } catch { plan.unsupported.push({ from: file.path, why: 'It is not readable JSON.' }); return; }
  const servers = serversIn(json);
  if (servers) addServers(plan, servers, file.path);
  if (json?.hooks) plan.unsupported.push({ from: file.path, why: 'Hooks run programs on events in the other tool. Atlantis does not run them.' });
  if (json?.openapi || json?.swagger) plan.unsupported.push({ from: file.path, why: 'This is an API description, such as a custom GPT action. Import it under Settings, API connectors.' });
  else if (!servers && !json?.hooks) plan.unsupported.push({ from: file.path, why: 'No MCP servers were found in it.' });
}

function readMarkdown(plan: ToolImportPlan, file: ImportFile) {
  const name = base(file.path).toLowerCase();
  const { header, body } = splitHeader(file.text);
  if (name === 'skill.md') {
    try { const skill = parseSkill(file.text); plan.items.push({ kind: 'skill', name: skill.name, from: file.path, skill }); } catch (e) { plan.unsupported.push({ from: file.path, why: (e as Error).message }); }
    return;
  }
  if (!body) return;
  if (INSTRUCTION_FILES[name]) {
    const folder = file.path.split('/').slice(-2, -1)[0];
    plan.items.push({ kind: 'agent', name: folder ? `${folder} (${stem(file.path)})` : INSTRUCTION_FILES[name], from: file.path, description: INSTRUCTION_FILES[name], systemPrompt: body });
  } else if (/(^|\/)(commands|prompts)\//i.test(file.path)) {
    plan.items.push({ kind: 'prompt', name: header.name || stem(file.path), from: file.path, text: body });
  } else if (/(^|\/)agents\//i.test(file.path) || (header.name && header.description)) {
    plan.items.push({ kind: 'agent', name: header.name || stem(file.path), from: file.path, description: header.description || 'Imported agent', systemPrompt: body });
  } else {
    plan.items.push({ kind: 'prompt', name: header.name || stem(file.path), from: file.path, text: body });
  }
}

/** Sorts a set of files into what can be added and what cannot. Files inside a skill's folder belong to that skill. */
export function planToolImport(files: ImportFile[]): ToolImportPlan {
  const plan: ToolImportPlan = { items: [], unsupported: [] };
  const skillFolders = files.filter((f) => base(f.path).toLowerCase() === 'skill.md').map((f) => f.path.slice(0, -'skill.md'.length));
  const inSkill = (f: ImportFile) => base(f.path).toLowerCase() !== 'skill.md' && skillFolders.some((dir) => f.path.startsWith(dir) && (dir !== '' || !/\.(md|json|toml)$/i.test(f.path)));
  let programs = 0;
  for (const file of files) {
    if (PROGRAM.test(file.path)) { programs++; continue; }
    if (inSkill(file)) continue;
    if (/\.toml$/i.test(file.path)) {
      const map = codexServers(file.text);
      if (Object.keys(map).length) addServers(plan, map, file.path);
      else plan.unsupported.push({ from: file.path, why: 'No MCP servers were found in it.' });
    } else if (/\.jsonc?$|\.json5$/i.test(file.path)) readJson(plan, file);
    else if (/\.(md|markdown|txt)$/i.test(file.path)) readMarkdown(plan, file);
  }
  if (programs) plan.unsupported.push({ from: `${programs} program file${programs === 1 ? '' : 's'}`, why: 'Scripts and plugin code are not run or installed.' });
  return plan;
}
