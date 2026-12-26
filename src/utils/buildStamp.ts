/**
 * In-app build/source stamp (audit AG-020). Reads build-time metadata from a generated file or ATLAS_BUILD_*
 * environment keys. Missing or conflicting facts stay unknown/unverified; nothing here invents a commit,
 * artifact hash, signature or passing check.
 */
import generatedStamp from './buildStamp.generated.json';

export const BUILD_STAMP_SCHEMA = 'atlas.build-stamp.v1';
export const BUILD_CHECK_NAMES = ['typecheck', 'lint', 'unitTests', 'integrationTests', 'deviceTests'] as const;
export type BuildCheckName = typeof BUILD_CHECK_NAMES[number];
export type BuildCheckStatus = 'pass' | 'fail' | 'not-run';
export type BuildPlatform = 'android' | 'windows' | 'web' | 'unknown';
export type BuildProvenance = 'verified' | 'unverified' | 'unknown';
export type BuildSignatureStatus = 'verified' | 'unsigned' | 'unknown';

export interface BuildArtifact { name: string; bytes: number; sha256: string }
export interface BuildSignature { status: BuildSignatureStatus; detail: string | null }
export interface BuildStamp {
  schema: typeof BUILD_STAMP_SCHEMA;
  source: 'build-script' | 'build-env' | 'unknown';
  version: string | null;
  build: string | null;
  channel: string | null;
  commit: string | null;
  branch: string | null;
  builtAt: string | null;
  platform: BuildPlatform;
  artifact: BuildArtifact | null;
  signature: BuildSignature;
  checks: Record<BuildCheckName, BuildCheckStatus>;
  gateStatus: BuildCheckStatus;
  provenance: BuildProvenance;
  warnings: string[];
}

export interface BuildStampInput {
  schema?: string;
  source?: string;
  version?: string | number | null;
  build?: string | number | null;
  channel?: string | null;
  commit?: string | null;
  branch?: string | null;
  builtAt?: string | null;
  platform?: string | null;
  artifact?: { name?: string; bytes?: number | string | null; sha256?: string | null } | null;
  artifactName?: string | null;
  artifactBytes?: number | string | null;
  artifactSha256?: string | null;
  signature?: string | { status?: string; detail?: string | null } | null;
  signatureStatus?: string | null;
  signatureDetail?: string | null;
  unsigned?: boolean;
  checks?: Record<string, string> | null;
  gateStatus?: string | null;
  warnings?: string[];
}

export interface BuildStampOptions {
  env?: Record<string, string | undefined>;
  generated?: unknown;
  platform?: string;
}

const COMMIT = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const PLATFORMS: readonly BuildPlatform[] = ['android', 'windows', 'web'];
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const isoDate = (value: string): boolean => ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));

function normalizeChecks(raw: Record<string, string> | null | undefined): Record<BuildCheckName, BuildCheckStatus> {
  const input = raw && typeof raw === 'object' ? raw : {};
  const checks = {} as Record<BuildCheckName, BuildCheckStatus>;
  for (const name of BUILD_CHECK_NAMES) {
    const status = text(input[name]);
    checks[name] = status === 'pass' || status === 'fail' || status === 'not-run' ? status : 'not-run';
  }
  return checks;
}

function computeGate(checks: Record<BuildCheckName, BuildCheckStatus>, claimed: string): BuildCheckStatus {
  const claim = text(claimed).toLowerCase();
  const values = BUILD_CHECK_NAMES.map((name) => checks[name]);
  if (values.includes('fail') || claim === 'fail') return 'fail';
  if (claim === 'not-run') return 'not-run';
  return values.every((value) => value === 'pass') ? 'pass' : 'not-run';
}

function normalizePlatform(raw: unknown): BuildPlatform {
  const value = text(raw).toLowerCase();
  const alias = value === 'win32' ? 'windows' : value === 'browser' ? 'web' : value;
  return PLATFORMS.includes(alias as BuildPlatform) ? (alias as BuildPlatform) : 'unknown';
}

