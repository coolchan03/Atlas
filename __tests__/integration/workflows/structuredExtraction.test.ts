import { advance, approve, newRun } from '../../../src/workflows/engine';
import { structuredExtraction } from '../../../src/workflows/structuredExtraction';
test('local extraction retries malformed output, requires approval, and exports supported values only', async () => {
  const ask = jest.fn().mockResolvedValueOnce('bad json').mockResolvedValueOnce(JSON.stringify([{field:'Total', value:'$5', quote:'Total: $5'}, {field:'Vendor', value:'Wrong', quote:'Vendor: Wrong'}]));
  const ctx = structuredExtraction.input.make('Total: $5\nVendor: Shop', {columns:'Total, Vendor'});
  const result = await advance(structuredExtraction, newRun(structuredExtraction, 'test', ctx), {ask});
  expect(result.status).toBe('waiting');
  expect(result.ctx.csv).toBeUndefined();
  expect(ask).toHaveBeenCalledTimes(2);
  const done = await approve(structuredExtraction, result, {ask});
  expect(done.status).toBe('done');
  expect(done.ctx.csv).toContain('$5');
  expect(done.ctx.csv).not.toContain('Wrong');
});
