import { chooseBackgroundRoute, type RouteCandidate } from '../../src/study/backgroundRoutePolicy';

const big: RouteCandidate = { id: 'big', eligible: true, context: 4096, prefill: 30, decode: 5, samples: 4, loadMs: 10000 };
const small: RouteCandidate = { id: 'small', eligible: true, context: 4096, prefill: 120, decode: 20, samples: 4, loadMs: 5000 };
const request = { chatId: 'big', residentId: 'big', promptTokens: 1000, outputTokens: 500, contextNeeded: 1756, candidates: [big, small] };
it('includes prefill, output, cold load and restoring the chat model in the decision', () => {
  expect(chooseBackgroundRoute(request)).toBe('small');
  expect(chooseBackgroundRoute({ ...request, promptTokens: 10, outputTokens: 15 })).toBeNull();
  expect(chooseBackgroundRoute({ ...request, candidates: [big, { ...small, loadMs: 200000 }] })).toBeNull();
});
it('avoids models that are unsafe, unmeasured, or too small for the task', () => {
  for (const changed of [{ eligible: false }, { context: 1024 }, { samples: 2 }, { prefill: 0 }, { loadMs: NaN }]) {
    expect(chooseBackgroundRoute({ ...request, candidates: [big, { ...small, ...changed }] })).toBeNull();
  }
  expect(chooseBackgroundRoute({ ...request, candidates: [{ ...big, samples: 1 }, small] })).toBeNull();
});
it('does not pick a fast writer whose prompt reading is slower overall', () => {
  expect(chooseBackgroundRoute({ ...request, promptTokens: 3000, candidates: [big, { ...small, prefill: 2 }] })).toBeNull();
});
it('accounts for a background model that is already resident', () => {
  const near = { ...small, prefill: 35, decode: 7, loadMs: 200000 };
  expect(chooseBackgroundRoute({ ...request, candidates: [big, near] })).toBeNull();
  expect(chooseBackgroundRoute({ ...request, residentId: 'small', candidates: [big, near] })).toBe('small');
});
