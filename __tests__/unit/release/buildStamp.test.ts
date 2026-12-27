/** Audit AG-020: the in-app source stamp never fabricates commit, artifact hash, signature or gate claims. */
import { formatBuildStampLines, getBuildStamp, resolveBuildStamp } from '../../../src/utils/buildStamp';

const COMMIT = '546b344f4c355b6e191ee55cd163d6b9d126bb91';
const SHA = 'a'.repeat(64);
const BUILT_AT = '2026-12-25T10:00:00.000Z';
const checks = { typecheck: 'pass', lint: 'pass', unitTests: 'pass', integrationTests: 'pass', deviceTests: 'pass' };

function completeInput(over: Record<string, unknown> = {}) {
  return {
    source: 'build-script', version: '0.0.605', build: '42', channel: 'developer', commit: COMMIT, branch: 'fix/audit-nbug-updates',
    builtAt: BUILT_AT, platform: 'android', artifact: { name: 'Atlantis-42.apk', bytes: 9, sha256: SHA },
    signature: { status: 'verified', detail: 'apksigner verify --print-certs' }, checks, gateStatus: 'pass', ...over,
  };
}

describe('in-app build stamp', () => {
  it('marks a complete artifact stamp verified and formats every fact', () => {
    const stamp = resolveBuildStamp(completeInput());
    expect(stamp.provenance).toBe('verified');
    expect(stamp.gateStatus).toBe('pass');
    expect(stamp.signature).toEqual({ status: 'verified', detail: 'apksigner verify --print-certs' });
    expect(stamp.artifact).toEqual({ name: 'Atlantis-42.apk', bytes: 9, sha256: SHA });
    const lines = formatBuildStampLines(stamp);
    expect(lines.join('\n')).toContain(`Source commit: ${COMMIT.slice(0, 12)}`);
    expect(lines.join('\n')).toContain('Version: 0.0.605 (build 42) · developer channel');
    expect(lines.join('\n')).toContain('Atlantis-42.apk (9 bytes');
    expect(lines.join('\n')).toContain('Signature: verified (apksigner verify --print-certs)');
    expect(lines.join('\n')).toContain('Checks: all recorded checks passed');
    expect(lines.join('\n')).toContain('Provenance: verified');
    expect(lines.join('\n')).toContain('complete source stamp');
  });

  it('shows unknown for the default build and never claims verified provenance', () => {
    const stamp = getBuildStamp({ env: {}, generated: { source: 'unknown' }, platform: 'android' });
    expect(stamp.provenance).toBe('unknown');
    expect(stamp.commit).toBeNull();
    expect(stamp.artifact).toBeNull();
    const text = formatBuildStampLines(stamp).join('\n');
    expect(text).toContain('Source commit: not recorded in this build');
    expect(text).toContain('Version: not recorded in this build');
    expect(text).toContain('Artifact: not stamped');
    expect(text).toContain('Signature: not recorded');
    expect(text).toContain('Checks: not all checks recorded');
    expect(text).toContain('Provenance: unknown');
    expect(text).toContain('This is a development or placeholder build: no source commit is stamped. About cannot confirm the commit, artifact hash or checks.');
    expect(text).not.toContain('Provenance: verified');
  });

  it('names a source-only build as unverified and never calls it a signed release', () => {
    const stamp = resolveBuildStamp({
      source: 'build-script', version: '0.0.606', build: '7', channel: 'developer', commit: COMMIT, branch: 'fix/audit-nbug-updates',
      builtAt: BUILT_AT, platform: 'android',
    });
    expect(stamp.provenance).toBe('unverified');
    expect(stamp.artifact).toBeNull();
    const text = formatBuildStampLines(stamp).join('\n');
    expect(text).toContain('Source commit: 546b344f4c35 (fix/audit-nbug-updates)');
    expect(text).toContain('Version: 0.0.606 (build 7) · developer channel');
    expect(text).toContain('This build carries the source commit but has no artifact hash, signature or complete check record. It is not a signed release build.');
    expect(text).not.toContain('This build carries a complete source stamp.');
  });

  it('refuses to verify partial stamps, forged pass claims, missing signatures or unsigned Android builds', () => {
    expect(resolveBuildStamp(completeInput({ commit: '546b344f' })).provenance).toBe('unverified');
    expect(resolveBuildStamp(completeInput({ artifact: { name: 'a.apk', bytes: 9, sha256: 'abc' } })).provenance).toBe('unverified');
    expect(resolveBuildStamp(completeInput({ builtAt: 'today' })).provenance).toBe('unverified');
    expect(resolveBuildStamp(completeInput({ platform: 'ios' })).platform).toBe('unknown');
    const fakePass = resolveBuildStamp(completeInput({ checks: { typecheck: 'pass', lint: 'not-run' } }));
    expect(fakePass.gateStatus).toBe('not-run');
    expect(fakePass.provenance).toBe('unverified');
    expect(fakePass.warnings.join(' ')).toContain('passing gate claim was ignored');
    expect(resolveBuildStamp(completeInput({ checks: { ...checks, lint: 'fail' } })).gateStatus).toBe('fail');
    expect(resolveBuildStamp(completeInput({ signature: { status: 'verified' } })).signature.status).toBe('unknown');
    expect(resolveBuildStamp(completeInput({ signature: 'verified' })).signature.status).toBe('unknown');
    const unsignedAndroid = resolveBuildStamp(completeInput({ signature: { status: 'unsigned', detail: 'not signed' } }));
    expect(unsignedAndroid.provenance).toBe('unverified');
    const unsignedWeb = resolveBuildStamp(completeInput({ platform: 'web', signature: { status: 'unsigned', detail: 'static files' } }));
    expect(unsignedWeb.provenance).toBe('verified');
    expect(formatBuildStampLines(unsignedAndroid).join('\n')).toContain('incomplete or unverified provenance');
  });

  it('reads build-time ATLAS_BUILD_* env values and detects conflicts with the generated stamp', () => {
    const env = {
      ATLAS_BUILD_VERSION: '0.0.605', ATLAS_BUILD_NUMBER: '42', ATLAS_BUILD_COMMIT: COMMIT,
      ATLAS_BUILD_BRANCH: 'main', ATLAS_BUILD_TIME: BUILT_AT, ATLAS_BUILD_PLATFORM: 'windows',
      ATLAS_BUILD_ARTIFACT_NAME: 'Atlantis-Setup.exe', ATLAS_BUILD_ARTIFACT_BYTES: '120', ATLAS_BUILD_ARTIFACT_SHA256: SHA,
      ATLAS_BUILD_SIGNATURE_STATUS: 'unsigned', ATLAS_BUILD_SIGNATURE_DETAIL: 'unsigned installer',
      ATLAS_BUILD_CHECKS: 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass,deviceTests=pass',
    };
    const fromEnv = getBuildStamp({ env, generated: { source: 'unknown' } });
    expect(fromEnv.source).toBe('build-env');
    expect(fromEnv.platform).toBe('windows');
    expect(fromEnv.provenance).toBe('verified');
    expect(fromEnv.artifact).toMatchObject({ name: 'Atlantis-Setup.exe', bytes: 120 });
    expect(formatBuildStampLines(fromEnv).join('\n')).toContain('Provenance: verified');

    const conflict = getBuildStamp({
      env,
      generated: completeInput({ platform: 'android', artifact: { name: 'Atlantis-42.apk', bytes: 9, sha256: 'b'.repeat(64) } }),
    });
    expect(conflict.provenance).toBe('unverified');
    expect(conflict.warnings.join(' ')).toContain('conflicts with the generated build stamp');
    expect(formatBuildStampLines(conflict).join('\n')).not.toContain('Provenance: verified');

    const envNoVerifier = getBuildStamp({ env: { ...env, ATLAS_BUILD_SIGNATURE_STATUS: 'verified', ATLAS_BUILD_SIGNATURE_DETAIL: '' }, generated: { source: 'unknown' } });
    expect(envNoVerifier.signature.status).toBe('unknown');
    expect(envNoVerifier.provenance).toBe('unverified');
  });

  it('keeps the checked-in generated stamp unknown until a build writes one', () => {
    const stamp = getBuildStamp({ env: {} });
    expect(stamp.provenance).toBe('unknown');
    expect(stamp.commit).toBeNull();
    expect(stamp.artifact).toBeNull();
    expect(stamp.gateStatus).toBe('not-run');
  });
});
