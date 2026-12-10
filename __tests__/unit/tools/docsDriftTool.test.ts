/**
 * The docs drift tool, through the tool dispatcher: a claim that disagrees with the source is a mismatch, a claim with no
 * source fact is unverified, and a docs set that matches reports no drift.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';

it('reports a mismatch and an unverified claim, and no drift when every claim matches', async () => {
  const claims = JSON.stringify([
    { key: 'max-file-lines', value: '500', where: 'README.md:12' },
    { key: 'default-port', value: '8080', where: 'docs/setup.md:4' },
    { key: 'cache-dir', value: 'cache', where: 'docs/setup.md:9' },
  ]);
  const facts = JSON.stringify([{ key: 'max-file-lines', value: '400' }, { key: 'default-port', value: '8080' }]);
  const drift = await executeToolCall({ name: 'check_docs_drift', arguments: { claims, facts } });
  expect(drift.error).toBeUndefined();
  expect(drift.content).toContain('MISMATCH max-file-lines (README.md:12): docs say "500", source says "400"');
  expect(drift.content).toContain('UNVERIFIED cache-dir (docs/setup.md:9)');
  expect(drift.content).not.toContain('MISMATCH default-port');

  const clean = await executeToolCall({ name: 'check_docs_drift', arguments: { claims: JSON.stringify([{ key: 'default-port', value: '8080' }]), facts } });
  expect(clean.content).toBe('No drift: every claim matches its source fact.');
});

it('refuses lists that are not JSON arrays of key and value', async () => {
  const bad = await executeToolCall({ name: 'check_docs_drift', arguments: { claims: '{"key":"x"}', facts: '[]' } });
  expect(bad.error).toMatch(/claims must be a JSON array/);
});
