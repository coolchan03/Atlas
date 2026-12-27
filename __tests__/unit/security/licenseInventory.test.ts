/** License inventory and skill-pack audit (audit F25): dependency licenses, pack attribution and script boundary. */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const repoRoot = path.join(__dirname, '../../..');
const scriptPath = path.join(repoRoot, 'scripts/security/license-inventory.cjs');
const {
  auditExecutionBoundary, collectLicenseInventory, embeddedScripts, renderLicenseInventory,
} = require('../../../scripts/security/license-inventory.cjs');

const fixtureManifest = {
  schemaVersion: 1,
  packs: [
    { file: 'one.json', title: 'One', source: 'https://example.test/one', license: 'MIT', licenseFile: 'LICENSE-one.txt' },
    { file: 'two.json', title: 'Two', source: 'https://example.test/two', license: 'No license file found upstream', licenseFile: null },
  ],
};

function write(root: string, rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function fixtureDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-licenses-'));
  write(dir, 'package-lock.json', JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': { name: 'fixture', version: '1.0.0' },
      'node_modules/a': { version: '1.0.0', license: 'MIT' },
      'node_modules/b': { version: '1.0.0' },
      'node_modules/c': { version: '1.0.0', license: 'ISC', dev: true },
      'node_modules/g': { version: '1.0.0', license: 'GPL-3.0-only' },
    },
  }));
  write(dir, 'src/skills/packs/LICENSE-one.txt', 'MIT License');
  write(dir, 'src/skills/packs/one.json', JSON.stringify([{
    name: 'one', body: 'Body', resources: [{ name: 'SKILL.md', text: 'text' }, { name: 'scripts/run.py', text: 'print(1)' }],
  }]));
  write(dir, 'src/skills/packs/two.json', JSON.stringify({ 'scripts/tool.sh': 'echo hi', 'notes.md': 'Read me' }));
  write(dir, 'src/skills/packs/extra.json', '[]');
  write(dir, 'src/skills/packs.ts', "const one = require('./packs/one.json');\nmodule.exports = one;\n");
  write(dir, 'src/skills/skillCapabilities.ts', "// Atlantis does not install or run skill scripts: scripts/x.py\n");
  return dir;
}

