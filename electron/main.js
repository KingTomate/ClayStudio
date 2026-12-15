// ClayStudio als Desktop-Programm (Electron)
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(ROOT, 'build', 'icon.png');
let win = null;
let splash = null;
let shown = false;
let dirty = false;
let pendingFile = clayFileFrom(process.argv);

function clayFileFrom(argv) {
  return argv.slice(1).find((a) => /\.clay$/i.test(a) && fs.existsSync(a)) || null;
}

function readClay(file) {
  return { path: file, name: path.basename(file), text: fs.readFileSync(file, 'utf8') };
}

// Nur ein Fenster: Doppelklick auf eine .clay-Datei öffnet sie im laufenden Programm
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const file = clayFileFrom(argv);
    if (file) win.webContents.send('open-file', readClay(file));
  });
  app.whenReady().then(() => {
    createSplash();
    createWindow();
    startBridge();
  });
}

app.on('window-all-closed', () => app.quit());

// --- Ladebildschirm ----------------------------------------------------------

function createSplash() {
  splash = new BrowserWindow({
    width: 460,
    height: 300,
    frame: false,
    resizable: false,
    maximizable: false,
    center: true,
    backgroundColor: '#232323',
    icon: ICON,
    title: 'ClayStudio',
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  splash.loadFile(path.join(__dirname, 'splash.html'));
  splash.on('closed', () => { splash = null; });
}

function showMain() {
  if (shown || !win) return;
  shown = true;
  win.maximize();
  win.show();
  win.focus();
  if (splash) splash.destroy();
}

// --- Hauptfenster -------------------------------------------------------------

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 560,
    title: 'ClayStudio',
    backgroundColor: '#232323',
    icon: ICON,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Falls die Seite sich nicht meldet: trotzdem nach ein paar Sekunden zeigen
  win.once('ready-to-show', () => setTimeout(showMain, 8000));
  win.webContents.on('did-fail-load', showMain);
  win.webContents.on('render-process-gone', showMain);
  win.loadFile(path.join(ROOT, 'index.html'));

  // Links nach außen im normalen Browser öffnen, nicht im Programm
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('close', (e) => {
    if (!dirty) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Schließen', 'Abbrechen'],
      defaultId: 1,
      cancelId: 1,
      title: 'ClayStudio',
      message: 'Dein Modell ist nicht gespeichert.',
      detail: 'Wenn du jetzt schließt, gehen die letzten Änderungen in der Datei verloren.\n(Der Code bleibt aber beim nächsten Start im Editor.)',
    });
    if (choice === 1) e.preventDefault();
  });
  win.on('closed', () => { win = null; });

  Menu.setApplicationMenu(buildMenu());
}

ipcMain.on('app-ready', () => {
  rendererReady = true;
  writeBridgeFile();
  showMain();
});

const send = (action) => () => win && win.webContents.send('menu', action);

function buildMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Datei',
      submenu: [
        { label: 'Neu', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'Öffnen …', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { type: 'separator' },
        { label: 'Speichern', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: 'Speichern unter …', accelerator: 'CmdOrCtrl+Shift+S', click: send('save-as') },
        { type: 'separator' },
        {
          label: 'Exportieren',
          submenu: [
            { label: 'STL (3D-Drucker) …', accelerator: 'CmdOrCtrl+E', click: send('export-stl') },
            { label: 'OBJ (Blender) …', click: send('export-obj') },
            { label: 'GLB (mit Farben) …', click: send('export-glb') },
            { label: 'PNG-Bild …', accelerator: 'CmdOrCtrl+P', click: send('export-png') },
          ],
        },
        { type: 'separator' },
        { label: 'Beenden', role: 'quit' },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        // Eigene Rückgängig-Funktion: geht auch, wenn gerade das 3D-Bild aktiv ist
        { label: 'Rückgängig', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: 'Wiederholen', accelerator: 'CmdOrCtrl+Y', click: send('redo') },
        { type: 'separator' },
        { label: 'Ausschneiden', role: 'cut' },
        { label: 'Kopieren', role: 'copy' },
        { label: 'Einfügen', role: 'paste' },
        { label: 'Alles auswählen', role: 'selectAll' },
        { type: 'separator' },
        { label: 'Objekt hinzufügen … (Umschalt+A)', click: send('add') },
      ],
    },
    {
      label: 'Ansicht',
      submenu: [
        { label: 'Modell zentrieren', accelerator: 'CmdOrCtrl+Enter', click: send('fit') },
        { label: 'Raster an/aus', accelerator: 'CmdOrCtrl+G', click: send('grid') },
        { type: 'separator' },
        { label: 'Größer', role: 'zoomIn' },
        { label: 'Kleiner', role: 'zoomOut' },
        { label: 'Normale Größe', role: 'resetZoom' },
        { label: 'Vollbild', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Entwicklerwerkzeuge', role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Claude',
      submenu: [
        { label: 'Mit Claude verbinden (MCP) …', click: send('claude') },
      ],
    },
    {
      label: 'Hilfe',
      submenu: [
        { label: 'Spickzettel', accelerator: 'F1', click: send('help') },
        { label: 'Anleitung zur Sprache (online, Englisch)', click: () => shell.openExternal('https://github.com/KingTomate/ClayStudio/blob/main/LANGUAGE.md') },
        { type: 'separator' },
        {
          label: 'Über ClayStudio',
          click: () => dialog.showMessageBox(win, {
            title: 'Über ClayStudio',
            message: `ClayStudio ${app.getVersion()}`,
            detail: '3D-Modelle bauen mit der einfachen Sprache Clay.\nGebaut mit three.js, three-bvh-csg und Electron.',
          }),
        },
      ],
    },
  ]);
}

// --- Dateien ---------------------------------------------------------------

const CLAY_FILTER = [{ name: 'Clay-Modell', extensions: ['clay'] }, { name: 'Alle Dateien', extensions: ['*'] }];
const EXPORT_FILTERS = {
  stl: { name: 'STL (3D-Drucker)', extensions: ['stl'] },
  obj: { name: 'OBJ', extensions: ['obj'] },
  glb: { name: 'GLB', extensions: ['glb'] },
  png: { name: 'PNG-Bild', extensions: ['png'] },
};
let lastDir = app.getPath('documents');

ipcMain.handle('initial-file', () => {
  const f = pendingFile;
  pendingFile = null;
  return f ? readClay(f) : null;
});

ipcMain.handle('open-clay', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Modell öffnen', defaultPath: lastDir, filters: CLAY_FILTER, properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  lastDir = path.dirname(r.filePaths[0]);
  return readClay(r.filePaths[0]);
});

ipcMain.handle('save-clay', async (_e, { path: target, name, text }) => {
  if (!target) {
    const r = await dialog.showSaveDialog(win, { title: 'Modell speichern', defaultPath: path.join(lastDir, name), filters: CLAY_FILTER });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, text, 'utf8');
  lastDir = path.dirname(target);
  return target;
});

ipcMain.handle('save-file', async (_e, { name, ext, data }) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Exportieren',
    defaultPath: path.join(lastDir, name),
    filters: [EXPORT_FILTERS[ext] || { name: ext, extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(data));
  lastDir = path.dirname(r.filePath);
  return r.filePath;
});

ipcMain.on('set-dirty', (_e, v) => {
  dirty = Boolean(v);
  if (win) win.setDocumentEdited(dirty);
});

ipcMain.on('copy', (_e, text) => clipboard.writeText(String(text)));

// ============================================================================
// Brücke für Claude (MCP)
// ----------------------------------------------------------------------------
// Ein kleiner Server nur auf 127.0.0.1 mit geheimem Schlüssel. Das Skript
// mcp-server.js (das Claude startet) schickt seine Anfragen hierher, und wir
// geben sie an die Seite weiter.
// ============================================================================

const bridgeFile = () => path.join(app.getPath('userData'), 'mcp-bridge.json');
const serverCopy = () => path.join(app.getPath('userData'), 'mcp-server.js');
const bridge = { port: 0, token: crypto.randomBytes(24).toString('hex'), startedAt: Date.now() };
let rendererReady = false;
let rpcId = 0;
const pendingRpc = new Map();

