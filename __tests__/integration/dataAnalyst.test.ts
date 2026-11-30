/** The data analyst tools as the model uses them: load a messy table, clean it step by step, ask for a report, group and chart. */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  return { call: async (name: string, args: object, ctx = {}): Promise<any> => tools.callTool(name, args, ctx), store: require('../../src/artifacts/store').useArtifacts };
}
const CSV = ['region,units,price,note', 'north,10,"$1,200",a', 'south,5,300,b', 'south,5,300,b', 'east,,450,c', 'north,20,150,d', 'west,8,,e'].join('\n');

it('loads a table and cleans it one step at a time, keeping a record of what was done', async () => {
  const { call, store } = setup();
  const loaded = await call('data_load', { title: 'Sales', csv: CSV });
  const id = loaded.result.id;
  expect(loaded.result.columns).toEqual(['region', 'units', 'price', 'note']);
  expect((await call('data_step', { id, operation: 'dedupe' })).result.done).toBe('removed 1 repeated rows');
  expect((await call('data_step', { id, operation: 'clean_numbers', column: 'price' })).result.done).toMatch(/rewrote 1 cells/);
  const filled = await call('data_step', { id, operation: 'fill_missing', column: 'units', with: 'median' });
  expect(filled.result.done).toBe('filled 1 empty cells in units with 9');
  const added = await call('data_step', { id, operation: 'add_column', name: 'revenue', expression: 'row.units * row.price' });
  expect(added.result.columns).toContain('revenue');
  expect(added.result.sample[0]).toEqual(['north', '10', '1200', 'a', '12000']);
  expect(JSON.parse(store.getState().get(id).data).steps).toHaveLength(5);
  expect(store.getState().get(id).versions.length).toBe(4); // each step can be undone
});

it('says what is wrong with a step so the model can correct it', async () => {
  const { call } = setup();
  const id = (await call('data_load', { title: 'T', csv: CSV })).result.id;
  expect((await call('data_step', { id, operation: 'sort', column: 'cost' })).error).toMatch(/There is no column "cost"\. The columns are: region, units, price, note/);
  expect((await call('data_step', { id, operation: 'filter', column: 'units', test: 'bigger', value: '3' })).error).toMatch(/test must be one of/);
  expect((await call('data_step', { id, operation: 'add_column', name: 'x', expression: 'process.exit()' })).error).toMatch(/expression failed/);
  expect((await call('data_step', { id, operation: 'explode' })).error).toMatch(/not right|Unknown step/);
  expect((await call('data_step', { id: 'nope', operation: 'dedupe' })).error).toMatch(/no dataset/);
});

it('filters and sorts with numbers compared as numbers', async () => {
  const { call } = setup();
  const id = (await call('data_load', { title: 'T', csv: CSV })).result.id;
  const r = await call('data_step', { id, operation: 'filter', column: 'units', test: 'ge', value: '10' });
  expect(r.result.rows).toBe(2);
  const sorted = await call('data_step', { id, operation: 'sort', column: 'units', descending: true });
  expect(sorted.result.sample.map((x: string[]) => x[1])).toEqual(['20', '10']);
});

it('writes a report with computed figures, gaps and patterns, groups a column and describes a chart', async () => {
  const { call } = setup();
  const rows = ['x,y,group'].concat(Array.from({ length: 12 }, (_v, i) => `${i},${i * 2 + 1},${i % 2 ? 'odd' : 'even'}`)).join('\n');
  const id = (await call('data_load', { title: 'Line', csv: rows })).result.id;
  const rep = await call('data_report', { id, groupColumn: 'group', valueColumn: 'y', how: 'sum', chart: 'bar' });
  expect(rep.result.report).toContain('12 rows and 3 columns');
  expect(rep.result.report).toContain('**x**: 12 values, mean 5.5');
  expect(rep.result.report).toMatch(/x and y rise together \(correlation 1, 12 rows\)/);
  expect(rep.result.report).toContain('do not show that one thing causes another');
  expect(rep.result.groups).toEqual([{ group: 'odd', result: 78, rows: 6 }, { group: 'even', result: 66, rows: 6 }]);
  expect(rep.result.chart.series[0].values).toEqual([78, 66]);
  const gaps = await call('data_report', { id: (await call('data_load', { title: 'G', csv: CSV })).result.id });
  expect(gaps.result.report).toMatch(/Empty cells in: units \(1 of 6\), price \(1 of 6\)/);
  expect(gaps.result.report).toContain('1 rows repeat an earlier row');
});

it('exports cleaned numbers as plain numbers and refuses an empty table', async () => {
  const { call } = setup();
  const id = (await call('data_load', { title: 'T', csv: CSV })).result.id;
  expect((await call('data_export', { id })).result.csv.split('\n')[1]).toBe('north,10,1200,a');
  expect((await call('data_load', { title: 'E', csv: 'a,b' })).error).toMatch(/no rows/);
});
