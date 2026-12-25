/** CycloneDX SBOM generator (audit F25): deterministic output, purls, licenses, hashes and the dependency graph. */
import { spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const repoRoot = path.join(__dirname, '../../..');
const sbomPath = path.join(repoRoot, 'scripts/security/sbom.cjs');
const { buildSbom, integrityHashes, licenseChoice, nameFromPath, purlFor, resolveDependency } = require('../../../scripts/security/sbom.cjs');

const b64 = (text: string) => Buffer.from(text).toString('base64');

function fixtureDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlantis-sbom-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture-app', version: '1.2.3', license: 'MIT' }));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({
    name: 'fixture-app', version: '1.2.3', lockfileVersion: 3,
    packages: {
      '': { name: 'fixture-app', version: '1.2.3', license: 'MIT', dependencies: { a: '^1.0.0', '@scope/b': '^2.0.0' }, devDependencies: { c: '^1.0.0' } },
      'node_modules/a': { version: '1.0.0', license: 'MIT', integrity: `sha512-${b64('abc')}`, dependencies: { d: '^1.0.0' } },
      'node_modules/d': { version: '1.0.0', license: '(MIT OR Apache-2.0)', integrity: `sha1-${b64('def')}` },
      'node_modules/@scope/b': { version: '2.0.0', license: 'Public Domain' },
      'node_modules/c': { version: '1.0.0', license: 'ISC', dev: true, dependencies: { d: '^2.0.0' } },
      'node_modules/c/node_modules/d': { version: '2.0.0', license: 'ISC', dev: true },
    },
  }));
  return dir;
}

type SbomComponent = {
  'bom-ref': string; name: string; version: string; purl: string; licenses: unknown[];
  hashes: Array<{ alg: string; content: string }>; properties: Array<{ name: string; value: string }>;
};
const byRef = (sbom: { components: SbomComponent[] }, ref: string) => sbom.components.find((item) => item['bom-ref'] === ref) as SbomComponent;
const depsFor = (sbom: { dependencies: Array<{ ref: string; dependsOn: string[] }> }, ref: string) => sbom.dependencies.find((edge) => edge.ref === ref) as { ref: string; dependsOn: string[] };

