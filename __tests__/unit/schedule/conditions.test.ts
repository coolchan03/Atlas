import { conditionBlock } from '../../../src/schedule/conditions';
const base = { battery: 75, charging: false, threshold: 20, hot: false };
it('does not change ordinary schedules', () => {
  expect(conditionBlock(undefined, { ...base, hot: true, battery: 0 })).toBeUndefined();
  expect(conditionBlock('any', base)).toBeUndefined();
});
it('requires an actual charging reading when charging is required', () => {
  expect(conditionBlock('charging', base)).toMatch(/charging/);
  expect(conditionBlock('charging', { ...base, charging: true })).toBeUndefined();
});
it('defers low battery or excessive heat without treating them as failures', () => {
  expect(conditionBlock('safe-power', base)).toBeUndefined();
  expect(conditionBlock('safe-power', { ...base, battery: 20 })).toMatch(/battery/);
  expect(conditionBlock('safe-power', { ...base, battery: 0, charging: true })).toBeUndefined();
  expect(conditionBlock('safe-power', { ...base, charging: true, hot: true })).toMatch(/cool/);
  for (const battery of [null, NaN, Infinity, -1, 101]) expect(conditionBlock('safe-power', { ...base, battery })).toMatch(/reading/);
});
