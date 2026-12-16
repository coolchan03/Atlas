import { installNativeBoundary } from '../harness/nativeBoundary';
import { approveEditedCopy } from '../harness/approveEditedCopy';

describe('the edit_pdf tool', () => {
  afterEach(() => jest.restoreAllMocks());

  it('saves an edited copy beside the original and leaves the original as it was', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { PDFDocument } = require('pdf-lib');
    const { runPdfEditTool } = require('../../src/pdfEdit/pdfEditTool');
    const { resolvePath } = require('../../src/atlasTools/deviceTools');
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]); doc.addPage([300, 300]);
    const home = await resolvePath('scan.pdf');
    await RNFS.writeFile(home, await doc.saveAsBase64(), 'base64');

    const prompts = approveEditedCopy();
    const reply: string = await runPdfEditTool({ path: 'scan.pdf', steps: [{ op: 'remove', pages: [1] }, { op: 'add_text', page: 1, text: 'Paid', position: 'bottom' }] });
    expect(prompts[0].message).toContain('"op":"remove"');
    expect(prompts[0].message).toContain('"text":"Paid"');
    expect(reply).toContain('scan (edited).pdf');
    expect(reply).toContain('I removed page 1, added text on page 1. The original is unchanged.');
    const copy = await PDFDocument.load(await RNFS.readFile(await resolvePath('scan (edited).pdf'), 'base64'));
    expect(copy.getPageCount()).toBe(1);
    expect((await PDFDocument.load(await RNFS.readFile(home, 'base64'))).getPageCount()).toBe(2);

    expect(await runPdfEditTool({ path: 'scan.pdf', steps: [{ op: 'burn' }] })).toMatch(/not known: burn/);
    expect(await runPdfEditTool({ path: 'scan.pdf', steps: [{ op: 'change_text', old: 'a', new: 'b' }] })).toMatch(/^Nothing was changed\. "a" was not found/); // words change without the phone's reader now, so a missing word says so
    expect(await runPdfEditTool({ path: 'notes.txt', steps: [] })).toMatch(/Only PDF files/);
  });
});
