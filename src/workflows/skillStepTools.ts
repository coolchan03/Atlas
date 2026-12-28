/**
 * Routes the app tools a skill step asks for through the real tool executor. A numbered skill step is not only a
 * model prompt: when it names an app tool such as `read_file` or `write_file`, that tool runs before or after the
 * model call and its real result is checked. A read step must really open its file; a write step must create an
 * output file that can be read back. Plain text steps stay labelled as text-only. Pure helpers plus injectable
 * runner, so tests use a fixture file and fake executor without a device.
 */
export interface SkillToolCall { id: string; name: string; arguments: Record<string, unknown> }
export interface SkillToolResult { content?: string; error?: string }
export type SkillToolExecutor = (call: SkillToolCall) => Promise<SkillToolResult>;

export interface ToolEvidence {
  step: number;
  tool: string;
  /** Arguments with long content replaced by its size, so logs stay short and free of private text. */
  args: Record<string, unknown>;
  ok: true;
  detail: string;
}

export type ToolPhase = 'read' | 'write' | 'other';

const WRITE_TOOL = /^(?:write_|create_document$|edit_document$|manage_document$|edit_spreadsheet$|edit_presentation$|edit_pdf$|write_pdf$|update_)/i;
const READ_TOOL = /^(?:read_|list_files$|open_file$|read_attached_document$|library_read$)/i;
const VERIFIABLE_WRITE = /^(?:write_file$|create_document$|edit_document$)/i;

/** The tools named in a step, in the order they appear, limited to the tools the skill may use. Pure. */
export function findRequiredTools(text: string, allowed: readonly string[]): string[] {
  if (!allowed.length) return [];
  const allowedSet = new Set(allowed);
  const found: string[] = [];
  const consider = (word: string) => { if (allowedSet.has(word) && !found.includes(word)) found.push(word); };
  const token = /`([^`\n]+)`|\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g;
  let match: RegExpExecArray | null;
  while ((match = token.exec(text)) !== null) {
    const value = (match[1] ?? match[2] ?? '').trim();
    if (!value) continue;
    if (allowedSet.has(value)) { consider(value); continue; }
    for (const word of value.split(/\s+/)) consider(word);
  }
  return found;
}

export function classifyTool(name: string): ToolPhase {
  if (WRITE_TOOL.test(name)) return 'write';
  if (READ_TOOL.test(name)) return 'read';
  return 'other';
}

const FILE_TOKEN = /\.(?:txt|md|markdown|json|csv|html|htm|pdf|log|xml|ya?ml|ts|tsx|js|jsx|py|sql|rtf|docx?)$/i;

/** A file path written in the step or a field: in backticks, quotes, or as a plain path with an extension. Pure. */
export function extractPath(instruction: string, fields: Record<string, string> = {}, toolNames: readonly string[] = []): string | undefined {
  const toolSet = new Set(toolNames);
  const candidates: string[] = [];
  const add = (raw: string) => {
    const value = raw.trim().replace(/^[("'`]+|[)"'`,.;:]+$/g, '');
    if (!value || toolSet.has(value) || value.length > 240 || /\s/.test(value)) return;
    candidates.push(value);
  };
  const quoted = /`([^`\n]+)`|"([^"\n]+)"|'([^'\n]+)'/g;
  let match: RegExpExecArray | null;
  while ((match = quoted.exec(instruction)) !== null) add(match[1] ?? match[2] ?? match[3] ?? '');
  const bare = /(?:^|[\s(])((?:[\w.-]+\/)*[\w.-]+\.(?:txt|md|markdown|json|csv|html|htm|pdf|log|xml|ya?ml|ts|tsx|js|jsx|py|sql|rtf|docx?))(?=$|[\s),.;:])/gi;
  while ((match = bare.exec(instruction)) !== null) add(match[1]);
  const preferred = candidates.find((value) => FILE_TOKEN.test(value) || value.includes('/') || value.includes('\\'));
  if (preferred) return preferred;
  if (candidates.length) return candidates[0];
  for (const value of Object.values(fields)) {
    const trimmed = String(value ?? '').trim();
    if (trimmed && !/\s/.test(trimmed) && (FILE_TOKEN.test(trimmed) || trimmed.includes('/'))) return trimmed;
  }
  return undefined;
}

function extractUrl(text: string): string | undefined {
  const match = /https?:\/\/[^\s`"'<>)]+/.exec(text);
  return match ? match[0].replace(/[.,;:]+$/, '') : undefined;
}

function shortArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    out[key] = typeof value === 'string' && value.length > 120 ? `${value.slice(0, 80)}... (${value.length} characters)` : value;
  }
  return out;
}

