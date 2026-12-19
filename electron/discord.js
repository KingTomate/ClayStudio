// Discord status ("Rich Presence"): shows "ClayStudio" with its logo in Discord
// while the app is open. Talks to the local Discord app over its pipe – nothing
// goes to the internet from here, and without Discord nothing happens.
// Settings (Help menu): on/off, and whether the model name may be shown.
const { app } = require('electron');
const net = require('net');
const path = require('path');
const fs = require('fs');

const CLIENT_ID = '1583968953531891774';
const settingsFile = () => path.join(app.getPath('userData'), 'discord.json');

let settings = { enabled: true, showName: false };
let sock = null;
let ready = false;
let buf = Buffer.alloc(0);
let retryTimer = 0;
let sendTimer = 0;
let title = '';
const started = Date.now();

let loaded = false;
function loadSettings() {
  if (loaded) return;
  loaded = true;
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { /* defaults */ }
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch { /* ignore */ }
}

function frame(op, data) {
  const json = Buffer.from(JSON.stringify(data), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

function activity() {
  const name = settings.showName && title ? title.slice(0, 100) : '';
  return {
    details: name ? `Building "${name}"` : 'Building a 3D model',
    state: 'with the Clay language',
    timestamps: { start: Math.floor(started / 1000) },
    assets: { large_image: 'logo', large_text: 'ClayStudio' },
    instance: false,
  };
}

function sendActivity() {
  if (!sock || !ready) return;
  try {
    sock.write(frame(1, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity: settings.enabled ? activity() : null },
      nonce: String(Date.now()) + Math.random().toString(16).slice(2),
    }));
  } catch { /* the pipe closed */ }
}

// Discord limits status changes, so they are grouped
function scheduleSend() {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(sendActivity, 1500);
}

function disconnect() {
  ready = false;
  if (sock) { try { sock.destroy(); } catch { /* ignore */ } }
  sock = null;
  buf = Buffer.alloc(0);
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  if (settings.enabled) retryTimer = setTimeout(() => connect(0), 30000);
}

// Discord listens on discord-ipc-0 … discord-ipc-9
function connect(n) {
  if (!settings.enabled || sock) return;
  if (n > 9) { scheduleRetry(); return; }
  const pipe = process.platform === 'win32'
    ? `\\\\?\\pipe\\discord-ipc-${n}`
    : path.join(process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp', `discord-ipc-${n}`);
  const s = net.createConnection(pipe);
  let opened = false;
  s.once('connect', () => {
    opened = true;
    sock = s;
    s.write(frame(0, { v: 1, client_id: CLIENT_ID }));
  });
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 8) {
      const len = buf.readInt32LE(4);
      if (buf.length < 8 + len) break;
      const op = buf.readInt32LE(0);
      let msg = null;
      try { msg = JSON.parse(buf.subarray(8, 8 + len).toString('utf8')); } catch { /* ignore */ }
      buf = buf.subarray(8 + len);
      if (op === 1 && msg && msg.evt === 'READY') { ready = true; sendActivity(); }
      else if (op === 2) { disconnect(); scheduleRetry(); return; }
      else if (op === 3 && sock) { try { sock.write(frame(4, msg)); } catch { /* ignore */ } } // ping -> pong
    }
  });
  s.on('error', () => {
    if (!opened) { s.destroy(); connect(n + 1); }
  });
  s.on('close', () => {
    if (opened && sock === s) { disconnect(); scheduleRetry(); }
  });
}

function setTitle(t) {
  const clean = String(t || '').replace(/^[•*]\s*/, '').replace(/\s+[–-]\s+ClayStudio.*$/, '').trim();
  if (clean === title) return;
  title = clean;
  if (settings.showName) scheduleSend();
}

function setEnabled(on) {
  settings.enabled = !!on;
  saveSettings();
  if (on) connect(0);
  else {
    clearTimeout(retryTimer);
    if (sock && ready) {
      sendActivity(); // clears the status
      setTimeout(disconnect, 500);
    } else disconnect();
  }
}

function setShowName(on) {
  settings.showName = !!on;
  saveSettings();
  sendActivity();
}

function setupDiscord(win) {
  loadSettings();
  if (win) {
    win.on('page-title-updated', (_e, t) => setTitle(t));
    setTitle(win.getTitle());
  }
  connect(0);
  app.on('will-quit', disconnect);
}

module.exports = { setupDiscord, setEnabled, setShowName, discordSettings: () => { loadSettings(); return { ...settings }; } };
