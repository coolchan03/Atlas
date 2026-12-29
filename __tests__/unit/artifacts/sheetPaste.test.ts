import { pasteTable, rangeRows, toCsv, SHEET_MAX_ROWS } from '../../../src/artifacts/sheet';

describe('spreadsheet paste and range rows', () => {
  it('pastes rows at the selected cell without changing other cells', () => {
    const rows = [['A', 'B'], ['1', '2']];
    expect(pasteTable(rows, { row: 1, col: 1 }, [['X', 'Y'], ['Z', 'W']])).toEqual([
      ['A', 'B', ''],
      ['1', 'X', 'Y'],
      ['', 'Z', 'W'],
    ]);
  });

  it('adds columns when the pasted block is wider than the sheet', () => {
    const out = pasteTable([['A']], { row: 0, col: 1 }, [['B', 'C']]);
    expect(out).toEqual([['A', 'B', 'C']]);
    expect(toCsv(out)).toBe('A,B,C');
  });

  it('returns the same rows when the pasted values change nothing', () => {
    const rows = [['A', 'B'], ['1', '2']];
    expect(pasteTable(rows, { row: 0, col: 0 }, [['A', 'B']])).toBe(rows);
    expect(pasteTable(rows, { row: 0, col: 0 }, [])).toBe(rows);
  });

  it('keeps the paste inside the grid row bound', () => {
    const rows = Array.from({ length: SHEET_MAX_ROWS }, () => ['A', 'B']);
    const out = pasteTable(rows, { row: SHEET_MAX_ROWS - 1, col: 0 }, [['1', '2'], ['3', '4']]);
    expect(out).toHaveLength(SHEET_MAX_ROWS);
    expect(out[SHEET_MAX_ROWS - 1]).toEqual(['1', '2']);
  });

  it('extracts a rectangular selection with blanks filled in', () => {
    expect(rangeRows([['A', 'B', 'C'], ['1', '2', '3']], { top: 0, left: 1, bottom: 1, right: 2 })).toEqual([['B', 'C'], ['2', '3']]);
    expect(rangeRows([['A'], ['1', '2']], { top: 0, left: 0, bottom: 1, right: 1 })).toEqual([['A', ''], ['1', '2']]);
  });
});
