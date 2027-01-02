/** Validate and normalize plugin manifests, and work out which permissions change between versions. */
import { isValidSemver } from './semver';
import {
  PLUGIN_PERMISSIONS, type PluginEventDecl, type PluginKind, type PluginManifest, type PluginPermission,
  type PluginSecretRef, type PluginSettingDecl, type PluginSettingType, type PluginSignature, type PluginToolDecl,
} from './types';

export const PLUGIN_ID = /^[a-z0-9][a-z0-9._-]{1,63}$/;
export const SECRET_REF = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const SCOPE_NAME = /^[a-z][a-z0-9_.:-]{1,63}$/;
const TOOL_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
const KINDS: PluginKind[] = ['tool', 'skill', 'channel', 'connector', 'workflow', 'ui'];
const SETTING_TYPES: PluginSettingType[] = ['string', 'boolean', 'number', 'select'];
const PERMISSIONS = new Set<string>(PLUGIN_PERMISSIONS);
const SECRET_REF_KEYS = new Set(['key', 'label', 'required', 'description']);

export type PluginValidationResult =
  | { ok: true; manifest: PluginManifest }
  | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function cleanText(value: unknown, max: number): string {
  return text(value).replace(/\s+/g, ' ').slice(0, max);
}

function uniqueStrings(raw: unknown, errors: string[], options: { label: string; pattern: RegExp; allowEmpty: boolean }): string[] {
  const { label, pattern, allowEmpty } = options;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) { errors.push(`${label} must be a list.`); return []; }
  const out: string[] = [];
  for (const item of raw) {
    const value = typeof item === 'string' ? item.trim() : '';
    if (!value || !pattern.test(value)) { errors.push(`${label} contains an invalid entry: ${String(item).slice(0, 40)}`); continue; }
    if (out.includes(value)) { errors.push(`${label} repeats ${value}.`); continue; }
    out.push(value);
  }
  if (!allowEmpty && out.length === 0) errors.push(`${label} must contain at least one entry.`);
  return out;
}

function validateSecretRefs(raw: unknown, errors: string[]): PluginSecretRef[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) { errors.push('secrets must be a list.'); return []; }
  if (raw.length > 20) errors.push('A plugin can declare at most 20 secrets.');
  const out: PluginSecretRef[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!isRecord(item)) { errors.push('Each secret must be an object.'); continue; }
    if (Object.keys(item).some((key) => !SECRET_REF_KEYS.has(key))) {
      errors.push('Secret references must not contain secret values. Only key, label, required and description are allowed.');
      continue;
    }
    const key = text(item.key);
    if (!SECRET_REF.test(key)) { errors.push(`Secret key is invalid: ${key || '(empty)'}`); continue; }
    if (out.some((entry) => entry.key === key)) { errors.push(`Secret key repeats: ${key}`); continue; }
    const label = cleanText(item.label ?? key, 80);
    if (!label) { errors.push(`Secret ${key} needs a label.`); continue; }
    if (item.required !== undefined && typeof item.required !== 'boolean') errors.push(`Secret ${key} required must be true or false.`);
    const description = item.description === undefined ? undefined : cleanText(item.description, 240);
    out.push({ key, label, required: item.required === true, ...(description ? { description } : {}) });
  }
  return out;
}

function validateTools(raw: unknown, errors: string[]): PluginToolDecl[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) { errors.push('tools must be a list.'); return []; }
  if (raw.length > 50) errors.push('A plugin can declare at most 50 tools.');
  const out: PluginToolDecl[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!isRecord(item)) { errors.push('Each tool must be an object.'); continue; }
    const name = text(item.name);
    if (!TOOL_NAME.test(name)) { errors.push(`Tool name is invalid: ${name || '(empty)'}`); continue; }
    if (out.some((entry) => entry.name === name)) { errors.push(`Tool name repeats: ${name}`); continue; }
    const description = item.description === undefined ? undefined : cleanText(item.description, 300);
    if (item.inputSchema !== undefined && !isRecord(item.inputSchema)) errors.push(`Tool ${name} inputSchema must be an object.`);
    out.push({ name, ...(description ? { description } : {}), ...(isRecord(item.inputSchema) ? { inputSchema: item.inputSchema } : {}) });
  }
  return out;
}

