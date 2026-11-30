'use strict';
// The preload of the one-line text window (main.cjs askText): hands the typed text back to the main process.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('promptDone', (value) => ipcRenderer.send('prompt:done', value));
