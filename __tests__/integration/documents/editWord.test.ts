import { installNativeBoundary } from '../../harness/nativeBoundary';
import { approveEditedCopy, declineEditedCopy } from '../../harness/approveEditedCopy';

describe('edit a Word document', () => {
  afterEach(() => jest.restoreAllMocks());

  it('saves an edited copy beside the original and leaves the original as it was', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { writeDocx } = require('../../../src/services/docxExport');
    const { extractOffice } = require('../../../src/services/officeExtract');
    const { editWordDocument } = require('../../../src/documents/documentEdit');

    const original: string = await writeDocx('Lease notes', '# Terms\nRent is due on the 1st.\n- Pets: no\n- Smoking: no');
    const home = `${RNFS.DocumentDirectoryPath}/lease.docx`;
    await RNFS.copyFile(original, home);

    const prompts = approveEditedCopy();
    const reply: string = await editWordDocument(home, [{ old: 'Pets: no', new: 'Pets: cats only' }]);
    expect(prompts[0].message).toContain('Replace “Pets: no” with “Pets: cats only”');
    expect(reply).toContain('lease (edited).docx');
    expect(reply).toContain('original is unchanged');

    const copy: string = await extractOffice(`${RNFS.DocumentDirectoryPath}/lease (edited).docx`, '.docx', 10000);
    expect(copy).toContain('Pets: cats only');
    expect(copy).toContain('Smoking: no');
    expect(await extractOffice(home, '.docx', 10000)).toContain('Pets: no');
  });

  it('preserves an earlier edited copy instead of silently overwriting it', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { writeDocx } = require('../../../src/services/docxExport');
    const { extractOffice } = require('../../../src/services/officeExtract');
    const { editWordDocument } = require('../../../src/documents/documentEdit');
    const built: string = await writeDocx('Notes', 'Alpha stays here.');
    const home = `${RNFS.DocumentDirectoryPath}/notes.docx`;
    const previous = `${RNFS.DocumentDirectoryPath}/notes (edited).docx`;
    await RNFS.copyFile(built, home);
    await RNFS.writeFile(previous, 'previous edited copy', 'utf8');

    approveEditedCopy();
    const reply: string = await editWordDocument(home, [{ old: 'Alpha', new: 'Beta' }]);

    expect(reply).toContain('notes (edited 2).docx');
    expect(await RNFS.readFile(previous, 'utf8')).toBe('previous edited copy');
    expect(await extractOffice(`${RNFS.DocumentDirectoryPath}/notes (edited 2).docx`, '.docx', 10000)).toContain('Beta stays here.');
  });

  it('does not save an edit the person declines', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { writeDocx } = require('../../../src/services/docxExport');
    const { editWordDocument } = require('../../../src/documents/documentEdit');
    const built: string = await writeDocx('Notes', 'Alpha stays here.');
    const home = `${RNFS.DocumentDirectoryPath}/notes.docx`;
    await RNFS.copyFile(built, home);

    const prompts = declineEditedCopy();
    const reply: string = await editWordDocument(home, [{ old: 'Alpha', new: 'Beta' }]);

    expect(prompts[0].message).toContain('Replace “Alpha” with “Beta”');
    expect(reply).toContain('declined');
    expect(await RNFS.exists(`${RNFS.DocumentDirectoryPath}/notes (edited).docx`)).toBe(false);
  });

  it('changes nothing when an edit does not match once, and says which edit failed', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { writeDocx } = require('../../../src/services/docxExport');
    const { editWordDocument, runDocumentEditTool } = require('../../../src/documents/documentEdit');
    const built: string = await writeDocx('Notes', 'Alpha beta.\nAlpha gamma.');
    const home = `${RNFS.DocumentDirectoryPath}/notes.docx`;
    await RNFS.copyFile(built, home);

    expect(await editWordDocument(home, [{ old: 'Alpha', new: 'Omega' }])).toMatch(/Nothing was changed\. Edit 1 matched 2 places/);
    expect(await editWordDocument(home, [{ old: 'Delta', new: 'Omega' }])).toMatch(/did not match/);
    expect(await editWordDocument(home, [])).toMatch(/No edits or additions were given/);
    expect(await editWordDocument(`${RNFS.DocumentDirectoryPath}/a.pdf`, [{ old: 'a', new: 'b' }])).toMatch(/Only Word/);
    await expect(runDocumentEditTool({})).rejects.toThrow('Missing required parameter: path');
    expect(await RNFS.exists(`${RNFS.DocumentDirectoryPath}/notes (edited).docx`)).toBe(false);
  });

  it('keeps the look: run formatting, other files in the package, and text split across runs', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { zip } = require('react-native-zip-archive');
    const { safeUnzip } = require('../../../src/utils/safeExtract');
    const { editWordDocument } = require('../../../src/documents/documentEdit');
    const src = `${RNFS.CachesDirectoryPath}/styled-src`;
    const bold = '<w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:color w:val="1F3864"/></w:rPr>';
    const doc = '<?xml version="1.0"?><w:document xmlns:w="w"><w:body>'
      + `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r>${bold}<w:t>Quarterly report</w:t></w:r></w:p>`
      + '<w:p><w:r><w:t xml:space="preserve">Sales rose by </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>twelve</w:t></w:r><w:r><w:t xml:space="preserve"> percent.</w:t></w:r></w:p>'
      + '<w:p><w:r><w:drawing>PICTURE</w:drawing></w:r></w:p><w:sectPr><w:pgSz w:w="11906"/></w:sectPr></w:body></w:document>';
    await RNFS.mkdir(`${src}/word/media`);
    await RNFS.writeFile(`${src}/word/document.xml`, doc, 'utf8');
    await RNFS.writeFile(`${src}/word/media/image1.png`, 'PNGDATA', 'utf8');
    await RNFS.writeFile(`${src}/[Content_Types].xml`, '<Types/>', 'utf8');
    const home = `${RNFS.DocumentDirectoryPath}/report.docx`;
    await zip(src, home);

    approveEditedCopy();
    const reply: string = await editWordDocument(home, [
      { old: 'Quarterly report', new: 'Yearly report' },
      { old: 'rose by twelve percent', new: 'rose by 15 percent' },
    ], [{ after: 'percent.', text: 'Costs stayed flat.' }]);
    expect(reply).toContain('Fonts, pictures, tables and layout are kept');

    const out = `${RNFS.CachesDirectoryPath}/styled-out`;
    await safeUnzip(`${RNFS.DocumentDirectoryPath}/report (edited).docx`, out);
    const xml: string = await RNFS.readFile(`${out}/word/document.xml`, 'utf8');
    expect(xml).toContain(`<w:r>${bold}<w:t xml:space="preserve">Yearly report</w:t></w:r>`);
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>');
    expect(xml).toContain('<w:t xml:space="preserve">Sales rose by 15 percent</w:t>');
    expect(xml).toContain('<w:t xml:space="preserve">.</w:t>');
    expect(xml).not.toContain('twelve');
    expect(xml).toContain('<w:t xml:space="preserve">Costs stayed flat.</w:t>');
    expect(xml.indexOf('Costs stayed flat.')).toBeLessThan(xml.indexOf('PICTURE'));
    expect(xml).toContain('<w:drawing>PICTURE</w:drawing>');
    expect(xml).toContain('<w:pgSz w:w="11906"/>');
    expect(await RNFS.readFile(`${out}/word/media/image1.png`, 'utf8')).toBe('PNGDATA');
  });
});
