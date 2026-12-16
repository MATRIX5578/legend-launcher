'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  search: (q) => ipcRenderer.invoke('search', q),
  icon: (id) => ipcRenderer.invoke('icon', id),
  open: (id, mode, query) => ipcRenderer.invoke('open', id, mode, query),
  status: () => ipcRenderer.invoke('status'),
  resize: (h) => ipcRenderer.send('resize', h),
  hide: () => ipcRenderer.send('hide'),
  onShown: (fn) => ipcRenderer.on('shown', (_e, d) => fn(d)),
  onHidden: (fn) => ipcRenderer.on('hidden', () => fn()),
});
