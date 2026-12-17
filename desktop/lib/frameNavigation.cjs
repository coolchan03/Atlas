'use strict';
/**
 * Pages the app builds from its own html (the code playground, code previews, the Python and TypeScript engines) run in
 * iframes loaded from about:srcdoc. Code in them must not move the frame to another site, because the address itself
 * can carry data out. The main window is guarded by will-navigate; this guards those frames. Browser frames, which load
 * a real address on purpose, are left alone.
 */

/** True when a navigation should be stopped: a srcdoc frame trying to leave for anything but another inline page. */
function blocksFrameNavigation({ isMainFrame, url, frameUrl }) {
  if (isMainFrame) return false;
  const from = String(frameUrl || '').toLowerCase();
  if (!from.startsWith('about:srcdoc')) return false;
  const to = String(url || '').trim().toLowerCase();
  return !(to.startsWith('about:') || to.startsWith('data:'));
}

/** Stops srcdoc frames in this window from navigating away. */
function guardFrameNavigation(contents) {
  contents.on('will-frame-navigate', (event) => {
    const frameUrl = event.frame && !event.frame.isDestroyed?.() ? event.frame.url : '';
    if (blocksFrameNavigation({ isMainFrame: event.isMainFrame, url: event.url, frameUrl })) event.preventDefault();
  });
}

module.exports = { blocksFrameNavigation, guardFrameNavigation };
