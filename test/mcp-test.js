// Testet den MCP-Server (electron/mcp-server.js) mit einer nachgemachten
// ClayStudio-Brücke. Start: node test/mcp-test.js
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-mcp-'));
const bridgeFile = path.join(tmp, 'bridge.json');
const calls = [];
let fails = 0;

const fake = http.createServer((req, res) => {
  if (req.headers['x-claystudio-token'] !== 'geheim') { res.writeHead(403); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const { method, params } = JSON.parse(body);
    calls.push(method);
    let result;
    const status = { ok: true, error: null, shapes: 3, objects: 1, size: [1, 2, 3], title: 'Test' };
    if (method === 'get_code') result = { ...status, code: 'cube' };
    else if (method === 'set_code') result = params.code.includes('kugle')
      ? { ...status, ok: false, error: { line: 1, message: 'Den Befehl "kugle" kenne ich nicht.' } }
      : status;
    else if (method === 'screenshot') result = { ...status, images: (params.views || ['iso']).map((v) => ({ view: v, data: 'iVBORw0KGgo=' })) };
    else if (method === 'reference') result = '# Clay';
    else return res.end(JSON.stringify({ error: 'nicht gebraucht' }));
    res.end(JSON.stringify({ result }));
  });
});

function check(name, ok, info = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' → ' + info}`);
  if (!ok) fails++;
}

fake.listen(0, '127.0.0.1', async () => {
  fs.writeFileSync(bridgeFile, JSON.stringify({ port: fake.address().port, token: 'geheim', ready: true }));
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'electron', 'mcp-server.js'), '--bridge', bridgeFile]);
  let buf = '';
  const waiting = new Map();
  child.stdout.on('data', (c) => {
    buf += c;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      waiting.get(msg.id)?.(msg);
    }
  });
  let id = 0;
  const rpc = (method, params) => new Promise((resolve) => {
    waiting.set(++id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });

  console.log('MCP-Server:');
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  check('initialize', init.result?.protocolVersion === '2025-06-18' && init.result.capabilities.tools, JSON.stringify(init));
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

  const list = await rpc('tools/list');
  const names = list.result.tools.map((t) => t.name);
  check('tools/list', ['set_code', 'screenshot', 'get_scene', 'export_model'].every((n) => names.includes(n)), names.join());

  const get = await rpc('tools/call', { name: 'get_code', arguments: {} });
  check('get_code', get.result.content[0].text.includes('```clay\ncube'), JSON.stringify(get));

  const bad = await rpc('tools/call', { name: 'set_code', arguments: { code: 'kugle' } });
  check('Fehler wird gemeldet', bad.result.isError && bad.result.content[0].text.includes('Zeile 1'), JSON.stringify(bad));

  const shot = await rpc('tools/call', { name: 'set_code', arguments: { code: 'cube', screenshot: true } });
  check('set_code mit Bild', shot.result.content.some((c) => c.type === 'image'), JSON.stringify(shot));

  const views = await rpc('tools/call', { name: 'screenshot', arguments: { views: ['front', 'top'] } });
  check('mehrere Ansichten', views.result.content.filter((c) => c.type === 'image').length === 2, JSON.stringify(views));

  const unknown = await rpc('foo/bar');
  check('unbekannte Methode', unknown.error?.code === -32601, JSON.stringify(unknown));

  // Programm nicht offen und nicht startbar → verständliche Meldung
  fs.writeFileSync(bridgeFile, JSON.stringify({ port: 1, token: 'x' }));
  const off = await rpc('tools/call', { name: 'get_code', arguments: {} });
  check('ClayStudio nicht offen', off.result.isError && /nicht geöffnet/.test(off.result.content[0].text), JSON.stringify(off));

  child.kill();
  fake.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n${fails} Test(s) fehlgeschlagen` : '\nAlle MCP-Tests bestanden');
  process.exit(fails ? 1 : 0);
});
