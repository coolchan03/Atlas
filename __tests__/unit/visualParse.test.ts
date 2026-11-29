import { parseReceipt, tableFromText } from '../../src/visual/parse';

const RECEIPT = ['Corner Market', '12 Main St', 'Date: 03/14/2026', '2 x Milk            4.00', 'Bread               2.50', 'Apples 1kg          3.20', 'Subtotal            9.70', 'Tax 8%              0.78', 'TOTAL              10.48', 'VISA ****1234      10.48'].join('\n');

describe('parseReceipt', () => {
  it('finds the merchant, date, items and totals, and they check out', () => {
    const r = parseReceipt(RECEIPT);
    expect(r).toMatchObject({ merchant: 'Corner Market', date: '2026-03-14', subtotal: 9.7, tax: 0.78, total: 10.48, itemsSum: 9.7, checks: [] });
    expect(r.items).toEqual([{ name: 'Milk', amount: 4 }, { name: 'Bread', amount: 2.5 }, { name: 'Apples 1kg', amount: 3.2 }]);
  });
  it('says when the numbers disagree instead of fixing them', () => {
    const r = parseReceipt(RECEIPT.replace('Bread               2.50', 'Bread               2.00'));
    expect(r.checks[0]).toMatch(/items add up to 9.20 but the subtotal says 9.70/);
    expect(parseReceipt(RECEIPT.replace('TOTAL              10.48', 'TOTAL              11.48')).checks.join(' ')).toMatch(/Subtotal plus tax is 10.48 but the total says 11.48/);
    expect(parseReceipt('Shop\nGum 1.00').checks).toEqual(['No total was found on the receipt text.']);
  });
  it('reads day-first dates, comma decimals and ISO dates', () => {
    expect(parseReceipt('X\n25/12/2026\nTotal 1,50').date).toBe('2026-12-25');
    expect(parseReceipt('X\n2026-1-5\nTotal 1,50').date).toBe('2026-01-05');
    expect(parseReceipt('X\nTotal 1.234,50').total).toBe(1234.5);
  });
});

describe('tableFromText', () => {
  it('splits on pipes, tabs or runs of spaces and reports uneven lines', () => {
    expect(tableFromText('| Name | Qty |\n|---|---|\n| Pen | 3 |\n| Ink | 4 |')).toEqual({ csv: 'Name,Qty\nPen,3\nInk,4', rows: 3, columns: 2, ragged: [] });
    expect(tableFromText('Item   Cost\nTea    2.50\nCake')).toMatchObject({ ragged: [3], columns: 2 });
    expect(tableFromText('a\tb\n1\t2')).toMatchObject({ csv: 'a,b\n1,2' });
  });
  it('refuses text with no columns', () => {
    expect(tableFromText('just one line')).toEqual({ error: expect.stringMatching(/at least two lines/) });
    expect(tableFromText('hello\nworld')).toEqual({ error: expect.stringMatching(/could not be told apart/) });
  });
});
