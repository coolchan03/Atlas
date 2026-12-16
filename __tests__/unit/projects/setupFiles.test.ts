import { setupFilesFor, writeSetupFiles } from '../../../src/projects/setupFiles';

describe('a new project starts with the files its agent style needs', () => {
  it('a writing project gets a story bible file, and a therapy project gets none', async () => {
    expect(setupFilesFor('writing').map((f) => f.name)).toContain('Story bible.md');

    const written: string[] = [];
    const names = await writeSetupFiles('therapy', async (f) => { written.push(f.name); });
    expect(names).toEqual(written);
    expect(names.some((n) => /bible/i.test(n))).toBe(false);
  });
  it('a business project gets living overview, decisions and action-register documents', () => {
    const files = setupFilesFor('business');
    expect(files.map((f) => f.name)).toEqual(['Business overview.md', 'Business decisions.md', 'Business actions.md']);
    expect(files[0].content).toContain('Ideal clients');
    expect(files[2].content).toContain('Owner | Due date | Status');
  });
});
