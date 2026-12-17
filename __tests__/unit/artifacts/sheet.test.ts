import { cellName, columnName, computeSheet, deleteColumn, deleteRow, displayValue, insertColumn, insertRow, parseCsv, rangeName, rangeOf, rangeText, setCell, toCsv } from '../../../src/artifacts/sheet';

describe('spreadsheet model', () => {
  it('reads and writes CSV with quotes, commas and new lines', () => {
    const text = 'Name,Note\n"Smith, J","said ""hi""\nthen left"\nLee,';
    const rows = parseCsv(text);
    expect(rows).toEqual([['Name', 'Note'], ['Smith, J', 'said "hi"\nthen left'], ['Lee', '']]);
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it('pads ragged rows and treats an empty file as one empty cell', () => {
    expect(parseCsv('a,b,c\n1')).toEqual([['a', 'b', 'c'], ['1', '', '']]);
    expect(parseCsv('')).toEqual([['']]);
  });

  it('names columns and cells like a spreadsheet', () => {
    expect([columnName(0), columnName(25), columnName(26), columnName(51)]).toEqual(['A', 'Z', 'AA', 'AZ']);
    expect(cellName(1, 2)).toBe('C2');
    expect(rangeName(rangeOf({ row: 3, col: 1 }, { row: 0, col: 0 }))).toBe('A1:B4');
  });

  it('edits a cell past the data by growing the grid', () => {
    const rows = setCell([['a']], { row: 2, col: 1 }, 'x');
    expect(rows).toEqual([['a', ''], ['', ''], ['', 'x']]);
  });

  it('inserts and deletes rows and columns', () => {
    const rows = [['1', '2'], ['3', '4']];
    expect(insertRow(rows, 1)).toEqual([['1', '2'], ['', ''], ['3', '4']]);
    expect(deleteRow(rows, 0)).toEqual([['3', '4']]);
    expect(insertColumn(rows, 1)).toEqual([['1', '', '2'], ['3', '', '4']]);
    expect(deleteColumn(rows, 0)).toEqual([['2'], ['4']]);
  });

  it('works out formulas, including formulas that use other formulas', () => {
    const rows = parseCsv('Price,Qty,Total\n10,2,=A2*B2\n5,4,=A3*B3\n,,=SUM(C2:C3)');
    const { values, errors } = computeSheet(rows);
    expect(values[1][2]).toBe(20);
    expect(values[3][2]).toBe(40);
    expect(errors).toEqual({});
  });

  it('reports a formula that refers back to itself instead of looping', () => {
    const { errors } = computeSheet([['=B1+1', '=A1+1']]);
    expect(errors['0:0']).toMatch(/refers back to itself/);
  });

  it('reports a formula it cannot read in a plain sentence', () => {
    const { errors } = computeSheet([['=SUM(']]);
    expect(errors['0:0']).toBeTruthy();
  });

  it('shows numbers without float noise and copies a range as CSV', () => {
    expect(displayValue(0.1 + 0.2)).toBe('0.3');
    expect(displayValue(true)).toBe('TRUE');
    expect(rangeText([['a', 'b', 'c'], ['1', '2', '3']], rangeOf({ row: 0, col: 1 }, { row: 1, col: 2 }))).toBe('b,c\n2,3');
  });
});
