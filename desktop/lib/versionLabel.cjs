'use strict';
/** The version text the Windows app shows: package version plus the CI build number, like the Android app. */
function appVersionLabel(version, build) {
  const n = Number(build);
  const suffix = Number.isFinite(n) && n > 0 ? ` (build ${n})` : '';
  return `${String(version || '')}${suffix}`;
}

module.exports = { appVersionLabel };
