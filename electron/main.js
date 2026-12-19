// ClayStudio as a desktop app (Electron)
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { setupAi } = require('./ai');
const { setupUpdater } = require('./updater');
const { setupTextures } = require('./textures');
const { setupSculta, spec: scultaSpec } = require('./sculta');
const discord = require('./discord');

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

// Single instance: double-clicking a .clay file opens it in the running app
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
    setupAi();
    setupUpdater();
    setupTextures();
    setupSculta();
    discord.setupDiscord(win);
  });
}

app.on('window-all-closed', () => app.quit());

// --- Splash screen ------------------------------------------------------------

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

// --- Main window --------------------------------------------------------------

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
      // Keep building at full speed while the user looks at Claude in another window
      backgroundThrottling: false,
    },
  });
  // If the page never reports ready: show it anyway after a few seconds
  win.once('ready-to-show', () => setTimeout(showMain, 8000));
  win.webContents.on('did-fail-load', showMain);
  win.webContents.on('render-process-gone', showMain);
  win.loadFile(path.join(ROOT, 'index.html'));

  // Open external links in the normal browser, not in the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('close', (e) => {
    if (!dirty) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Close', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'ClayStudio',
      message: 'Your model is not saved.',
      detail: 'If you close now, the latest changes to the file are lost.\n(The code will still be in the editor next time you start.)',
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

// The version shown to users (can have 4 parts, e.g. 1.0.2.1). The renderer
// checks GitHub for newer versions itself (see "Versions" in src/main.js).
let CLAY_VERSION = app.getVersion();
try { const p = require('../package.json'); CLAY_VERSION = p.clayVersion || CLAY_VERSION; } catch { /* keep app version */ }

const send = (action) => () => win && win.webContents.send('menu', action);

function buildMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { label: 'New', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'Open …', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: 'Save As …', accelerator: 'CmdOrCtrl+Shift+S', click: send('save-as') },
        { type: 'separator' },
        {
          label: 'Export',
          submenu: [
            { label: 'STL (3D printer) …', accelerator: 'CmdOrCtrl+E', click: send('export-stl') },
            { label: 'OBJ (Blender) …', click: send('export-obj') },
            { label: 'GLB (with colors) …', click: send('export-glb') },
            { label: 'PNG image …', accelerator: 'CmdOrCtrl+P', click: send('export-png') },
          ],
        },
        { type: 'separator' },
        { label: 'Quit', role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        // Custom undo: also works while the 3D view has focus
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Y', click: send('redo') },
        { type: 'separator' },
        { label: 'Cut', role: 'cut' },
        { label: 'Copy', role: 'copy' },
        { label: 'Paste', role: 'paste' },
        { label: 'Select All', role: 'selectAll' },
        { type: 'separator' },
        { label: 'Add Object … (Shift+A)', click: send('add') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Frame Model', accelerator: 'CmdOrCtrl+Enter', click: send('fit') },
        { label: 'Toggle Grid', accelerator: 'CmdOrCtrl+G', click: send('grid') },
        { type: 'separator' },
        { label: 'Zoom In', role: 'zoomIn' },
        { label: 'Zoom Out', role: 'zoomOut' },
        { label: 'Actual Size', role: 'resetZoom' },
        { label: 'Full Screen', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Developer Tools', role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Claude',
      submenu: [
        { label: 'Connect Claude (MCP) …', click: send('claude') },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Cheat Sheet', accelerator: 'F1', click: send('help') },
        { label: 'Language Guide (online)', click: () => shell.openExternal('https://github.com/KingTomate/ClayStudio/blob/main/LANGUAGE.md') },
        { type: 'separator' },
        { label: 'Addons (textures, Sculta) …', click: send('addons') },
        {
          label: 'Discord status',
          submenu: [
            { label: 'Show "ClayStudio" on Discord', type: 'checkbox', checked: discord.discordSettings().enabled, click: (item) => discord.setEnabled(item.checked) },
            { label: 'Also show the model name', type: 'checkbox', checked: discord.discordSettings().showName, click: (item) => discord.setShowName(item.checked) },
          ],
        },
        { label: 'Versions and Updates …', click: send('versions') },
        {
          label: 'About ClayStudio',
          click: () => dialog.showMessageBox(win, {
            title: 'About ClayStudio',
            message: `ClayStudio ${CLAY_VERSION}`,
            detail: 'Build 3D models with the simple Clay language.\nBuilt with three.js, three-bvh-csg and Electron.',
          }),
        },
      ],
    },
  ]);
}

