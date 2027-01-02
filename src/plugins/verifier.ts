/* eslint-disable no-bitwise -- UTF-8 byte encoding uses bit masks. */
/** Signed plugin package verification. Fail closed when verification is required; never report a fake verified state. */
import { logIgnored } from '../utils/logIgnored';
import type { PluginManifest, PluginSignature, PluginTrustStatus } from './types';

export interface PluginVerifierResult {
  trusted: boolean;
  signer?: string;
  reason?: string;
}

export interface PluginVerifier {
  verify(input: { manifest: PluginManifest; signature: PluginSignature; packageBytes?: string }): PluginVerifierResult | Promise<PluginVerifierResult>;
}

/** Public keys trusted by this build. An empty map rejects every signature instead of guessing a trust root. */
export interface PluginTrustedKey {
  signer: string;
  /** Base64 encoded raw Ed25519 public key (32 bytes). */
  publicKey: string;
}

export type PluginTrustedKeys = Readonly<Record<string, PluginTrustedKey>>;

export const DEFAULT_PLUGIN_TRUST_KEYS: PluginTrustedKeys = Object.freeze({});

export interface PluginVerificationOptions {
  verifier?: PluginVerifier;
  /** Defaults to true. Unsigned or unverified packages are rejected unless this is false. */
  requireSignature?: boolean;
  packageBytes?: string;
  /** Used only when no explicit verifier is given. An empty map still rejects every signature. */
  trustedKeys?: PluginTrustedKeys;
}

export interface PluginSignatureCheck {
  trust: PluginTrustStatus;
  signer?: string;
  reason?: string;
  requiresSignature: boolean;
}

export const PLUGIN_SIGNING_DOMAIN = 'atlas-plugin-manifest-v1\n';

function stableJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  return 'null';
}

/** Canonical payload a publisher signs: the validated manifest without its signature, keys sorted at every level. */
export function pluginSigningPayload(manifest: PluginManifest): string {
  const { signature: _signature, ...unsigned } = manifest;
  return PLUGIN_SIGNING_DOMAIN + stableJson(unsigned);
}

function encodeUtf8(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x7f) out.push(code);
    else if (code <= 0x7ff) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code <= 0xffff) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(out);
}