function normalizeSignature(raw: BuildStampInput): BuildSignature {
  if (raw.signature && typeof raw.signature === 'object') {
    const obj = raw.signature as { status?: string; detail?: string | null };
    const status = text(obj.status).toLowerCase();
    const detail = text(obj.detail) || null;
    if (status === 'verified' && detail) return { status: 'verified', detail };
    if (status === 'unsigned') return { status: 'unsigned', detail: detail || 'The artifact is not signed.' };
    if (status === 'verified') return { status: 'unknown', detail: 'A verified signature claim needs the verifier detail.' };
    return { status: 'unknown', detail: detail || 'Signing state was not recorded.' };
  }
  if (raw.unsigned === true) return { status: 'unsigned', detail: 'The artifact is explicitly marked unsigned.' };
  const status = text(raw.signature || raw.signatureStatus).toLowerCase();
  const detail = text(raw.signatureDetail) || null;
  if (status === 'verified' && detail) return { status: 'verified', detail };
  if (status === 'verified') return { status: 'unknown', detail: 'A verified signature claim needs the verifier detail.' };
  if (status === 'unsigned') return { status: 'unsigned', detail: detail || 'The artifact is not signed.' };
  return { status: 'unknown', detail: detail || 'Signing state was not recorded.' };
}

function normalizeArtifact(raw: BuildStampInput, warnings: string[]): BuildArtifact | null {
  const source = raw.artifact && typeof raw.artifact === 'object' ? raw.artifact : null;
  const name = text(source ? source.name : raw.artifactName);
  const sha = text(source ? source.sha256 : raw.artifactSha256).toLowerCase();
  const byteInput = source ? source.bytes : raw.artifactBytes;
  const hasBytes = byteInput !== undefined && byteInput !== null && byteInput !== '';
  const parsed = typeof byteInput === 'number' && Number.isInteger(byteInput) ? byteInput : (/^\d+$/.test(text(byteInput)) ? Number(text(byteInput)) : NaN);
  if (!name && !sha && !hasBytes) return null;
  if (!name || !SHA256.test(sha) || !Number.isInteger(parsed) || parsed < 0) {
    warnings.push('Artifact name, byte size or SHA-256 is incomplete or invalid.');
    return null;
  }
  return { name, bytes: parsed, sha256: sha };
}

/** Normalizes any generated or build-environment stamp. Missing facts remain unknown; claims are not trusted. */
function stampSource(raw: BuildStampInput): BuildStamp['source'] {
  const rawSource = text(raw.source);
  return rawSource === 'build-script' || rawSource === 'build-env' ? rawSource : 'unknown';
}

interface StampIdentity { commit: string | null; builtAt: string | null; platform: BuildPlatform }
function stampIdentity(raw: BuildStampInput, warnings: string[]): StampIdentity {
  const rawCommit = text(raw.commit).toLowerCase();
  const commit = COMMIT.test(rawCommit) ? rawCommit : null;
  if (!rawCommit) warnings.push('The source commit is not recorded.');
  else if (!commit) warnings.push('The commit is not a 40-character hexadecimal SHA.');
  const rawBuiltAt = text(raw.builtAt);
  const builtAt = isoDate(rawBuiltAt) ? rawBuiltAt : null;
  if (!rawBuiltAt) warnings.push('The build time is not recorded.');
  else if (!builtAt) warnings.push('builtAt is not a real ISO date-time with a timezone.');
  const platform = normalizePlatform(raw.platform);
  if (platform === 'unknown') warnings.push('The artifact platform is not recorded.');
  return { commit, builtAt, platform };
}

function stampGate(raw: BuildStampInput, checks: Record<BuildCheckName, BuildCheckStatus>, warnings: string[]): BuildCheckStatus {
  const gateStatus = computeGate(checks, text(raw.gateStatus));
  if (text(raw.gateStatus).toLowerCase() === 'pass' && gateStatus !== 'pass') {
    warnings.push('A passing gate claim was ignored because not every check is marked pass.');
  }
  return gateStatus;
}

