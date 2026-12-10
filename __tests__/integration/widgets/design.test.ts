import { normalizeDesign, resolveDesign, DEFAULT_DESIGN, MAX_ELEMENTS, type DataSource } from '../../../src/widgets/design';

const sources: DataSource[] = [
  { id: 'nextUp', label: 'Next up', needs: ['schedule'], read: async () => ['09:15 Take pills', '12:00 Call Sam'] },
  { id: 'prs', label: 'Open pull requests', needs: ['github'], read: async () => ['repo #1 Fix login'] },
  { id: 'broken', label: 'Broken', needs: [], read: async () => { throw new Error('offline'); } },
];

describe('widget design', () => {
  it('keeps a valid design and replaces anything out of range or unknown', () => {
    const { design, issues } = normalizeDesign({
      size: 'huge', padding: 999, background: { color: 'red', opacity: 4 },
      elements: [{ kind: 'text', source: 'nextUp', size: 'title', color: '#a7f3d0', align: 'center' }, { kind: 'video' }],
    });
    expect(design.size).toBe(DEFAULT_DESIGN.size);
    expect(design.padding).toBe(24);
    expect(design.background).toEqual({ color: '#000000', opacity: 1 });
    expect(design.elements).toEqual([{ kind: 'text', source: 'nextUp', text: undefined, size: 'title', color: '#A7F3D0', align: 'center' }]);
    expect(issues).toContain('dropped an element of an unknown kind');
  });

  it('caps the number of elements', () => {
    const many = Array.from({ length: MAX_ELEMENTS + 5 }, () => ({ kind: 'divider', color: '#FFFFFF' }));
    expect(normalizeDesign({ elements: many }).design.elements).toHaveLength(MAX_ELEMENTS);
  });

  it('shows a source only when its permission is granted, and says why otherwise', async () => {
    const elements = await resolveDesign(DEFAULT_DESIGN, sources, new Set(['schedule']));
    expect(elements[0]).toEqual({ kind: 'text', text: '09:15 Take pills', size: 'title', color: '#FFFFFF', align: 'start' });
    expect(elements[1]).toEqual({ kind: 'list', items: ['09:15 Take pills', '12:00 Call Sam'], color: '#A7F3D0' });

    const blocked = await resolveDesign({ ...DEFAULT_DESIGN, elements: [{ kind: 'list', source: 'prs', max: 3, color: '#FFFFFF' }] }, sources, new Set());
    expect(blocked).toEqual([{ kind: 'blocked', reason: 'needs permission: github' }]);
  });

  it('reports an unknown source and a source that fails to read, without throwing', async () => {
    const out = await resolveDesign({ ...DEFAULT_DESIGN, elements: [
      { kind: 'text', source: 'nope', size: 'body', color: '#FFFFFF', align: 'start' },
      { kind: 'list', source: 'broken', max: 2, color: '#FFFFFF' },
    ] }, sources, new Set());
    expect(out).toEqual([
      { kind: 'blocked', reason: 'no data source named "nope"' },
      { kind: 'blocked', reason: 'Broken could not be read' },
    ]);
  });
});
