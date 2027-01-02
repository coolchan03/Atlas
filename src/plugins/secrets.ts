/** Secret references for plugins. Values live only in a secure store, never in manifests, state or logs. */
import * as Keychain from 'react-native-keychain';
import { PLUGIN_ID, SECRET_REF } from './manifest';
import type { PluginManifest } from './types';

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** In-memory store for tests and ephemeral use; production uses KeychainSecretStore. */
export class MemorySecretStore implements SecretStore {
  private readonly values = new Map<string, string>();
  async get(key: string): Promise<string | null> { return this.values.get(key) ?? null; }
  async set(key: string, value: string): Promise<void> { this.values.set(key, value); }
  async delete(key: string): Promise<void> { this.values.delete(key); }
  /** Test helper: confirms a key exists without exposing its value. */
  has(key: string): boolean { return this.values.has(key); }
}

const KEYCHAIN_SERVICE = 'atlas.plugin.secrets';

/** Secure storage backed by the OS keychain. Each secret uses its own service name. */
export class KeychainSecretStore implements SecretStore {
  async get(key: string): Promise<string | null> {
    const result = await Keychain.getGenericPassword({ service: `${KEYCHAIN_SERVICE}.${key}` });
    return result ? result.password : null;
  }
  async set(key: string, value: string): Promise<void> {
    const saved = await Keychain.setGenericPassword('secret', value, {
      service: `${KEYCHAIN_SERVICE}.${key}`,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    if (!saved) throw new Error('Could not save the secret in secure storage.');
  }
  async delete(key: string): Promise<void> {
    await Keychain.resetGenericPassword({ service: `${KEYCHAIN_SERVICE}.${key}` });
  }
}

export class SecretsVault {
  constructor(
    private readonly store: SecretStore = new KeychainSecretStore(),
    private readonly prefix = 'plugin',
  ) {}

  private scoped(pluginId: string, ref: string): string {
    if (!PLUGIN_ID.test(pluginId)) throw new Error('Invalid plugin id for secret access.');
    if (!SECRET_REF.test(ref)) throw new Error('Invalid secret reference name.');
    return `${this.prefix}:${pluginId}:${ref}`;
  }

  async setSecret(pluginId: string, ref: string, value: string): Promise<void> {
    if (typeof value !== 'string' || value.length === 0) throw new Error('A secret value cannot be empty.');
    if (value.length > 16_384) throw new Error('The secret value is too long.');
    await this.store.set(this.scoped(pluginId, ref), value);
  }

  async getSecret(pluginId: string, ref: string): Promise<string | null> {
    return this.store.get(this.scoped(pluginId, ref));
  }

  async hasSecret(pluginId: string, ref: string): Promise<boolean> {
    return (await this.store.get(this.scoped(pluginId, ref))) !== null;
  }

  async removeSecret(pluginId: string, ref: string): Promise<void> {
    await this.store.delete(this.scoped(pluginId, ref));
  }

  async removePluginSecrets(pluginId: string, manifest: Pick<PluginManifest, 'secrets'>): Promise<void> {
    for (const secret of manifest.secrets) await this.removeSecret(pluginId, secret.key);
  }

  /** Missing required secret references, returned as names only for a settings screen. */
  async missingSecrets(pluginId: string, manifest: Pick<PluginManifest, 'secrets'>): Promise<string[]> {
    const missing: string[] = [];
    for (const secret of manifest.secrets) {
      if (secret.required !== false && !(await this.hasSecret(pluginId, secret.key))) missing.push(secret.key);
    }
    return missing;
  }
}

/** Removes secret values from text before it is logged or exported. */
export function redactSecretValues(text: string, secretValues: readonly string[]): string {
  let result = String(text ?? '');
  const values = secretValues.filter((value) => typeof value === 'string' && value.length > 0).sort((a, b) => b.length - a.length);
  for (const value of values) {
    result = result.split(value).join('[redacted]');
  }
  return result
    .replace(/\b(token|api[_-]?key|authorization|password|pin|secret)\b\s*[:=]\s*(?:(?:bearer|basic)\s+)?\S+/gi, '$1 [redacted]')
    .replace(/\b(bearer|basic)\s+\S+/gi, '$1 [redacted]')
    .replace(/\b(sk|hf|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{8,}\b/g, '[redacted]');
}