function validateEvents(raw: unknown, errors: string[]): PluginEventDecl[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) { errors.push('events must be a list.'); return []; }
  if (raw.length > 30) errors.push('A plugin can declare at most 30 events.');
  const out: PluginEventDecl[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!isRecord(item)) { errors.push('Each event must be an object.'); continue; }
    const name = text(item.name);
    if (!TOOL_NAME.test(name)) { errors.push(`Event name is invalid: ${name || '(empty)'}`); continue; }
    if (out.some((entry) => entry.name === name)) { errors.push(`Event name repeats: ${name}`); continue; }
    const description = item.description === undefined ? undefined : cleanText(item.description, 240);
    out.push({ name, ...(description ? { description } : {}) });
  }
  return out;
}

function parseSetting(item: unknown): PluginSettingDecl | string {
  if (!isRecord(item)) return 'Each setting must be an object.';
  const key = text(item.key);
  if (!SECRET_REF.test(key)) return `Setting key is invalid: ${key || '(empty)'}`;
  if (!SETTING_TYPES.includes(item.type as PluginSettingType)) return `Setting ${key} has an invalid type.`;
  const declared = item as { type: PluginSettingType; label?: unknown; options?: unknown; default?: unknown };
  const label = cleanText(declared.label ?? key, 80);
  if (!label) return `Setting ${key} needs a label.`;
  const setting: PluginSettingDecl = { key, label, type: declared.type };
  if (declared.type === 'select') {
    const options = Array.isArray(declared.options) ? declared.options.map((option) => text(option)).filter(Boolean) : [];
    settingsOptions(setting, options);
    if (!setting.options || setting.options.length === 0) return `Setting ${key} needs at least one option.`;
  }
  if (declared.default !== undefined) {
    if (!settingDefaultOk(declared.type, declared.default)) return `Setting ${key} has a default of the wrong type.`;
    if (declared.type === 'select' && !(setting.options ?? []).includes(String(declared.default))) return `Setting ${key} default is not one of its options.`;
    setting.default = declared.default as string | number | boolean;
  }
  return setting;
}

function settingsOptions(setting: PluginSettingDecl, raw: string[]): void {
  setting.options = Array.from(new Set(raw)).slice(0, 30);
}

function settingDefaultOk(type: PluginSettingType, value: unknown): boolean {
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === 'string';
}

function validateSettings(raw: unknown, errors: string[]): PluginSettingDecl[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) { errors.push('settings must be a list.'); return []; }
  if (raw.length > 30) errors.push('A plugin can declare at most 30 settings.');
  const out: PluginSettingDecl[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 30)) {
    const parsed = parseSetting(item);
    if (typeof parsed === 'string') { errors.push(parsed); continue; }
    if (seen.has(parsed.key)) { errors.push(`Setting key repeats: ${parsed.key}`); continue; }
    seen.add(parsed.key);
    out.push(parsed);
  }
  return out;
}

function validateSignature(raw: unknown, errors: string[]): PluginSignature | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) { errors.push('signature must be an object.'); return undefined; }
  const algorithm = text(raw.algorithm);
  const keyId = text(raw.keyId);
  const signature = text(raw.signature);
  if (!algorithm || !keyId || !signature) { errors.push('signature needs algorithm, keyId and signature.'); return undefined; }
  if (raw.signedAt !== undefined && !Number.isFinite(Date.parse(String(raw.signedAt)))) errors.push('signature signedAt must be an ISO date.');
  return { algorithm, keyId, signature, ...(raw.signedAt !== undefined ? { signedAt: String(raw.signedAt) } : {}) };
}

