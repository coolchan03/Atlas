#!/usr/bin/env node
'use strict';
/**
 * Dependency SBOM generator (audit F25). Reads package-lock.json and writes a deterministic CycloneDX 1.6 JSON SBOM:
 * root application, one component per installed package path, license and integrity hash when the lockfile has them,
 * plus a dependency graph resolved from the lockfile paths. No network access.
 *
 * Usage:
 *   node scripts/security/sbom.cjs [--lock package-lock.json] [--out docs/security/sbom.cdx.json]
 *     [--timestamp 2026-12-25T00:00:00.000Z]
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..', '..');
const HASH_ALGS = { sha512: 'SHA-512', sha384: 'SHA-384', sha256: 'SHA-256', sha1: 'SHA-1' };
const ROOT_REF = 'root';

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** npm install path -> package name: node_modules/a/node_modules/@s/b -> @s/b. */
function nameFromPath(lockPath) {
  const marker = 'node_modules/';
  const index = lockPath.lastIndexOf(marker);
  return index >= 0 ? lockPath.slice(index + marker.length) : lockPath;
}

/** npm package URL (purl) for one name and version. */
function purlFor(name, version) {
  const encodedName = name.startsWith('@') ? `%40${name.slice(1)}` : encodeURIComponent(name);
  return `pkg:npm/${encodedName}@${encodeURIComponent(version)}`;
}

/** Converts npm integrity strings (sha512-base64 ...) into CycloneDX hash objects. */
function integrityHashes(integrity) {
  if (!integrity || typeof integrity !== 'string') return [];
  const out = [];
  for (const part of integrity.trim().split(/\s+/)) {
    const dash = part.indexOf('-');
    if (dash <= 0) continue;
    const alg = HASH_ALGS[part.slice(0, dash)];
    if (!alg) continue;
    try { out.push({ alg, content: Buffer.from(part.slice(dash + 1), 'base64').toString('hex') }); } catch (_error) { /* skip bad hash */ }
  }
  return out;
}

/** CycloneDX license choice from the lockfile license string. Non-SPDX labels are kept as a name, not guessed. */
function licenseChoice(value) {
  const text = Array.isArray(value) ? value.join(' OR ') : (typeof value === 'string' ? value.trim() : '');
  if (!text) return undefined;
  if (/\s(?:OR|AND)\s/.test(text)) return [{ expression: text.replace(/^\((.*)\)$/, '$1') }];
  if (/^[A-Za-z0-9.+-]+$/.test(text)) return [{ license: { id: text } }];
  return [{ license: { name: text } }];
}

function rootDependencyNames(entry) {
  const names = new Set();
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const name of Object.keys(entry && entry[field] ? entry[field] : {})) names.add(name);
  }
  return names;
}

/** Resolves an npm dependency name from a package path by walking up node_modules directories. */
function resolveDependency(packagePath, dependencyName, knownPaths) {
  let base = packagePath;
  for (;;) {
    const candidate = base ? `${base}/node_modules/${dependencyName}` : `node_modules/${dependencyName}`;
    if (knownPaths.has(candidate)) return `lock:${candidate}`;
    if (!base) return '';
    const index = base.lastIndexOf('/node_modules/');
    base = index >= 0 ? base.slice(0, index) : '';
  }
}

function dependenciesFor(lockPath, entry, knownPaths) {
  const names = new Set(Object.keys(entry.dependencies || {}));
  if (!lockPath) {
    for (const name of rootDependencyNames(entry)) names.add(name);
  } else if (entry.peerDependencies) {
    for (const name of Object.keys(entry.peerDependencies)) names.add(name);
  }
  const refs = new Set();
  for (const name of names) {
    const ref = resolveDependency(lockPath, name, knownPaths);
    if (ref) refs.add(ref);
  }
  return [...refs].sort();
}

function isDirect(lockPath, entry, directNames) {
  if (!lockPath) return true;
  return directNames.has(nameFromPath(lockPath)) && lockPath === `node_modules/${nameFromPath(lockPath)}` && Boolean(entry.version);
}

