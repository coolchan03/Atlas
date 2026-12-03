import { chooseBackend, chooseSpeculative, type Trial } from '../../../src/services/accelerationChoice';

const run = (tokensPerSecond: number, firstTokenMs = 800, failed = false): Trial => ({ loadMs: 2000, firstTokenMs, tokensPerSecond, failed });

test('a clearly faster GPU that ran cleanly is chosen', () => {
  expect(chooseBackend({ cpu: [run(10), run(10.2)], gpu: [run(25), run(24)] }).choice).toBe('gpu');
});

test('a GPU that failed in any trial is never chosen, even if it was faster', () => {
  const choice = chooseBackend({ cpu: [run(10), run(10)], gpu: [run(40), run(40, 800, true)] });
  expect(choice.choice).toBe('cpu');
  expect(choice.reason).toContain('gpu failed');
});

test('a backend measured only once is not trusted', () => {
  expect(chooseBackend({ cpu: [run(10)], gpu: [run(40), run(40)] }).reason).toContain('cpu has 1 trial');
});

test('within noise, the backend that answers sooner wins', () => {
  const choice = chooseBackend({ cpu: [run(10, 500), run(10.1, 500)], gpu: [run(10.2, 300), run(10.1, 320)] });
  expect(choice.choice).toBe('gpu');
  expect(choice.reason).toContain('within noise');
});

test('with no stable measurement at all, CPU is the answer', () => {
  expect(chooseBackend({ cpu: [], gpu: [] })).toMatchObject({ choice: 'cpu' });
});

test('speculative decoding stays off unless it is clearly faster and ran cleanly', () => {
  expect(chooseSpeculative({ off: [run(10), run(10)], on: [run(16), run(15.5)] }).choice).toBe('on');
  expect(chooseSpeculative({ off: [run(10), run(10)], on: [run(16), run(16, 800, true)] }).choice).toBe('off');
  expect(chooseSpeculative({ off: [run(10), run(10.1)], on: [run(10.2), run(10.1)] }).choice).toBe('off');
});
