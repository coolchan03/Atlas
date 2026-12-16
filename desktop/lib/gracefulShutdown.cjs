'use strict';

function registerGracefulShutdown(app, cleanup) {
  let pending = null;
  let complete = false;
  app.on('before-quit', (event) => {
    if (complete) return;
    event.preventDefault();
    if (pending) return;
    pending = Promise.resolve()
      .then(cleanup)
      .catch((error) => console.error('[Atlas] Shutdown cleanup failed:', error))
      .finally(() => {
        complete = true;
        app.quit();
      });
  });
}

module.exports = { registerGracefulShutdown };
