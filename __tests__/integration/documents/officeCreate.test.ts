import { installNativeBoundary } from '../../harness/nativeBoundary';
import { columnLetters, readSheets, readSlides, sheetNames, xlsxParts } from '../../../src/documents/officeCreate';

describe('making new Office files', () => {
  it('names columns and sheets the way Excel does', () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnLetters)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
    expect(sheetNames(['Q1/Q2', 'Sales', 'sales', ''])).toEqual(['Q1 Q2', 'Sales', 'sales (2)', 'Sheet4']);
  });

  it('keeps numbers as numbers, formulas as formulas, and a bold header row', () => {
    const sheets = readSheets({ rows: [['Item', 'Cost'], ['Rent', '1200'], ['Food', 310.5], ['Total', '=SUM(B2:B3)']] });
    const xml = xlsxParts(sheets)['xl/worksheets/sheet1.xml'];
    expect(xml).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Item</t></is></c>');
    expect(xml).toContain('<c r="B2"><v>1200</v></c>');
    expect(xml).toContain('<c r="B3"><v>310.5</v></c>');
    expect(xml).toContain('<c r="B4"><f>SUM(B2:B3)</f></c>');
    expect(xml).toContain('state="frozen"');
  });

  it('keeps ZIP codes, long account numbers and stray control characters from breaking the sheet', () => {
    const xml = xlsxParts(readSheets({ header: false, rows: [['02134', '1234567890123456', '-0.5', 'a\u0007b']] }), false)['xl/worksheets/sheet1.xml'];
    expect(xml).toContain('<t xml:space="preserve">02134</t>');
    expect(xml).toContain('<t xml:space="preserve">1234567890123456</t>');
    expect(xml).toContain('<c r="C1"><v>-0.5</v></c>');
    expect(xml).toContain('<t xml:space="preserve">ab</t>');
  });

  it('reads slides, giving a title slide first and content slides after', () => {
    const slides = readSlides([{ title: 'Plan' }, { title: 'Steps', bullets: ['One', 'Two'] }, { layout: 'stat', title: '42%', subtitle: 'growth' }, {}]);
    expect(slides.map((s) => s.layout)).toEqual(['title', 'bullets', 'stat']);
  });

  it('saves a Word document, a workbook and a deck in the workspace, and they read back', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { runOfficeCreateTool } = require('../../../src/documents/officeCreate');
    const { extractOffice } = require('../../../src/services/officeExtract');
    const { resolvePath } = require('../../../src/atlasTools/deviceTools');

    const doc: string = await runOfficeCreateTool('create_document', { title: 'Trip plan', content: '# Trip plan\nPack on **Friday**.\n- Tickets\n- Passport' });
    expect(doc).toMatch(/^Made the Word document: .*Trip plan\.docx\.$/);
    const docText: string = await extractOffice(await resolvePath('Trip plan.docx'), '.docx', 10000);
    expect(docText).toContain('Pack on');
    expect(docText).toContain('Passport');

    const book: string = await runOfficeCreateTool('create_spreadsheet', { title: 'Budget', sheets: [{ name: 'May', rows: [['Item', 'Cost'], ['Rent', 1200]] }] });
    expect(book).toContain('Budget.xlsx');
    const bookText: string = await extractOffice(await resolvePath('Budget.xlsx'), '.xlsx', 10000);
    expect(bookText).toContain('Rent');
    expect(bookText).toContain('1200');

    const deck: string = await runOfficeCreateTool('create_presentation', { title: 'Pitch', style: 'ocean', slides: [{ title: 'Atlas' }, { title: 'Why', bullets: ['Fast', 'Private'] }] });
    expect(deck).toContain('PowerPoint deck of 2 slides');
    const deckText: string = await extractOffice(await resolvePath('Pitch.pptx'), '.pptx', 10000);
    expect(deckText).toContain('Private');

    expect(await runOfficeCreateTool('create_spreadsheet', { title: 'Empty', sheets: [] })).toMatch(/^Nothing was made/);
    expect(await RNFS.exists(await resolvePath('Empty.xlsx'))).toBe(false);
  });
});
