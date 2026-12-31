#!/usr/bin/env node
'use strict';
/**
 * Builds the bundled offline song fingerprint catalog from CC0 recordings.
 *
 * Every source track must be dedicated to the public domain under CC0 1.0 Universal. The script downloads each
 * recording to a temporary folder, checks the server's `x-license: CC0-1.0` header, converts it to 16 kHz mono PCM
 * with ffmpeg, runs the app's own fingerprint code, checks that a real clip matches, and writes the fingerprint-only
 * manifest (no audio is saved in the repository).
 *
 * Usage: node scripts/build-song-catalog.cjs [--out path]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUT = path.join(ROOT, 'src/music/songRecognition/bundledCatalogData.json');
const LICENSE_NAME = 'CC0 1.0 Universal (Public Domain Dedication)';
const TERMS_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';
const TRACKS = [
  { id: 'bad-guys-hq', title: 'Bad Guys HQ', artist: 'Komiku', trackId: 'tl0fnbphmc' },
  { id: 'melodic-power-track', title: 'Melodic Power Track C64 Style', artist: 'skrjablin', trackId: '9wkenesrgo' },
  { id: 'alone-with-the-stars', title: 'Alone with the Stars', artist: 'Tsorthan Grove', trackId: 'oh09xc9njp' },
  { id: 'scary-minute', title: 'Scary minute', artist: 'Ondrosik', trackId: '88920fwfpn' },
  { id: 'music-box-6', title: 'Music Box 6', artist: 'HoliznaCC0', album: 'Simple Music Box', trackId: '8z9036oece' },
];

function parseArgs(argv) {
  const args = { out: DEFAULT_OUT };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out') args.out = path.resolve(argv[++i] || DEFAULT_OUT);
    else if (argv[i] === '--help' || argv[i] === '-h') { console.log('Usage: node scripts/build-song-catalog.cjs [--out path]'); process.exit(0); }
    else throw new Error(`Unknown option: ${argv[i]}`);
  }
  return args;
}

/** Stable JSON with sorted object keys, matching stableStringify in src/music/songRecognition/catalog.ts. */
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  const json = JSON.stringify(value);
  return json === undefined ? 'null' : json;
}

function loadFingerprintModule() {
  const full = path.join(ROOT, 'src/music/songRecognition/fingerprint.ts');
  const ts = require('typescript');
  const code = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: full,
  }).outputText;
  const module = { exports: {} };
  const wrapper = vm.runInThisContext(`(function (require, module, exports) {${code}\n})`, { filename: full });
  wrapper(require, module, module.exports);
  return module.exports;
}

function sourceUrl(track, kind) {
  return `https://nullrights.com/${kind}/${track.trackId}`;
}

function decodePcm(file, startSeconds) {
  const args = ['-v', 'error'];
  if (startSeconds !== undefined) args.push('-ss', String(startSeconds), '-t', '5');
  args.push('-i', file, '-f', 'f32le', '-ac', '1', '-ar', '16000', 'pipe:1');
  const raw = execFileSync('ffmpeg', args, { maxBuffer: 64 * 1024 * 1024 });
  const copy = Buffer.from(raw);
  return new Float32Array(copy.buffer, copy.byteOffset, Math.floor(copy.length / 4));
}

function probeDuration(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file], { encoding: 'utf8' });
  const seconds = Number.parseFloat(out.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`Could not read duration: ${file}`);
  return Number(seconds.toFixed(3));
}

function downloadTrack(track, dir) {
  const target = path.join(dir, `${track.id}.audio`);
  if (fs.existsSync(target) && fs.statSync(target).size > 1024) return target;
  const headersFile = path.join(dir, `${track.id}.headers`);
  execFileSync('curl', ['-fsSL', '-D', headersFile, '-o', target, sourceUrl(track, 'download')], { stdio: 'pipe' });
  const headers = fs.readFileSync(headersFile, 'utf8');
  if (!/x-license:\s*CC0-1\.0/i.test(headers)) {
    throw new Error(`Track ${track.id} is not confirmed as CC0-1.0 by the download response header.`);
  }
  if (fs.statSync(target).size < 1024) throw new Error(`Downloaded audio is empty for ${track.id}`);
  return target;
}

function songFromTrack(track, audioFile, fingerprintAudio) {
  const durationSeconds = probeDuration(audioFile);
  const pcm = decodePcm(audioFile);
  const audio = fingerprintAudio(pcm, 16000);
  const song = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    durationSeconds,
    fingerprint: {
      version: 1,
      sampleRate: audio.sampleRate,
      frameSize: audio.frameSize,
      hopSize: audio.hopSize,
      hashes: audio.hashes,
      offsets: audio.offsets,
    },
  };
  if (track.album) song.album = track.album;
  return { audioFile, song };
}

function verifyRealClip(entry, songs, matcher) {
  const duration = entry.song.durationSeconds;
  const start = Math.min(10, Math.max(0, duration * 0.25));
  const query = matcher.fingerprintAudio(decodePcm(entry.audioFile, start), 16000, { maxFrames: 400, maxLandmarks: 2500 });
  const result = matcher.matchFingerprint(query, { catalogId: 'atlas-cc0-catalog-v1', songs });
  if (!result.matched || result.songId !== entry.song.id) {
    throw new Error(`Real clip check failed for ${entry.song.id}: ${JSON.stringify(result)}`);
  }
  return { songId: result.songId, score: result.score, confidence: result.confidence };
}

function buildManifest(entries) {
  const attribution = `${entries.map((entry) => `"${entry.song.title}" by ${entry.song.artist}`).join('; ')}. Sources: ${TRACKS.map((track) => sourceUrl(track, 'track')).join(', ')}. All CC0 1.0; attribution not required.`;
  const payload = {
    schema: 1,
    catalogId: 'atlas-cc0-catalog-v1',
    version: '1.0.0',
    generatedAt: new Date().toISOString(),
    license: {
      name: LICENSE_NAME,
      spdx: 'CC0-1.0',
      termsUrl: TERMS_URL,
      attribution,
      allowsOfflineRecognition: true,
      allowsLocalStorage: true,
    },
    songs: entries.map((entry) => entry.song),
  };
  const integrity = crypto.createHash('sha256').update(stableStringify(payload)).digest('hex');
  payload.integrity = { sha256: integrity };
  return payload;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const matcher = loadFingerprintModule();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-cc0-catalog-'));
  const entries = [];
  for (const track of TRACKS) {
    const audioFile = downloadTrack(track, tempDir);
    entries.push(songFromTrack(track, audioFile, matcher.fingerprintAudio));
    console.log(`Fingerprinted ${track.id}: ${entries[entries.length - 1].song.fingerprint.hashes.length} landmarks`);
  }
  const songs = entries.map((entry) => entry.song);
  for (const entry of entries) console.log('Clip check', verifyRealClip(entry, songs, matcher));
  const manifest = buildManifest(entries);
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, `${JSON.stringify(manifest)}\n`, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, args.out)} (${manifest.songs.length} songs, ${fs.statSync(args.out).size} bytes, sha256 ${manifest.integrity.sha256})`);
}

try { main(); } catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); }
