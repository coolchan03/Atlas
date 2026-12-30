/** The SQL page reads the input as CSV, so a comma, quote or line break inside a cell does not shift the columns. */
import { enginePage } from '../../src/services/sandbox/enginePages';

it('reads quoted cells and single columns into the data table', () => {
  const page = enginePage('sql', { id: 'r', code: '', input: '' });
  const source = page.slice(page.indexOf('const readCsv ='), page.indexOf('const rows = INPUT'));
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const readCsv = new Function(`${source}; return readCsv;`)() as (text: string) => string[][];
  expect(readCsv('name,amount\n"Smith, John",42\n"Say ""hi""",8\n"two\nlines",5')).toEqual([['name', 'amount'], ['Smith, John', '42'], ['Say "hi"', '8'], ['two\nlines', '5']]);
  expect(readCsv('x\r\n1\r\n2')).toEqual([['x'], ['1'], ['2']]);
});
