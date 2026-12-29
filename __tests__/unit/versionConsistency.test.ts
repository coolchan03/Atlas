const { problems, versions } = require('../../scripts/release/check-version-consistency.cjs');
import path from 'node:path';

describe('one version everywhere', () => {
  it('holds for this checkout (so a bump that forgets the lockfile, build.gradle or the notes fails here)', () => {
    expect(problems(versions(path.join(__dirname, '..', '..')))).toEqual([]);
  });

  it('accepts the three-part semver desktop package for a two-part release version', () => {
    expect(problems({
      pkg: '0.610', lock: '0.610', lockRoot: '0.610', gradle: '0.610',
      desktopPkg: '0.610.0', desktopLock: '0.610.0', desktopLockRoot: '0.610.0',
      webPkg: '0.610', webLock: '0.610', webLockRoot: '0.610', iosMarketing: '0.610', hasNotes: true,
    })).toEqual([]);
    expect(problems({
      pkg: '0.610', lock: '0.610', lockRoot: '0.610', gradle: '0.610',
      desktopPkg: '0.610.1', desktopLock: '0.610.1', desktopLockRoot: '0.610.1',
      webPkg: '0.610', webLock: '0.610', webLockRoot: '0.610', iosMarketing: '0.610', hasNotes: true,
    })).toEqual([
      'desktop/package.json is 0.610.1, package.json is 0.610',
      'desktop/package-lock.json (top) is 0.610.1, package.json is 0.610',
      'desktop/package-lock.json (root package) is 0.610.1, package.json is 0.610',
    ]);
  });

  it('names each disagreement, including stale desktop or web release metadata', () => {
    expect(problems({
      pkg: '0.0.9', lock: '0.0.8', lockRoot: '0.0.9', gradle: undefined,
      desktopPkg: '0.0.8', desktopLock: '0.0.8', desktopLockRoot: '0.0.8',
      webPkg: '0.0.10', webLock: '0.0.10', webLockRoot: '0.0.10', iosMarketing: '0.0.7', hasNotes: false,
    })).toEqual([
      'package-lock.json (top) is 0.0.8, package.json is 0.0.9',
      'android/app/build.gradle versionName is missing, package.json is 0.0.9',
      'desktop/package.json is 0.0.8, package.json is 0.0.9',
      'desktop/package-lock.json (top) is 0.0.8, package.json is 0.0.9',
      'desktop/package-lock.json (root package) is 0.0.8, package.json is 0.0.9',
      'web/package.json is 0.0.10, package.json is 0.0.9',
      'web/package-lock.json (top) is 0.0.10, package.json is 0.0.9',
      'web/package-lock.json (root package) is 0.0.10, package.json is 0.0.9',
      'ios/OffgridMobile.xcodeproj MARKETING_VERSION is 0.0.7, package.json is 0.0.9',
      'docs/ATLAS_RELEASE_0.0.105.md has no "- 0.0.9:" entry, so the release would show the wrong notes',
    ]);
  });
});
