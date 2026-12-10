import { buildTermIndex } from '../../../src/topics/termIndex';

const filler = 'Ordinary sentence about the ledger and the books. '.repeat(20);

it('maps a defined term to the pages it appears on, and no others', () => {
  const text = [
    `(p. 3) "Depreciation" means the spreading of cost over use. ${filler}`,
    `(p. 4) ${filler}`,
    `(p. 7) Depreciation reduces the book value each year. ${filler}`,
    `(p. 9) Nothing about the subject here. ${filler}`,
  ].join('\n');
  const index = buildTermIndex(text);
  expect(index.find((e) => e.term === 'Depreciation')).toEqual({ term: 'Depreciation', kind: 'defined', pages: [3, 7] });
});
