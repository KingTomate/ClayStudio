// Safely connects the page to the app's functions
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
  appReady: () => ipcRenderer.send('app-ready'),
  copy: (text) => ipcRenderer.send('copy', text),

  // In-app updates
  updateInfo: () => ipcRenderer.invoke('update-info'),
  updateDownload: (version) => ipcRenderer.invoke('update-download', version),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  onUpdateProgress: (cb) => ipcRenderer.on('update-progress', (_e, p) => cb(p)),

  // Texture pack (photo textures)
  texturesInfo: () => ipcRenderer.invoke('textures-info'),
  texturesDownload: () => ipcRenderer.invoke('textures-download'),
  texturesRemove: () => ipcRenderer.invoke('textures-remove'),
  onTexturesProgress: (cb) => ipcRenderer.on('textures-progress', (_e, p) => cb(p)),

  // Sculta addon (separate engine for exact, hard parts)
  scultaInfo: () => ipcRenderer.invoke('sculta-info'),
  scultaDownload: () => ipcRenderer.invoke('sculta-download'),
  scultaRemove: () => ipcRenderer.invoke('sculta-remove'),
  scultaEval: (code) => ipcRenderer.invoke('sculta-eval', code),
  onScultaProgress: (cb) => ipcRenderer.on('sculta-progress', (_e, p) => cb(p)),

  // AI assistant (the key stays in the main process)
  aiKeyInfo: () => ipcRenderer.invoke('ai-key-info'),
  aiSetKey: (key) => ipcRenderer.invoke('ai-set-key', key),
  aiClearKey: () => ipcRenderer.invoke('ai-clear-key'),
  aiModels: () => ipcRenderer.invoke('ai-models'),
  aiSetModel: (model) => ipcRenderer.invoke('ai-set-model', model),
  aiAsk: (req) => ipcRenderer.invoke('ai-ask', req),
  aiStop: () => ipcRenderer.send('ai-stop'),
  onAiChunk: (cb) => ipcRenderer.on('ai-chunk', (_e, text) => cb(text)),


  // Claude (MCP)
  mcpInfo: () => ipcRenderer.invoke('mcp-info'),
  mcpInstall: (target) => ipcRenderer.invoke('mcp-install', target),
  onMcpOutdated: (cb) => ipcRenderer.on('mcp-outdated', (_e, info) => cb(info)),
  onMcpRequest: (handler) => ipcRenderer.on('mcp-request', async (_e, { id, method, params }) => {
    try {
      const result = await handler(method, params || {});
      ipcRenderer.send('mcp-response', { id, result });
    } catch (err) {
      ipcRenderer.send('mcp-response', { id, error: String((err && err.message) || err) });
    }
  }),
});
