'use strict';
// The page holds the only handles to the model engines it started (llama-server, sd). When the page reloads (the "Reload" button on the
// error screen) or its process dies, those handles are gone but the engines keep running, holding the memory and the GPU, and the next
// model the person starts fails or lands on the CPU. Stop them whenever the page starts over.

function stopEnginesWhenPageResets(webContents, stopAll, log = console.error) {
  const reset = (why) => {
    Promise.resolve().then(stopAll).catch((error) => log(`[Atlantis] Could not stop the model engines after ${why}:`, error));
  };
  // Every main-frame navigation is a new page (in-page hash changes are did-navigate-in-page). The first one has nothing running yet.
  webContents.on('did-navigate', () => reset('the page loaded again'));
  webContents.on('render-process-gone', () => reset('the page stopped'));
}

module.exports = { stopEnginesWhenPageResets };
