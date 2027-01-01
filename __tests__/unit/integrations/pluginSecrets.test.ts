import { MemorySecretStore, SecretsVault, redactSecretValues } from '../../../src/plugins/secrets';
import { baseManifest } from './fixtures';

it('keeps secrets scoped per plugin and removes them cleanly', async () => {
  const store = new MemorySecretStore();
  const vault = new SecretsVault(store);
  await vault.setSecret('acme.tools', 'api-key', 'super-secret-value');
  await vault.setSecret('other.tool', 'api-key', 'other-secret');
  expect(await vault.getSecret('acme.tools', 'api-key')).toBe('super-secret-value');
  expect(await vault.getSecret('other.tool', 'api-key')).toBe('other-secret');
  expect(await vault.getSecret('acme.tools', 'missing')).toBeNull();
  expect(await vault.hasSecret('acme.tools', 'api-key')).toBe(true);
  expect(await vault.missingSecrets('acme.tools', baseManifest())).toEqual([]);
  expect(await vault.missingSecrets('unknown.plugin', baseManifest())).toEqual(['api-key']);

  await vault.removePluginSecrets('acme.tools', baseManifest());
  expect(await vault.hasSecret('acme.tools', 'api-key')).toBe(false);
  expect(await vault.getSecret('other.tool', 'api-key')).toBe('other-secret');
});

it('rejects invalid references and empty or oversized values', async () => {
  const vault = new SecretsVault(new MemorySecretStore());
  await expect(vault.setSecret('acme.tools', 'api-key', '')).rejects.toThrow('cannot be empty');
  await expect(vault.setSecret('acme.tools', 'api-key', 'x'.repeat(16_385))).rejects.toThrow('too long');
  await expect(vault.setSecret('Bad Plugin', 'api-key', 'value')).rejects.toThrow('Invalid plugin id');
  await expect(vault.getSecret('acme.tools', 'Bad ref')).rejects.toThrow('Invalid secret reference');
});

it('redacts known secret values and token-shaped text from logs', () => {
  const log = 'saved key=super-secret-value and Authorization: Bearer abc.def and sk-abcdefgh12345678';
  const safe = redactSecretValues(log, ['super-secret-value']);
  expect(safe).not.toContain('super-secret-value');
  expect(safe).not.toContain('sk-abcdefgh12345678');
  expect(safe).not.toContain('abc.def');
  expect(redactSecretValues('nothing secret here', [''])).toBe('nothing secret here');
});
