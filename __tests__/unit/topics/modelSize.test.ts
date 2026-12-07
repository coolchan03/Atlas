import { smallModelWarning } from '../../../src/topics/modelSize';

it('warns for a model under 1B parameters and says nothing for larger or unknown sizes', () => {
  expect(smallModelWarning(0.8)).toContain('about 0.8B parameters');
  expect(smallModelWarning(1)).toBeNull();
  expect(smallModelWarning(2)).toBeNull();
  expect(smallModelWarning(undefined)).toBeNull();
  expect(smallModelWarning(null)).toBeNull();
});
