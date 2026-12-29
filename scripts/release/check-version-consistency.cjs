// One version everywhere: mobile, web and desktop package manifests/locks, Android build.gradle and release notes must agree.
const fs = require('node:fs');
const path = require('node:path');

function versions(root) {
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const pkg = JSON.parse(read('package.json')).version;
  const lock = JSON.parse(read('package-lock.json'));
  const gradle = /versionName\s+"([^"]+)"/.exec(read('android/app/build.gradle'))?.[1];
  const desktopPkg = JSON.parse(read('desktop/package.json')).version;
  const desktopLock = JSON.parse(read('desktop/package-lock.json'));
  const webPkg = JSON.parse(read('web/package.json')).version;
  const webLock = JSON.parse(read('web/package-lock.json'));
  const iosMarketing = /MARKETING_VERSION\s*=\s*([^;]+);/.exec(read('ios/OffgridMobile.xcodeproj/project.pbxproj'))?.[1]?.trim();
  const notes = read('docs/ATLAS_RELEASE_0.0.105.md');
  return {
    pkg, lock: lock.version, lockRoot: lock.packages?.['']?.version, gradle,
    desktopPkg, desktopLock: desktopLock.version, desktopLockRoot: desktopLock.packages?.['']?.version,
    webPkg, webLock: webLock.version, webLockRoot: webLock.packages?.['']?.version, iosMarketing,
    hasNotes: new RegExp(`^- ${pkg.replace(/\./g, '\\.')}\\b`, 'm').test(notes),
  };
}

// Electron's packaging and updater need three-part semver, so the desktop package may write the two-part
// release version 0.610 as 0.610.0. The app still shows 0.610.
const desktopMatches = (value, expected) => value === expected || (/^\d+\.\d+$/.test(expected) && value === `${expected}.0`);

/** The problems found (an empty list means the version is consistent). */
function problems(v) {
  const out = [];
  for (const [name, value, desktop] of [
    ['package-lock.json (top)', v.lock], ['package-lock.json (root package)', v.lockRoot],
    ['android/app/build.gradle versionName', v.gradle],
    ['desktop/package.json', v.desktopPkg, true], ['desktop/package-lock.json (top)', v.desktopLock, true],
    ['desktop/package-lock.json (root package)', v.desktopLockRoot, true],
    ['web/package.json', v.webPkg], ['web/package-lock.json (top)', v.webLock],
    ['web/package-lock.json (root package)', v.webLockRoot],
    ['ios/OffgridMobile.xcodeproj MARKETING_VERSION', v.iosMarketing],
  ]) {
    if (desktop ? !desktopMatches(value, v.pkg) : value !== v.pkg) out.push(`${name} is ${value ?? 'missing'}, package.json is ${v.pkg}`);
  }
  if (!v.hasNotes) out.push(`docs/ATLAS_RELEASE_0.0.105.md has no "- ${v.pkg}:" entry, so the release would show the wrong notes`);
  return out;
}

module.exports = { versions, problems };

if (require.main === module) {
  const found = problems(versions(path.join(__dirname, '..', '..')));
  if (found.length) { console.error(`Version check failed:\n- ${found.join('\n- ')}`); process.exit(1); }
  console.log('Version check passed: package.json, lockfile, build.gradle and the release notes agree.');
}
