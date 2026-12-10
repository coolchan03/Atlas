import { setupFilesFor, safeProjectFolderName } from '../../../src/projects/setupFiles';

describe('project files written at setup', () => {
  it('a school project gets a homework log, and a project name cannot escape its folder', () => {
    const files = setupFilesFor('school', '../../etc/Biology 101');
    expect(files.map((f) => f.path)).toEqual(['etc-Biology-101/start-here.txt', 'etc-Biology-101/homework-log.txt']);
    expect(safeProjectFolderName('   ')).toBe('project');
  });
});
