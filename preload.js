'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  listSources: () => ipcRenderer.invoke('sources:list'),
  setSource: (id, systemAudio) => ipcRenderer.invoke('source:set', id, systemAudio),
  recStart: () => ipcRenderer.invoke('rec:start'),
  recChunk: (buf) => ipcRenderer.send('rec:chunk', buf),
  recFinish: (info) => ipcRenderer.invoke('rec:finish', info),
  showInFolder: (p) => ipcRenderer.invoke('shell:show', p),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  restore: () => ipcRenderer.invoke('win:restore'),
  onHotkey: (cb) => ipcRenderer.on('hotkey:toggle', () => cb()),
});
