/** Installed plugin registry: validate, verify, ask for new permissions, update, roll back and remove. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_ADMIN_POLICY, evaluatePolicy } from '../admin/policy';
import type { AdminPolicy, PolicyRequest } from '../admin/types';
import { logIgnored } from '../utils/logIgnored';
import { diffPluginConsent, hasPluginConsent, validatePluginManifest, type PluginConsentApproval, type PluginConsentDiff } from './manifest';
import { compareSemver } from './semver';
import { SecretsVault } from './secrets';
import { createWebCryptoPluginVerifier, verifyPluginSignature, type PluginTrustedKeys, type PluginVerificationOptions } from './verifier';
import type {
  InstalledPlugin, InstalledPluginSnapshot, PluginManifest, PluginPermission, PluginSettingDecl,
  PluginSettingValue, PluginStorage,
} from './types';

const STORAGE_KEY = 'atlas.plugin.registry.v1';

export class AsyncStoragePluginStorage implements PluginStorage {
  async load(): Promise<Record<string, InstalledPlugin> | null> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, InstalledPlugin> : null;
    } catch (error) { logIgnored('plugins/registry.ts load')(error); return null; }
  }
  async save(plugins: Record<string, InstalledPlugin>): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(plugins));
  }
}

export class MemoryPluginStorage implements PluginStorage {
  state: Record<string, InstalledPlugin> | null = null;
  async load(): Promise<Record<string, InstalledPlugin> | null> { return this.state; }
  async save(plugins: Record<string, InstalledPlugin>): Promise<void> { this.state = plugins; }
}

export interface PluginRegistryOptions {
  storage?: PluginStorage;
  now?: () => number;
  /** Public keys for real Ed25519 signature checks. An empty map rejects signed packages. */
  trustedKeys?: PluginTrustedKeys;
  /** Secure vault used to remove plugin secret values on uninstall. */
  secrets?: Pick<SecretsVault, 'removePluginSecrets'>;
  /** Admin policy applied to install and update actions. Empty allows everything except policy blocks. */
  policy?: AdminPolicy;
  getPolicy?: () => AdminPolicy | null | undefined;
}

export interface PluginOperationOptions extends PluginVerificationOptions {
  approval?: PluginConsentApproval;
}

export type PluginFailureCode =
  | 'invalid' | 'rejected' | 'consent-required' | 'exists' | 'not-found' | 'update-not-newer' | 'no-previous'
  | 'policy-denied' | 'secret-cleanup-failed';

