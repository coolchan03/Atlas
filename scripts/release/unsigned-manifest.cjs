#!/usr/bin/env node
/**
 * Unsigned release manifest and authorized-signer handoff.
 * Hashes the exact artifacts, lets an authorized signer sign the manifest, and verifies the signature
 * against the same files. A checksum alone is not a signed receipt.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile() && entry.name !== 'unsigned-manifest.json' && !entry.name.endsWith('.sig')) out.push(full);
  }
  return out.sort();
}

function buildUnsignedManifest(input) {
  const root = path.resolve(input.artifactsDir);
  const artifacts = (input.files || listFiles(root)).map((file) => {
    const full = path.isAbsolute(file) ? file : path.join(root, file);
    return { path: path.relative(root, full).replace(/\\/g, '/'), bytes: fs.statSync(full).size, sha256: sha256File(full) };
  });
  return {
    schema: 1,
    kind: 'atlas-unsigned-release-manifest',
    revision: input.revision || '',
    buildIdentity: input.buildIdentity || '',
    environment: input.environment || {},
    createdAt: input.createdAt || new Date().toISOString(),
    artifacts,
    signature: null,
  };
}

function canonical(manifest) {
  const { signature, ...rest } = manifest;
  return Buffer.from(JSON.stringify(rest), 'utf8');
}

function signManifest(manifest, privateKeyPem) {
  const signature = crypto.sign('sha256', canonical(manifest), privateKeyPem).toString('base64');
  const publicKey = crypto.createPublicKey(privateKeyPem).export({ type: 'spki', format: 'pem' }).toString();
  return { ...manifest, signature: { algorithm: 'RSA-SHA256', value: signature, publicKeySha256: crypto.createHash('sha256').update(publicKey).digest('hex') } };
}

function verifySignedManifest(signed, publicKeyPem, artifactsDir) {
  const problems = [];
  if (!signed || !signed.signature || !signed.signature.value) return { ok: false, problems: ['Manifest has no signature.'] };
  try {
    const valid = crypto.verify('sha256', canonical(signed), publicKeyPem, Buffer.from(signed.signature.value, 'base64'));
    if (!valid) problems.push('Signature does not match the manifest.');
  } catch (error) { problems.push('Signature could not be checked: ' + error.message); }
  if (artifactsDir && Array.isArray(signed.artifacts)) {
    for (const artifact of signed.artifacts) {
      const full = path.join(artifactsDir, artifact.path);
      if (!fs.existsSync(full)) problems.push('Missing artifact: ' + artifact.path);
      else if (sha256File(full) !== artifact.sha256) problems.push('Hash mismatch: ' + artifact.path);
    }
  }
  return { ok: problems.length === 0, problems };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) if (argv[i]?.startsWith('--')) args[argv[i].slice(2)] = argv[i + 1];
  return args;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  if (!args['artifacts-dir'] || !args.out) {
    console.error('Usage: unsigned-manifest.cjs --artifacts-dir DIR --out FILE [--revision REV] [--signer-command CMD]');
    process.exit(2);
  }
  const manifest = buildUnsignedManifest({
    artifactsDir: args['artifacts-dir'], revision: args.revision || process.env.GITHUB_SHA || '',
    buildIdentity: args['build-identity'] || process.env.GITHUB_RUN_ID || '',
    environment: { runner: process.env.RUNNER_OS || process.platform, node: process.version },
  });
  const unsignedPath = args.out.endsWith('.json') ? args.out : args.out + '.json';
  fs.mkdirSync(path.dirname(unsignedPath), { recursive: true });
  fs.writeFileSync(unsignedPath, JSON.stringify(manifest, null, 2));
  console.log(`Wrote unsigned manifest: ${unsignedPath} (${manifest.artifacts.length} artifacts)`);
  if (args['signer-command']) {
    const { spawnSync } = require('child_process');
    const result = spawnSync(args['signer-command'], [unsignedPath], { stdio: 'inherit', shell: true });
    if (result.status !== 0) { console.error('Authorized signer failed; manifest stays unsigned.'); process.exit(result.status || 1); }
  }
}

module.exports = { buildUnsignedManifest, signManifest, verifySignedManifest, canonical };
