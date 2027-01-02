import { errorMessage, scrubSwarmText, scrubSwarmValue } from '../../../src/swarm/redact';

it('scrubs credentials from text and values without removing budget token counts', () => {
  const text = 'request failed Authorization: Bearer sk-secret1234567890 token=abc12345';
  const clean = scrubSwarmText(text);
  expect(clean).not.toContain('sk-secret1234567890');
  expect(clean).not.toContain('abc12345');
  expect(clean).toContain('[redacted]');
  const value = scrubSwarmValue({
    tokens: 55, maxTokens: 100, apiKey: 'sk-abcdefghijk', nested: { password: 'hunter2', safe: 'ok' },
    list: ['token=xyz12345', 3], costUsd: 0.1,
  }) as Record<string, unknown>;
  expect(value.tokens).toBe(55);
  expect(value.maxTokens).toBe(100);
  expect(value.apiKey).toBe('[redacted]');
  expect(value.nested).toEqual({ password: '[redacted]', safe: 'ok' });
  expect(value.list).toEqual(['token=[redacted]', 3]);
  expect(value.costUsd).toBe(0.1);
  expect(errorMessage(new Error('secret: abc'))).not.toContain('abc');
  const cyclic: Record<string, unknown> = { name: 'loop' };
  cyclic.self = cyclic;
  expect((scrubSwarmValue(cyclic) as Record<string, unknown>).self).toBe('[cycle]');
});