/** Strict base64 decoder. Returns null for anything that is not clean base64. */
export function decodeBase64Bytes(value: string): Uint8Array | null {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/\s+/g, '');
  if (!clean || clean.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
  try {
    const atobFn = (globalThis as unknown as { atob?: (input: string) => string }).atob;
    if (typeof atobFn !== 'function') return null;
    const binary = atobFn(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

interface SubtleCryptoLike {
  importKey(format: string, keyData: Uint8Array, algorithm: string | { name: string }, extractable: boolean, keyUsages: string[]): Promise<unknown>;
  verify(algorithm: string | { name: string }, key: unknown, signature: Uint8Array, data: Uint8Array): Promise<boolean>;
}

function subtleCrypto(): SubtleCryptoLike | null {
  const subtle = (globalThis as unknown as { crypto?: { subtle?: SubtleCryptoLike } }).crypto?.subtle;
  if (!subtle || typeof subtle.importKey !== 'function' || typeof subtle.verify !== 'function') return null;
  return subtle;
}

/**
 * Real Ed25519 signature verifier using the platform Web Crypto API. Only keys in `trustedKeys` are accepted.
 * On a platform without Ed25519 Web Crypto support every signature is rejected (fail closed).
 */
export function createWebCryptoPluginVerifier(options: { trustedKeys: PluginTrustedKeys; subtle?: SubtleCryptoLike | null }): PluginVerifier {
  const trustedKeys = options.trustedKeys ?? {};
  return {
    async verify({ manifest, signature }): Promise<PluginVerifierResult> {
      if (!signature || typeof signature !== 'object') return { trusted: false, reason: 'The plugin signature is missing.' };
      const algorithm = typeof signature.algorithm === 'string' ? signature.algorithm.trim().toLowerCase() : '';
      if (algorithm !== 'ed25519') return { trusted: false, reason: `Unsupported signature algorithm: ${algorithm || 'none'}. Only Ed25519 is supported.` };
      const trusted = Object.prototype.hasOwnProperty.call(trustedKeys, signature.keyId) ? trustedKeys[signature.keyId] : undefined;
      if (!trusted) return { trusted: false, reason: 'Unknown signer key.' };
      const signer = typeof trusted.signer === 'string' ? trusted.signer.trim() : '';
      if (!signer) return { trusted: false, reason: 'The trusted signer has no name.' };
      const publicKey = decodeBase64Bytes(trusted.publicKey);
      if (!publicKey || publicKey.length !== 32) return { trusted: false, reason: 'The trusted public key is not a valid Ed25519 key.' };
      const signatureBytes = decodeBase64Bytes(signature.signature);
      if (!signatureBytes || signatureBytes.length !== 64) return { trusted: false, reason: 'The plugin signature is not valid base64 Ed25519 data.' };
      const subtle = options.subtle === undefined ? subtleCrypto() : options.subtle;
      if (!subtle) return { trusted: false, reason: 'Secure signature verification is not available on this device.' };
      try {
        const key = await subtle.importKey('raw', publicKey, 'Ed25519', false, ['verify']);
        const ok = await subtle.verify('Ed25519', key, signatureBytes, encodeUtf8(pluginSigningPayload(manifest)));
        return ok ? { trusted: true, signer } : { trusted: false, reason: 'The plugin signature does not match the manifest.' };
      } catch {
        return { trusted: false, reason: 'Ed25519 signature verification failed on this device.' };
      }
    },
  };
}

export async function verifyPluginSignature(manifest: PluginManifest, options: PluginVerificationOptions = {}): Promise<PluginSignatureCheck> {
  const requiresSignature = options.requireSignature ?? true;
  const signature = manifest.signature;
  if (!signature) {
    return {
      trust: requiresSignature ? 'rejected' : 'unverified',
      requiresSignature,
      reason: requiresSignature ? 'A plugin signature is required, but this package is unsigned.' : 'This package is unsigned.',
    };
  }
  const verifier = options.verifier
    ?? (options.trustedKeys && Object.keys(options.trustedKeys).length > 0 ? createWebCryptoPluginVerifier({ trustedKeys: options.trustedKeys }) : undefined);
  if (!verifier) {
    return {
      trust: requiresSignature ? 'rejected' : 'unverified',
      requiresSignature,
      reason: 'No signature verifier is configured, so the signature could not be trusted.',
    };
  }
  let result: PluginVerifierResult;
  try {
    result = await verifier.verify({ manifest, signature, ...(options.packageBytes !== undefined ? { packageBytes: options.packageBytes } : {}) });
  } catch (error) {
    logIgnored('plugins/verifier.ts verify')(error);
    return { trust: 'rejected', requiresSignature, reason: 'Signature verification failed.' };
  }
  const signer = typeof result?.signer === 'string' ? result.signer.trim() : '';
  if (result?.trusted === true && signer) return { trust: 'verified', signer, requiresSignature };
  if (result?.trusted === true) {
    return { trust: 'rejected', requiresSignature, reason: 'The verifier did not name a trusted signer.' };
  }
  return { trust: 'rejected', requiresSignature, reason: result?.reason?.trim() || 'The plugin signature was not trusted.' };
}

export function trustSummary(check: Pick<PluginSignatureCheck, 'trust' | 'signer' | 'reason'>): string {
  if (check.trust === 'verified') return `Verified signer: ${check.signer ?? 'unknown'}`;
  if (check.trust === 'unverified') return `Unsigned or unverified: ${check.reason ?? 'signature not checked'}`;
  return `Rejected: ${check.reason ?? 'signature not trusted'}`;
}
