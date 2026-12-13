import { installNativeBoundary } from '../../harness/nativeBoundary';

describe('edit a Word document', () => {
  it('saves an edited copy beside the original and leaves the original as it was', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { writeDocx } = require('../../../src/services/docxExport');
    const { extractOffice } = require('../../../src/services/officeExtract');
    const { editWordDocument } = require('../../../src/documents/documentEdit');

    const original: string = await writeDocx('Lease notes', '# Terms\nRent is due on the 1st.\n- Pets: no\n- Smoking: no');
    const home = `${RNFS.DocumentDirectoryPath}/lease.docx`;
    await RNFS.copyFile(original, home);

    const reply: string = await editWordDocument(home, [{ old: 'Pets: no', new: 'Pets: cats only' }]);
    expect(reply).toContain('lease (edited).docx');
    expect(reply).toContain('original is unchanged');

    const copy: string = await extractOffice(`${RNFS.DocumentDirectoryPath}/lease (edited).docx`, '.docx', 10000);
    expect(copy).toContain('Pets: cats only');
    expect(copy).toContain('Smoking: no');
    expect(await extractOffice(home, '.docx', 10000)).toContain('Pets: no');
  });

  it('changes nothing when an edit does not match once, and says which edit failed', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { writeDocx } = require('../../../src/services/docxExport');
    const { editWordDocument, runDocumentEditTool } = require('../../../src/documents/documentEdit');
    const built: string = await writeDocx('Notes', 'Alpha beta.\nAlpha gamma.');
    const home = `${RNFS.DocumentDirectoryPath}/notes.docx`;
    await RNFS.copyFile(built, home);

    expect(await editWordDocument(home, [{ old: 'Alpha', new: 'Omega' }])).toMatch(/Nothing was changed\. Edit 1 matched more than once/);
    expect(await editWordDocument(home, [{ old: 'Delta', new: 'Omega' }])).toMatch(/did not match/);
    expect(await editWordDocument(home, [])).toMatch(/No edits were given/);
    expect(await editWordDocument(`${RNFS.DocumentDirectoryPath}/a.pdf`, [{ old: 'a', new: 'b' }])).toMatch(/Only Word/);
    await expect(runDocumentEditTool({})).rejects.toThrow('Missing required parameter: path');
    expect(await RNFS.exists(`${RNFS.DocumentDirectoryPath}/notes (edited).docx`)).toBe(false);
  });
});
