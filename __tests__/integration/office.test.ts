/**
 * The AI's office tools, called the way the model calls them (through the registry): a document edited by section, a spreadsheet whose
 * formulas are worked out and chained, and a slide deck that is changed slide by slide. Real store and engine; no fakes but storage.
 */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { call: async (name: string, args: object) => tools.callTool(name, args), store: require('../../src/artifacts/store').useArtifacts, tools };
}

it('creates a document and changes one section without touching the rest', async () => {
  const { call, store } = setup();
  const made: any = await call('office_create', { kind: 'document', title: 'Plan', content: '# Plan\n\n## Budget\n\nOld numbers.\n\n## Risks\n\nPeople.' });
  expect(made.ok).toBe(true);
  const id = made.result.id;
  expect(made.result.headings).toEqual(['# Plan', '## Budget', '## Risks']);
  const edit: any = await call('office_edit', { id, operation: 'replace_section', heading: 'budget', text: 'New numbers.' });
  expect(edit.ok).toBe(true);
  const text = JSON.parse(store.getState().get(id).data).text;
  expect(text).toContain('## Budget\n\nNew numbers.\n\n## Risks\n\nPeople.');
  expect(text).not.toContain('Old numbers');
  expect(store.getState().get(id).versions).toHaveLength(1); // the earlier text can be restored
  const bad: any = await call('office_edit', { id, operation: 'replace_section', heading: 'Nope', text: 'x' });
  expect(bad.error).toMatch(/There is no heading "Nope"\. The headings are: Plan; Budget; Risks/);
  const count: any = await call('office_edit', { id, operation: 'replace_text', find: 'People', replacement: 'Staff' });
  expect(count.ok).toBe(true);
  const html: any = await call('office_open', { id, format: 'html' });
  expect(html.result.html).toContain('<h2>Risks</h2>');
  expect(html.result.html).not.toContain('<script');
});

it('escapes markup in a document when it is turned into HTML', async () => {
  const { call } = setup();
  const made: any = await call('office_create', { kind: 'document', title: 'Odd', content: '<script>alert(1)</script> **bold**' });
  const html: any = await call('office_open', { id: made.result.id, format: 'html' });
  expect(html.result.html).toContain('&lt;script&gt;');
  expect(html.result.html).toContain('<strong>bold</strong>');
});

it('works out spreadsheet formulas, including chains, and marks a circle instead of looping', async () => {
  const { call } = setup();
  const made: any = await call('office_create', { kind: 'sheet', title: 'Budget', content: 'Item,Cost\nRent,1200\nFood,450.5\nTotal,=SUM(B2:B3)\nWith tax,=B4*1.1' });
  expect(made.result.values[3]).toEqual(['Total', 1650.5]);
  expect(made.result.values[4][1]).toBeCloseTo(1815.55, 6);
  const set: any = await call('office_edit', { id: made.result.id, operation: 'set_cells', cells: { B2: 1300 } });
  expect(set.result.values[3][1]).toBe(1750.5);
  const circle: any = await call('office_edit', { id: made.result.id, operation: 'set_cells', cells: { D1: '=D2', D2: '=D1' } });
  expect(Object.keys(circle.result.errors).sort()).toEqual(['D1', 'D2']);
  const bad: any = await call('office_edit', { id: made.result.id, operation: 'set_cells', cells: { ZZ99: 1 } });
  expect(bad.error).toMatch(/not a cell/);
  const csv: any = await call('office_open', { id: made.result.id, format: 'csv' });
  expect(csv.result.csv.split('\n')[3]).toBe('Total,1750.5,,'); // the sheet is four columns wide because of D1 and D2
});

