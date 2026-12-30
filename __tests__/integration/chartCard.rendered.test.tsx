/** A ```chart block in a reply is drawn as a chart with its source; bad data says why; and the prompt only mentions charts when asked. */
import { requireRTL } from '../harness/nativeBoundary';

it('draws a pie with percentages that add to 100 and its source, and refuses malformed data', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { MarkdownText } = require('../../src/components/MarkdownText');
  const { chartNote, shares } = require('../../src/study/chart');
  const good = '```chart\n{"type":"pie","title":"Filing method","labels":["E-file","Paper","Other"],"values":[81,15,4],"unit":"%","source":"IRS data book p. 4"}\n```';
  const r = rtl.render(React.createElement(MarkdownText, null, good));
  expect(r.getByTestId('chart-card')).toBeTruthy();
  expect(r.getByText('Filing method')).toBeTruthy();
  expect(r.getByText(/81% \(81 %\)/)).toBeTruthy();
  expect(r.getByText('Source: IRS data book p. 4')).toBeTruthy();
  expect(shares([1, 1, 1]).reduce((a: number, b: number) => a + b, 0)).toBe(100);

  const bad = rtl.render(React.createElement(MarkdownText, null, '```chart\n{"type":"pie","labels":["a"],"values":[1]}\n```'));
  expect(bad.queryByTestId('chart-card')).toBeNull();
  expect(bad.getByText(/matching labels and values/)).toBeTruthy();

  const noSrc = rtl.render(React.createElement(MarkdownText, null, '```chart\n{"type":"bar","labels":["a","b"],"values":[2,3]}\n```'));
  expect(noSrc.getByText(/No source given/)).toBeTruthy();
  expect(chartNote('what is 81% of 200?')).toMatch(/chart/);
  expect(chartNote('hello there')).toBe('');
});

it('draws a real line for change over time, several series with a legend, and offers a table of numbers as a chart', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { MarkdownText } = require('../../src/components/MarkdownText');
  const { tableChart, cellNumber, parseChart } = require('../../src/study/chart');

  const line = '```chart\n{"type":"line","title":"Sales and costs","labels":["Jan","Feb","Mar"],"series":[{"name":"Sales","values":[10,14,12]},{"name":"Costs","values":[8,9,11]}],"source":"the ledger"}\n```';
  const r = rtl.render(React.createElement(MarkdownText, null, line));
  expect(r.getByTestId('chart-line')).toBeTruthy();
  expect(r.getByTestId('chart-legend')).toBeTruthy();
  expect(r.getByText('Sales')).toBeTruthy();
  expect(r.getByText(/14, 9/)).toBeTruthy();
  const small = rtl.render(React.createElement(MarkdownText, null, '```chart\n{"type":"line","title":"Rate","labels":["a","b","c"],"values":[0.2,0.4,0.3]}\n```'));
  const top = rtl.within(small.getByTestId('chart-line')).getAllByText(/\d/)[0];
  expect(String(top.props.children)).toMatch(/^0\.4/);
  expect(parseChart('{"type":"bar","labels":["a","b"],"series":[{"name":"x","values":[1,2]},{"name":"y","values":[3]}]}').error).toMatch(/every label/);

  expect(cellNumber('$1,234.50')).toBe(1234.5);
  expect(cellNumber('(40)')).toBe(-40);
  expect(cellNumber('12%')).toBe(12);
  expect(cellNumber('n/a')).toBeNull();
  expect(tableChart([['Year', 'Revenue'], ['2023', '$10'], ['2024', '$14']])?.type).toBe('line');
  expect(tableChart([['Item', 'Share'], ['Rent', '50%'], ['Food', '30%'], ['Other', '20%']])?.type).toBe('pie');
  expect(tableChart([['City', 'People', 'Cars'], ['Oslo', '7', '3'], ['Bergen', '4', '2']])?.series).toHaveLength(2);
  expect(tableChart([['Name', 'Role'], ['Ada', 'Writer'], ['Grace', 'Admiral']])).toBeNull();

  const table = '| City | People |\n| --- | --- |\n| Oslo | 700 |\n| Bergen | 290 |';
  const t = rtl.render(React.createElement(MarkdownText, null, table));
  expect(t.queryByTestId('chart-card')).toBeNull();
  rtl.fireEvent.press(t.getByTestId('table-chart-toggle'));
  expect(t.getByTestId('chart-card')).toBeTruthy();
  expect(t.getByText('Source: the table above')).toBeTruthy();
  const words = rtl.render(React.createElement(MarkdownText, null, '| Name | Role |\n| --- | --- |\n| Ada | Writer |\n| Grace | Admiral |'));
  expect(words.queryByTestId('table-chart-toggle')).toBeNull();
});

