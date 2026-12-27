/** Audit F21/F28: visual evidence manifests fail closed on missing coverage, missing checks and bad screenshots. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const {
  buildTemplate, validateEvidence, routeCoverage, requiredCombinations, CHECKS, PLATFORMS, VIEWPORTS, THEMES,
} = require('../../scripts/lib/visualEvidence.cjs');
const { main: visualEvidenceMain } = require('../../scripts/visual-evidence.cjs');

const NOW = Date.parse('2026-12-25T12:00:00Z');
const COMMIT = '546b344f4c355b6e191ee55cd163d6b9d126bb91';
const ALL_PASS = Object.fromEntries((CHECKS as string[]).map((name) => [name, 'pass']));
const SMALL = { requirePlatforms: ['android'], requireViewports: ['portrait'], requireThemes: ['light'] };

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-visual-evidence-'));
}

function writeShot(root: string, name = 'shot.png', fill = 255) {
  const file = path.join(root, name);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(32, fill)]));
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  return { file: name, sha256 };
}

function passingReceipt(shot: { file: string; sha256: string }, overrides: Record<string, unknown> = {}) {
  return {
    platform: 'android', viewport: 'portrait', theme: 'light', result: 'pass', commit: COMMIT,
    date: '2026-12-25', tester: 'QA tester', screenshotId: 'android-portrait-light-home',
    screenshotPath: shot.file, screenshotSha256: shot.sha256, checks: { ...ALL_PASS }, ...overrides,
  };
}

describe('visual evidence validation', () => {
  it('builds a sorted pending template that validates with warnings but fails strict mode', () => {
    const manifest = buildTemplate(['Chat', 'About', 'Chat']);
    expect(Object.keys(manifest.routes)).toEqual(['About', 'Chat']);
    expect(manifest.routes.About).toEqual({ status: 'pending', receipts: [] });
    const loose = validateEvidence(manifest, { expectedRoutes: ['About', 'Chat'], ...SMALL, now: NOW });
    expect(loose.ok).toBe(true);
    expect(loose.warnings).toHaveLength(1);
    expect(loose.summary).toMatchObject({ routes: 2, completeRoutes: 0, totalReceipts: 0 });
    const strict = validateEvidence(manifest, { expectedRoutes: ['About', 'Chat'], strict: true, ...SMALL, now: NOW });
    expect(strict.ok).toBe(false);
    expect(strict.errors.join(' ')).toContain('Visual evidence incomplete');
    expect(requiredCombinations()).toHaveLength(PLATFORMS.length * VIEWPORTS.length * THEMES.length);
  });

  it('accepts complete passing receipts with a matching screenshot file and commit', () => {
    const root = tempRoot();
    try {
      const shot = writeShot(root);
      const manifest = buildTemplate(['About']);
      manifest.routes.About.receipts.push(passingReceipt(shot));
      const result = validateEvidence(manifest, {
        expectedRoutes: ['About'], strict: true, rootDir: root, expectedCommit: COMMIT, now: NOW, ...SMALL,
      });
      expect(result.errors).toEqual([]);
      expect(result.ok).toBe(true);
      expect(result.summary).toMatchObject({ completeRoutes: 1, passingCells: 1, requiredCells: 1 });
      expect(routeCoverage(manifest, ['About'], { expectedCommit: COMMIT, ...SMALL }).About.complete).toBe(true);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('rejects a pass receipt with a missing check, missing screenshot, wrong hash or stale commit', () => {
    const root = tempRoot();
    try {
      const shot = writeShot(root);
      const manifest = buildTemplate(['About']);
      const receipt = passingReceipt(shot);
      const { scroll: _removed, ...missingCheck } = receipt.checks;
      manifest.routes.About.receipts.push({ ...receipt, checks: missingCheck });
      const noFile = validateEvidence(manifest, { expectedRoutes: ['About'], rootDir: root, expectedCommit: COMMIT, now: NOW, ...SMALL });
      expect(noFile.ok).toBe(false);
      expect(noFile.errors.join(' ')).toContain('missing a passing scroll check');

      manifest.routes.About.receipts = [passingReceipt(shot, { screenshotSha256: '0'.repeat(64) })];
      const badHash = validateEvidence(manifest, { expectedRoutes: ['About'], rootDir: root, expectedCommit: COMMIT, now: NOW, ...SMALL });
      expect(badHash.ok).toBe(false);
      expect(badHash.errors.join(' ')).toContain('SHA-256 does not match');

      manifest.routes.About.receipts = [passingReceipt(shot, { screenshotPath: 'missing.png' })];
      const missingFile = validateEvidence(manifest, { expectedRoutes: ['About'], rootDir: root, expectedCommit: COMMIT, now: NOW, ...SMALL });
      expect(missingFile.ok).toBe(false);
      expect(missingFile.errors.join(' ')).toContain('screenshot file not found');

      manifest.routes.About.receipts = [passingReceipt(shot, { commit: 'abcdef1234567890' })];
      const stale = validateEvidence(manifest, { expectedRoutes: ['About'], rootDir: root, expectedCommit: COMMIT, now: NOW, ...SMALL });
      expect(stale.ok).toBe(false);
      expect(stale.errors.join(' ')).toContain('does not match the expected commit');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('lets a blocked or failed receipt record failing checks without completing coverage', () => {
    const root = tempRoot();
    try {
      const shot = writeShot(root);
      const manifest = buildTemplate(['About']);
      manifest.routes.About.receipts.push(passingReceipt(shot, {
        result: 'blocked', checks: { ...ALL_PASS, talkback: 'blocked' }, screenshotId: 'talkback-pending',
      }));
      const result = validateEvidence(manifest, { expectedRoutes: ['About'], strict: true, rootDir: root, expectedCommit: COMMIT, now: NOW, ...SMALL });
      expect(result.ok).toBe(false);
      expect(result.errors.join(' ')).toContain('Visual evidence incomplete');
      expect(result.summary).toMatchObject({ completeRoutes: 0, totalReceipts: 1 });
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('reports missing and unknown route entries as structural errors', () => {
    const manifest = buildTemplate(['About']);
    const result = validateEvidence(manifest, { expectedRoutes: ['About', 'Chat'], ...SMALL, now: NOW });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('Missing route entry: Chat');
    manifest.routes.Old = { status: 'pending', receipts: [] };
    const extra = validateEvidence(manifest, { expectedRoutes: ['About'], ...SMALL, now: NOW });
    expect(extra.errors).toContain('Unknown route entry: Old');
  });

  it('CLI writes a template and stays red in strict mode until coverage exists', () => {
    const root = tempRoot();
    const io = { log: jest.fn(), error: jest.fn() };
    try {
      fs.mkdirSync(path.join(root, 'src/navigation'), { recursive: true });
      fs.writeFileSync(path.join(root, 'src/HomeScreen.tsx'), 'export const HomeScreen = () => null;\n');
      fs.writeFileSync(path.join(root, 'src/navigation/AppNavigator.tsx'), [
        "import { HomeScreen } from '../HomeScreen';",
        'export const Navigator = () => <RootStack.Navigator>',
        '  <RootStack.Screen name="Home" component={HomeScreen} />',
        '</RootStack.Navigator>;',
      ].join('\n'));
      expect(visualEvidenceMain(['--template', '--root', root], io)).toBe(0);
      const manifestPath = path.join(root, 'docs/release-evidence/visual-evidence.json');
      expect(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).routes.Home.receipts).toEqual([]);
      expect(visualEvidenceMain(['--root', root, '--json'], io)).toBe(0);
      expect(visualEvidenceMain(['--root', root, '--strict'], io)).toBe(1);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
