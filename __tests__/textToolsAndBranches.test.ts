import { runTextTool } from '../src/workflows/textTools';
import { parseSteps, toWorkflow } from '../src/workflows/customHelpers';
import { advance, newRun, approve } from '../src/workflows/engine';

test('deterministic text tools compare duplicate occurrences and validate syntax', () => {
  expect(runTextTool('compare', 'A\nA\nB', 'A\nB\nC')).toContain('Removed: 1\n- A');
  expect(runTextTool('dedupe', 'a\na\nb')).toBe('a\nb');
  expect(() => runTextTool('json-check', '{no}')).toThrow('Invalid JSON');
  expect(() => runTextTool('count', 'a'.repeat(200001))).toThrow('too large');
});
test('conditional steps skip AI when not selected and require final approval', async () => {
  const steps = 'field: Mode | Counts, Detailed\ntext: Counts | count\nwhen: Mode | Detailed | ai: Explain.';
  expect(parseSteps(steps).errors).toEqual([]);
  expect(parseSteps('when: Missing | x | ai: Explain.').errors.length).toBeGreaterThan(0);
  const w = toWorkflow({ id: 'test', title: 'test', summary: '', help: '', steps, createdAt: 0 });
  const ask = jest.fn(async () => 'answer');
  const r = await advance(w, newRun(w, 'run', w.input.make('one two', { f0: 'Counts' })), { ask });
  expect(r.status).toBe('waiting');
  expect(r.log.join(' ')).toContain('skipped');
  expect(ask).not.toHaveBeenCalled();
  expect((await approve(w, r, { ask })).ctx.note).toContain('Words: 2');
});
