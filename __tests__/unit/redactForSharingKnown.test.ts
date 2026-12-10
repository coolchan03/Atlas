import { redactForSharing } from '../../src/utils/explainError';

describe('shared exports mask known secrets with no recognizable shape', () => {
  it('a remote server key without a known prefix is replaced in the export', () => {
    const key = 'plainkey-0f3a9c71';
    const out = redactForSharing(`request failed for endpoint with key ${key} after 3 tries`, [key]);
    expect(out).not.toContain(key);
    expect(out).toContain('after 3 tries');
  });
});
