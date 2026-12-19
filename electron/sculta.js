// Sculta addon: an optional, separate 3D engine for hard, exact parts
// (https://github.com/wrong-nebula/sculta, GPL-3.0, by wrong-nebula).
// ClayStudio does not ship it. The user downloads the official Windows release
// from inside the app; its SHA-256 is fixed here, so only exactly that file is
// accepted. ClayStudio then runs sculta.exe as its own program: Clay code sends
// the text of a  sculta … end  block, Sculta answers with a GLB model.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ADDON = {
  version: '0.4.7',
  url: 'https://github.com/wrong-nebula/sculta/releases/download/v0.4.7/sculta-windows-x86_64.zip',
  sha256: 'e3219806d314595138a8cba5ab9cbee6c8dc3f2d212ceaa5bbff75808eb30eea',
  bytes: 4034554,
  home: 'https://github.com/wrong-nebula/sculta',
  license: 'GPL-3.0',
};
const ALLOWED = 'https://github.com/wrong-nebula/sculta/releases/download/';
const FILES = ['sculta.exe', 'sculta-mcp.exe'];
const MAX_CODE = 200000;
const TIMEOUT_MS = 30000;

const addonDir = () => path.join(app.getPath('userData'), 'addons', 'sculta-' + ADDON.version);
const exePath = () => path.join(addonDir(), 'sculta.exe');
const doneFile = () => path.join(addonDir(), 'installed.json');
let busy = false;

function info() {
  let installed = null;
  try { installed = JSON.parse(fs.readFileSync(doneFile(), 'utf8')); } catch {}
  const ok = !!(installed && installed.sha256 === ADDON.sha256 && fs.existsSync(exePath()));
  return { installed: ok, version: ADDON.version, bytes: ADDON.bytes, home: ADDON.home, license: ADDON.license, platform: process.platform };
}

// For testing without the internet: CLAY_SCULTA_ZIP=<path to the release zip>
async function readZip(onProgress) {
  const local = process.env.CLAY_SCULTA_ZIP;
  if (local) {
    const data = fs.readFileSync(local);
    onProgress(data.length, data.length);
    return data;
  }
  if (!ADDON.url.startsWith(ALLOWED)) throw new Error('Unexpected download address.');
  const res = await fetch(ADDON.url);
  if (!res.ok || !res.body) throw new Error(`Download failed (status ${res.status}).`);
  const total = Number(res.headers.get('content-length')) || ADDON.bytes;
  const parts = [];
  let received = 0, last = 0;
  for await (const chunk of res.body) {
    parts.push(Buffer.from(chunk));
    received += chunk.length;
    if (received > ADDON.bytes * 1.1) throw new Error('The download is bigger than expected.');
    if (Date.now() - last > 150) { last = Date.now(); onProgress(received, total); }
  }
  onProgress(received, total);
  return Buffer.concat(parts);
}

// Small ZIP reader (stored or deflated files), enough for the release zip
function unzip(data) {
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--) {
    if (data.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This is not a zip file.');
  const count = data.readUInt16LE(eocd + 10);
  let p = data.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let n = 0; n < count; n++) {
    if (data.readUInt32LE(p) !== 0x02014b50) throw new Error('The zip file is damaged.');
    const method = data.readUInt16LE(p + 10);
    const csize = data.readUInt32LE(p + 20);
    const size = data.readUInt32LE(p + 24);
    const nameLen = data.readUInt16LE(p + 28);
    const extraLen = data.readUInt16LE(p + 30);
    const commentLen = data.readUInt16LE(p + 32);
    const local = data.readUInt32LE(p + 42);
    const name = data.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
    const base = name.split('/').pop();
    if (!FILES.includes(base)) continue;
    const lNameLen = data.readUInt16LE(local + 26);
    const lExtraLen = data.readUInt16LE(local + 28);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = data.subarray(start, start + csize);
    const bytes = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!bytes || bytes.length !== size) throw new Error('Unexpected file in the zip: ' + name);
    out.set(base, bytes);
  }
  if (!out.has('sculta.exe')) throw new Error('sculta.exe is missing in the download.');
  return out;
}

function install(data) {
  const dir = addonDir();
  const tmp = dir + '.part';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  for (const [name, bytes] of unzip(data)) fs.writeFileSync(path.join(tmp, name), bytes);
  fs.writeFileSync(path.join(tmp, 'installed.json'), JSON.stringify({ sha256: ADDON.sha256, version: ADDON.version, date: new Date().toISOString() }));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
}