function launchInfo() {
  if (process.env.PORTABLE_EXECUTABLE_FILE) return { launch: process.env.PORTABLE_EXECUTABLE_FILE, args: [] };
  if (app.isPackaged) return { launch: process.execPath, args: [] };
  return { launch: process.execPath, args: [ROOT] };
}

function writeBridgeFile() {
  if (!bridge.port) return;
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(bridgeFile(), JSON.stringify({
      port: bridge.port, token: bridge.token, pid: process.pid, startedAt: bridge.startedAt,
      ready: rendererReady, version: app.getVersion(), ...launchInfo(),
    }, null, 2), { mode: 0o600 });
  } catch (e) {
    console.error('Brücken-Datei:', e);
  }
}

function startBridge() {
  // Das MCP-Skript an einen festen Ort kopieren (im Programm liegt es gepackt)
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(serverCopy(), fs.readFileSync(path.join(__dirname, 'mcp-server.js')));
  } catch (e) {
    console.error('MCP-Skript kopieren:', e);
  }

  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/rpc' || req.headers['x-claystudio-token'] !== bridge.token) {
      res.writeHead(403);
      res.end();
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => {
      body += c;
      if (body.length > 20e6) req.destroy();
    });
    req.on('end', async () => {
      let reply;
      try {
        const { method, params } = JSON.parse(body);
        reply = { result: await handleRpc(String(method), params || {}) };
      } catch (e) {
        reply = { error: e.message || String(e) };
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply));
    });
  });
  server.on('error', (e) => console.error('Brücke:', e));
  server.listen(0, '127.0.0.1', () => {
    bridge.port = server.address().port;
    writeBridgeFile();
  });
  app.on('will-quit', () => {
    server.close();
    try {
      const info = JSON.parse(fs.readFileSync(bridgeFile(), 'utf8'));
      if (info.pid === process.pid) fs.writeFileSync(bridgeFile(), JSON.stringify({ ...info, port: 0, token: '', ready: false }));
    } catch { /* egal */ }
  });
}

function askRenderer(method, params, timeoutMs = 60000) {
  if (!win || !rendererReady) return Promise.reject(new Error('ClayStudio startet gerade noch. Bitte gleich nochmal versuchen.'));
  const id = ++rpcId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRpc.delete(id);
      reject(new Error('ClayStudio hat nicht rechtzeitig geantwortet.'));
    }, timeoutMs);
    pendingRpc.set(id, { resolve, reject, timer });
    win.webContents.send('mcp-request', { id, method, params });
  });
}

ipcMain.on('mcp-response', (_e, { id, result, error }) => {
  const p = pendingRpc.get(id);
  if (!p) return;
  pendingRpc.delete(id);
  clearTimeout(p.timer);
  if (error) p.reject(new Error(error)); else p.resolve(result);
});

async function handleRpc(method, params) {
  if (method === 'reference') return fs.readFileSync(path.join(ROOT, 'LANGUAGE.md'), 'utf8');
  if (method === 'export') {
    const r = await askRenderer('export', { format: params.format });
    let target = params.path ? String(params.path) : path.join(app.getPath('documents'), 'ClayStudio');
    const isDir = !path.extname(target) || (fs.existsSync(target) && fs.statSync(target).isDirectory());
    if (isDir) target = path.join(target, `${r.title || 'modell'}.${r.ext}`);
    else if (path.extname(target).toLowerCase() !== '.' + r.ext) target += '.' + r.ext;
    if (!path.isAbsolute(target)) target = path.join(app.getPath('documents'), target);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(r.data));
    return { path: target };
  }
  return askRenderer(method, params);
}

// --- Claude einrichten ---------------------------------------------------------

function which(cmd) {
  try {
    const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) return null;
    const lines = r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // Unter Windows lieber .exe/.cmd als ein Skript ohne Endung
    return lines.find((l) => /\.(exe|cmd)$/i.test(l)) || lines[0] || null;
  } catch {
    return null;
  }
}