describe('license inventory (F25)', () => {
  it('reports dependency license counts, missing fields and copyleft packages', () => {
    const dir = fixtureDir();
    try {
      const report = collectLicenseInventory({ rootDir: dir, manifest: fixtureManifest });
      expect(report.dependencies.total).toBe(4);
      expect(report.dependencies.licenses).toEqual([
        { license: 'GPL-3.0-only', count: 1 }, { license: 'ISC', count: 1 }, { license: 'MIT', count: 1 },
      ]);
      expect(report.dependencies.missing).toEqual([{ path: 'node_modules/b', name: 'b', version: '1.0.0', development: false }]);
      expect(report.dependencies.copyleft).toEqual([{ path: 'node_modules/g', name: 'g', version: '1.0.0', license: 'GPL-3.0-only' }]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('audits pack attribution, missing files, embedded scripts and the script-execution boundary', () => {
    const dir = fixtureDir();
    try {
      const report = collectLicenseInventory({ rootDir: dir, manifest: fixtureManifest });
      expect(report.skillPacks.packCount).toBe(2);
      expect(report.skillPacks.missingManifestEntries).toEqual(['extra.json']);
      expect(report.skillPacks.missingPackFiles).toEqual([]);
      expect(report.skillPacks.missingLicenseFiles).toEqual([]);
      expect(report.skillPacks.noLicensePacks).toEqual(['two.json']);
      const [one, two] = report.skillPacks.packs;
      expect(one).toMatchObject({ file: 'one.json', status: 'declared', licenseFileExists: true, embeddedScriptFiles: 1, scriptMentions: 1 });
      expect(two).toMatchObject({ file: 'two.json', status: 'no-license-found', licenseFileExists: false, embeddedScriptFiles: 1, scriptMentions: 1 });
      expect(report.skillPacks.embeddedScriptFiles).toEqual([
        { pack: 'one.json', file: 'scripts/run.py' }, { pack: 'two.json', file: 'scripts/tool.sh' },
      ]);
      expect(report.skillPacks.packsWithEmbeddedScripts).toEqual(['one.json', 'two.json']);
      expect(report.skillPacks.execution).toMatchObject({ loaderExists: true, loaderExecutionTokens: [], capabilityExists: true, scriptsBlockedInCapabilities: true });
      expect(report.findings).toEqual(expect.arrayContaining([
        expect.stringContaining('extra.json is not listed'),
        expect.stringContaining('two.json has no upstream license file'),
        expect.stringContaining('no license field'),
        expect.stringContaining('copyleft license'),
      ]));
      expect(report.strictFindingCount).toBe(report.findings.length);
      expect(renderLicenseInventory(report)).toContain('Skill packs: 2 per manifest, 1 with no upstream license');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('flags a declared license file that is missing and a loader with execution calls', () => {
    const dir = fixtureDir();
    try {
      fs.rmSync(path.join(dir, 'src/skills/packs/LICENSE-one.txt'));
      write(dir, 'src/skills/packs.ts', "const cp = require('child_process');\ncp.execSync('echo hi');\n");
      const boundary = auditExecutionBoundary(dir);
      expect(boundary.loaderExecutionTokens).toEqual(['child_process', 'execSync']);
      const report = collectLicenseInventory({ rootDir: dir, manifest: fixtureManifest });
      expect(report.skillPacks.missingLicenseFiles).toEqual(['one.json']);
      expect(report.skillPacks.packs[0].status).toBe('license-file-missing');
      expect(report.findings.join('\n')).toContain('one.json declares a LICENSE file that is missing');
      expect(report.findings.join('\n')).toContain('Skill pack loader contains execution tokens');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads object-style packs and handles damaged pack JSON without throwing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-pack-'));
    try {
      const objectPack = path.join(dir, 'shared.json');
      fs.writeFileSync(objectPack, JSON.stringify({ 'scripts/a.py': 'x', 'skills/a/SKILL.md': 'y' }));
      expect(embeddedScripts(objectPack, 'shared.json')).toEqual({ embedded: [{ pack: 'shared.json', file: 'scripts/a.py' }], parseError: false });
      const bad = path.join(dir, 'bad.json');
      fs.writeFileSync(bad, '{not json');
      expect(embeddedScripts(bad, 'bad.json')).toEqual({ embedded: [], parseError: true });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('audits the real repository: 15 packs, all with a verified license, and no pack is executed by the loader', () => {
    const report = collectLicenseInventory();
    expect(report.skillPacks.packCount).toBe(15);
    expect(report.skillPacks.missingManifestEntries).toEqual([]);
    expect(report.skillPacks.missingPackFiles).toEqual([]);
    expect(report.skillPacks.missingLicenseFiles).toEqual([]);
    expect(report.skillPacks.noLicensePacks).toEqual([]);
    expect(report.skillPacks.packs.filter((pack: { licenseFileExists: boolean }) => pack.licenseFileExists).length).toBe(15);
    expect(report.findings.join('\n')).not.toContain('has no upstream license');
    expect(report.skillPacks.embeddedScriptFiles.length).toBeGreaterThan(0);
    expect(report.skillPacks.execution.loaderExecutionTokens).toEqual([]);
    expect(report.skillPacks.execution.scriptsBlockedInCapabilities).toBe(true);
    expect(report.skillPacks.execution.loaderExists).toBe(true);
    expect(report.skillPacks.execution.capabilityExists).toBe(true);
  });

  it('supports JSON output and strict exit codes from the command line', () => {
    const json = spawnSync(process.execPath, [scriptPath, '--json'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    expect(json.status).toBe(0);
    const parsed = JSON.parse(json.stdout);
    expect(parsed.skillPacks.packCount).toBe(15);
    expect(parsed.skillPacks.noLicensePacks).toEqual([]);

    const strict = spawnSync(process.execPath, [scriptPath, '--strict'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    expect(strict.status).toBe(1);
    expect(strict.stderr).toContain('ERROR: strict license inventory found');

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-licenses-clean-'));
    try {
      write(dir, 'package-lock.json', JSON.stringify({ lockfileVersion: 3, packages: { '': { name: 'clean', version: '1.0.0' }, 'node_modules/a': { version: '1.0.0', license: 'MIT' } } }));
      write(dir, 'src/skills/packs/LICENSE-one.txt', 'MIT');
      write(dir, 'src/skills/packs/one.json', '[]');
      write(dir, 'src/skills/packs.ts', "module.exports = require('./packs/one.json');\n");
      write(dir, 'src/skills/skillCapabilities.ts', '// Atlantis does not install or run skill scripts\n');
      // The built-in manifest expects the real pack files, so the clean fixture is checked through the exported collector instead of --strict.
      const noLicense = collectLicenseInventory({ rootDir: dir, manifest: { packs: [{ file: 'one.json', title: 'One', source: 'https://example.test', license: 'MIT', licenseFile: 'LICENSE-one.txt' }] } });
      expect(noLicense.strictFindingCount).toBe(0);
      expect(noLicense.findings).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
