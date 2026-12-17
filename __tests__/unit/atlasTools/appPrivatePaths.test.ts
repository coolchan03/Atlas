import { isAppPrivatePath } from '../../../src/atlasTools/appPrivatePaths';

const DOCS = '/data/user/0/ai.atlas/files';

describe('app-private storage for file tools', () => {
  it('covers every chat attachment, protected and project documents, recordings and logs', () => {
    for (const p of [
      `${DOCS}/attachments/123_bank statement.pdf`, `${DOCS}/attachments`, `${DOCS}/atlas-protected-docs/p1/notes.md`,
      `${DOCS}/accounting-vault/ledger.json`, `${DOCS}/atlas-project-files/p2/plan.docx`, `${DOCS}/atlas-recordings/call.m4a`,
      `${DOCS}/learning/cycle.json`, `${DOCS}/project_42/doc.txt`, `${DOCS}/offgrid-debug.log`, DOCS, `${DOCS}/`,
    ]) expect(isAppPrivatePath(p, DOCS)).toBe(true);
  });

  it('leaves the workspace, ordinary documents and other folders alone', () => {
    expect(isAppPrivatePath(`${DOCS}/lease.docx`, DOCS)).toBe(false);
    expect(isAppPrivatePath('/storage/emulated/0/Documents/Atlas/attachments/a.txt', DOCS)).toBe(false);
    expect(isAppPrivatePath(`${DOCS}-other/attachments/a.txt`, DOCS)).toBe(false);
    expect(isAppPrivatePath(`${DOCS}/attachments/a.txt`, undefined)).toBe(false);
  });
});
