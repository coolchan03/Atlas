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
    const reply: string = await editSpreadsheet(original, [{ cell: 'B1', value: 12 }, { cell: 'B3', value: '=SUM(B1:B2)' }], 1);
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

    expect(await editSpreadsheet(original, [{ cell: 'B0', value: 1 }], 1)).toMatch(/Nothing was changed\. Cell 1 has no valid reference/);
    expect(await editSpreadsheet(original, [{ cell: 'A1', value: 1 }], 4)).toMatch(/no worksheet number 4/);
    expect(await editSpreadsheet(`${RNFS.DocumentDirectoryPath}/a.csv`, [{ cell: 'A1', value: 1 }], 1)).toMatch(/Only Excel/);
    expect(await RNFS.exists(`${RNFS.DocumentDirectoryPath}/budget (edited).xlsx`)).toBe(false);
  });
});
