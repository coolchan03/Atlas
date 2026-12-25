import {
  isMissingCell, numericColumns, parseDataText, parseNumberCell, suggestColumns,
} from '../../../src/statistics/parse';

describe('parseDataText', () => {
  it('reads a comma CSV with quoted cells, escaped quotes and missing markers', () => {
    const result = parseDataText('name,size,price\n"House, A",1200,240000\n"House ""B""",,NA\n');
    expect(result.error).toBeNull();
    expect(result.table?.columns).toEqual(['name', 'size', 'price']);
    expect(result.table?.rows).toEqual([
      ['House, A', '1200', '240000'],
      ['House "B"', '', 'NA'],
    ]);
    expect(numericColumns(result.table)).toEqual(['size', 'price']);
    expect(suggestColumns(result.table)).toEqual({ target: 'price', predictors: ['size'] });
  });

  it('reads tab-separated rows and pads short rows with missing cells', () => {
    const result = parseDataText('x\ty\n1\t10\n2\n3\t30');
    expect(result.error).toBeNull();
    expect(result.table?.rows).toEqual([['1', '10'], ['2', ''], ['3', '30']]);
  });

  it('explains bad tables instead of guessing', () => {
    expect(parseDataText('').error).toMatch(/Paste a table/);
    expect(parseDataText('x,y').error).toMatch(/at least one data row/);
    expect(parseDataText('x,x\n1,2').error).toMatch(/appears more than once/);
    expect(parseDataText('x,\n1,2').error).toMatch(/needs a name/);
    expect(parseDataText('x,y\n1,2\n3,4,5').error).toMatch(/Data row 2 has 3 values/);
    expect(parseDataText('"x,y\n1,2').error).toMatch(/quoted value is not closed/);
  });
});

describe('numeric cells', () => {
  it('recognizes missing markers and numbers', () => {
    for (const value of ['', '  ', 'NA', 'n/a', 'null', 'NaN', 'none', '-', '.']) expect(isMissingCell(value)).toBe(true);
    expect(parseNumberCell('1,234.5')).toBe(1234.5);
    expect(parseNumberCell(' -2.5e3 ')).toBe(-2500);
    expect(parseNumberCell('NA')).toBeNull();
    expect(Number.isNaN(parseNumberCell('abc'))).toBe(true);
    expect(Number.isNaN(parseNumberCell('12abc'))).toBe(true);
  });
});
