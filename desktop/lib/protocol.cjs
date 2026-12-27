'use strict';
// app://atlas/*  serves the bundled web build from disk with the headers the web app needs
//                (COOP/COEP => SharedArrayBuffer for multi-threaded WASM).
// atlas-file://local/<virtual path>  streams a file from the data folder (or an allowed path), with Range
//                support, so images / audio / PDF / video load without being copied into memory.
const { protocol } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const diskfs = require('./diskfs.cjs');
const { SCHEME: SANDBOX_SCHEME, createSandboxPages } = require('./sandboxPages.cjs');

/** The app's code pages (playground, Python, TypeScript, previews), served from atlas-sandbox://page/<id>. */
const sandboxPages = createSandboxPages();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.ttf': 'font/ttf',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.onnx': 'application/octet-stream',
};
const mimeFor = (f) => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

function registerSchemes() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, allowServiceWorkers: false } },
    { scheme: 'atlas-file', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, bypassCSP: true } },
    // No bypassCSP and no fetch access: a code page gets only the policy its own html sets.
    { scheme: SANDBOX_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

/** True when file is base itself or inside it (a prefix like /app/web-evil is not inside /app/web). */
function isInside(base, file) {
  const rel = path.relative(path.normalize(base), path.normalize(file));
  return rel === '' || (!path.isAbsolute(rel) && rel.split(path.sep)[0] !== '..');
}

/** The byte range a single-range Range header asks for, 'invalid' when it cannot be met, or null when there is no usable range. */
function byteRange(value, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(value || '');
  if (!m) return null;
  if (m[1] === '' && m[2] === '') return 'invalid';
  let start;
  let end;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < 0 || start > end || start >= size) return 'invalid';
  return { start, end };
}

function fileResponse(file, req, extraHeaders = {}) {
  let st;
  try { st = fs.statSync(file); } catch { return new Response('Not found', { status: 404, headers: ISOLATION }); }
  if (!st.isFile()) return new Response('Not found', { status: 404, headers: ISOLATION });
  const headers = { 'Content-Type': mimeFor(file), 'Accept-Ranges': 'bytes', ...ISOLATION, ...extraHeaders };
  const wanted = req.headers.get('range');
  if (wanted) {
    const range = byteRange(wanted, st.size);
    if (range === 'invalid') return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${st.size}` } });
    if (range) {
      const { start, end } = range;
      return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': String(end - start + 1) } });
    }
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers: { ...headers, 'Content-Length': String(st.size) } });
}

function registerHandlers(webDir) {
  protocol.handle('app', (req) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, ''); }
    catch { return new Response('Bad request', { status: 400 }); }
    if (!rel) rel = 'index.html';
    const base = path.normalize(webDir);
    const file = path.normalize(path.join(base, rel));
    if (!isInside(base, file)) return new Response('Forbidden', { status: 403 });
    // Single page app: unknown paths without an extension fall back to the shell.
    if (!fs.existsSync(file) && !path.extname(rel)) return fileResponse(path.join(base, 'index.html'), req);
    return fileResponse(file, req);
  });
  protocol.handle('atlas-file', (req) => {
    try {
      const u = new URL(req.url);
      const virtual = decodeURIComponent(u.pathname);
      return fileResponse(diskfs.real(virtual), req);
    } catch { return new Response('Forbidden', { status: 403 }); }
  });
  protocol.handle(SANDBOX_SCHEME, (req) => sandboxPages.respond(req.url));
}

module.exports = { registerSchemes, registerHandlers, ISOLATION, sandboxPages, isInside, byteRange };
