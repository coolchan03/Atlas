import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const {
  DEFAULT_PACKAGING_BUDGETS, collectPackagingReport, compareBudgets, directorySize, packagingFindings,
  parseGradleBuild, parseGradleProperties, parseLockfile, renderPackagingReport, roundMB,
} = require('../../../scripts/packaging-report.cjs');

const repoRoot = path.join(__dirname, '../../..');
const script = path.join(repoRoot, 'scripts/packaging-report.cjs');

function makeFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-package-'));
  const write = (rel: string, content: string) => {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  };
  write('package.json', JSON.stringify({
    name: 'fixture-app', version: '1.2.3', dependencies: { a: '1.0.0' }, devDependencies: { b: '1.0.0' },
    scripts: { knip: 'knip' },
  }));
  write('knip.json', '{}');
  write('.dependency-cruiser.js', 'module.exports = {};');
  write('package-lock.json', JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': { name: 'fixture-app', version: '1.2.3' },
      'node_modules/a': { version: '1.0.0' },
      'node_modules/b/node_modules/a': { version: '2.0.0' },
      'node_modules/c': { version: '1.0.0' },
      'node_modules/c/node_modules/@scope/d': { version: '3.0.0' },
      'node_modules/e/node_modules/@scope/d': { version: '3.1.0' },
      'node_modules/link-only': {},
    },
  }));
  write('android/app/build.gradle', `
    def atlasMinifyTrial = project.hasProperty('atlasMinify') && project.property('atlasMinify') == 'true'
    def enableProguardInReleaseBuilds = false
    android {
      defaultConfig {
        def atlasBaseVersionCode = 1804544309
        versionCode project.hasProperty('atlasVersionCode') ? project.property('atlasVersionCode').toInteger() : atlasBaseVersionCode + (project.hasProperty('atlasBuild') ? project.property('atlasBuild').toInteger() : 0)
        versionName "1.2.3" + (project.hasProperty('atlasBuild') ? " (build \${project.property('atlasBuild')})" : "")
      }
      buildTypes { release {
        minifyEnabled enableProguardInReleaseBuilds || atlasMinifyTrial
        shrinkResources atlasMinifyTrial
      } }
      packaging { jniLibs { useLegacyPackaging = true } }
      androidResources { localeFilters += ['en']; noCompress 'gguf' }
    }
  `);
  write('android/gradle.properties', 'reactNativeArchitectures=armeabi-v7a,arm64-v8a\nnewArchEnabled=false\nhermesEnabled=true\n');
  write('desktop/package.json', JSON.stringify({
    name: 'fixture-desktop', version: '1.2.3',
    build: { asar: true, files: ['main.cjs'], extraResources: [{ from: '../web/dist', to: 'web' }], win: { target: [{ target: 'nsis', arch: ['x64'] }, 'portable'] }, nsis: { artifactName: 'Setup.exe', oneClick: false } },
  }));
  write('desktop/package-lock.json', '{"lockfileVersion":3,"packages":{}}');
  write('src/skills/packs/small.json', '1234567890');
  write('src/skills/packs/big.json', 'x'.repeat(30));
  write('web/dist-desktop/app.js', 'console.log("hi");');
  write('config/size-budgets.json', JSON.stringify({ apkMaxMB: null }));
  return dir;
}

describe('packaging report parsing (E09)', () => {
  it('reads Android build settings and gradle properties', () => {
    const gradle = parseGradleBuild(`
      def atlasMinifyTrial = project.hasProperty('atlasMinify') && project.property('atlasMinify') == 'true'
      def enableProguardInReleaseBuilds = false
      def atlasBaseVersionCode = 1804544309
      versionName "0.0.601" + (project.hasProperty('atlasBuild') ? "x" : "")
      minifyEnabled enableProguardInReleaseBuilds || atlasMinifyTrial
      shrinkResources atlasMinifyTrial
      useLegacyPackaging = true
      localeFilters += ['en']
      noCompress 'gguf'
    `);
    expect(gradle).toMatchObject({
      versionName: '0.0.601', baseVersionCode: 1804544309, versionCodeUsesBuildOffset: true,
      minifyEnabledDefault: false, minifyTrialFlag: true, minifyEnabledExpression: true, shrinkResourcesTrial: true,
      legacyJniPackaging: true, englishOnlyResources: true, noCompressGguf: true, leanNpuChipFlag: false, noNpuFlag: false, abiSplits: false,
    });
    expect(parseGradleBuild('')).toMatchObject({ versionName: null, minifyEnabledDefault: false });
    expect(parseGradleProperties('reactNativeArchitectures=arm64-v8a, x86_64\n# comment\nnewArchEnabled=true\nhermesEnabled=false\n'))
      .toEqual({ architectures: ['arm64-v8a', 'x86_64'], newArchEnabled: true, hermesEnabled: false });
    expect(parseGradleProperties('')).toEqual({ architectures: [], newArchEnabled: false, hermesEnabled: false });
  });

  it('counts duplicate package names in a lockfile and survives bad input', () => {
    const lock = parseLockfile(JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': { version: '1.0.0' },
        'node_modules/a': { version: '1.0.0' },
        'node_modules/b/node_modules/a': { version: '2.0.0' },
        'node_modules/c': { version: '1.0.0' },
        'node_modules/c/node_modules/@scope/d': { version: '3.0.0' },
        'node_modules/e/node_modules/@scope/d': { version: '3.1.0' },
        'node_modules/no-version': {},
      },
    }));
    expect(lock.ok).toBe(true);
    expect(lock.lockfileVersion).toBe(3);
    expect(lock.packageEntries).toBe(5);
    expect(lock.duplicates).toEqual([
      { name: '@scope/d', versions: ['3.0.0', '3.1.0'] },
      { name: 'a', versions: ['1.0.0', '2.0.0'] },
    ]);
    expect(parseLockfile('not json')).toEqual({ ok: false, lockfileVersion: null, packageEntries: 0, duplicates: [] });
  });

  it('measures folders without throwing on missing paths', () => {
    expect(directorySize(path.join(os.tmpdir(), 'atlantis-no-such-folder-12345'))).toEqual({ bytes: 0, files: 0 });
    expect(roundMB(1024 * 1024 * 1.5)).toBe(1.5);
  });
});

