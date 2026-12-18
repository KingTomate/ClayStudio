// Texture pack: downloads the photo textures (one .pack file from the GitHub release),
// checks its SHA-256 against the value built into the app and unpacks the pictures
// into the user's data folder. Nothing in the pack is run – it only holds pictures.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const PACK = require('./texture-pack.json');

const ALLOWED = 'https://github.com/KingTomate/ClayStudio/releases/download/';
const packDir = () => path.join(app.getPath('userData'), 'textures', 'pack-' + PACK.id);
const doneFile = () => path.join(packDir(), 'installed.json');
let busy = false;

function info() {
  let installed = null;
  try { installed = JSON.parse(fs.readFileSync(doneFile(), 'utf8')); } catch {}
  const ok = !!(installed && installed.sha256 === PACK.sha256);
  return {
    installed: ok,
    count: ok ? installed.count : 0,
    bytes: PACK.bytes,
    base: ok ? pathToFileURL(packDir() + path.sep).href : null,
  };
}

// For testing a pack before it is on GitHub: CLAY_TEXTURE_PACK=<path to .pack>
async function readPack(onProgress) {
  const local = process.env.CLAY_TEXTURE_PACK;
  if (local) {
    const data = fs.readFileSync(local);
    onProgress(data.length, data.length);
    return data;
  }
  if (!PACK.url.startsWith(ALLOWED)) throw new Error('Unexpected download address.');
  const res = await fetch(PACK.url);
  if (!res.ok || !res.body) throw new Error(res.status === 404 ? 'The texture pack is not on GitHub yet.' : `Download failed (status ${res.status}).`);
  const total = Number(res.headers.get('content-length')) || PACK.bytes;
  const parts = [];
  let received = 0, last = 0;
  for await (const chunk of res.body) {
    parts.push(Buffer.from(chunk));
    received += chunk.length;
    if (received > PACK.bytes * 1.1) throw new Error('The download is bigger than expected.');
    if (Date.now() - last > 150) { last = Date.now(); onProgress(received, total); }
  }
  onProgress(received, total);
  return Buffer.concat(parts);
}

function unpack(data) {
  const magic = 'CLAYPACK1\n';
  if (data.subarray(0, magic.length).toString() !== magic) throw new Error('This is not a texture pack.');
  const len = data.readUInt32LE(magic.length);
  const header = JSON.parse(data.subarray(magic.length + 4, magic.length + 4 + len).toString());
  const start = magic.length + 4 + len;
  const dir = packDir();
  const tmp = dir + '.part';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  let count = 0;
  for (const f of header.files) {
    // Only plain file names with picture or text endings
    if (!/^[a-z0-9-]+(\.(color|height))?\.(jpg|txt)$/i.test(f.name) && f.name !== 'LICENSE.txt') throw new Error('Unexpected file in the pack: ' + f.name);
    const bytes = data.subarray(start + f.offset, start + f.offset + f.size);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== f.sha256) throw new Error('A file in the pack is damaged: ' + f.name);
    fs.writeFileSync(path.join(tmp, f.name), bytes);
    if (/\.color\.jpg$/.test(f.name)) count++;
  }
  fs.writeFileSync(path.join(tmp, 'installed.json'), JSON.stringify({ sha256: PACK.sha256, count, date: new Date().toISOString() }));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
  return count;
}

function setupTextures() {
  ipcMain.handle('textures-info', () => info());

  ipcMain.handle('textures-download', async (e) => {
    if (busy) return { ok: false, error: 'The download is already running.' };
    busy = true;
    try {
      const data = await readPack((received, total) => {
        if (!e.sender.isDestroyed()) e.sender.send('textures-progress', { received, total });
      });
      if (crypto.createHash('sha256').update(data).digest('hex') !== PACK.sha256) {
        throw new Error('The download is damaged or not the expected file (checksum does not match). Please try again.');
      }
      unpack(data);
      return { ok: true, ...info() };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    } finally {
      busy = false;
    }
  });

  ipcMain.handle('textures-remove', () => {
    fs.rmSync(packDir(), { recursive: true, force: true });
    return info();
  });
}

module.exports = { setupTextures };