/** Validates an unknown manifest and returns a clean copy with no unknown fields or secret values. */
export function validatePluginManifest(raw: unknown): PluginValidationResult {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ['The plugin manifest must be a JSON object.'] };
  if (raw.schemaVersion !== 1) errors.push('schemaVersion must be 1.');
  const id = text(raw.id);
  if (!PLUGIN_ID.test(id)) errors.push('id must use lower-case letters, numbers, dots, dashes or underscores (2 to 64 characters).');
  const name = cleanText(raw.name, 80);
  if (!name) errors.push('name is required.');
  const version = text(raw.version);
  if (!isValidSemver(version)) errors.push('version must be a semantic version such as 1.2.3.');
  const description = cleanText(raw.description, 500);
  if (!description) errors.push('description is required.');
  const kind = text(raw.kind) as PluginKind;
  if (!KINDS.includes(kind)) errors.push(`kind must be one of: ${KINDS.join(', ')}.`);
  let permissions: PluginPermission[] = [];
  if (!Array.isArray(raw.permissions)) errors.push('permissions must be a list.');
  else {
    const seen = new Set<string>();
    permissions = [];
    for (const item of raw.permissions) {
      if (typeof item !== 'string' || !PERMISSIONS.has(item)) { errors.push(`Unknown permission: ${String(item).slice(0, 40)}`); continue; }
      if (seen.has(item)) { errors.push(`Permission repeats: ${item}`); continue; }
      seen.add(item);
      permissions.push(item as PluginPermission);
    }
  }
  const scopes = uniqueStrings(raw.scopes, errors, { label: 'scopes', pattern: SCOPE_NAME, allowEmpty: true });
  const secrets = validateSecretRefs(raw.secrets, errors);
  const tools = validateTools(raw.tools, errors);
  const events = validateEvents(raw.events, errors);
  const settings = validateSettings(raw.settings, errors);
  const signature = validateSignature(raw.signature, errors);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    manifest: {
      schemaVersion: 1, id, name, version, description, kind, permissions, scopes, secrets, tools, events, settings,
      ...(signature ? { signature } : {}),
    },
  };
}

export interface PluginConsentDiff {
  addedPermissions: PluginPermission[];
  removedPermissions: PluginPermission[];
  addedScopes: string[];
  removedScopes: string[];
  requiresConsent: boolean;
}

/** What a new version asks for that the old grant did not include. Removed permissions need no new consent. */
export function diffPluginConsent(previous: Pick<PluginManifest, 'permissions' | 'scopes'> | null | undefined, next: Pick<PluginManifest, 'permissions' | 'scopes'>): PluginConsentDiff {
  const oldPermissions = new Set(previous?.permissions ?? []);
  const oldScopes = new Set(previous?.scopes ?? []);
  const newPermissions = new Set(next.permissions);
  const newScopes = new Set(next.scopes);
  const addedPermissions = next.permissions.filter((item) => !oldPermissions.has(item));
  const removedPermissions = (previous?.permissions ?? []).filter((item) => !newPermissions.has(item));
  const addedScopes = next.scopes.filter((item) => !oldScopes.has(item));
  const removedScopes = (previous?.scopes ?? []).filter((item) => !newScopes.has(item));
  return { addedPermissions, removedPermissions, addedScopes, removedScopes, requiresConsent: addedPermissions.length > 0 || addedScopes.length > 0 };
}

export interface PluginConsentApproval {
  permissions: string[];
  scopes?: string[];
}

/** Checks that the caller explicitly approved every permission/scope that needs consent. */
export function hasPluginConsent(diff: PluginConsentDiff, approval: PluginConsentApproval | undefined): boolean {
  if (!diff.requiresConsent) return true;
  if (!approval) return false;
  const permissions = new Set(approval.permissions ?? []);
  const scopes = new Set(approval.scopes ?? []);
  return diff.addedPermissions.every((item) => permissions.has(item)) && diff.addedScopes.every((item) => scopes.has(item));
}

/** Plain permission labels for a review screen. Never includes secret values. */
export function manifestPermissionLabels(manifest: Pick<PluginManifest, 'permissions' | 'scopes'>): string[] {
  return [...manifest.permissions.map((item) => `Permission: ${item}`), ...manifest.scopes.map((item) => `Scope: ${item}`)];
}
