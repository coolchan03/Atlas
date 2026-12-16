'use strict';

function stopChild(child, timeoutMs = 10000) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      child.removeListener('exit', onExit);
      child.removeListener('error', onError);
    };
    const onExit = () => { cleanup(); resolve(); };
    const onError = (error) => { cleanup(); reject(error); };
    child.once('exit', onExit);
    child.once('error', onError);
    timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Process did not exit within ${timeoutMs}ms after termination was requested.`));
    }, timeoutMs);
    try {
      child.kill();
    } catch (error) {
      onError(error);
    }
  });
}

module.exports = { stopChild };
