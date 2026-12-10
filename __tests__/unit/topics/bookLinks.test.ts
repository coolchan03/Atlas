import { linkBooks } from '../../../src/topics/bookLinks';

it('links a term that two books both define, with the pages it is on in each', () => {
  const links = linkBooks([
    { doc: 'Accounting.pdf', terms: [{ term: 'Depreciation', kind: 'defined', pages: [3, 7] }] },
    { doc: 'Finance.pdf', terms: [{ term: 'depreciation', kind: 'glossary', pages: [41] }, { term: 'Equity', kind: 'marked', pages: [2] }] },
  ]);
  expect(links).toEqual([{ kind: 'term', label: 'Depreciation', books: [{ doc: 'Accounting.pdf', pages: [3, 7] }, { doc: 'Finance.pdf', pages: [41] }] }]);
});