// --- Files ------------------------------------------------------------------

const CLAY_FILTER = [{ name: 'Clay model', extensions: ['clay'] }, { name: 'All files', extensions: ['*'] }];
const EXPORT_FILTERS = {
  stl: { name: 'STL (3D printer)', extensions: ['stl'] },
  obj: { name: 'OBJ', extensions: ['obj'] },
  glb: { name: 'GLB', extensions: ['glb'] },
  png: { name: 'PNG image', extensions: ['png'] },
};
let lastDir = app.getPath('documents');

ipcMain.handle('initial-file', () => {
  const f = pendingFile;
  pendingFile = null;
  return f ? readClay(f) : null;
});

ipcMain.handle('open-clay', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Open Model', defaultPath: lastDir, filters: CLAY_FILTER, properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  lastDir = path.dirname(r.filePaths[0]);
  return readClay(r.filePaths[0]);
});

ipcMain.handle('save-clay', async (_e, { path: target, name, text }) => {
  if (!target) {
    const r = await dialog.showSaveDialog(win, { title: 'Save Model', defaultPath: path.join(lastDir, name), filters: CLAY_FILTER });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, text, 'utf8');
  lastDir = path.dirname(target);
  return target;
});

ipcMain.handle('save-file', async (_e, { name, ext, data }) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Export',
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
// Bridge for Claude (MCP)
// ----------------------------------------------------------------------------
// A small server on 127.0.0.1 only, with a secret token. The script
// mcp-server.js (which Claude starts) sends its requests here, and we
// forward them to the page.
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
      ready: rendererReady, version: CLAY_VERSION, ...launchInfo(),
    }, null, 2), { mode: 0o600 });
  } catch (e) {
    console.error('Bridge file:', e);
  }
}

function startBridge() {
  // Copy the MCP script to a fixed place (inside the app it is packed)
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    // The copy has no package.json next to it: write the version into it
    const src = fs.readFileSync(path.join(__dirname, 'mcp-server.js'), 'utf8')
      .replace(/let VERSION = '[^']*';/, `let VERSION = '${CLAY_VERSION}';`);
    fs.writeFileSync(serverCopy(), src);
  } catch (e) {
    console.error('Copy MCP script:', e);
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
        checkServerVersion(req.headers['x-claystudio-server']);
        reply = { result: await handleRpc(String(method), params || {}) };
      } catch (e) {
        reply = { error: e.message || String(e) };
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply));
    });
  });
  server.on('error', (e) => console.error('Bridge:', e));
  server.listen(0, '127.0.0.1', () => {
    bridge.port = server.address().port;
    writeBridgeFile();
  });
  app.on('will-quit', () => {
    server.close();
    try {
      const info = JSON.parse(fs.readFileSync(bridgeFile(), 'utf8'));
      if (info.pid === process.pid) fs.writeFileSync(bridgeFile(), JSON.stringify({ ...info, port: 0, token: '', ready: false }));
    } catch { /* ignore */ }
  });
}

