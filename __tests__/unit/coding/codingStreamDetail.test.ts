/** Live coding detail: what the model is writing and how much has arrived, so a stuck model is easy to spot. */
import { createStreamActivity, formatCodingStreamDetail } from '../../../src/coding/codingStreamDetail';
import { formatStreamActivity } from '../../../src/services/progress/streamActivity';

it('names the file being written, the character count and the latest text', () => {
  const detail = formatCodingStreamDetail('{"files":[{"path":"src/app.ts","content":"export const x = 1;\\n');
  expect(detail).toContain('Writing src/app.ts');
  expect(detail).toContain('characters');
  expect(detail).toContain('export const x = 1;');
});

it('says it is choosing files before the path appears, and caps a very long detail', () => {
  expect(formatCodingStreamDetail('{"files":[')).toBe('Choosing the files · 10 characters · ...{"files":[');
  const long = formatCodingStreamDetail(`{"path":"a.ts","content":"${"x".repeat(500)}"}`);
  expect(long.length).toBeLessThanOrEqual(170);
  expect(long).toContain('Writing a.ts');
});

it('reports at most once per interval and resets for a retry', () => {
  const update = jest.fn();
  const activity = createStreamActivity(update, 300);
  const now = jest.spyOn(Date, 'now');
  now.mockReturnValue(1000);
  activity.reset();
  expect(update).toHaveBeenLastCalledWith('Waiting for the model');
  activity.push('{"path":"src/a.ts","content":"hi"');
  expect(update).toHaveBeenLastCalledWith(expect.stringContaining('Writing src/a.ts'));
  const calls = update.mock.calls.length;
  now.mockReturnValue(1100);
  activity.push(' there');
  expect(update).toHaveBeenCalledTimes(calls);
  now.mockReturnValue(1400);
  activity.push('!');
  expect(update).toHaveBeenCalledTimes(calls + 1);
  activity.reset();
  expect(update).toHaveBeenLastCalledWith('Waiting for the model');
  now.mockRestore();
});

it('describes model thinking and writing in plain words', () => {
  expect(formatStreamActivity(0, 0)).toBe('Waiting for the first words');
  expect(formatStreamActivity(0, 1240)).toBe('Thinking · 1,240 characters');
  expect(formatStreamActivity(2400, 0)).toBe('Writing · 2,400 characters');
});
