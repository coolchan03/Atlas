/**
 * How the chat reaches all of this, through four small tools instead of a catalogue in every prompt:
 *   find_tools   look up tools by what is needed (built-in ones and ones the AI wrote earlier)
 *   use_tool     call one by name with arguments (checked first), optionally with files the person allows
 *   run_code     run a short JavaScript program in the sandbox when no tool fits
 *   create_tool  save a program as a reusable tool, after its tests pass
 * Every result is a short JSON string; every failure is a plain sentence the model can act on, never a crash.
 */
import { confirm, readFile } from '../atlasTools/deviceTools';
import { runCode } from '../sandbox/run';
import type { ToolCall } from '../services/tools/types';
import { callTool, describeTool, findTools } from './registry';
import { normalizeInputs, saveUserTool, type ToolTest } from './userTools';

const FILE_LIMIT = 5;
const FILE_CHARS = 200_000;

const asObject = (v: unknown): unknown => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } };
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The text of files the person allows for one call. The person is asked first; the code never reads files itself. */
async function readAllowed(paths: unknown): Promise<Record<string, string> | undefined> {
  const list = (Array.isArray(asObject(paths)) ? (asObject(paths) as unknown[]) : []).map(String).slice(0, FILE_LIMIT);
  if (!list.length) return undefined;
  if (!(await confirm('Let this code read files?', `The code will be given the text of:\n${list.join('\n')}\n\nIt cannot change them or send them anywhere.`, 'Allow'))) throw new Error('The person did not allow the files to be read.');
  const out: Record<string, string> = {};
  for (const p of list) { const body = await readFile(p); out[p] = body.replace(/\n\n\(Showing characters[\s\S]*$/, '').slice(0, FILE_CHARS); }
  return out;
}

const HANDLERS: Record<string, (a: Record<string, unknown>) => Promise<string>> = {
  async find_tools(a) {
    const found = findTools(text(a.query), 5);
    return found.length ? found.map(describeTool).join('\n') : 'No tool matches that. Do it with run_code, or save a new tool with create_tool if it will be needed again.';
  },
  async use_tool(a) {
    const out = await callTool(text(a.name), asObject(a.args) ?? {}, { confirm, files: await readAllowed(a.files) });
    if (!out.ok) throw new Error(out.error);
    return JSON.stringify(out.result);
  },
  async run_code(a) {
    const r = runCode(text(a.code), { input: asObject(a.input), files: await readAllowed(a.files) });
    if (!r.ok) throw new Error(`${r.kind} error: ${r.error}${r.kind === 'syntax' ? ' Fix the code and run it again.' : ''}`);
    return JSON.stringify({ result: r.value, ...(r.logs.length ? { printed: r.logs.slice(0, 20) } : {}) });
  },
  async create_tool(a) {
    const inputs = normalizeInputs(a.inputs);
    if ('error' in inputs) throw new Error(inputs.error);
    const tests = asObject(a.tests);
    if (tests !== undefined && !Array.isArray(tests)) throw new Error('tests must be a list like [{"input": {...}, "expected": ...}].');
    const r = saveUserTool({ name: text(a.name), description: text(a.description), code: text(a.code), input: inputs.input, tests: (tests as ToolTest[] | undefined) });
    if (!r.ok) throw new Error(`The tool was not saved:\n${r.errors.join('\n')}`);
    return `Saved "${text(a.name)}" (version ${r.version}${r.created ? '' : ', replacing the earlier one'}). ${r.tested ? 'Its tests passed.' : 'It had no tests, so only its syntax was checked: tell the person it is untested.'} Use it with use_tool.`;
  },
};

/** Runs one of the four. Throws a plain message on any problem (the tool loop shows it to the model). @public Reached by name through require() in the tool handler. */
export async function runGatewayTool(call: Pick<ToolCall, 'name' | 'arguments'>): Promise<string> {
  return HANDLERS[call.name]((call.arguments ?? {}) as Record<string, unknown>);
}
