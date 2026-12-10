import { installNativeBoundary } from '../../harness/nativeBoundary';

describe('document workspace: Word files', () => {
  it('a .docx written and read back has the same text', async () => {
    installNativeBoundary({ fs: true });
    const { writeDocx } = require('../../../src/services/docxExport');
    const { extractOffice } = require('../../../src/services/officeExtract');
    const path: string = await writeDocx('Lease notes', '# Terms\nRent is **due** on the 1st.\n- Pets: no\n- Smoking: no');
    const text: string = await extractOffice(path, '.docx', 10000);
    expect(text).toContain('Terms');
    expect(text).toContain('Rent is due on the 1st.');
    expect(text).toContain('Pets: no');
    expect(text).toContain('Smoking: no');
  });
});
