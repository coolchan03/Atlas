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