describe('packaging report collection, budgets and findings (E09)', () => {
  it('collects a report for a fixture project and reports sizes and settings', () => {
    const dir = makeFixture();
    try {
      const report = collectPackagingReport(dir);
      expect(report.project).toMatchObject({ name: 'fixture-app', version: '1.2.3', dependencies: 1, devDependencies: 1, scripts: { knip: true, depcruise: false } });
      expect(report.project.pruningConfigs).toEqual({ knip: true, dependencyCruiser: true });
      expect(report.android).toMatchObject({
        exists: true, versionName: '1.2.3', baseVersionCode: 1804544309, minifyEnabledDefault: false,
        minifyTrialFlag: true, architectures: ['armeabi-v7a', 'arm64-v8a'], hermesEnabled: true, newArchEnabled: false, builtApks: [],
      });
      expect(report.desktop).toMatchObject({ exists: true, version: '1.2.3', asar: true, winTargets: ['nsis:x64', 'portable'], artifactNames: { setup: 'Setup.exe', portable: null, flashDrive: null }, oneClick: false });
      expect(report.skillsPacks).toMatchObject({ count: 2, totalBytes: 40 });
      expect(report.skillsPacks.packs.map((p: { name: string }) => p.name)).toEqual(['big.json', 'small.json']);
      expect(report.sizes.webDist).toMatchObject({ present: true, files: 1 });
      expect(report.sizes.desktopDist.present).toBe(false);
      expect(report.dependencies).toMatchObject({ lockfileVersion: 3, packageEntries: 5, duplicatePackageNames: 2 });
      expect(report.reproducibility.lockfileSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(report.reproducibility.apkSizeGate).toEqual({ apkMaxMB: null });

      const text = renderPackagingReport(report);
      expect(text).toContain('Packaging report for fixture-app 1.2.3');
      expect(text).toContain('- Skill packs: 2 files, 0 MB');
      expect(text).toContain('R8/Proguard is off by default');
      expect(text).toContain('2 ABIs are listed');
      expect(text).toContain('package-lock.json:');

      const findings = packagingFindings(report).join('\n');
      expect(findings).toContain('2 skill packs ship as JSON');
      expect(findings).toContain('The largest is big.json');
      expect(findings).toContain('trial flag (-PatlasMinify=true)');
      expect(findings).toContain('No release APK exists in this checkout');
      expect(findings).toContain('asar is on');
      expect(findings).toContain('2 package name(s) have more than one version');
      expect(findings).toContain('lockfile SHA-256 values are recorded');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('compares recorded sizes with budgets and records null limits without failing', () => {
    const report = {
      skillsPacks: { totalBytes: 30 * 1024 * 1024, packs: [{ name: 'big.json', bytes: 12 * 1024 * 1024 }] },
      sizes: { webDist: { mb: 5 }, desktopResources: { llama: { bytes: 0 }, sd: { bytes: 0 } } },
      dependencies: { duplicatePackageNames: 2 },
    };
    const over = compareBudgets(report, { skillsPacksMaxMB: 25, largestSkillPackMaxMB: 10, duplicatePackageNamesMax: 1 });
    expect(over.ok).toBe(false);
    expect(over.checks.map((c: { id: string; ok: boolean }) => [c.id, c.ok])).toEqual([
      ['skillsPacksMaxMB', false], ['largestSkillPackMaxMB', false], ['webDistMaxMB', true],
      ['desktopResourcesMaxMB', true], ['duplicatePackageNamesMax', false],
    ]);
    expect(over.checks[0].message).toBe('Skill packs total: 30 MB is over the 25 MB budget.');
    expect(over.checks[2].message).toBe('Web desktop bundle: 5 MB (recorded only; no budget set).');
    const ok = compareBudgets(report, { ...DEFAULT_PACKAGING_BUDGETS, skillsPacksMaxMB: 40, largestSkillPackMaxMB: 20, duplicatePackageNamesMax: 5 });
    expect(ok.ok).toBe(true);
    expect(ok.checks[0].message).toContain('is within the 40 MB budget');
  });

  it('collects the real repository report and runs from the command line as JSON', () => {
    const report = collectPackagingReport(repoRoot);
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    expect(report.project.version).toBe(pkg.version);
    expect(report.android.versionName).toBe(pkg.version);
    expect(report.android.architectures).toContain('arm64-v8a');
    expect(report.desktop.asar).toBe(true);
    expect(report.skillsPacks.count).toBeGreaterThan(0);
    expect(report.skillsPacks.packs[0].bytes).toBeGreaterThanOrEqual(report.skillsPacks.packs[report.skillsPacks.packs.length - 1].bytes);
    expect(report.reproducibility.lockfileSha256).toMatch(/^[0-9a-f]{64}$/);

    const out = execFileSync(process.execPath, [script, '--json'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const cli = JSON.parse(out);
    expect(cli.project.version).toBe(pkg.version);
    expect(cli.skillsPacks.count).toBe(report.skillsPacks.count);
    expect(collectPackagingReport(repoRoot)).toEqual(report);
  });
});
