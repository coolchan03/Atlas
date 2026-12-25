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
    expect(parseDataText('x,y\n1,2\n3,4,5').error).toMatch(/Data row 2 \(line 3\) has 3 values/);
    expect(parseDataText('"x,y\n1,2').error).toMatch(/quoted value is not closed/);
  });

  it('handles a BOM, embedded newlines and quoted commas without losing column alignment (EDGE-10)', () => {
    const result = parseDataText('\uFEFFname,note,value\n"House, A","line one\nline two",1200\n"B""C",ok,1300');
    expect(result.error).toBeNull();
    expect(result.table?.columns).toEqual(['name', 'note', 'value']);
    expect(result.table?.rows).toEqual([
      ['House, A', 'line one\nline two', '1200'],
      ['B"C', 'ok', '1300'],
    ]);
  });

  it('reports quote placement errors with line and data row numbers', () => {
    expect(parseDataText('x,y\n1,"2"oops').error).toMatch(/Line 2 \(data row 1\): text follows a closing quote/);
    expect(parseDataText('x,y\n1,ab"cd').error).toMatch(/Line 2 \(data row 1\): a quote appears inside an unquoted value/);
    expect(parseDataText('x,y\n"open,2').error).toMatch(/Line 2 \(data row 1\): a quoted value is not closed/);
  });

  it('bounds very large pasted tables', () => {
    expect(parseDataText('x\n' + '1\n'.repeat(50001)).error).toMatch(/too many data rows/);
    expect(parseDataText('x\n' + 'a'.repeat(2_000_001)).error).toMatch(/too large/);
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
    for (const bad of ['0x10', '0b101', '0o7', '$12', '12 USD', '1,23', 'Infinity', '12.3.4']) {
      expect(Number.isNaN(parseNumberCell(bad))).toBe(true);
    }
    expect(parseNumberCell('1,234,567.5')).toBe(1234567.5);
  });
});
