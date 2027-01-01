/** Every analysis method, for the Analysis tools screen and the assistant's analysis tool. */
import { chartsFor } from './charts';
import { cashFlows, decisionAnalysis, delphi, sensitivity } from './decisions';
import { diffInDiff, regression, twoStage } from './econometrics';
import { timeSeries } from './forecasting';
import { classification, clustering } from './learning';
import { linearProgram } from './linear';
import { criticalPath, eoq, queuing } from './operations';
import { simulation } from './simulation';
import { abTest, chiSquare } from './statisticsMethods';
import { NUMBER_METHODS, SCIENCE_METHODS } from './science';
import type { Method, MethodGroup, Output, Table, Values } from './types';

export type { Method, Output, Values } from './types';

export const METHODS: readonly Method[] = [
  sensitivity, decisionAnalysis, cashFlows, delphi,
  criticalPath, linearProgram, eoq, queuing, simulation,
  abTest, timeSeries, clustering, classification, chiSquare,
  regression, diffInDiff, twoStage,
  ...NUMBER_METHODS, ...SCIENCE_METHODS,
];
export const METHOD_GROUPS: readonly MethodGroup[] = ['Science', 'Maths', 'Decisions', 'Operations', 'Statistics', 'Econometrics'];

export const methodById = (id: string): Method | undefined => METHODS.find((m) => m.id === id);
export const exampleValues = (method: Method): Values => Object.fromEntries(method.fields.map((f) => [f.id, f.example]));

export function runMethod(id: string, values: Values): Output {
  const method = methodById(id);
  if (!method) throw new Error(`There is no method called "${id}". Methods: ${METHODS.map((m) => m.id).join(', ')}.`);
  const missing = method.fields.filter((f) => !f.optional && !(values[f.id] ?? '').trim());
  if (missing.length) throw new Error(`Fill in: ${missing.map((f) => f.label).join(', ')}.`);
  const out = method.run(values);
  return { ...out, charts: chartsFor(id, out, values) };
}

const cell = (s: string): string => s.replace(/\|/g, '\\|');
const markdownTable = (t: Table, limit: number): string => [
  `### ${t.title}`,
  `| ${t.columns.map(cell).join(' | ')} |`,
  `|${t.columns.map(() => '---').join('|')}|`,
  ...t.rows.slice(0, limit).map((r) => `| ${r.map(cell).join(' | ')} |`),
  ...(t.rows.length > limit ? [`(${t.rows.length - limit} more rows)`] : []),
].join('\n');

export function markdown(title: string, out: Output, limit = 500): string {
  return [`## ${title}`, out.headline, ...out.tables.map((t) => markdownTable(t, limit)), ...(out.notes.length ? [`### Before relying on it\n${out.notes.map((n) => `- ${n}`).join('\n')}`] : [])].join('\n\n');
}

/** The assistant tool: with no inputs it explains a method (or lists them); with inputs it runs it. */
export function analysisTool(args: Record<string, unknown>): string {
  const id = String(args.method ?? '').trim().toLowerCase();
  const list = () => METHODS.map((m) => {
    const place = m.branch ? `${m.group}, ${m.branch}` : m.group;
    return `${m.id}: ${m.title} (${place}). ${m.summary}`;
  }).join('\n');
  const method = methodById(id);
  if (!method) return `${id ? `There is no method called "${id}". ` : ''}Choose one of:\n${list()}`;
  const help = () => method.fields.map((f) => `- ${f.id}${f.optional ? ' (optional)' : ''}: ${f.label}. ${f.help}\n  example: ${JSON.stringify(f.example)}`).join('\n');
  let inputs: unknown = args.inputs;
  if (typeof inputs === 'string' && inputs.trim()) {
    try { inputs = JSON.parse(inputs); } catch { throw new Error(`inputs must be a JSON object. ${method.id} takes:\n${help()}`); }
  }
  if (!inputs || typeof inputs !== 'object') return `${method.title} takes these inputs:\n${help()}`;
  const values = Object.fromEntries(Object.entries(inputs as Record<string, unknown>).map(([k, v]) => [k, Array.isArray(v) ? v.join('\n') : String(v ?? '')]));
  return markdown(method.title, runMethod(id, values), 60);
}