interface ProvenanceInput {
  source: BuildStamp['source']; commit: string | null; artifact: BuildArtifact | null; builtAt: string | null;
  platform: BuildPlatform; gateStatus: BuildCheckStatus; signature: BuildSignature; hasOtherFacts: boolean; warnings: string[];
}
function provenanceFor(input: ProvenanceInput): BuildProvenance {
  const signedOk = input.signature.status !== 'unknown' && (input.platform !== 'android' || input.signature.status === 'verified');
  const complete = input.source !== 'unknown' && !!input.commit && !!input.artifact && !!input.builtAt && input.platform !== 'unknown' && input.gateStatus === 'pass' && signedOk;
  if (complete) return 'verified';
  const any = !!(input.commit || input.artifact || input.builtAt || input.platform !== 'unknown' || input.signature.status !== 'unknown' || input.hasOtherFacts);
  if (any) input.warnings.push('This stamp is not complete enough to verify provenance.');
  return any ? 'unverified' : 'unknown';
}

export function resolveBuildStamp(rawInput?: BuildStampInput | null): BuildStamp {
  const raw: BuildStampInput = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const warnings: string[] = [];
  const source = stampSource(raw);
  const { commit, builtAt, platform } = stampIdentity(raw, warnings);
  const artifact = normalizeArtifact(raw, warnings);
  if (!artifact) warnings.push('The artifact name, size and SHA-256 are not recorded.');
  const checks = normalizeChecks(raw.checks);
  const gateStatus = stampGate(raw, checks, warnings);
  const signature = normalizeSignature(raw);
  if (signature.status === 'unknown') warnings.push('The signature state is not verified or explicitly unsigned.');
  const hasOtherFacts = !!(text(raw.branch) || text(raw.version) || Object.values(checks).some((value) => value !== 'not-run'));
  const provenance = provenanceFor({ source, commit, artifact, builtAt, platform, gateStatus, signature, hasOtherFacts, warnings });
  return {
    schema: BUILD_STAMP_SCHEMA, source,
    version: text(raw.version) || null,
    build: raw.build === 0 ? '0' : text(raw.build) || null,
    channel: text(raw.channel).toLowerCase() || null,
    commit, branch: text(raw.branch) || null, builtAt, platform, artifact, signature, checks, gateStatus, provenance, warnings,
  };
}

function readEnv(): Record<string, string | undefined> {
  try { return typeof process !== 'undefined' && process.env ? (process.env as Record<string, string | undefined>) : {}; } catch { return {}; }
}

function runtimePlatform(): BuildPlatform {
  try {
    const module = require('react-native') as { Platform?: { OS?: string } };
    return normalizePlatform(module.Platform?.OS);
  } catch { return 'unknown'; }
}

function parseEnvChecks(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of raw.split(',')) {
    const [name, value] = part.split('=').map((item) => item && item.trim());
    if (name && value) out[name] = value;
  }
  return out;
}

function hasStampEnv(env: Record<string, string | undefined>): boolean {
  return Object.keys(env).some((key) => key.startsWith('ATLAS_BUILD_'));
}

function envStampInput(env: Record<string, string | undefined>, platformHint: string): BuildStampInput {
  const hasArtifact = !!(text(env.ATLAS_BUILD_ARTIFACT_NAME) || text(env.ATLAS_BUILD_ARTIFACT_SHA256) || text(env.ATLAS_BUILD_ARTIFACT_BYTES));
  return {
    source: 'build-env',
    version: env.ATLAS_BUILD_VERSION, build: env.ATLAS_BUILD_NUMBER, channel: env.ATLAS_BUILD_CHANNEL,
    commit: env.ATLAS_BUILD_COMMIT, branch: env.ATLAS_BUILD_BRANCH, builtAt: env.ATLAS_BUILD_TIME,
    platform: env.ATLAS_BUILD_PLATFORM || platformHint,
    artifact: hasArtifact ? { name: env.ATLAS_BUILD_ARTIFACT_NAME, bytes: env.ATLAS_BUILD_ARTIFACT_BYTES, sha256: env.ATLAS_BUILD_ARTIFACT_SHA256 } : null,
    signatureStatus: env.ATLAS_BUILD_SIGNATURE_STATUS, signatureDetail: env.ATLAS_BUILD_SIGNATURE_DETAIL,
    checks: parseEnvChecks(text(env.ATLAS_BUILD_CHECKS)), gateStatus: env.ATLAS_BUILD_GATE_STATUS,
  };
}