it('builds a deck from an outline and changes it slide by slide', async () => {
  const { call } = setup();
  const made: any = await call('office_create', { kind: 'slides', title: 'Pitch', content: '# Pitch\n\n## Problem\n- Slow\n- Costly\n\n## Plan\n- Build it' });
  const id = made.result.id;
  expect(made.result.outline).toContain('Problem');
  const added: any = await call('office_edit', { id, operation: 'add_slide', slideTitle: 'Ask', bullets: ['Funding'] });
  expect(added.result.outline).toMatch(/Ask[\s\S]*Thank You/); // goes before the closing slide
  const edited: any = await call('office_edit', { id, operation: 'edit_slide', position: 2, slideTitle: 'The problem' });
  expect(edited.result.outline).toContain('The problem');
  expect(edited.result.outline).toContain('- Slow'); // bullets kept
  const gone: any = await call('office_edit', { id, operation: 'remove_slide', position: 9 });
  expect(gone.error).toMatch(/There is no slide 9/);
});

it('lists saved items, refuses a wrong kind of edit and an unknown id', async () => {
  const { call } = setup();
  await call('office_create', { kind: 'document', title: 'Alpha notes', content: 'x' });
  const sheet: any = await call('office_create', { kind: 'sheet', title: 'Beta sheet' });
  expect(((await call('office_list', { kind: 'sheet' })) as any).result).toHaveLength(1);
  expect(((await call('office_list', { text: 'alpha' })) as any).result[0].title).toBe('Alpha notes');
  expect(((await call('office_edit', { id: sheet.result.id, operation: 'append', text: 'x' })) as any).error).toMatch(/For a sheet/);
  expect(((await call('office_open', { id: 'nope' })) as any).error).toMatch(/no document, sheet or deck/);
});

it('is found when the model looks for a way to write a document', async () => {
  const { tools } = setup();
  expect(tools.findTools('write a budget spreadsheet').map((s: any) => s.name)).toContain('office_create');
});

describe('export', () => {
  async function withFiles() {
    jest.resetModules();
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    RNFS.ExternalDirectoryPath = '/ext';
    const tools = require('../../src/aitools/registry');
    tools.resetToolGuards();
    return { RNFS, call: (name: string, args: object): Promise<any> => tools.callTool(name, args, { confirm: async () => true }) };
  }
  it('saves a sheet as CSV and a document as Markdown, HTML and Word, in the workspace', async () => {
    const { RNFS, call } = await withFiles();
    const sheet = await call('office_create', { kind: 'sheet', title: 'Budget', content: 'a,b\n1,=A2+1' });
    expect((await call('office_export', { id: sheet.result.id, format: 'csv' })).result.saved).toBe('Budget.csv');
    expect(await RNFS.readFile('/ext/Workspace/Budget.csv', 'utf8')).toBe('a,b\n1,2\n');
    const doc = await call('office_create', { kind: 'document', title: 'Plan', content: '# Plan\n\nText & more' });
    await call('office_export', { id: doc.result.id, format: 'md' });
    expect(await RNFS.readFile('/ext/Workspace/Plan.md', 'utf8')).toBe('# Plan\n\nText & more');
    await call('office_export', { id: doc.result.id, format: 'html' });
    expect(await RNFS.readFile('/ext/Workspace/Plan.html', 'utf8')).toContain('Text &amp; more');
    const word = await call('office_export', { id: doc.result.id, format: 'docx' });
    expect(word.result.saved).toBe('Plan.docx');
    expect(await RNFS.exists('/ext/Workspace/Plan.docx')).toBe(true);
  });
  it('refuses a format the kind cannot be saved as, and asks first', async () => {
    const { call } = await withFiles();
    const sheet = await call('office_create', { kind: 'sheet', title: 'S', content: 'a' });
    expect((await call('office_export', { id: sheet.result.id, format: 'docx' })).error).toMatch(/A sheet can be saved as: csv/);
    expect((await call('office_export', { id: 'nope', format: 'csv' })).error).toMatch(/no document, sheet or deck/);
    const tools = require('../../src/aitools/registry');
    expect((await tools.callTool('office_export', { id: sheet.result.id, format: 'csv' })).error).toMatch(/needs the person's permission/);
  });
});
