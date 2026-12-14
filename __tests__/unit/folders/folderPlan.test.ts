import { planTidy, folderSummary, stem, parseTopicPlan, DUPLICATES } from '../../../src/folders/folderPlan';

const f = (name: string, size = 100, isDir = false) => ({ name, size, isDir });

describe('folder tidy-up plans', () => {
  it('sorts top-level files by kind and leaves folders and unknown files alone', () => {
    const moves = planTidy([f('Invoices', 0, true), f('report.pdf'), f('photo.JPG'), f('setup.exe'), f('notes.xyz')]);
    expect(moves.map((m) => m.to).sort()).toEqual(['Documents/report.pdf', 'Installers/setup.exe', 'Pictures/photo.JPG']);
  });

  it('puts copies with the same name and size into Possible duplicates, never deleting', () => {
    expect(stem('Report (1).pdf')).toBe('report.pdf');
    expect(stem('Report - Copy.pdf')).toBe('report.pdf');
    const moves = planTidy([f('Report.pdf', 500), f('Report (1).pdf', 500), f('Report (2).pdf', 999)]);
    expect(moves.find((m) => m.from === 'Report (1).pdf')!.to).toBe(`${DUPLICATES}/Report (1).pdf`);
    expect(moves.find((m) => m.from === 'Report (2).pdf')!.to).toBe('Documents/Report (2).pdf');
  });

  it('summarises the folder by kind', () => {
    const lines = folderSummary([f('a.pdf', 2e6), f('b.png', 1e3), f('Sub', 0, true)]);
    expect(lines[0]).toBe('2 files and 1 folders at the top level.');
    expect(lines[1]).toBe('Documents: 1 (2.0 MB)');
  });

  it('keeps only known names and safe folder names from an AI grouping', () => {
    const reply = '{"folders":{"Smith LLC":["a.pdf","ghost.pdf"],"../etc":["b.pdf"],"Taxes 2025":["b.pdf","a.pdf"]}}';
    const moves = parseTopicPlan(reply, ['a.pdf', 'b.pdf']);
    expect(moves).toEqual([
      { from: 'a.pdf', to: 'Smith LLC/a.pdf', reason: 'topic: Smith LLC' },
      { from: 'b.pdf', to: 'etc/b.pdf', reason: 'topic: etc' },
    ]);
    expect(parseTopicPlan('no json', ['a.pdf'])).toEqual([]);
  });
});
