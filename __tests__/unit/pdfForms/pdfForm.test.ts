import { PDFDocument } from 'pdf-lib';
import { fieldLines, fillFields, flattenForm, listFields, loadPdf } from '../../../src/pdfForms/pdfForm';
import { filledPath, parseValues } from '../../../src/pdfForms/pdfFormTool';
import { changedValues } from '../../../src/pdfForms/PdfFormScreen';

async function sampleForm(): Promise<string> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  const form = doc.getForm();
  form.createTextField('Full name').addToPage(page, { x: 10, y: 350, width: 200, height: 20 });
  const zip = form.createTextField('Zip');
  zip.setMaxLength(5);
  zip.addToPage(page, { x: 10, y: 320, width: 100, height: 20 });
  form.createCheckBox('Newsletter').addToPage(page, { x: 10, y: 290, width: 15, height: 15 });
  const size = form.createRadioGroup('Size');
  size.addOptionToPage('Small', page, { x: 10, y: 260, width: 15, height: 15 });
  size.addOptionToPage('Large', page, { x: 40, y: 260, width: 15, height: 15 });
  const color = form.createDropdown('Color');
  color.addOptions(['Red', 'Blue']);
  color.addToPage(page, { x: 10, y: 230, width: 100, height: 20 });
  const locked = form.createTextField('Office use');
  locked.enableReadOnly();
  locked.addToPage(page, { x: 10, y: 200, width: 100, height: 20 });
  return doc.saveAsBase64();
}

describe('PDF forms', () => {
  it('lists every field with its kind and options', async () => {
    const fields = listFields(await loadPdf(await sampleForm()));
    expect(fields.map((f) => [f.name, f.kind])).toEqual([
      ['Full name', 'text'], ['Zip', 'text'], ['Newsletter', 'checkbox'], ['Size', 'radio'], ['Color', 'dropdown'], ['Office use', 'text'],
    ]);
    expect(fields[3].options).toEqual(['Small', 'Large']);
    expect(fieldLines(fields)).toContain('"Zip" (text) [max 5 characters]');
  });

  it('fills what it can, says why it skipped the rest, and saves a copy that reads back', async () => {
    const doc = await loadPdf(await sampleForm());
    const result = fillFields(doc, { 'full name': 'Sam Lee', Zip: '123456', Newsletter: 'yes', Size: 'large', Color: 'Green', 'Office use': 'x', Nope: 'y' });
    expect(result.filled).toEqual(['Full name', 'Newsletter', 'Size']);
    const reasons = Object.fromEntries(result.skipped.map((s) => [s.name, s.reason]));
    expect(reasons.Zip).toContain('at most 5');
    expect(reasons.Color).toContain('not one of');
    expect(reasons['Office use']).toContain('read only');
    expect(reasons.Nope).toContain('no field');
    const again = listFields(await loadPdf(await doc.saveAsBase64()));
    expect(again.find((f) => f.name === 'Full name')?.value).toBe('Sam Lee');
    expect(again.find((f) => f.name === 'Newsletter')?.value).toBe('yes');
    expect(again.find((f) => f.name === 'Size')?.value).toBe('Large');
  });

  it('flattens a filled copy so it has no fields left', async () => {
    const doc = await loadPdf(await sampleForm());
    fillFields(doc, { 'Full name': 'Sam' });
    flattenForm(doc);
    expect(listFields(await loadPdf(await doc.saveAsBase64()))).toHaveLength(0);
  });

  it('checks the values and the output name', () => {
    expect(parseValues('{"A": "x", "B": true, "C": 3, "D": ["a", 1]}')).toEqual({ A: 'x', B: true, C: '3', D: ['a', '1'] });
    expect(parseValues('{oops')).toContain('not valid JSON');
    expect(parseValues('[1]')).toContain('JSON object');
    expect(filledPath('/x/tax form.pdf')).toBe('/x/tax form-filled.pdf');
    expect(filledPath('/x/form.PDF')).toBe('/x/form-filled.pdf');
  });

  it('the screen only fills fields that can be filled', () => {
    const fields = [
      { name: 'A', kind: 'text', value: '', readOnly: false, required: false },
      { name: 'Sig', kind: 'signature', value: '', readOnly: false, required: false },
      { name: 'Ro', kind: 'text', value: '', readOnly: true, required: false },
    ] as const;
    expect(changedValues([...fields], { A: 'x', Sig: 'me', Ro: 'y' })).toEqual({ A: 'x' });
  });
});
