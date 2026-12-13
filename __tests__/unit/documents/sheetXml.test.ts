import { cellXml, readCellEdits, setCells } from '../../../src/documents/sheetXml';

const SHEET = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" s="4"><v>7</v></c></row><row r="3"/></sheetData></worksheet>';

describe('setting cells in worksheet XML', () => {
  it('replaces a cell and keeps its style', () => {
    expect(setCells(SHEET, [{ cell: 'C1', value: 12 }])).toContain('<c r="C1" s="4"><v>12</v></c>');
  });

  it('puts a new cell in column order and leaves the others alone', () => {
    const out = setCells(SHEET, [{ cell: 'B1', value: 'Total' }]);
    expect(out.indexOf('r="A1"')).toBeLessThan(out.indexOf('r="B1"'));
    expect(out.indexOf('r="B1"')).toBeLessThan(out.indexOf('r="C1"'));
    expect(out).toContain('<c r="A1" t="s"><v>0</v></c>');
    expect(out).toContain('<c r="C1" s="4"><v>7</v></c>');
  });

  it('fills an empty self-closing row, adds a missing row in order, and writes formulas and escaped text', () => {
    const out = setCells(SHEET, [{ cell: 'A3', value: '=SUM(A1:C1)' }, { cell: 'A2', value: 'a < b & "c"' }]);
    expect(out).toContain('<row r="3"><c r="A3"><f>SUM(A1:C1)</f></c></row>');
    expect(out.indexOf('<row r="2">')).toBeGreaterThan(out.indexOf('<row r="1">'));
    expect(out.indexOf('<row r="2">')).toBeLessThan(out.indexOf('<row r="3">'));
    expect(out).toContain('a &lt; b &amp; &quot;c&quot;');
  });

  it('adds a row after the last one, and into an empty sheet', () => {
    expect(setCells(SHEET, [{ cell: 'A9', value: 1 }])).toMatch(/<row r="9"><c r="A9"><v>1<\/v><\/c><\/row><\/sheetData>/);
    expect(setCells('<sheetData/>', [{ cell: 'A1', value: 'x' }])).toContain('<sheetData><row r="1">');
    expect(() => setCells('<worksheet/>', [{ cell: 'A1', value: 'x' }])).toThrow(/no sheet data/);
  });

  it('refuses a bad cell list with a sentence naming the problem', () => {
    expect(() => readCellEdits([])).toThrow('No cells were given.');
    expect(() => readCellEdits([{ cell: 'B0', value: 1 }])).toThrow('Cell 1 has no valid reference');
    expect(() => readCellEdits([{ cell: 'b2', value: true }])).toThrow('Cell B2 needs a text or number value.');
    expect(readCellEdits([{ cell: 'b2', value: 5 }])).toEqual([{ cell: 'B2', value: 5 }]);
    expect(cellXml('A1', Infinity)).toBe('<c r="A1"/>');
  });
});
