'use strict';
/**
 * Local receipts for screen control actions (S2-01). Each entry records what ran, the observation it used, the
 * result (ok or failed), an after-action state summary and a reference to the screenshot. Receipts never store
 * typed text, OCR text, screen pixels or secrets: text is reduced to a character count, launch targets lose
 * query strings and user names, and screenshots are recorded by path, size and SHA-256 only. A person still has
 * to review screenshots and mask private content before sharing them; the receipt says which file to review.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_READ = 200;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TEXT = 240;

const SAFE_RESULT_KEYS = [
  'observationId', 'window', 'hwnd', 'protected', 'clicked', 'x', 'y', 'button', 'times', 'typed', 'pressed',
  'scrolled', 'fromX', 'fromY', 'toX', 'toY', 'launched', 'focused', 'app', 'seconds', 'foregroundVerified',
  'observationRequired', 'leaseId', 'action', 'width', 'height', 'argCount', 'length', 'truncated',
];

function clip(value, max = MAX_TEXT) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

/** Removes secrets, credentials in URLs and local user names from a short string. */
function redactText(value, max = MAX_TEXT) {
  let text = String(value ?? '');
  text = text.replace(/\b(password|passwd|pwd|passcode|token|secret|api[_-]?key|authorization|cookie)\b(\s*[:=]\s*)(\S+)/gi, '$1$2[redacted]');
  text = text.replace(/([?&](?:token|key|secret|password|code|auth|access_token|id_token)=)[^&#\s]+/gi, '$1[redacted]');
  text = text.replace(/\b(C:\\Users\\)[^\\\s]+/gi, '$1[user]');
  text = text.replace(/\b(https?:\/\/[^/\s?#]+)([^\s]*)/gi, (_m, origin, rest) => `${origin}${rest.split(/[?#]/)[0]}`);
  return clip(text, max);
}

/** Launch target as shown in a receipt: web addresses keep only origin and path; local paths lose the user name. */
function redactTarget(value) {
  return redactText(value, 260);
}

/** Request fields worth keeping; typed text becomes only a count. */
function sanitizeRequest(action, req) {
  const r = req && typeof req === 'object' ? req : {};
  const out = {};
  if (r.observationId !== undefined) out.observationId = clip(r.observationId, 80);
  if (r.leaseId !== undefined) out.leaseId = clip(r.leaseId, 128);
  for (const key of ['element', 'x', 'y', 'width', 'height', 'fromX', 'fromY', 'toX', 'toY', 'times', 'window', 'seconds']) {
    if (r[key] !== undefined && r[key] !== null && r[key] !== '') out[key] = typeof r[key] === 'number' ? r[key] : clip(r[key], 40);
  }
  for (const key of ['button', 'direction', 'double', 'combo', 'keys', 'action', 'workingFolder']) {
    if (r[key] !== undefined && r[key] !== null && r[key] !== '') out[key] = redactText(r[key], 80);
  }
  if (r.text !== undefined && r.text !== null) out.text = { chars: String(r.text).length };
  if (r.target !== undefined && r.target !== null) out.target = redactTarget(r.target);
  return out;
}

function sanitizeAfter(after) {
  if (!after || typeof after !== 'object') return after;
  const out = {};
  if (typeof after.available === 'boolean') out.available = after.available;
  if (after.reason) out.reason = redactText(after.reason, 160);
  if (after.window !== undefined) out.window = redactText(after.window, 120);
  if (after.hwnd !== undefined) out.hwnd = after.hwnd;
  if (after.processId !== undefined) out.processId = after.processId;
  if (typeof after.windowCount === 'number') out.windowCount = after.windowCount;
  if (typeof after.titleChanged === 'boolean') out.titleChanged = after.titleChanged;
  if (typeof after.focusChanged === 'boolean') out.focusChanged = after.focusChanged;
  if (typeof after.protectedWindow === 'boolean') out.protectedWindow = after.protectedWindow;
  if (after.focused && typeof after.focused === 'object') {
    out.focused = {
      name: redactText(after.focused.name, 100), type: clip(after.focused.type, 40), automationId: clip(after.focused.automationId, 80),
    };
  } else if (after.focused === null) out.focused = null;
  return out;
}

function sanitizeResult(result) {
  if (!result || typeof result !== 'object') return result;
  const out = {};
  for (const key of SAFE_RESULT_KEYS) {
    const value = result[key];
    if (value === undefined) continue;
    if (typeof value === 'string') out[key] = key === 'launched' || key === 'target' ? redactTarget(value) : key === 'window' || key === 'focused' || key === 'clicked' ? redactText(value, 120) : clip(value, 200);
    else out[key] = value;
  }
  if (result.after) out.after = sanitizeAfter(result.after);
  return out;
}

function sanitizeScreenshot(image) {
  if (!image || typeof image !== 'object' || !image.path) return null;
  const text = String(image.path);
  return {
    path: text, width: image.width, height: image.height,
    ...(typeof image.bytes === 'number' ? { bytes: image.bytes } : {}),
    ...(image.sha256 ? { sha256: String(image.sha256) } : {}),
    ...(image.displayId !== undefined ? { displayId: image.displayId } : {}),
    ...(image.origin ? { origin: image.origin } : {}),
    redaction: 'reference-only: no pixels, typed text or OCR text are stored here; review the file before sharing',
  };
}

function hashFile(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); } catch { return ''; }
}

/** Makes a receipt store. Without a file it keeps the newest entries in memory (tests). */
function createScreenReceipts({ file = '', now = Date.now, maxEntries = 500 } = {}) {
  const memory = [];
  let sequence = 0;

  function boundMemory() {
    while (memory.length > maxEntries) memory.shift();
  }

  function trimFileIfNeeded() {
    if (!file) return;
    try {
      if (fs.statSync(file).size <= MAX_FILE_BYTES) return;
      const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-Math.floor(maxEntries / 2));
      fs.writeFileSync(file, `${lines.join('\n')}\n`, 'utf8');
    } catch { /* keep the existing file if trimming fails */ }
  }

  function record(input = {}) {
    const screenshot = sanitizeScreenshot(input.screenshot);
    if (screenshot && !screenshot.sha256) {
      // A local virtual path cannot be hashed here without the disk layer; the capture stores its hash in that case.
      delete screenshot.sha256;
    }
    const entry = {
      id: `scr-${now()}-${++sequence}`,
      at: now(),
      action: clip(input.action, 60),
      observationId: input.observationId ? clip(input.observationId, 80) : null,
      ok: input.ok === true,
      ...(input.ok === true ? {} : { error: redactText(input.error || 'The action failed.', 240) }),
      request: sanitizeRequest(input.action, input.request),
      ...(input.result !== undefined ? { result: sanitizeResult(input.result) } : {}),
      ...(input.afterState !== undefined ? { afterState: sanitizeAfter(input.afterState) } : {}),
      ...(screenshot ? { screenshot } : {}),
      redaction: { typedText: 'count-only', ocrText: 'not-stored', secrets: 'redacted', screenshot: 'reference-only' },
    };
    memory.push(entry);
    boundMemory();
    if (file) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        trimFileIfNeeded();
        fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf8');
      } catch { /* receipts are local diagnostics and must not break an approved action */ }
    }
    return entry;
  }

  function read(limit = 50) {
    const count = Math.max(1, Math.min(MAX_READ, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 50));
    if (file) {
      try {
        const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-count);
        return lines.map((line) => JSON.parse(line));
      } catch { /* fall through to memory */ }
    }
    return memory.slice(-count);
  }

  const status = () => ({ file: file || null, fileSha256: file ? hashFile(file) : '', count: read(MAX_READ).length });

  return { record, read, status };
}

module.exports = { createScreenReceipts, redactText, redactTarget, sanitizeRequest, sanitizeResult, sanitizeScreenshot };
