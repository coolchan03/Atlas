'use strict';
const path = require('node:path');

/** Grant access only to a real file already selected by Electron's webUtils from a user drop. */
function allowDroppedFile(filePath, diskfs, fs) {
  if (typeof filePath !== 'string' || !(path.isAbsolute(filePath) || path.win32.isAbsolute(filePath))) {
    throw Object.assign(new Error('The dropped file path is invalid.'), { code: 'EINVAL' });
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw Object.assign(new Error('Only individual files can be dropped into chat.'), { code: 'EINVAL' });
  diskfs.allow(filePath);
  return diskfs.virtualFor(filePath);
}

module.exports = { allowDroppedFile };
