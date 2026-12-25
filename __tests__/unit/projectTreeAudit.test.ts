/** Audit E05/E10: projects nested at any depth have a readable trail, searchable names, counts and a tested pane layout. */
import { folderCounts, projectPath, projectPathNames, searchProjects } from '../../src/stores/projectTree';
import { PROJECT_SPLIT_MIN_WIDTH, projectPaneLayout } from '../../src/projects/projectLayout';

interface TestProject { id: string; name: string; parentId?: string; description?: string }

const projects: TestProject[] = [
  { id: 'business', name: 'Business' },
  { id: 'acme', name: 'Acme Ltd', parentId: 'business', description: 'Tax and books' },
  { id: 'acme-2026', name: 'Tax 2026', parentId: 'acme' },
  { id: 'acme-bank', name: 'Bank statements', parentId: 'acme-2026' },
  { id: 'personal', name: 'Personal' },
];

describe('project paths and nested folders (audit E05)', () => {
  it('lists the folders from the top level down to the project, and handles missing or looping parents', () => {
    expect(projectPath(projects, 'acme-bank').map((p) => p.name)).toEqual(['Business', 'Acme Ltd', 'Tax 2026', 'Bank statements']);
    expect(projectPathNames(projects, 'acme-bank')).toEqual(['Business', 'Acme Ltd', 'Tax 2026', 'Bank statements']);
    expect(projectPath(projects, 'personal').map((p) => p.id)).toEqual(['personal']);
    expect(projectPath(projects, 'missing')).toEqual([]);
    const orphan: TestProject[] = [{ id: 'x', name: 'Orphan', parentId: 'gone' }];
    expect(projectPath(orphan, 'x').map((p) => p.name)).toEqual(['Orphan']);
    const loop: TestProject[] = [{ id: 'a', name: 'A', parentId: 'b' }, { id: 'b', name: 'B', parentId: 'a' }];
    expect(projectPath(loop, 'a').length).toBeLessThanOrEqual(2);
  });

  it('counts projects inside a folder at every depth', () => {
    expect(folderCounts(projects, 'business')).toEqual({ children: 1, descendants: 3 });
    expect(folderCounts(projects, 'acme')).toEqual({ children: 1, descendants: 2 });
    expect(folderCounts(projects, 'personal')).toEqual({ children: 0, descendants: 0 });
  });

  it('finds nested projects in closed folders by name, description or folder trail, with their path', () => {
    expect(searchProjects(projects, 'bank')).toEqual([
      { project: projects[3], path: ['Business', 'Acme Ltd', 'Tax 2026', 'Bank statements'], depth: 3 },
    ]);
    const acmeHits = searchProjects(projects, 'ACME');
    expect(acmeHits.map((hit) => hit.project.id)).toEqual(['acme', 'acme-2026', 'acme-bank']);
    expect(acmeHits.map((hit) => hit.depth)).toEqual([1, 2, 3]);
    // 'Acme Ltd' matches too: its description says "Tax and books" and its trail includes Acme.
    expect(searchProjects(projects, 'tax acme').map((hit) => hit.project.id)).toEqual(['acme', 'acme-2026', 'acme-bank']);
    expect(searchProjects(projects, 'bank acme').map((hit) => hit.project.id)).toEqual(['acme-bank']);
    expect(searchProjects(projects, 'tax and books').map((hit) => hit.project.id)).toEqual(['acme']);
    expect(searchProjects(projects, 'nothing here')).toEqual([]);
    expect(searchProjects(projects, '   ')).toEqual([]);
  });

  it('keeps unnamed records readable in paths and search', () => {
    const unnamed: TestProject[] = [{ id: 'root', name: '' }, { id: 'child', name: 'Child', parentId: 'root' }];
    expect(projectPathNames(unnamed, 'child')).toEqual(['Untitled project', 'Child']);
    expect(searchProjects(unnamed, 'untitled child').map((hit) => hit.project.id)).toEqual(['child']);
    expect(searchProjects(unnamed, 'untitled').map((hit) => hit.project.id)).toEqual(['root', 'child']);
  });
});

describe('foldable, phone and desktop pane layout (audit E10)', () => {
  it('shows only the list on narrow phones and half-open foldables', () => {
    for (const width of [320, 360, 500, 600, PROJECT_SPLIT_MIN_WIDTH - 1]) {
      const layout = projectPaneLayout(width);
      expect(layout.split).toBe(false);
      expect(layout.previewWidth).toBe(0);
      expect(layout.listWidth).toBe(width);
    }
    expect(projectPaneLayout(320).layoutClass).toBe('compact');
    expect(projectPaneLayout(600).layoutClass).toBe('medium');
  });

  it('splits into a list and a readable preview once the room allows it, capped on very wide screens', () => {
    const justEnough = projectPaneLayout(PROJECT_SPLIT_MIN_WIDTH);
    expect(justEnough.split).toBe(true);
    expect(justEnough.listWidth).toBeGreaterThanOrEqual(420);
    expect(justEnough.previewWidth).toBeGreaterThanOrEqual(320);
    expect(justEnough.listWidth + justEnough.previewWidth).toBeLessThanOrEqual(PROJECT_SPLIT_MIN_WIDTH);

    const desktop = projectPaneLayout(1400);
    expect(desktop.split).toBe(true);
    expect(desktop.layoutClass).toBe('expanded');
    expect(desktop.listWidth).toBe(520);
    expect(desktop.previewWidth).toBe(1400 - 520 - 16);

    // Layout follows the room in a split pane, while the class follows the window.
    const narrowPane = projectPaneLayout(500, 1400);
    expect(narrowPane.split).toBe(false);
    expect(narrowPane.layoutClass).toBe('expanded');
    expect(projectPaneLayout(Number.NaN, 800)).toMatchObject({ split: false, listWidth: 0, previewWidth: 0 });
  });
});
