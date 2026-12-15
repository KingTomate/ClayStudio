// ClayStudio als Desktop-Programm (Electron)
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
let win = null;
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
  app.whenReady().then(createWindow);
}

app.on('window-all-closed', () => app.quit());

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 500,
    title: 'ClayStudio',
    backgroundColor: '#15161b',
    icon: path.join(ROOT, 'build', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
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
        { label: 'Rückgängig', role: 'undo' },
        { label: 'Wiederholen', role: 'redo' },
        { type: 'separator' },
        { label: 'Ausschneiden', role: 'cut' },
        { label: 'Kopieren', role: 'copy' },
        { label: 'Einfügen', role: 'paste' },
        { label: 'Alles auswählen', role: 'selectAll' },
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
      label: 'Hilfe',
      submenu: [
        { label: 'Spickzettel', accelerator: 'F1', click: send('help') },
        { label: 'Anleitung zur Sprache (online)', click: () => shell.openExternal('https://github.com/KingTomate/ClayStudio/blob/main/SPRACHE.md') },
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