function componentFor(lockPath, entry, directNames) {
  const name = nameFromPath(lockPath);
  const version = String(entry.version || '0.0.0');
  const properties = [
    { name: 'atlas:lockPath', value: lockPath },
    { name: 'atlas:direct', value: String(isDirect(lockPath, entry, directNames)) },
    { name: 'atlas:dependencyScope', value: entry.dev ? 'development' : (entry.optional ? 'optional' : 'production') },
  ];
  const component = {
    type: 'library',
    'bom-ref': `lock:${lockPath}`,
    name,
    version,
    purl: purlFor(name, version),
    properties,
  };
  const hashes = integrityHashes(entry.integrity);
  if (hashes.length) component.hashes = hashes;
  const licenses = licenseChoice(entry.license);
  if (licenses) component.licenses = licenses;
  return component;
}

function rootComponent(lock, pkg) {
  const name = lock.name || pkg.name || 'atlantis';
  const version = String(lock.version || pkg.version || '0.0.0');
  const license = licenseChoice(pkg.license);
  const root = {
    type: 'application',
    'bom-ref': ROOT_REF,
    name,
    version,
    purl: purlFor(name, version),
    properties: [{ name: 'atlas:lockPath', value: '' }],
  };
  if (license) root.licenses = license;
  return root;
}

function deterministicSerial(hex) {
  return `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function buildSbom(options = {}) {
  const rootDir = options.rootDir || ROOT;
  const lockPath = options.lockPath || path.join(rootDir, 'package-lock.json');
  const pkgPath = path.join(path.dirname(lockPath), 'package.json');
  const lockText = fs.readFileSync(lockPath, 'utf8');
  const lock = JSON.parse(lockText);
  const pkg = fs.existsSync(pkgPath) ? readJson(pkgPath) : {};
  const packages = lock.packages && typeof lock.packages === 'object' ? lock.packages : {};
  const lockPaths = Object.keys(packages).filter((key) => key && key.includes('node_modules/'));
  const known = new Set(lockPaths);
  const directNames = rootDependencyNames(packages['']);
  const lockSha = sha256Hex(lockText);
  const root = rootComponent(lock, pkg);
  const components = lockPaths
    .slice()
    .sort()
    .map((lockPathValue) => componentFor(lockPathValue, packages[lockPathValue], directNames));
  const dependencies = [
    { ref: ROOT_REF, dependsOn: dependenciesFor('', packages[''], known) },
    ...lockPaths
      .slice()
      .sort()
      .map((lockPathValue) => ({
        ref: `lock:${lockPathValue}`,
        dependsOn: dependenciesFor(lockPathValue, packages[lockPathValue], known),
      })),
  ].filter((edge) => edge.dependsOn.length > 0 || edge.ref === ROOT_REF);
  const timestamp = options.timestamp || process.env.SOURCE_DATE_EPOCH
    ? (options.timestamp || new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString())
    : '';
  const metadata = {
    tools: [{ vendor: 'Atlantis', name: 'scripts/security/sbom.cjs', version: '1.0.0' }],
    component: root,
    properties: [
      { name: 'atlas:lockfile', value: path.basename(lockPath) },
      { name: 'atlas:lockfileSha256', value: lockSha },
      { name: 'atlas:lockfileVersion', value: String(lock.lockfileVersion || '') },
      { name: 'atlas:componentCount', value: String(components.length) },
    ],
  };
  if (timestamp) metadata.timestamp = timestamp;
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    serialNumber: deterministicSerial(lockSha),
    version: 1,
    metadata,
    components,
    dependencies,
  };
}

function parseArgs(argv) {
  const args = { lockPath: path.join(ROOT, 'package-lock.json'), out: '', timestamp: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--lock') args.lockPath = path.resolve(argv[++i] || '');
    else if (key === '--out') args.out = path.resolve(argv[++i] || '');
    else if (key === '--timestamp') args.timestamp = argv[++i] || '';
  }
  return args;
}

function main(argv) {
  const args = parseArgs(argv);
  const sbom = buildSbom({ lockPath: args.lockPath, timestamp: args.timestamp });
  const pretty = `${JSON.stringify(sbom, null, 2)}\n`;
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, `${JSON.stringify(sbom)}\n`);
    console.error(`Wrote ${path.relative(process.cwd(), args.out)} (${sbom.components.length} components, lockfile SHA-256 ${sbom.metadata.properties[1].value.slice(0, 12)}).`);
  } else {
    process.stdout.write(pretty);
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { buildSbom, componentFor, integrityHashes, licenseChoice, nameFromPath, purlFor, resolveDependency, parseArgs };