export type PluginOperationResult =
  | { ok: true; plugin: InstalledPlugin }
  | { ok: false; code: PluginFailureCode; reason: string; errors?: string[]; consent?: PluginConsentDiff };

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isSettingValue(setting: PluginSettingDecl, value: unknown): value is PluginSettingValue {
  if (typeof value !== typeof setting.default && setting.default !== undefined) {
    if (setting.type === 'boolean') return typeof value === 'boolean';
    if (setting.type === 'number') return typeof value === 'number' && Number.isFinite(value);
    return typeof value === 'string';
  }
  if (setting.type === 'boolean') return typeof value === 'boolean';
  if (setting.type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (setting.type === 'select') return typeof value === 'string' && (setting.options ?? []).includes(value);
  return typeof value === 'string';
}

function settingsFor(previous: Record<string, PluginSettingValue>, manifest: PluginManifest): Record<string, PluginSettingValue> {
  const next: Record<string, PluginSettingValue> = {};
  for (const setting of manifest.settings) {
    const old = previous[setting.key];
    if (old !== undefined && isSettingValue(setting, old)) next[setting.key] = old;
    else if (setting.default !== undefined && isSettingValue(setting, setting.default)) next[setting.key] = setting.default;
  }
  return next;
}

function snapshotOf(plugin: InstalledPlugin): InstalledPluginSnapshot {
  return {
    manifest: clone(plugin.manifest), trust: plugin.trust,
    ...(plugin.signer ? { signer: plugin.signer } : {}),
    ...(plugin.trustReason ? { trustReason: plugin.trustReason } : {}),
    grantedPermissions: [...plugin.grantedPermissions], grantedScopes: [...plugin.grantedScopes],
    settings: { ...plugin.settings }, updatedAt: plugin.updatedAt,
  };
}

export class PluginRegistry {
  private plugins: Record<string, InstalledPlugin> = {};
  private loaded = false;
  private readonly storage?: PluginStorage;
  private readonly now: () => number;
  private readonly trustedKeys?: PluginTrustedKeys;
  private readonly secrets: Pick<SecretsVault, 'removePluginSecrets'>;
  private readonly policy: AdminPolicy;
  private readonly getPolicy?: () => AdminPolicy | null | undefined;

  constructor(options: PluginRegistryOptions = {}) {
    this.storage = options.storage;
    this.now = options.now ?? Date.now;
    this.trustedKeys = options.trustedKeys;
    this.secrets = options.secrets ?? new SecretsVault();
    this.policy = options.policy ?? EMPTY_ADMIN_POLICY;
    this.getPolicy = options.getPolicy;
  }

  private policyAllows(manifest: PluginManifest): { allowed: true } | { allowed: false; reason: string } {
    const policy = this.getPolicy ? this.getPolicy() : this.policy;
    if (!policy) return { allowed: true };
    const requiresNetwork = manifest.permissions.includes('network');
    const externalSend = manifest.permissions.includes('channels.send');
    const baseKind: PolicyRequest['kind'] = manifest.kind === 'channel' ? 'channel' : manifest.kind === 'connector' ? 'connector' : 'tool';
    const requests: PolicyRequest[] = [{ kind: baseKind, id: manifest.id, requiresNetwork, ...(baseKind === 'tool' || baseKind === 'channel' ? { externalSend } : {}) } as PolicyRequest];
    for (const tool of manifest.tools) {
      requests.push({ kind: 'tool', id: tool.name, requiresNetwork, externalSend });
    }
    for (const request of requests) {
      const decision = evaluatePolicy(policy, request);
      if (!decision.allowed) return { allowed: false, reason: decision.reason };
    }
    return { allowed: true };
  }

  async load(): Promise<InstalledPlugin[]> {
    if (!this.loaded) {
      const saved = this.storage ? await this.storage.load().catch(() => null) : null;
      if (saved) this.plugins = saved;
      this.loaded = true;
    }
    return this.listInstalled();
  }

  private async persist(): Promise<void> {
    if (!this.storage) return;
    await this.storage.save(clone(this.plugins));
  }

  listInstalled(): InstalledPlugin[] {
    return Object.values(this.plugins).sort((a, b) => a.manifest.name.localeCompare(b.manifest.name) || a.manifest.id.localeCompare(b.manifest.id));
  }

  get(id: string): InstalledPlugin | undefined {
    return this.plugins[id];
  }

  private async verify(manifest: PluginManifest, options: PluginOperationOptions) {
    const verifier = options.verifier
      ?? (options.trustedKeys ? createWebCryptoPluginVerifier({ trustedKeys: options.trustedKeys })
        : this.trustedKeys && Object.keys(this.trustedKeys).length > 0 ? createWebCryptoPluginVerifier({ trustedKeys: this.trustedKeys })
          : undefined);
    return verifyPluginSignature(manifest, {
      ...(verifier ? { verifier } : {}),
      ...(options.requireSignature !== undefined ? { requireSignature: options.requireSignature } : {}),
      ...(options.packageBytes !== undefined ? { packageBytes: options.packageBytes } : {}),
    });
  }

  async installPlugin(rawManifest: unknown, options: PluginOperationOptions = {}): Promise<PluginOperationResult> {
    const validated = validatePluginManifest(rawManifest);
    if (!validated.ok) return { ok: false, code: 'invalid', reason: validated.errors[0] ?? 'The plugin manifest is not valid.', errors: validated.errors };
    const manifest = validated.manifest;
    if (this.plugins[manifest.id]) return { ok: false, code: 'exists', reason: `Plugin ${manifest.id} is already installed.` };
    const policy = this.policyAllows(manifest);
    if (!policy.allowed) return { ok: false, code: 'policy-denied', reason: policy.reason };
    const signature = await this.verify(manifest, options);
    if (signature.trust === 'rejected') return { ok: false, code: 'rejected', reason: signature.reason ?? 'The plugin signature was rejected.' };
    const diff = diffPluginConsent(null, manifest);
    if (!hasPluginConsent(diff, options.approval)) {
      return { ok: false, code: 'consent-required', reason: 'Approve every permission and scope before installing this plugin.', consent: diff };
    }
    const timestamp = this.now();
    const plugin: InstalledPlugin = {
      manifest: clone(manifest), installedAt: timestamp, updatedAt: timestamp, trust: signature.trust,
      ...(signature.signer ? { signer: signature.signer } : {}),
      ...(signature.reason ? { trustReason: signature.reason } : {}),
      enabled: true, grantedPermissions: [...manifest.permissions], grantedScopes: [...manifest.scopes],
      settings: settingsFor({}, manifest), userData: {},
    };
    this.plugins[manifest.id] = plugin;
    await this.persist();
    return { ok: true, plugin: clone(plugin) };
  }

  async updatePlugin(rawManifest: unknown, options: PluginOperationOptions = {}): Promise<PluginOperationResult> {
    const validated = validatePluginManifest(rawManifest);
    if (!validated.ok) return { ok: false, code: 'invalid', reason: validated.errors[0] ?? 'The plugin manifest is not valid.', errors: validated.errors };
    const manifest = validated.manifest;
    const existing = this.plugins[manifest.id];
    if (!existing) return { ok: false, code: 'not-found', reason: `Plugin ${manifest.id} is not installed.` };
    if (compareSemver(manifest.version, existing.manifest.version) <= 0) {
      return { ok: false, code: 'update-not-newer', reason: `Version ${manifest.version} is not newer than ${existing.manifest.version}.` };
    }
    const policy = this.policyAllows(manifest);
    if (!policy.allowed) return { ok: false, code: 'policy-denied', reason: policy.reason };
    const signature = await this.verify(manifest, options);
    if (signature.trust === 'rejected') return { ok: false, code: 'rejected', reason: signature.reason ?? 'The plugin signature was rejected.' };
    const diff = diffPluginConsent(existing.manifest, manifest);
    if (!hasPluginConsent(diff, options.approval)) {
      return { ok: false, code: 'consent-required', reason: 'This update asks for new permissions. Approve them before updating.', consent: diff };
    }
    const updated: InstalledPlugin = {
      ...existing,
      manifest: clone(manifest),
      updatedAt: this.now(),
      trust: signature.trust,
      ...(signature.signer ? { signer: signature.signer } : { signer: undefined }),
      ...(signature.reason ? { trustReason: signature.reason } : { trustReason: undefined }),
      grantedPermissions: [...manifest.permissions] as PluginPermission[],
      grantedScopes: [...manifest.scopes],
      settings: settingsFor(existing.settings, manifest),
      userData: clone(existing.userData),
      previous: snapshotOf(existing),
    };
    if (!updated.signer) delete updated.signer;
    if (!updated.trustReason) delete updated.trustReason;
    this.plugins[manifest.id] = updated;
    await this.persist();
    return { ok: true, plugin: clone(updated) };
  }

  async rollbackPlugin(id: string, options: { approval?: PluginConsentApproval } = {}): Promise<PluginOperationResult> {
    const existing = this.plugins[id];
    if (!existing) return { ok: false, code: 'not-found', reason: `Plugin ${id} is not installed.` };
    const previous = existing.previous;
    if (!previous) return { ok: false, code: 'no-previous', reason: `Plugin ${id} has no earlier version to roll back to.` };
    const diff = diffPluginConsent(existing.manifest, previous.manifest);
    if (!hasPluginConsent(diff, options.approval)) {
      return { ok: false, code: 'consent-required', reason: 'Rolling back would restore permissions you need to approve again.', consent: diff };
    }
    const restored: InstalledPlugin = {
      ...existing,
      manifest: clone(previous.manifest),
      updatedAt: this.now(),
      trust: previous.trust,
      grantedPermissions: previous.grantedPermissions.filter((item) => previous.manifest.permissions.includes(item)),
      grantedScopes: previous.grantedScopes.filter((item) => previous.manifest.scopes.includes(item)),
      settings: settingsFor(existing.settings, previous.manifest),
      userData: clone(existing.userData),
    };
    if (previous.signer) restored.signer = previous.signer; else delete restored.signer;
    if (previous.trustReason) restored.trustReason = previous.trustReason; else delete restored.trustReason;
    delete restored.previous;
    this.plugins[id] = restored;
    await this.persist();
    return { ok: true, plugin: clone(restored) };
  }

  async uninstallPlugin(id: string): Promise<{ ok: true } | { ok: false; code: 'not-found' | 'secret-cleanup-failed'; reason: string }> {
    const plugin = this.plugins[id];
    if (!plugin) return { ok: false, code: 'not-found', reason: `Plugin ${id} is not installed.` };
    try {
      await this.secrets.removePluginSecrets(id, plugin.manifest);
    } catch (error) {
      logIgnored('plugins/registry.ts uninstall secrets')(error);
      return { ok: false, code: 'secret-cleanup-failed', reason: 'The plugin secrets could not be removed from secure storage, so it was not uninstalled.' };
    }
    delete this.plugins[id];
    await this.persist();
    return { ok: true };
  }

  async setEnabled(id: string, enabled: boolean): Promise<boolean> {
    const plugin = this.plugins[id];
    if (!plugin) return false;
    plugin.enabled = enabled;
    await this.persist();
    return true;
  }

  async setUserData(id: string, data: Record<string, unknown>): Promise<boolean> {
    const plugin = this.plugins[id];
    if (!plugin) return false;
    plugin.userData = clone(data);
    await this.persist();
    return true;
  }
}

/** App-wide registry. Storage is only touched when load/save is called. */
export const pluginRegistry = new PluginRegistry({ storage: new AsyncStoragePluginStorage() });
