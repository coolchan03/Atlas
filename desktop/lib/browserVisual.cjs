'use strict';
/** Validation for browser screenshot data URLs before the main process writes a temporary PNG for OCR. */
const MAX_SCREENSHOT_BYTES = 16 * 1024 * 1024;

/** Decodes a PNG or JPEG data URL from the guest webview. Returns { ext, bytes } or { error }. */
function decodeScreenshotDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.trim() === '') return { error: 'The browser returned no screenshot data.' };
  const trimmed = dataUrl.trim();
  if (trimmed.length > MAX_SCREENSHOT_BYTES * 2) return { error: 'The browser screenshot is too large to read.' };
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/\s]+=*)$/i.exec(trimmed);
  if (!match) return { error: 'The browser screenshot must be a PNG or JPEG data URL.' };
  const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!bytes.length) return { error: 'The browser screenshot is empty.' };
  if (bytes.length > MAX_SCREENSHOT_BYTES) return { error: 'The browser screenshot is too large to read.' };
  const kind = match[1].toLowerCase();
  return { ext: kind === 'jpeg' ? 'jpg' : kind, bytes };
}

module.exports = { decodeScreenshotDataUrl, MAX_SCREENSHOT_BYTES };