function askRenderer(method, params, timeoutMs = 60000) {
  if (!win || !rendererReady) return Promise.reject(new Error('ClayStudio is still starting. Please try again in a moment.'));
  const id = ++rpcId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRpc.delete(id);
      reject(new Error('ClayStudio did not answer in time.'));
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

// An old mcp-server.js (Claude started it before ClayStudio was updated) gets a warning
let versionWarned = '';
function checkServerVersion(v) {
  if (!v || v === CLAY_VERSION || versionWarned === v) return;
  versionWarned = v;
  if (win) win.webContents.send('mcp-outdated', { server: v, app: CLAY_VERSION });
}

// --- Backups: the old code is saved before an agent replaces it ---------------
const backupDir = () => path.join(app.getPath('userData'), 'backups');
const safeName = (s) => String(s || 'Model').replace(/[^\w\-äöüÄÖÜß ]+/g, '_').trim().slice(0, 60) || 'Model';

function saveBackup(scene, code) {
  if (!code || !code.trim()) return null;
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
  const file = path.join(dir, `${safeName(scene)}-${stamp}.clay`);
  // Same code as the newest backup: nothing to do
  const list = listBackups();
  if (list[0] && fs.readFileSync(path.join(dir, list[0].name), 'utf8') === code) return list[0].name;
  fs.writeFileSync(file, code);
  // Keep the newest 20
  for (const old of listBackups().slice(20)) { try { fs.unlinkSync(path.join(dir, old.name)); } catch { /* ignore */ } }
  return path.basename(file);
}

function listBackups() {
  try {
    return fs.readdirSync(backupDir()).filter((f) => f.endsWith('.clay'))
      .map((name) => { const st = fs.statSync(path.join(backupDir(), name)); return { name, time: st.mtimeMs, bytes: st.size }; })
      .sort((a, b) => b.time - a.time);
  } catch { return []; }
}

async function handleRpc(method, params) {
  if (method === 'reference') return fs.readFileSync(path.join(ROOT, 'LANGUAGE.md'), 'utf8');
  if (method === 'version') return { app: CLAY_VERSION };
  if (method === 'sculta_reference') return scultaSpec(params && params.topic);
  if (method === 'set_code') {
    // Save what is there now, so it can always be brought back
    try {
      const old = await askRenderer('peek_code', { scene: params.scene });
      if (old && old.code) saveBackup(old.scene, old.code);
    } catch { /* a new scene has no code yet */ }
    return askRenderer(method, params);
  }
  if (method === 'close_scene') {
    try {
      const old = await askRenderer('peek_code', { scene: params.name });
      if (old && old.code) saveBackup(old.scene, old.code);
    } catch { /* ignore */ }
    return askRenderer(method, params);
  }
  if (method === 'backups') {
    return { dir: backupDir(), backups: listBackups().map((b) => ({ name: b.name, time: new Date(b.time).toISOString(), lines: fs.readFileSync(path.join(backupDir(), b.name), 'utf8').split('\n').length })) };
  }
  if (method === 'restore_backup') {
    const list = listBackups();
    const pick = params.name ? list.find((b) => b.name === String(params.name)) : list[0];
    if (!pick) throw new Error(params.name ? `There is no backup "${params.name}". Call restore_backup without a name to list them.` : 'There are no backups yet.');
    const code = fs.readFileSync(path.join(backupDir(), pick.name), 'utf8');
    try {
      const old = await askRenderer('peek_code', { scene: params.scene });
      if (old && old.code && old.code !== code) saveBackup(old.scene, old.code);
    } catch { /* ignore */ }
    const r = await askRenderer('set_code', { code, scene: params.scene, label: 'restored ' + pick.name });
    return { ...r, restored: pick.name };
  }
  if (method === 'export') {
    const r = await askRenderer('export', { format: params.format, scene: params.scene });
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

// --- Claude setup -------------------------------------------------------------

function which(cmd) {
  try {
    const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) return null;
    const lines = r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // On Windows prefer .exe/.cmd over a script without an extension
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
    // The app itself can run the script – no Node.js needed
    command = process.execPath;
    env = { ELECTRON_RUN_AS_NODE: '1' };
  } else if (node) {
    command = node;
  } else {
    warning = 'You are using the portable version and Node.js is not installed. Install ClayStudio with the setup (ClayStudio-Setup.exe) or install Node.js to make the connection work.';
  }
  const args = [serverCopy(), '--bridge', bridgeFile()];
  const server = { command: command || 'node', args, ...(env ? { env } : {}) };
  const q = (s) => `"${s}"`;
  const codeCommand = `claude mcp add claystudio --scope user ${env ? '-e ELECTRON_RUN_AS_NODE=1 ' : ''}-- ${q(server.command)} ${args.map(q).join(' ')}`;
  return { server, canRun: Boolean(command), warning, codeCommand, claudeCli: which('claude') };
}

ipcMain.handle('mcp-info', () => mcpSetup());

// How to start "claude" without a shell. claude.cmd (npm) is a small batch file
// that runs node with cli.js – run that directly instead.
function claudeCommand(found) {
  if (!found) return null;
  if (!/\.(cmd|bat)$/i.test(found)) return { file: found, pre: [] };
  try {
    const dir = path.dirname(found);
    const text = fs.readFileSync(found, 'utf8');
    const m = /"%(?:~?dp0)%\\?([^"]+?\.(?:js|mjs|exe))"/i.exec(text) || /%~?dp0%?\\?([^\s"]+?\.(?:js|mjs|exe))/i.exec(text);
    if (m) {
      const target = path.join(dir, m[1]);
      if (fs.existsSync(target)) {
        if (/\.exe$/i.test(target)) return { file: target, pre: [] };
        const local = path.join(dir, 'node.exe');
        const node = fs.existsSync(local) ? local : which('node');
        if (node) return { file: node, pre: [target] };
      }
    }
  } catch { /* fall through */ }
  const exe = found.replace(/\.(cmd|bat)$/i, '.exe');
  return fs.existsSync(exe) ? { file: exe, pre: [] } : null;
}