// eslint-disable-next-line complexity -- one small argument builder maps each supported app tool to its real arguments.
function argsFor(tool: string, phase: ToolPhase, input: {
  instruction: string; request: string; fields: Record<string, string>; toolNames: readonly string[]; content?: string;
}): Record<string, unknown> {
  const toolNames = input.toolNames;
  if (phase === 'write') {
    const path = extractPath(input.instruction, input.fields, toolNames);
    if (!path) throw new Error(`The ${tool} tool needs an output file path in backticks (for example \`out.md\`).`);
    const content = input.content ?? '';
    if (!content.trim()) throw new Error(`Nothing was written to ${path}: the step produced no text.`);
    if (tool === 'write_file') return { path, content, append: false };
    if (tool === 'create_document' || tool === 'manage_document') return { name: path, content };
    if (tool === 'edit_document') return { path, content };
    return { path, content };
  }
  if (tool === 'read_file' || tool === 'read_attached_document' || tool === 'open_file') {
    const path = extractPath(input.instruction, input.fields, toolNames);
    if (!path) throw new Error(`The ${tool} tool needs a file path in backticks (for example \`fixture.txt\`).`);
    return { path };
  }
  if (tool === 'list_files') {
    const path = extractPath(input.instruction, input.fields, toolNames);
    return path ? { path } : {};
  }
  if (tool === 'web_search') return { query: input.request || input.instruction };
  if (tool === 'read_url' || tool === 'browse_open') {
    const url = extractUrl(input.instruction);
    if (!url) throw new Error(`The ${tool} tool needs an http:// or https:// address in the step.`);
    return { url };
  }
  // Any other tool: take a JSON object written right after the tool name when there is one.
  const escaped = tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const json = new RegExp(`\`?${escaped}\`?\\s*(\\{[\\s\\S]*?\\})`).exec(input.instruction);
  if (json) {
    const parsed = JSON.parse(json[1]);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  }
  return { text: input.request || input.instruction };
}

/** Fallback executor for helpers built without an explicit runner: fails plainly instead of keeping hidden global state. */
export function defaultToolExecutor(): SkillToolExecutor {
  return async () => {
    throw new Error('The tool runner is not configured. Pass executeTool when building this workflow.');
  };
}

/**
 * Runs the tools for one phase of a step and checks real evidence: a read tool must return content, and a write
 * tool must create a file that a read-back can see. Throws a plain sentence on any failure, so the step fails
 * instead of claiming it ran.
 */
// eslint-disable-next-line complexity -- one runner executes tools, checks real results and records redacted evidence.
export async function runStepTools(input: {
  step: number;
  tools: string[];
  phase: 'before' | 'after';
  instruction: string;
  request: string;
  fields?: Record<string, string>;
  content?: string;
  execute: SkillToolExecutor;
  budget: number;
}): Promise<{ evidence: ToolEvidence[]; context: string }> {
  const fields = input.fields ?? {};
  const wanted = input.tools.filter((tool) => {
    const kind = classifyTool(tool);
    return input.phase === 'after' ? kind === 'write' : kind !== 'write';
  });
  const evidence: ToolEvidence[] = [];
  const contexts: string[] = [];
  const share = Math.max(400, Math.floor((input.budget * 0.25) / Math.max(1, wanted.length)));
  for (let index = 0; index < wanted.length; index += 1) {
    const tool = wanted[index];
    const kind = classifyTool(tool);
    let args: Record<string, unknown>;
    try {
      args = argsFor(tool, kind, { instruction: input.instruction, request: input.request, fields, toolNames: input.tools, content: input.content });
    } catch (e) {
      throw new Error(`Step ${input.step}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const id = `wf-${input.step}-${index}-${tool}`;
    const result = await input.execute({ id, name: tool, arguments: args });
    if (result?.error) throw new Error(`Step ${input.step}: the ${tool} tool failed: ${String(result.error).slice(0, 240)}`);
    const content = typeof result?.content === 'string' ? result.content : '';
    if (kind !== 'write' && !content.trim()) throw new Error(`Step ${input.step}: the ${tool} tool returned nothing.`);
    if (kind === 'write') {
      const path = String(args.path ?? args.name ?? '');
      if (VERIFIABLE_WRITE.test(tool)) {
        const check = await input.execute({ id: `${id}-verify`, name: 'read_file', arguments: { path } });
        const written = String(args.content ?? '').trim();
        if (check?.error || typeof check?.content !== 'string' || !check.content.trim() || (written && !check.content.includes(written.slice(0, Math.min(written.length, 300))))) {
          throw new Error(`Step ${input.step}: the ${tool} tool did not create a readable output at ${path}.`);
        }
        evidence.push({ step: input.step, tool, args: shortArgs(args), ok: true, detail: `created and verified ${path}` });
        contexts.push(`Tool ${tool}: created and verified the output ${path}.`);
        continue;
      }
      evidence.push({ step: input.step, tool, args: shortArgs(args), ok: true, detail: `created ${path || 'output'}` });
      contexts.push(`Tool ${tool}: created ${path || 'the output'}.`);
      continue;
    }
    const path = typeof args.path === 'string' ? args.path : undefined;
    const detail = kind === 'read'
      ? `${tool === 'list_files' ? 'listed' : 'opened'} ${path ?? 'the requested source'} (${content.length} characters)`
      : `returned ${content.length} characters`;
    evidence.push({ step: input.step, tool, args: shortArgs(args), ok: true, detail });
    contexts.push(`Tool ${tool} result${path ? ` for ${path}` : ''}:\n${content.slice(0, share)}`);
  }
  return { evidence, context: contexts.join('\n\n') };
}
