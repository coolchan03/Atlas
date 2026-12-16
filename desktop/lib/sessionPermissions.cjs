'use strict';

const ALLOWED_PERMISSIONS = new Set([
  'media', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-sanitized-write',
  'fullscreen', 'midi', 'speaker-selection', 'display-capture', 'window-management',
]);

function isAtlantisApp(webContents) {
  try {
    const url = new URL(webContents.getURL());
    return url.protocol === 'app:' && url.hostname === 'atlas' && !url.port;
  } catch {
    return false;
  }
}

function allowsPermission(webContents, permission) {
  return isAtlantisApp(webContents) && ALLOWED_PERMISSIONS.has(permission);
}

function installSessionPermissions(session) {
  session.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(allowsPermission(webContents, permission));
  });
  session.setPermissionCheckHandler((webContents, permission) => allowsPermission(webContents, permission));
}

module.exports = { allowsPermission, installSessionPermissions, isAtlantisApp };
