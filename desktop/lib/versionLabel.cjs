'use strict';
/**
 * The readable release version. The Windows package uses 0.610.0 (Electron's updater needs three-part semver)
 * and the rest of the release uses 0.610, so the app shows 0.610 (build N).
 */
function readableVersion(version) {
  const raw = String(version || '');
  const m = /^0\.(\d+)\.0$/.exec(raw);
  return m && Number(m[1]) > 0 ? `0.${m[1]}` : raw;
}

/** The version text the Windows app shows: package version plus the CI build number, like the Android app. */
function appVersionLabel(version, build) {
  const n = Number(build);
  const suffix = Number.isFinite(n) && n > 0 ? ` (build ${n})` : '';
  return `${readableVersion(version)}${suffix}`;
}

/**
 * Honest source/provenance text for the Windows app (audit AG-020). Unknown values stay unknown; a
 * verified claim needs a real commit, artifact SHA-256, passing checks and a known signature state.
 */
function formatProvenanceLabel(stamp) {
  if (!stamp || typeof stamp !== 'object') return 'Provenance: unknown. This build has no source stamp.';
  const commitOk = typeof stamp.commit === 'string' && /^[0-9a-f]{40}$/i.test(stamp.commit);
  const artifactOk = !!(stamp.artifact && typeof stamp.artifact === 'object' && typeof stamp.artifact.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(stamp.artifact.sha256));
  const gate = ['pass', 'fail', 'not-run'].includes(stamp.gateStatus) ? stamp.gateStatus : 'not-run';
  const signatureStatus = stamp.signature && typeof stamp.signature === 'object' && ['verified', 'unsigned', 'unknown'].includes(stamp.signature.status)
    ? stamp.signature.status : 'unknown';
  const platform = String(stamp.platform || 'unknown').toLowerCase();
  const signatureOk = signatureStatus !== 'unknown' && (platform !== 'android' || signatureStatus === 'verified');
  const complete = stamp.provenance === 'verified' && commitOk && artifactOk && gate === 'pass' && signatureOk;
  if (complete) {
    const artifact = stamp.artifact;
    return `Provenance: verified; commit ${stamp.commit.slice(0, 12)}; artifact ${String(artifact.name || 'artifact')} (${artifact.sha256.slice(0, 12)}…); signature ${signatureStatus}; checks ${gate}.`;
  }
  const hasAny = !!(stamp.commit || stamp.artifact || stamp.builtAt || gate !== 'not-run' || signatureStatus !== 'unknown');
  if (!hasAny && stamp.provenance !== 'verified') return 'Provenance: unknown. This build has no source stamp.';
  const commit = commitOk ? stamp.commit.slice(0, 12) : 'not recorded';
  const artifact = artifactOk ? `${String(stamp.artifact.name || 'artifact')} (${stamp.artifact.sha256.slice(0, 12)}…)` : 'not stamped';
  return `Provenance: unverified; commit ${commit}; artifact ${artifact}; signature ${signatureStatus}; checks ${gate}.`;
}

module.exports = { appVersionLabel, readableVersion, formatProvenanceLabel };
