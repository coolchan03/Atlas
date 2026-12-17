'use strict';

const ALLOWED_PERMISSIONS = new Set([
  'media', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-sanitized-write',
  'fullscreen', 'midi', 'speaker-selection', 'display-capture', 'window-management',
]);

function isAtlantisAppUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'app:' && url.hostname === 'atlas' && !url.port;
  } catch {
    return false;
  }
}

function isAtlantisApp(webContents) {
  try { return isAtlantisAppUrl(webContents?.getURL()); } catch { return false; }
}

function allowsPermission(webContents, permission, details = {}) {
  return isAtlantisApp(webContents) && ALLOWED_PERMISSIONS.has(permission) &&
    details.isMainFrame === true && isAtlantisAppUrl(details.requestingUrl);
}

function installSessionPermissions(session) {
  session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    callback(allowsPermission(webContents, permission, details));
  });
  session.setPermissionCheckHandler((webContents, permission, _requestingOrigin, details) =>
    allowsPermission(webContents, permission, details));
}

module.exports = { allowsPermission, installSessionPermissions, isAtlantisApp, isAtlantisAppUrl };