function mcpSetup() {
  const portable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
  const node = which('node');
  let command = null;
  let env = null;
  let warning = '';
  if (!portable) {
    // Das Programm selbst kann das Skript ausführen – dafür braucht man kein Node.js
    command = process.execPath;
    env = { ELECTRON_RUN_AS_NODE: '1' };
  } else if (node) {
    command = node;
  } else {
    warning = 'Du benutzt die portable Version und Node.js ist nicht installiert. Installiere ClayStudio mit dem Setup (ClayStudio-Setup.exe) oder installiere Node.js, dann klappt die Verbindung.';
  }
  const args = [serverCopy(), '--bridge', bridgeFile()];
  const server = { command: command || 'node', args, ...(env ? { env } : {}) };
  const q = (s) => `"${s}"`;
  const codeCommand = `claude mcp add claystudio --scope user ${env ? '-e ELECTRON_RUN_AS_NODE=1 ' : ''}-- ${q(server.command)} ${args.map(q).join(' ')}`;
  return { server, canRun: Boolean(command), warning, codeCommand, claudeCli: which('claude') };
}

ipcMain.handle('mcp-info', () => mcpSetup());

function claudeDesktopConfigs() {
  const home = require('os').homedir();
  if (process.platform === 'darwin') return [path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')];
  if (process.platform !== 'win32') return [path.join(home, '.config', 'Claude', 'claude_desktop_config.json')];
  const list = [path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')];
  // Die Store-Version von Claude speichert woanders
  const pkgs = path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Packages');
  try {
    for (const d of fs.readdirSync(pkgs)) {
      if (!/^Claude_/i.test(d)) continue;
      const dir = path.join(pkgs, d, 'LocalCache', 'Roaming', 'Claude');
      if (fs.existsSync(dir)) list.push(path.join(dir, 'claude_desktop_config.json'));
    }
  } catch { /* gibt es nicht */ }
  return list;
}

ipcMain.handle('mcp-install', (_e, target) => {
  const setup = mcpSetup();
  if (!setup.canRun) return { ok: false, message: setup.warning };
  try {
    if (target === 'desktop') {
      const written = [];
      const files = claudeDesktopConfigs();
      const existing = files.filter((f) => fs.existsSync(path.dirname(f)));
      for (const file of existing.length ? existing : [files[0]]) {
        let cfg = {};
        if (fs.existsSync(file)) {
          const raw = fs.readFileSync(file, 'utf8');
          try { cfg = raw.trim() ? JSON.parse(raw) : {}; } catch {
            return { ok: false, message: `Die Datei ${file} ist kaputt (kein gültiges JSON). Ich habe sie nicht verändert.` };
          }
          fs.writeFileSync(file + '.bak', raw);
        }
        cfg.mcpServers = { ...(cfg.mcpServers || {}), claystudio: setup.server };
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
        written.push(file);
      }
      return { ok: true, message: `Eingetragen ✓ (${written.join(', ')}). Jetzt Claude Desktop ganz beenden und neu starten.` };
    }
    if (target === 'code') {
      const cli = setup.claudeCli;
      if (!cli) return { ok: false, message: 'Den Befehl "claude" habe ich nicht gefunden.' };
      const useShell = /\.cmd$/i.test(cli);
      const quote = (s) => (useShell ? `"${s}"` : s);
      const run = (args) => spawnSync(useShell ? `"${cli}"` : cli, args.map(quote), { encoding: 'utf8', windowsHide: true, shell: useShell, timeout: 30000 });
      run(['mcp', 'remove', 'claystudio', '--scope', 'user']);
      const args = ['mcp', 'add', 'claystudio', '--scope', 'user'];
      if (setup.server.env) args.push('-e', 'ELECTRON_RUN_AS_NODE=1');
      args.push('--', setup.server.command, ...setup.server.args);
      const r = run(args);
      if (r.status !== 0) return { ok: false, message: 'Das hat nicht geklappt: ' + (r.stderr || r.stdout || r.error || '').toString().trim().slice(0, 300) };
      return { ok: true, message: 'Eingetragen ✓ In Claude Code mit /mcp prüfen – dort steht dann claystudio.' };
    }
  } catch (e) {
    return { ok: false, message: 'Fehler: ' + e.message };
  }
  return { ok: false, message: 'Unbekanntes Ziel.' };
});
