/** Shared plugin package types. A manifest describes capabilities and secret references, never secret values. */

export const PLUGIN_PERMISSIONS = [
  'network',
  'files.read',
  'files.write',
  'secrets.read',
  'secrets.write',
  'tools.invoke',
  'events.emit',
  'events.receive',
  'channels.send',
  'webhook',
  'mcp.serve',
  'integrations.manage',
] as const;

export type PluginPermission = typeof PLUGIN_PERMISSIONS[number];
export type PluginKind = 'tool' | 'skill' | 'channel' | 'connector' | 'workflow' | 'ui';
export type PluginTrustStatus = 'verified' | 'unverified' | 'rejected';

export interface PluginSecretRef {
  key: string;
  label: string;
  required?: boolean;
  description?: string;
}

export interface PluginToolDecl {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface PluginEventDecl {
  name: string;
  description?: string;
}

export type PluginSettingType = 'string' | 'boolean' | 'number' | 'select';

export interface PluginSettingDecl {
  key: string;
  label: string;
  type: PluginSettingType;
  options?: string[];
  default?: string | number | boolean;
}

export interface PluginSignature {
  algorithm: string;
  keyId: string;
  signature: string;
  signedAt?: string;
}

export interface PluginManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  version: string;
  description: string;
  kind: PluginKind;
  permissions: PluginPermission[];
  scopes: string[];
  secrets: PluginSecretRef[];
  tools: PluginToolDecl[];
  events: PluginEventDecl[];
  settings: PluginSettingDecl[];
  signature?: PluginSignature;
}

export type PluginSettingValue = string | number | boolean;

export interface InstalledPlugin {
  manifest: PluginManifest;
  installedAt: number;
  updatedAt: number;
  trust: PluginTrustStatus;
  signer?: string;
  trustReason?: string;
  enabled: boolean;
  grantedPermissions: PluginPermission[];
  grantedScopes: string[];
  settings: Record<string, PluginSettingValue>;
  /** Per-plugin app data. An update or rollback keeps it unless the caller changes it. */
  userData: Record<string, unknown>;
  previous?: InstalledPluginSnapshot;
}

export interface InstalledPluginSnapshot {
  manifest: PluginManifest;
  trust: PluginTrustStatus;
  signer?: string;
  trustReason?: string;
  grantedPermissions: PluginPermission[];
  grantedScopes: string[];
  settings: Record<string, PluginSettingValue>;
  updatedAt: number;
}

export interface PluginStorage {
  load(): Promise<Record<string, InstalledPlugin> | null>;
  save(plugins: Record<string, InstalledPlugin>): Promise<void>;
}
