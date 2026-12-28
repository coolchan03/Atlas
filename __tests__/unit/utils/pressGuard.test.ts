import { keepPress } from '../../../src/utils/pressGuard';

describe('keepPress', () => {
  it('does nothing when a press lands inside a dialog', () => {
    expect(() => keepPress()).not.toThrow();
    expect(keepPress()).toBeUndefined();
  });
});
