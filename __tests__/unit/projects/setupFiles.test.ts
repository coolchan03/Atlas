import { setupFilesFor, writeSetupFiles } from '../../../src/projects/setupFiles';

describe('a new project starts with the files its agent style needs', () => {
  it('a writing project gets a story bible file, and a therapy project gets none', async () => {
    expect(setupFilesFor('writing').map((f) => f.name)).toContain('Story bible.md');

    const written: string[] = [];
    const names = await writeSetupFiles('therapy', async (f) => { written.push(f.name); });
    expect(names).toEqual(written);
    expect(names.some((n) => /bible/i.test(n))).toBe(false);
  });
});
