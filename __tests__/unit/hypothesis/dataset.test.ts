/** Hypothesis Lab CSV import: quoting, number and date parsing, types, missingness, hash and refusals. */
import {
  datasetSummary, findAvailabilityColumn, findDateColumn, hashText, isMissingToken, numericColumns,
  parseCsvText, parseDataset, parseDateCell, parseNumberCell, suggestTarget,
} from '../../../src/hypothesis/dataset';

describe('cell parsing', () => {
  it('reads numbers with currency, separators, percent and accounting parentheses', () => {
    expect(parseNumberCell('1,234.5')).toBe(1234.5);
    expect(parseNumberCell('$1,200')).toBe(1200);
    expect(parseNumberCell('12.5%')).toBe(0.125);
    expect(parseNumberCell('(250)')).toBe(-250);
    expect(parseNumberCell('+3')).toBe(3);
    expect(parseNumberCell('abc')).toBeNull();
    expect(parseNumberCell('NA')).toBeNull();
    expect(parseNumberCell('')).toBeNull();
    expect(isMissingToken(' N/A ')).toBe(true);
    expect(isMissingToken('0')).toBe(false);
  });

  it('reads common date forms and refuses impossible dates', () => {
    expect(parseDateCell('2024-02-29')).toBe('2024-02-29');
    expect(parseDateCell('2024-02-30')).toBeNull();
    expect(parseDateCell('2024/3/5')).toBe('2024-03-05');
    expect(parseDateCell('2024-07-04T10:15:00Z')).toBe('2024-07-04');
    expect(parseDateCell('2024-07')).toBe('2024-07-01');
    expect(parseDateCell('2024')).toBe('2024-01-01');
    expect(parseDateCell('not a date')).toBeNull();
    expect(parseDateCell('')).toBeNull();
  });
});

describe('CSV text parsing', () => {
  it('handles quotes, embedded commas, newlines, doubled quotes, CRLF and a BOM', () => {
    const table = parseCsvText('\uFEFFname,note,value\r\n"Car, used","He said ""hi""\nnext line",12\r\n\r\nBus,ok,7\r\n');
    expect(table.header).toEqual(['name', 'note', 'value']);
    expect(table.delimiter).toBe(',');
    expect(table.rows).toEqual([['Car, used', 'He said "hi"\nnext line', '12'], ['Bus', 'ok', '7']]);
  });

  it('detects semicolon and tab delimiters', () => {
    expect(parseCsvText('a;b\n1;2').delimiter).toBe(';');
    expect(parseCsvText('a\tb\n1\t2').rows).toEqual([['1', '2']]);
    expect(parseCsvText('one').delimiter).toBe(',');
  });

  it('fills short rows, warns about extra cells, names blank headers and refuses bad input', () => {
    const table = parseCsvText('a,,c\n1,2\n3,4,5,6');
    expect(table.header).toEqual(['a', 'column_2', 'c']);
    expect(table.rows).toEqual([['1', '2', ''], ['3', '4', '5']]);
    expect(table.warnings[0]).toMatch(/extra cells were ignored/i);
    expect(() => parseCsvText('a,a\n1,2')).toThrow(/different/i);
    expect(() => parseCsvText('a,b\n"open,2')).toThrow(/not closed/i);
    expect(() => parseCsvText('')).toThrow(/empty/i);
  });
});

describe('dataset profiling', () => {
  const csv = 'date,spread,price,label,available,ret\n2024-01-02,1.2,"$1,000",up,2024-01-02,0.01\n2024-01-03,NA,"1,050",down,2024-01-04,-0.02\n2024-01-04,0.8,990,up,2024-01-04,0.03\n';

  it('infers column types, counts missing cells, records source warnings and hashes deterministically', () => {
    const parsed = parseDataset({ text: csv, fileName: 'prices.csv', now: '2026-01-01T00:00:00.000Z' });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { dataset } = parsed;
    expect(dataset.rowCount).toBe(3);
    expect(dataset.columns.map((c) => `${c.name}:${c.type}`)).toEqual(['date:date', 'spread:number', 'price:number', 'label:text', 'available:date', 'ret:number']);
    expect(dataset.columns.find((c) => c.name === 'spread')?.missing).toBe(1);
    expect(dataset.columns.find((c) => c.name === 'price')?.min).toBe(990);
    expect(dataset.columns.find((c) => c.name === 'price')?.max).toBe(1050);
    expect(dataset.rows[0].spread).toBe(1.2);
    expect(dataset.source.source).toBe('prices.csv');
    expect(dataset.source.retrievedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(dataset.warnings.join(' ')).toMatch(/license is blank/i);
    expect(dataset.warnings.join(' ')).toMatch(/as-of date is blank/i);
    expect(dataset.hash).toBe(hashText(JSON.stringify({ header: dataset.rawHeader, rows: dataset.rows })));
    expect(parseDataset({ text: csv, fileName: 'prices.csv' }).ok).toBe(true);
    expect(datasetSummary(dataset)).toBe('3 rows, 6 columns, 1 missing cells (6%).');
    expect(numericColumns(dataset)).toEqual(['spread', 'price', 'ret']);
    expect(findDateColumn(dataset)).toBe('date');
    expect(findAvailabilityColumn(dataset)).toBe('available');
    expect(suggestTarget(dataset)).toBe('ret');
  });

  it('keeps all-missing columns as text with a warning and still records given source details', () => {
    const parsed = parseDataset({ text: 'x,y,z\n1,NA,NA\n2,NA,NA\n', source: { source: 'Own file', license: 'CC0', asOf: '2026-01-01', revision: 'v1' } });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.dataset.columns.find((c) => c.name === 'y')?.type).toBe('text');
    expect(parsed.dataset.warnings.join(' ')).toMatch(/no usable values/i);
    expect(parsed.dataset.warnings.join(' ')).not.toMatch(/license is blank/i);
    expect(parsed.dataset.source.license).toBe('CC0');
  });

  it('suggests the last numeric column when no name stands out', () => {
    const parsed = parseDataset({ text: 'a,b\n1,2\n3,4\n' });
    expect(parsed.ok && suggestTarget(parsed.dataset)).toBe('b');
  });

  it('refuses empty input, XLSX, too-large files, too few columns, no rows and too many rows', () => {
    expect(parseDataset({ text: '  ' })).toMatchObject({ ok: false, error: /Add CSV text/i });
    expect(parseDataset({ text: 'PK\u0003\u0004binary' })).toMatchObject({ ok: false, error: /XLSX files cannot be read/i });
    expect(parseDataset({ text: `a,b\n${'1,'.repeat(250_000)}` })).toMatchObject({ ok: false, error: /too large/i });
    expect(parseDataset({ text: 'onlyone\n1' })).toMatchObject({ ok: false, error: /at least two columns/i });
    expect(parseDataset({ text: 'a,b\n' })).toMatchObject({ ok: false, error: /at least one data row/i });
    const many = `a,b\n${Array.from({ length: 5001 }, () => '1,2').join('\n')}`;
    expect(parseDataset({ text: many })).toMatchObject({ ok: false, error: /5000/ });
  });
});
