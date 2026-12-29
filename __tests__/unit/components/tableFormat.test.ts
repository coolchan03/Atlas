import { parseClipboardTable, parseHtmlTable, tableToCsv, tableToHtml, tableToTsv } from '../../../src/utils/tableFormat';

describe('table formats for copy and paste', () => {
  const rows = [['Day', 'Plan'], ['Mon', 'Run, stretch'], ['Tue', 'Say "rest"']];

  it('builds an HTML table with a header row and escaped cells', () => {
    expect(tableToHtml(rows)).toBe(
      '<table border="1" cellspacing="0" cellpadding="4"><thead><tr><th>Day</th><th>Plan</th></tr></thead>'
      + '<tbody><tr><td>Mon</td><td>Run, stretch</td></tr><tr><td>Tue</td><td>Say &quot;rest&quot;</td></tr></tbody></table>',
    );
    expect(tableToHtml([['A', 'B'], ['line 1\nline 2', '<tag & more>']])).toContain('<td>line 1<br>line 2</td><td>&lt;tag &amp; more&gt;</td>');
  });

  it('quotes CSV fields with commas, quotes and new lines', () => {
    expect(tableToCsv([['Day', 'Plan'], ['Mon', 'Run, stretch'], ['Tue', 'Say "rest"'], ['Wed', 'a\nb']]))
      .toBe('Day,Plan\r\nMon,"Run, stretch"\r\nTue,"Say ""rest"""\r\nWed,"a\nb"');
  });

  it('quotes TSV fields only when needed, so spreadsheets get cells', () => {
    expect(tableToTsv(rows)).toBe('Day\tPlan\nMon\tRun, stretch\nTue\t"Say ""rest"""');
    expect(tableToTsv([['A', 'B'], ['x\ty', 'z']])).toBe('A\tB\n"x\ty"\tz');
  });

  it('reads HTML tables first, decoding entities and line breaks', () => {
    const html = '<p>before</p><table><tr><th>A</th><th>B</th></tr><tr><td>one<br>two</td><td>&lt;x&gt; &amp; &quot;y&quot;</td></tr></table>';
    expect(parseHtmlTable(html)).toEqual([['A', 'B'], ['one\ntwo', '<x> & "y"']]);
    expect(parseHtmlTable('<p>no table</p>')).toBeNull();
    expect(parseClipboardTable('ignored', html)).toEqual([['A', 'B'], ['one\ntwo', '<x> & "y"']]);
  });

  it('reads TSV, CSV with quotes, and one cell per line from plain text', () => {
    expect(parseClipboardTable('A\tB\n1\t2\n')).toEqual([['A', 'B'], ['1', '2']]);
    expect(parseClipboardTable('A,B\r\n"x, y","say ""hi"""\r\n')).toEqual([['A', 'B'], ['x, y', 'say "hi"']]);
    expect(parseClipboardTable('one\ntwo\n')).toEqual([['one'], ['two']]);
    expect(parseClipboardTable('   ')).toEqual([]);
  });

  it('pads short rows to the widest row', () => {
    expect(parseClipboardTable('<table><tr><td>A</td><td>B</td></tr><tr><td>1</td></tr></table>')).toEqual([['A', 'B'], ['1', '']]);
    expect(parseClipboardTable('A\tB\n1\n')).toEqual([['A', 'B'], ['1', '']]);
  });
});
