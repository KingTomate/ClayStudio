// In-app updates: downloads the new Setup from the GitHub release, checks its
// SHA-512 against the release's latest.yml, and when ClayStudio closes runs it
// silently over the installed version (settings and models are kept).
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = 'KingTomate/ClayStudio';
const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`;
const cacheDir = () => path.join(process.env.LOCALAPPDATA || path.join(app.getPath('appData'), '..', 'Local'), 'claystudio-updater');

let pendingSetup = null; // installer to run when the app quits
let downloading = false;

// Only the installed (NSIS) app can update itself; the portable exe and `npm start` can't
const canInstall = () => process.platform === 'win32' && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE;

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`GitHub answered with status ${res.status}.`);
  return res.json();
}

async function downloadUpdate(version, onProgress) {
  if (!/^\d+(\.\d+){2,3}$/.test(version)) throw new Error('Unknown version.');
  const rel = await getJson(`https://api.github.com/repos/${REPO}/releases/tags/v${version}`);
  if (rel.draft || rel.prerelease) throw new Error('This version is not released yet.');
  const assets = rel.assets || [];
  const setup = assets.find((a) => /^ClayStudio-Setup-[\d.]+\.exe$/.test(a.name));
  const yml = assets.find((a) => a.name === 'latest.yml');
  if (!setup) throw new Error('This version has no Setup file.');
  if (!yml) throw new Error('This version has no checksum file (latest.yml), so it cannot be installed safely from the app.');
  for (const a of [setup, yml]) {
    if (!String(a.browser_download_url).startsWith(DOWNLOAD_PREFIX)) throw new Error('Unexpected download address.');
  }

  // Expected checksum for exactly this file
  const ymlText = await (await fetch(yml.browser_download_url, { signal: AbortSignal.timeout(15000) })).text();
  const esc = setup.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`url:\\s*${esc}\\s*\\n\\s*sha512:\\s*(\\S+)`).exec(ymlText);
  if (!m) throw new Error('The checksum for the Setup file is missing.');
  const expected = m[1];

  fs.mkdirSync(cacheDir(), { recursive: true });
  const target = path.join(cacheDir(), setup.name);
  // Already downloaded earlier?
  if (fs.existsSync(target)) {
    const have = crypto.createHash('sha512').update(fs.readFileSync(target)).digest('base64');
    if (have === expected) return target;
  }

  const res = await fetch(setup.browser_download_url);
  if (!res.ok || !res.body) throw new Error(`Download failed (status ${res.status}).`);
  const total = Number(res.headers.get('content-length')) || setup.size || 0;
  const tmp = target + '.part';
  const out = fs.createWriteStream(tmp);
  const hash = crypto.createHash('sha512');
  let received = 0;
  let last = 0;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk);
      received += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      if (Date.now() - last > 150) { last = Date.now(); onProgress(received, total); }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  onProgress(received, total);
  if (hash.digest('base64') !== expected) {
    fs.rmSync(tmp, { force: true });
    throw new Error('The download is damaged (checksum does not match). Please try again.');
  }
  fs.renameSync(tmp, target);
  // Remove older downloaded setups
  for (const f of fs.readdirSync(cacheDir())) {
    if (/^ClayStudio-Setup-.*\.exe(\.part)?$/.test(f) && f !== setup.name) fs.rmSync(path.join(cacheDir(), f), { force: true });
  }
  return target;
}

function setupUpdater() {
  ipcMain.handle('update-info', () => ({ canInstall: canInstall(), ready: !!pendingSetup }));

  ipcMain.handle('update-download', async (e, version) => {
    if (!canInstall()) return { ok: false, error: 'This copy of ClayStudio cannot update itself (portable version).' };
    if (downloading) return { ok: false, error: 'A download is already running.' };
    downloading = true;
    try {
      const file = await downloadUpdate(String(version), (received, total) => {
        if (!e.sender.isDestroyed()) e.sender.send('update-progress', { received, total });
      });
      pendingSetup = file;
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    } finally {
      downloading = false;
    }
  });

  // Closes ClayStudio (asks about unsaved changes as usual); the update runs after it closed
  ipcMain.handle('update-install', () => {
    if (!pendingSetup) return { ok: false, error: 'Download the update first.' };
    app.quit();
    return { ok: true };
  });

  app.on('will-quit', () => {
    if (!pendingSetup || !fs.existsSync(pendingSetup)) return;
    // /S = silent, --updated = keep shortcuts as they are, --force-run = start ClayStudio again afterwards
    const child = spawn(pendingSetup, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' });
    child.unref();
    pendingSetup = null;
  });
}

module.exports = { setupUpdater };
