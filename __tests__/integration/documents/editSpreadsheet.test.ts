import { installNativeBoundary } from '../../harness/nativeBoundary';
import { approveEditedCopy } from '../../harness/approveEditedCopy';

const SHEET = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="2"><v>10</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="2"><v>20</v></c></row></sheetData></worksheet>';
const archive = (files: Record<string, string>) => JSON.stringify({ files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString('base64')])) });
const unpack = (raw: string): Record<string, string> => Object.fromEntries(Object.entries(JSON.parse(raw).files as Record<string, string>).map(([k, v]) => [k, Buffer.from(v, 'base64').toString('utf8')]));

describe('edit an Excel spreadsheet', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sets the named cells in a copy, keeps every other part, and leaves the original as it was', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { editSpreadsheet } = require('../../../src/documents/spreadsheetEdit');
    const original = `${RNFS.DocumentDirectoryPath}/budget.xlsx`;
    await RNFS.writeFile(original, archive({ 'xl/worksheets/sheet1.xml': SHEET, 'xl/sharedStrings.xml': '<sst><si><t>Rent</t></si><si><t>Food</t></si></sst>', '[Content_Types].xml': '<Types/>' }), 'utf8');

    const prompts = approveEditedCopy();
    const reply: string = await editSpreadsheet(original, [{ cell: 'B1', value: 12 }, { cell: 'B3', value: '=SUM(B1:B2)' }], { sheet: 1 });
    expect(prompts[0].message).toContain('Set cell B1 to 12');
    expect(reply).toContain('Set 2 cells on worksheet 1');
    expect(reply).toContain('budget (edited).xlsx');

    const copy = unpack(await RNFS.readFile(`${RNFS.DocumentDirectoryPath}/budget (edited).xlsx`, 'utf8'));
    expect(copy['xl/worksheets/sheet1.xml']).toContain('<c r="B1" s="2"><v>12</v></c>');
    expect(copy['xl/worksheets/sheet1.xml']).toContain('<c r="B2" s="2"><v>20</v></c>');
    expect(copy['xl/worksheets/sheet1.xml']).toContain('<c r="B3"><f>SUM(B1:B2)</f></c>');
    expect(copy['xl/sharedStrings.xml']).toContain('Rent');
    expect(unpack(await RNFS.readFile(original, 'utf8'))['xl/worksheets/sheet1.xml']).toBe(SHEET);
  });

  it('changes nothing and says why for a bad cell, a missing worksheet or the wrong file type', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { editSpreadsheet } = require('../../../src/documents/spreadsheetEdit');
    const original = `${RNFS.DocumentDirectoryPath}/budget.xlsx`;
    await RNFS.writeFile(original, archive({ 'xl/worksheets/sheet1.xml': SHEET }), 'utf8');

    expect(await editSpreadsheet(original, [{ cell: 'B0', value: 1 }], { sheet: 1 })).toMatch(/Nothing was changed\. Cell 1 has no valid reference/);
    expect(await editSpreadsheet(original, [{ cell: 'A1', value: 1 }], { sheet: 4 })).toMatch(/no worksheet number 4/);
    expect(await editSpreadsheet(`${RNFS.DocumentDirectoryPath}/a.csv`, [{ cell: 'A1', value: 1 }], { sheet: 1 })).toMatch(/Only Excel/);
    expect(await RNFS.exists(`${RNFS.DocumentDirectoryPath}/budget (edited).xlsx`)).toBe(false);
  });

  it('chooses a worksheet by name and fills whole rows in one call', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { editSpreadsheet } = require('../../../src/documents/spreadsheetEdit');
    const original = `${RNFS.DocumentDirectoryPath}/budget.xlsx`;
    const BOOK = '<workbook><sheets><sheet name="Budget" sheetId="1" r:id="rId1"/><sheet name="Summary" sheetId="2" r:id="rId2"/></sheets></workbook>';
    const RELS = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>';
    const SUMMARY = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>';
    await RNFS.writeFile(original, archive({ 'xl/workbook.xml': BOOK, 'xl/_rels/workbook.xml.rels': RELS, 'xl/worksheets/sheet1.xml': SHEET, 'xl/worksheets/sheet2.xml': SUMMARY }), 'utf8');

    const prompts = approveEditedCopy();
    const reply: string = await editSpreadsheet(original, undefined, { sheet: 'Summary', rows: [{ row: 3, values: ['Total', 30, '=B1+B2'] }] });
    expect(prompts[0].message).toContain('Set cell A3 to "Total"');
    expect(reply).toContain('Set 3 cells on worksheet "Summary"');

    const copy = unpack(await RNFS.readFile(`${RNFS.DocumentDirectoryPath}/budget (edited).xlsx`, 'utf8'));
    expect(copy['xl/worksheets/sheet2.xml']).toContain('<row r="3"><c r="A3" t="inlineStr"><is><t xml:space="preserve">Total</t></is></c><c r="B3"><v>30</v></c><c r="C3"><f>B1+B2</f></c></row>');
    expect(copy['xl/worksheets/sheet1.xml']).toBe(SHEET);

    expect(await editSpreadsheet(original, [{ cell: 'A1', value: 1 }], { sheet: 'Missing' })).toContain('no worksheet named "Missing"');
    expect(await editSpreadsheet(original, undefined, { sheet: 'Summary', rows: [{ row: 1, values: [true] }] })).toContain('Nothing was changed. Row 1, column A needs a text or number value.');
    expect(await editSpreadsheet(original, [], { sheet: 'Summary', rows: [] })).toContain('Nothing was changed. No cells were given.');
  });
});
