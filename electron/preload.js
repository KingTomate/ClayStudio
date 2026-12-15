// Verbindet die Seite sicher mit den Datei-Funktionen des Programms
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('claystudio', {
  initialFile: () => ipcRenderer.invoke('initial-file'),
  openClay: () => ipcRenderer.invoke('open-clay'),
  saveClay: (opts) => ipcRenderer.invoke('save-clay', opts),
  saveFile: (opts) => ipcRenderer.invoke('save-file', opts),
  setDirty: (v) => ipcRenderer.send('set-dirty', v),
  pathOf: (file) => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } },
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action)),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (_e, file) => cb(file)),
});
