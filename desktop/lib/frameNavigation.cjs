'use strict';
/**
 * Pages the app builds from its own html (the code playground, code previews, the Python and TypeScript engines) run in
 * iframes loaded from about:srcdoc. Code in them must not move the frame to another site, because the address itself
 * can carry data out. The main window is guarded by will-navigate; this guards those frames. Browser frames, which load
 * a real address on purpose, are left alone.
 */

/** Frames that hold a page the app built: srcdoc frames, and code pages served from atlas-sandbox:. */
const isAppBuiltPage = (url) => url.startsWith('about:srcdoc') || url.startsWith('atlas-sandbox:');

/**
 * True when a navigation should be stopped: an app-built page trying to leave for anything but another inline page or
 * another app-built code page (the app swaps in the next program's page that way).
 */
function blocksFrameNavigation({ isMainFrame, url, frameUrl }) {
  if (isMainFrame) return false;
  const from = String(frameUrl || '').toLowerCase();
  if (!isAppBuiltPage(from)) return false;
  const to = String(url || '').trim().toLowerCase();
  return !(to.startsWith('about:') || to.startsWith('data:') || to.startsWith('atlas-sandbox://page/'));
}

/** Stops srcdoc frames in this window from navigating away. */
function guardFrameNavigation(contents) {
  contents.on('will-frame-navigate', (event) => {
    const frameUrl = event.frame && !event.frame.isDestroyed?.() ? event.frame.url : '';
    if (blocksFrameNavigation({ isMainFrame: event.isMainFrame, url: event.url, frameUrl })) event.preventDefault();
  });
}

module.exports = { blocksFrameNavigation, guardFrameNavigation };