function claudeDesktopConfigs() {
  const home = require('os').homedir();
  if (process.platform === 'darwin') return [path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')];
  if (process.platform !== 'win32') return [path.join(home, '.config', 'Claude', 'claude_desktop_config.json')];
  const list = [path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')];
  // The Store version of Claude stores its config elsewhere
  const pkgs = path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Packages');
  try {
    for (const d of fs.readdirSync(pkgs)) {
      if (!/^Claude_/i.test(d)) continue;
      const dir = path.join(pkgs, d, 'LocalCache', 'Roaming', 'Claude');
      if (fs.existsSync(dir)) list.push(path.join(dir, 'claude_desktop_config.json'));
    }
  } catch { /* does not exist */ }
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
            return { ok: false, message: `The file ${file} is broken (not valid JSON). It was not changed.` };
          }
          fs.writeFileSync(file + '.bak', raw);
        }
        cfg.mcpServers = { ...(cfg.mcpServers || {}), claystudio: setup.server };
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
        written.push(file);
      }
      return { ok: true, message: `Added ✓ (${written.join(', ')}). Now fully quit and restart Claude Desktop.` };
    }
    if (target === 'code') {
      const cli = claudeCommand(setup.claudeCli);
      if (!cli) return { ok: false, message: 'The "claude" command was not found. Install Claude Code, or copy the command below into a terminal.' };
      // Arguments go straight to the program as a list: no shell, no quoting problems
      const run = (args) => spawnSync(cli.file, [...cli.pre, ...args], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
      run(['mcp', 'remove', 'claystudio', '--scope', 'user']);
      const args = ['mcp', 'add', 'claystudio', '--scope', 'user'];
      if (setup.server.env) args.push('-e', 'ELECTRON_RUN_AS_NODE=1');
      args.push('--', setup.server.command, ...setup.server.args);
      const r = run(args);
      if (r.status !== 0) return { ok: false, message: 'That didn\'t work: ' + (r.stderr || r.stdout || r.error || '').toString().trim().slice(0, 300) };
      const check = run(['mcp', 'get', 'claystudio']);
      const out = String(check.stdout || '') + String(check.stderr || '');
      if (check.status !== 0 || !/claystudio/i.test(out)) return { ok: false, message: 'Added, but "claude mcp get claystudio" does not list it: ' + out.trim().slice(0, 300) };
      return { ok: true, message: 'Added and checked ✓ Now start a NEW Claude Code session – only new sessions see the ClayStudio tools.' };
    }
  } catch (e) {
    return { ok: false, message: 'Error: ' + e.message };
  }
  return { ok: false, message: 'Unknown target.' };
});
