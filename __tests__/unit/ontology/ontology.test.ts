import { addThing, describeThing, emptyGraph, linkThings, listThings, removeThing, validGraph } from '../../../src/ontology/graph';
import { ontologyAction } from '../../../src/ontology/ontologyTool';

describe('ontology graph', () => {
  it('adds, links both ways and describes', () => {
    let g = addThing(emptyGraph(), { name: 'Mara', kind: 'person', note: 'designer' });
    g = linkThings(g, { from: 'mara', relation: 'Works on', to: 'Lighthouse' });
    expect(g.things).toHaveLength(2);
    expect(describeThing(g, 'Mara')).toContain('Mara works on Lighthouse');
    expect(describeThing(g, 'lighthouse')).toContain('Mara works on Lighthouse');
    expect(linkThings(g, { from: 'Mara', relation: 'works on', to: 'Lighthouse' }).links).toHaveLength(1);
  });

  it('updates a known thing instead of adding a second one', () => {
    let g = addThing(emptyGraph(), { name: 'Mara' });
    g = addThing(g, { name: ' mara ', kind: 'person', note: 'friend' });
    expect(g.things).toHaveLength(1);
    expect(g.things[0]).toMatchObject({ kind: 'person', note: 'friend' });
  });

  it('removes a thing with its links, or one link', () => {
    let g = linkThings(emptyGraph(), { from: 'A', relation: 'knows', to: 'B' });
    g = linkThings(g, { from: 'A', relation: 'likes', to: 'B' });
    expect(removeThing(g, 'A', { relation: 'knows', to: 'B' }).links).toHaveLength(1);
    const gone = removeThing(g, 'B');
    expect(gone.links).toHaveLength(0);
    expect(listThings(gone)).toContain('A (thing, 0 links)');
  });

  it('refuses a self link and an empty relation', () => {
    expect(() => linkThings(emptyGraph(), { from: 'A', relation: 'is', to: 'a' })).toThrow('itself');
    expect(() => linkThings(emptyGraph(), { from: 'A', relation: ' ', to: 'B' })).toThrow('relation');
  });

  it('drops malformed saved data and links to missing things', () => {
    const g = validGraph({ things: [{ id: 'a', name: 'A', kind: 'robot' }, null], links: [{ from: 'a', to: 'zz', relation: 'x' }] });
    expect(g.things).toEqual([{ id: 'a', name: 'A', kind: 'thing', updatedAt: 0 }]);
    expect(g.links).toEqual([]);
    expect(validGraph(undefined)).toEqual({ things: [], links: [] });
  });
});

describe('ontology tool', () => {
  it('runs each action and reports errors as text', () => {
    let r = ontologyAction(emptyGraph(), { action: 'link', name: 'Sam', relation: 'lives in', to: 'Austin' });
    expect(r.reply).toContain('Sam lives in Austin');
    r = ontologyAction(r.graph, { action: 'list' });
    expect(r.reply).toContain('Austin');
    expect(ontologyAction(r.graph, { action: 'about' }).reply).toContain('Give the name');
    expect(ontologyAction(r.graph, { action: 'remove', name: 'Nobody' }).reply).toContain('Nothing called');
    expect(ontologyAction(r.graph, { action: 'fly' , name: 'Sam' }).reply).toContain('Use add');
  });
});