function stampConflicts(generated: BuildStamp, fromEnv: BuildStamp): string[] {
  const conflicts: string[] = [];
  if (generated.source === 'unknown') return conflicts;
  if (generated.commit && fromEnv.commit && generated.commit !== fromEnv.commit) conflicts.push('Build environment commit conflicts with the generated build stamp.');
  if (generated.artifact && fromEnv.artifact && generated.artifact.sha256 !== fromEnv.artifact.sha256) conflicts.push('Build environment artifact hash conflicts with the generated build stamp.');
  if (generated.platform !== 'unknown' && fromEnv.platform !== 'unknown' && generated.platform !== fromEnv.platform) conflicts.push('Build environment platform conflicts with the generated build stamp.');
  return conflicts;
}

/**
 * The stamp shown in About. A generated build stamp is used unless ATLAS_BUILD_* keys are present at build time.
 * Conflicting values are never merged into a verified claim.
 */
export function getBuildStamp(options: BuildStampOptions = {}): BuildStamp {
  const generated = resolveBuildStamp((options.generated !== undefined ? options.generated : generatedStamp) as BuildStampInput);
  const env = options.env ?? readEnv();
  if (!hasStampEnv(env)) return generated;
  const hint = normalizePlatform(options.platform || generated.platform || runtimePlatform());
  const fromEnv = resolveBuildStamp(envStampInput(env, generated.platform !== 'unknown' ? generated.platform : hint));
  const conflicts = stampConflicts(generated, fromEnv);
  if (!conflicts.length) return fromEnv;
  return { ...fromEnv, provenance: 'unverified', warnings: [...fromEnv.warnings, ...conflicts] };
}

function signatureLabel(signature: BuildSignature): string {
  if (signature.status === 'verified') return signature.detail ? `verified (${signature.detail})` : 'verified';
  if (signature.status === 'unsigned') return 'not signed';
  return 'not recorded';
}

function checksLabel(stamp: BuildStamp): string {
  if (stamp.gateStatus === 'pass') return 'all recorded checks passed';
  if (stamp.gateStatus === 'fail') {
    const failed = BUILD_CHECK_NAMES.filter((name) => stamp.checks[name] === 'fail');
    return failed.length ? `failed (${failed.join(', ')})` : 'failed';
  }
  return 'not all checks recorded';
}

function platformLabel(platform: BuildPlatform): string {
  if (platform === 'android') return 'Android';
  if (platform === 'windows') return 'Windows';
  if (platform === 'web') return 'Web';
  return 'platform not recorded';
}

/** Plain-English lines for About and Diagnose. Every unknown or unverified value is named as such. */
export function formatBuildStampLines(stamp: BuildStamp): string[] {
  const commit = stamp.commit ? stamp.commit.slice(0, 12) : 'not recorded in this build';
  const artifact = stamp.artifact
    ? `${stamp.artifact.name} (${stamp.artifact.bytes} bytes, SHA-256 ${stamp.artifact.sha256.slice(0, 16)}…)`
    : 'not stamped';
  const branchText = stamp.branch ? ` (${stamp.branch})` : '';
  const buildText = stamp.build ? ` (build ${stamp.build})` : '';
  const channelText = stamp.channel ? ` · ${stamp.channel} channel` : '';
  const lines = [
    `Source commit: ${commit}${branchText}`,
    `Version: ${stamp.version ?? 'not recorded in this build'}${buildText}${channelText}`,
    `Built: ${stamp.builtAt ?? 'not recorded'} on ${platformLabel(stamp.platform)}`,
    `Artifact: ${artifact}`,
    `Signature: ${signatureLabel(stamp.signature)}`,
    `Checks: ${checksLabel(stamp)}`,
    `Provenance: ${stamp.provenance}`,
  ];
  if (stamp.provenance === 'unknown') {
    lines.push('This is a development or placeholder build: no source commit is stamped. About cannot confirm the commit, artifact hash or checks.');
  } else if (stamp.provenance === 'unverified') {
    if (stamp.commit && !stamp.artifact) {
      lines.push('This build carries the source commit but has no artifact hash, signature or complete check record. It is not a signed release build.');
    } else {
      lines.push('This build has incomplete or unverified provenance. Do not treat it as a signed release build.');
    }
  } else {
    lines.push('This build carries a complete source stamp.');
  }
  return lines;
}