it('draws every form from its own data, and says what a malformed one needs', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { MarkdownText } = require('../../src/components/MarkdownText');
  const { CHART_TYPES } = require('../../src/study/chartParse');
  const two = { labels: ['Jan', 'Feb', 'Mar'], values: [3, 5, 4] };
  const series = { labels: ['Q1', 'Q2', 'Q3'], series: [{ name: 'Sales', values: [3, 5, 4] }, { name: 'Costs', values: [2, 2, 3] }] };
  const good: Record<string, object> = {
    pie: two, donut: two, bar: two, column: two, stacked: series, line: two, area: two, radar: series, funnel: { labels: ['Leads', 'Calls', 'Won'], values: [40, 20, 5] },
    waterfall: { labels: ['Sales', 'Rent', 'Pay'], values: [100, -30, -40] }, scatter: { points: [[1, 2], [3, 5], [4, 4]], xLabel: 'Hours', yLabel: 'Fees' },
    histogram: { values: [1, 2, 2, 3, 5, 8, 9] }, box: { series: [{ name: 'North', values: [1, 4, 6, 9] }, { name: 'South', values: [2, 3, 5, 12] }] },
    heatmap: series, stats: { labels: ['Clients', 'Overdue'], values: [12, 3], changes: ['up 2'] },
    timeline: { events: [{ date: '2026-04-15', label: 'File return' }, { date: '2026-01-31', label: 'Send 1099s' }] },
    gantt: { tasks: [{ name: 'Collect records', start: '2026-02-01', end: '2026-02-10' }, { name: 'Prepare', start: '2026-02-11', end: '2026-02-20' }] },
  };
  expect(Object.keys(good).sort()).toEqual([...CHART_TYPES].sort());
  for (const type of CHART_TYPES) {
    const r = rtl.render(React.createElement(MarkdownText, null, `\`\`\`chart\n${JSON.stringify({ type, title: type, source: 'the ledger', ...good[type] })}\n\`\`\``));
    expect({ type, drawn: !!r.queryByTestId(`chart-${type}`) }).toEqual({ type, drawn: true });
    r.unmount();
  }
  const bad = (json: object) => rtl.render(React.createElement(MarkdownText, null, `\`\`\`chart\n${JSON.stringify(json)}\n\`\`\``));
  expect(bad({ type: 'stacked', ...two }).getByText(/at least two series/)).toBeTruthy();
  expect(bad({ type: 'scatter', points: [[1, 2], [3, null]] }).getByText(/an x and a y/)).toBeTruthy();
  expect(bad({ type: 'gantt', tasks: [{ name: 'a', start: '2026-02-10', end: '2026-02-01' }] }).getByText(/on or after it/)).toBeTruthy();
  expect(bad({ type: 'spider', ...two }).getByText(/must be one of/)).toBeTruthy();
});

it('redraws the same numbers as another form, puts the largest first, lists the numbers and copies them', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { Clipboard } = require('react-native');
  const copied: string[] = [];
  Clipboard.setString = (text: string) => { copied.push(text); };
  const { MarkdownText } = require('../../src/components/MarkdownText');
  const block = '```chart\n{"type":"bar","title":"Fees","labels":["Ada","Grace","Edsger"],"values":[2,9,5],"source":"the ledger"}\n```';
  const r = rtl.render(React.createElement(MarkdownText, null, block));
  rtl.fireEvent.press(r.getByTestId('chart-view-donut'));
  expect(r.getByTestId('chart-donut')).toBeTruthy();
  expect(r.queryByTestId('chart-bar')).toBeNull();
  rtl.fireEvent.press(r.getByTestId('chart-view-column'));
  expect(r.getByTestId('chart-column')).toBeTruthy();
  rtl.fireEvent.press(r.getByTestId('chart-sort'));
  rtl.fireEvent.press(r.getByTestId('chart-numbers'));
  expect(r.getByTestId('chart-table')).toBeTruthy();
  rtl.fireEvent.press(r.getByTestId('chart-copy'));
  expect(copied[0]).toBe('Label\tFees\nGrace\t9\nEdsger\t5\nAda\t2');
  expect(r.getByText('Copied')).toBeTruthy();
});