describe('SBOM generator (F25)', () => {
  it('builds CycloneDX components, purls, licenses and hashes from a lockfile', () => {
    const dir = fixtureDir();
    try {
      const sbom = buildSbom({ lockPath: path.join(dir, 'package-lock.json') });
      expect(sbom.bomFormat).toBe('CycloneDX');
      expect(sbom.specVersion).toBe('1.6');
      expect(sbom.serialNumber).toMatch(/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(sbom.metadata.timestamp).toBeUndefined();
      expect(sbom.metadata.component).toMatchObject({ type: 'application', name: 'fixture-app', version: '1.2.3', purl: 'pkg:npm/fixture-app@1.2.3' });
      expect(sbom.metadata.component.licenses).toEqual([{ license: { id: 'MIT' } }]);
      expect(sbom.components).toHaveLength(5);

      const scoped = byRef(sbom, 'lock:node_modules/@scope/b');
      expect(scoped).toMatchObject({ name: '@scope/b', version: '2.0.0', purl: 'pkg:npm/%40scope/b@2.0.0' });
      expect(scoped.licenses).toEqual([{ license: { name: 'Public Domain' } }]);
      expect(byRef(sbom, 'lock:node_modules/d').licenses).toEqual([{ expression: 'MIT OR Apache-2.0' }]);
      const a = byRef(sbom, 'lock:node_modules/a');
      expect(a.hashes).toHaveLength(1);
      expect(a.hashes[0].alg).toBe('SHA-512');
      expect(a.hashes[0].content).toBe(Buffer.from('abc').toString('hex'));
      expect(a.properties).toContainEqual({ name: 'atlas:direct', value: 'true' });
      expect(byRef(sbom, 'lock:node_modules/c').properties).toContainEqual({ name: 'atlas:dependencyScope', value: 'development' });
      expect(byRef(sbom, 'lock:node_modules/c/node_modules/d').properties).toContainEqual({ name: 'atlas:direct', value: 'false' });
      expect(byRef(sbom, 'lock:node_modules/d').hashes[0]).toMatchObject({ alg: 'SHA-1', content: Buffer.from('def').toString('hex') });

      expect(depsFor(sbom, 'root').dependsOn).toEqual(['lock:node_modules/@scope/b', 'lock:node_modules/a', 'lock:node_modules/c']);
      expect(depsFor(sbom, 'lock:node_modules/a').dependsOn).toEqual(['lock:node_modules/d']);
      expect(depsFor(sbom, 'lock:node_modules/c').dependsOn).toEqual(['lock:node_modules/c/node_modules/d']);
      expect(depsFor(sbom, 'lock:node_modules/a/node_modules/d')).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps output deterministic and adds a timestamp only when requested', () => {
    const dir = fixtureDir();
    try {
      const lock = path.join(dir, 'package-lock.json');
      const first = buildSbom({ lockPath: lock });
      const second = buildSbom({ lockPath: lock });
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      const stamped = buildSbom({ lockPath: lock, timestamp: '2026-12-25T00:00:00.000Z' });
      expect(stamped.metadata.timestamp).toBe('2026-12-25T00:00:00.000Z');
      expect(stamped.serialNumber).toBe(first.serialNumber);
      expect(stamped.components).toEqual(first.components);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles helper edge cases: scoped paths, missing hashes, licenses and unresolved links', () => {
    expect(nameFromPath('node_modules/x/node_modules/@scope/y')).toBe('@scope/y');
    expect(nameFromPath('node_modules/plain')).toBe('plain');
    expect(purlFor('@scope/pkg', '1.0.0')).toBe('pkg:npm/%40scope/pkg@1.0.0');
    expect(integrityHashes('')).toEqual([]);
    expect(integrityHashes('md5-abc')).toEqual([]);
    expect(integrityHashes(`sha256-${b64('x')} sha512-${b64('y')}`).map((h: { alg: string }) => h.alg)).toEqual(['SHA-256', 'SHA-512']);
    expect(licenseChoice('')).toBeUndefined();
    expect(licenseChoice('Apache-2.0')).toEqual([{ license: { id: 'Apache-2.0' } }]);
    expect(licenseChoice('Some Custom License')).toEqual([{ license: { name: 'Some Custom License' } }]);
    expect(licenseChoice('(MIT AND CC0-1.0)')).toEqual([{ expression: 'MIT AND CC0-1.0' }]);
    expect(resolveDependency('node_modules/a', 'missing', new Set(['node_modules/a']))).toBe('');
  });

  it('writes the SBOM from the command line and keeps the committed SBOM in sync with the lockfile', () => {
    const dir = fixtureDir();
    try {
      const lock = path.join(dir, 'package-lock.json');
      const out = path.join(dir, 'nested', 'sbom.json');
      const run = spawnSync(process.execPath, [sbomPath, '--lock', lock, '--out', out], { encoding: 'utf8' });
      expect(run.status).toBe(0);
      expect(fs.readFileSync(out, 'utf8')).toBe(`${JSON.stringify(buildSbom({ lockPath: lock }))}\n`);
      const second = path.join(dir, 'sbom2.json');
      spawnSync(process.execPath, [sbomPath, '--lock', lock, '--out', second], { encoding: 'utf8' });
      expect(fs.readFileSync(second, 'utf8')).toBe(fs.readFileSync(out, 'utf8'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }

    const lockText = fs.readFileSync(path.join(repoRoot, 'package-lock.json'), 'utf8');
    const lockSha = crypto.createHash('sha256').update(lockText).digest('hex');
    const committed = JSON.parse(fs.readFileSync(path.join(repoRoot, 'docs/security/sbom.cdx.json'), 'utf8'));
    expect(committed.bomFormat).toBe('CycloneDX');
    expect(committed.metadata.properties).toContainEqual({ name: 'atlas:lockfileSha256', value: lockSha });
    expect(committed.components.length).toBeGreaterThan(1000);
    expect(new Set(committed.components.map((item: { 'bom-ref': string }) => item['bom-ref'])).size).toBe(committed.components.length);
    for (const component of committed.components) {
      expect(component.purl.startsWith('pkg:npm/')).toBe(true);
      expect(component.version).toBeTruthy();
    }
    const fresh = buildSbom();
    expect(fresh.serialNumber).toBe(committed.serialNumber);
    expect(fresh.components.length).toBe(committed.components.length);
  });
});
