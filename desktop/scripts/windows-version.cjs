#!/usr/bin/env node
'use strict';
/**
 * The version electron-builder packs for Windows. Its updater needs three-part semver, so the release
 * version 0.610 is packed as 0.610.0; the app shows 0.610 (see lib/versionLabel.cjs).
 */
function windowsPackageVersion(version) {
  const raw = String(version || '').trim();
  return /^\d+\.\d+$/.test(raw) && !raw.endsWith('.0') ? `${raw}.0` : raw;
}

module.exports = { windowsPackageVersion };

if (require.main === module) {
  const pkg = require('../package.json');
  process.stdout.write(windowsPackageVersion(pkg.version));
}
