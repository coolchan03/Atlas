import { changedPages, staleTerms } from '../../../src/topics/staleIndex';
import type { TermEntry } from '../../../src/topics/termIndex';

describe('stale index check', () => {
  const before = [
    { page: 1, text: 'Intro to the river.' },
    { page: 3, text: 'Tides rise twice a day.' },
    { page: 4, text: 'Old wording about the bridge.' },
  ];
  const after = [
    { page: 1, text: 'Intro to the river.' },
    { page: 3, text: 'Tides rise twice a day.' },
    { page: 4, text: 'New wording about the bridge.' },
    { page: 5, text: 'A page added in the new edition.' },
  ];

  it('finds the pages whose text changed or was added', () => {
    expect(changedPages(before, after)).toEqual([4, 5]);
  });

  it('flags only the index entries that cite a changed page', () => {
    const entries: TermEntry[] = [
      { term: 'tide', kind: 'defined', pages: [3] },
      { term: 'bridge', kind: 'marked', pages: [3, 4] },
      { term: 'river', kind: 'glossary', pages: [1] },
    ];
    expect(staleTerms(entries, changedPages(before, after)).map((e) => e.term)).toEqual(['bridge']);
  });
});
