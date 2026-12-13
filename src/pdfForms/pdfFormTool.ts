/**
 * The PDF form tools. pdf_form_fields reads a form's fields (reads only). pdf_form_fill writes a filled copy next to the
 * original, after the person says yes on the phone; the original PDF is never changed. Signature fields are never filled.
 */
import RNFS from 'react-native-fs';
import type { ToolDefinition } from '../services/tools/types';
import { confirm, resolvePath } from '../atlasTools/deviceTools';
import { fieldLines, fillFields, flattenForm, listFields, loadPdf, type FieldValue } from './pdfForm';

export const PDF_FORM_TOOL_SPECS: ToolDefinition[] = [{
  id: 'pdf_form_fields',
  name: 'pdf_form_fields',
  displayName: 'PDF form: read fields',
  description: 'List the fillable fields of a PDF form on the phone: each field name, its kind (text, checkbox, radio, dropdown, list, signature), its value and its options. Call this before pdf_form_fill.',
  icon: 'file-text',
  parameters: {
    path: { type: 'string', description: 'The PDF file, in the workspace or a full path', required: true },
  },
}, {
  id: 'pdf_form_fill',
  name: 'pdf_form_fill',
  displayName: 'PDF form: fill',
  description: 'Save a filled copy of a PDF form; the original is kept as it is. Give the values as JSON keyed by the exact field names from pdf_form_fields: text as strings, checkboxes as true or false, radio and dropdown as one of the options. Signature fields are left for the person to sign. Only fill what the person gave you or asked for; never tick a box that declares something about them unless they said to.',
  icon: 'edit-3',
  parameters: {
    path: { type: 'string', description: 'The PDF form to fill', required: true },
    values: { type: 'string', description: 'JSON object of field name to value, for example {"Name": "Sam Lee", "Agree": true}', required: true },
    output: { type: 'string', description: 'Where to save the filled copy; by default next to the original, ending in -filled.pdf' },
    flatten: { type: 'boolean', description: 'True to make the filled copy no longer editable' },
  },
}];

export const PDF_FORM_TOOL_IDS = new Set(PDF_FORM_TOOL_SPECS.map((s) => s.id));

/** The default place for the filled copy: beside the original, "-filled" before ".pdf". */
export function filledPath(original: string): string {
  return original.replace(/(\.pdf)?$/i, '-filled.pdf');
}

/** The values as given, kept to strings, booleans and lists of strings. */
export function parseValues(raw: unknown): Record<string, FieldValue> | string {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { return 'The values are not valid JSON. Give an object like {"Name": "Sam Lee"}.'; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 'Give the values as a JSON object of field name to value.';
  const out: Record<string, FieldValue> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === 'boolean' || typeof v === 'string') out[k] = v;
    else if (typeof v === 'number') out[k] = String(v);
    else if (Array.isArray(v)) out[k] = v.map(String);
  }
  return Object.keys(out).length ? out : 'No values to fill were given.';
}

async function readPdf(path: unknown): Promise<{ path: string; base64: string }> {
  const p = await resolvePath(typeof path === 'string' ? path : '');
  if (!/\.pdf$/i.test(p)) throw new Error('That is not a PDF file.');
  if (!(await RNFS.exists(p))) throw new Error(`File not found: ${p}`);
  return { path: p, base64: await RNFS.readFile(p, 'base64') };
}

export async function pdfFormFields(args: Record<string, unknown>): Promise<string> {
  const { path, base64 } = await readPdf(args.path);
  return `Fields of ${path}:\n${fieldLines(listFields(await loadPdf(base64)))}`;
}

const preview = (values: Record<string, FieldValue>): string => {
  const lines = Object.entries(values).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'ticked' : 'not ticked') : v}`);
  return lines.slice(0, 15).join('\n') + (lines.length > 15 ? `\n... and ${lines.length - 15} more` : '');
};

export async function pdfFormFill(args: Record<string, unknown>): Promise<string> {
  const values = parseValues(args.values);
  if (typeof values === 'string') return values;
  const { path, base64 } = await readPdf(args.path);
  const out = await resolvePath(typeof args.output === 'string' && args.output.trim() ? args.output : filledPath(path));
  if (out === path) return 'The filled copy must be saved under another name, so the original form stays as it is.';
  if (!/\.pdf$/i.test(out)) return 'The filled copy must end in .pdf.';
  const doc = await loadPdf(base64);
  const result = fillFields(doc, values);
  const skipped = result.skipped.map((s) => `- ${s.name}: ${s.reason}`).join('\n');
  if (!result.filled.length) return `Nothing was filled.\n${skipped}`;
  const exists = await RNFS.exists(out);
  const ok = await confirm(exists ? 'Replace the filled copy?' : 'Save a filled copy?', `${out}\n\n${preview(values)}`, exists ? 'Replace' : 'Save');
  if (!ok) return 'The person declined, or did not answer in time. Nothing was saved.';
  if (args.flatten === true) flattenForm(doc);
  await RNFS.writeFile(out, await doc.saveAsBase64(), 'base64');
  const signatures = listFields(doc).filter((f) => f.kind === 'signature').length;
  return [
    `Saved the filled copy at ${out} (${result.filled.length} field${result.filled.length === 1 ? '' : 's'} filled${args.flatten === true ? ', no longer editable' : ''}). The original is unchanged.`,
    skipped ? `Not filled:\n${skipped}` : '',
    signatures ? `It has ${signatures} signature field${signatures === 1 ? '' : 's'} for the person to sign.` : '',
  ].filter(Boolean).join('\n');
}

export async function runPdfFormTool(name: string, args: Record<string, unknown>): Promise<string> {
  return name === 'pdf_form_fill' ? pdfFormFill(args) : pdfFormFields(args);
}
