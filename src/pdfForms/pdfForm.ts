/**
 * Reads and fills the fields of a PDF form (an AcroForm), on the PDF's bytes. The original is never changed: filling returns
 * a new document. Signature fields are never filled, because a signature is the person's to add. A field that cannot take the
 * given value is skipped with the reason, so nothing is filled with a guess.
 */
import { PDFCheckBox, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFSignature, PDFTextField, type PDFField } from 'pdf-lib';

export type FieldKind = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'list' | 'signature' | 'button';
export interface FieldInfo {
  name: string;
  kind: FieldKind;
  value: string;
  options?: string[];
  readOnly: boolean;
  required: boolean;
  multiline?: boolean;
  maxLength?: number;
}
export type FieldValue = string | boolean | string[];

function kindOf(f: PDFField): FieldKind {
  if (f instanceof PDFTextField) return 'text';
  if (f instanceof PDFCheckBox) return 'checkbox';
  if (f instanceof PDFRadioGroup) return 'radio';
  if (f instanceof PDFDropdown) return 'dropdown';
  if (f instanceof PDFOptionList) return 'list';
  if (f instanceof PDFSignature) return 'signature';
  return 'button';
}

function describe(f: PDFField): FieldInfo {
  const base = { name: f.getName(), readOnly: f.isReadOnly(), required: f.isRequired() };
  if (f instanceof PDFTextField) {
    const maxLength = f.getMaxLength();
    return { ...base, kind: 'text', value: f.getText() ?? '', multiline: f.isMultiline(), ...(maxLength !== undefined ? { maxLength } : {}) };
  }
  if (f instanceof PDFCheckBox) return { ...base, kind: 'checkbox', value: f.isChecked() ? 'yes' : 'no' };
  if (f instanceof PDFRadioGroup) return { ...base, kind: 'radio', value: f.getSelected() ?? '', options: f.getOptions() };
  if (f instanceof PDFDropdown) return { ...base, kind: 'dropdown', value: f.getSelected().join(', '), options: f.getOptions() };
  if (f instanceof PDFOptionList) return { ...base, kind: 'list', value: f.getSelected().join(', '), options: f.getOptions() };
  return { ...base, kind: kindOf(f), value: '' };
}

/** Every field of the form, in the order the PDF lists them. A PDF without a form has none. */
export function listFields(doc: PDFDocument): FieldInfo[] {
  return doc.getForm().getFields().map(describe);
}

const YES = /^(yes|y|true|on|1|x|checked|ticked)$/i;
const NO = /^(no|n|false|off|0|unchecked|)$/i;

/** The option a value names, matched without regard to case or spaces at the ends. */
function matchOption(options: string[], wanted: string): string | undefined {
  const w = wanted.trim().toLowerCase();
  return options.find((o) => o.trim().toLowerCase() === w);
}

function fillChoice(f: PDFDropdown | PDFOptionList | PDFRadioGroup, value: FieldValue): string | null {
  const options = f.getOptions();
  const wanted = Array.isArray(value) ? value : [String(value)];
  const picked = wanted.map((w) => matchOption(options, w));
  if (picked.some((p) => p === undefined)) return `"${wanted.join(', ')}" is not one of: ${options.join(', ')}`;
  if (f instanceof PDFRadioGroup) { f.select(picked[0] as string); return null; }
  if (picked.length > 1 && f instanceof PDFDropdown && !f.isMultiselect()) return 'this list takes one choice';
  f.select(picked as string[]);
  return null;
}

/** Puts one value in one field. Returns why it could not, or null when it is filled. */
function fillOne(f: PDFField, value: FieldValue): string | null {
  if (f instanceof PDFSignature) return 'signature fields are yours to sign';
  if (f.isReadOnly()) return 'the field is read only';
  if (f instanceof PDFTextField) {
    const text = Array.isArray(value) ? value.join(', ') : String(value);
    const max = f.getMaxLength();
    if (max !== undefined && text.length > max) return `the field takes at most ${max} characters`;
    f.setText(text);
    return null;
  }
  if (f instanceof PDFCheckBox) {
    const v = typeof value === 'boolean' ? value : YES.test(String(value).trim()) ? true : NO.test(String(value).trim()) ? false : null;
    if (v === null) return `"${String(value)}" is not yes or no`;
    if (v) f.check(); else f.uncheck();
    return null;
  }
  if (f instanceof PDFRadioGroup || f instanceof PDFDropdown || f instanceof PDFOptionList) return fillChoice(f, value);
  return 'buttons cannot be filled';
}

export interface FillResult { filled: string[]; skipped: Array<{ name: string; reason: string }> }

/**
 * Fills the named fields. Names are matched exactly first, then without regard to case. Text in a script the standard PDF font
 * cannot draw is kept in the field, and the viewer draws it; only the stored picture of the field is left to the viewer then.
 */
export function fillFields(doc: PDFDocument, values: Record<string, FieldValue>): FillResult {
  const form = doc.getForm();
  const fields = form.getFields();
  const result: FillResult = { filled: [], skipped: [] };
  for (const [name, value] of Object.entries(values)) {
    const field = fields.find((f) => f.getName() === name) ?? fields.find((f) => f.getName().toLowerCase() === name.toLowerCase());
    if (!field) { result.skipped.push({ name, reason: 'there is no field with this name' }); continue; }
    let reason: string | null;
    try { reason = fillOne(field, value); } catch (e) { reason = e instanceof Error ? e.message : String(e); }
    if (reason) result.skipped.push({ name, reason }); else result.filled.push(field.getName());
  }
  try { form.updateFieldAppearances(); } catch { /* the viewer draws the fields instead; the values are saved either way */ }
  return result;
}

/** Turns the filled fields into plain page content, so the copy can no longer be edited. Signature fields stay as they are. */
export function flattenForm(doc: PDFDocument): void {
  doc.getForm().flatten();
}

export async function loadPdf(base64: string): Promise<PDFDocument> {
  return PDFDocument.load(base64, { updateMetadata: false });
}

/** One line per field, for the model and the screen. */
export function fieldLines(fields: FieldInfo[]): string {
  if (!fields.length) return 'This PDF has no form fields to fill.';
  return fields.map((f) => {
    const extra = [f.options ? `options: ${f.options.join(' | ')}` : '', f.required ? 'required' : '', f.readOnly ? 'read only' : '', f.maxLength ? `max ${f.maxLength} characters` : '']
      .filter(Boolean).join('; ');
    return `- "${f.name}" (${f.kind})${f.value ? ` = ${f.value}` : ''}${extra ? ` [${extra}]` : ''}`;
  }).join('\n');
}