// Runs one Sculta script. File access is switched off (--no-fs): a script can't read or write files.
function evaluate(code) {
  return new Promise((resolve) => {
    if (!info().installed) return resolve({ ok: false, missing: true, error: 'The Sculta addon is not installed. Click the version (top left) → "Download Sculta".' });
    code = String(code || '');
    if (code.length > MAX_CODE) return resolve({ ok: false, error: 'The sculta block is too long.' });
    const out = path.join(os.tmpdir(), `claystudio-sculta-${process.pid}-${crypto.randomBytes(6).toString('hex')}.glb`);
    const child = spawn(exePath(), ['eval', '--scene', '--json', '--no-fs', '--out', out, '-'], { windowsHide: true });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); }, TIMEOUT_MS);
    child.stdout.on('data', (d) => { if (stdout.length < 2e6) stdout += d; });
    child.stderr.on('data', (d) => { if (stderr.length < 2e5) stderr += d; });
    child.on('error', (err) => { clearTimeout(timer); resolve({ ok: false, error: 'Sculta could not start: ' + err.message }); });
    child.on('close', (exitCode, signal) => {
      clearTimeout(timer);
      let json = null;
      try { json = JSON.parse(stdout); } catch {}
      let glb = null;
      try { glb = fs.readFileSync(out); } catch {}
      fs.rm(out, { force: true }, () => {});
      if (signal) return resolve({ ok: false, error: `Sculta took longer than ${TIMEOUT_MS / 1000} s and was stopped.` });
      if (exitCode !== 0 || !glb) {
        let msg = (json && json.error) || stderr.trim() || `Sculta stopped (code ${exitCode}).`;
        msg = String(msg).replace(/; accepted: [\s\S]*$/, '').replace(/in sandboxed mode; upload [\s\S]*$/, 'in ClayStudio (no load).');
        if (/empty scene/.test(msg)) msg = 'The sculta block makes no part yet, e.g.  body = box(2, 1, 0.5)';
        if (exitCode === 3) msg = 'A cut or union was only approximate (Sculta strict mode). Move the tool a little. ' + msg;
        return resolve({ ok: false, error: msg });
      }
      const parts = json && json.parts ? Object.fromEntries(Object.entries(json.parts).map(([k, v]) => [k, {
        watertight: v.watertight, volume: v.volume, size: v.size, tris: v.tris,
      }])) : {};
      resolve({ ok: true, glb: new Uint8Array(glb), parts, warnings: (json && json.warnings) || [], ms: json && json.elapsed_ms });
    });
    child.stdin.end(code);
  });
}

// The Sculta language reference (for Claude), straight from the installed program
function spec(topic) {
  return new Promise((resolve) => {
    if (!info().installed) return resolve({ installed: false, text: '' });
    const args = ['spec'];
    if (topic) {
      if (!/^[a-z_]{1,20}$/i.test(String(topic))) return resolve({ installed: true, text: 'Unknown topic.' });
      args.push('--topic', String(topic));
    }
    const child = spawn(exePath(), args, { windowsHide: true });
    let out = '';
    const timer = setTimeout(() => child.kill(), 10000);
    child.stdout.on('data', (d) => { if (out.length < 2e5) out += d; });
    child.stderr.on('data', (d) => { if (out.length < 2e5) out += d; });
    child.on('error', (err) => { clearTimeout(timer); resolve({ installed: true, text: 'Sculta could not start: ' + err.message }); });
    child.on('close', () => { clearTimeout(timer); resolve({ installed: true, version: ADDON.version, text: out.trim() }); });
  });
}

function setupSculta() {
  ipcMain.handle('sculta-info', () => info());

  ipcMain.handle('sculta-download', async (e) => {
    if (process.platform !== 'win32') return { ok: false, error: 'The Sculta addon is only set up for Windows.' };
    if (busy) return { ok: false, error: 'The download is already running.' };
    busy = true;
    try {
      const data = await readZip((received, total) => {
        if (!e.sender.isDestroyed()) e.sender.send('sculta-progress', { received, total });
      });
      if (crypto.createHash('sha256').update(data).digest('hex') !== ADDON.sha256) {
        throw new Error('The download is damaged or not the expected file (checksum does not match). Please try again.');
      }
      install(data);
      return { ok: true, ...info() };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    } finally {
      busy = false;
    }
  });

  ipcMain.handle('sculta-remove', () => {
    fs.rmSync(addonDir(), { recursive: true, force: true });
    return info();
  });

  ipcMain.handle('sculta-eval', (_e, code) => evaluate(code));
}

module.exports = { setupSculta, evaluate, spec, ADDON };
