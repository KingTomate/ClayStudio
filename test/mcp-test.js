// Tests the MCP server (electron/mcp-server.js) against a fake
// ClayStudio bridge. Run: node test/mcp-test.js
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-mcp-'));
const bridgeFile = path.join(tmp, 'bridge.json');
const calls = [];
const seen = {};
// A tiny model of the app: scenes, the open one, build numbers
const app = { scenes: { 'My Model': 'cube' }, active: 'My Model', build: 0, slowBuild: false };
let fails = 0;

const fake = http.createServer((req, res) => {
  if (req.headers['x-claystudio-token'] !== 'geheim') { res.writeHead(403); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const { method, params } = JSON.parse(body);
    calls.push(method);
    seen[method] = params;
    let result;
    const name = params.scene || app.active;
    const status = { ok: true, error: null, shapes: 3, objects: 1, size: [1, 2, 3], title: 'Test', scene: name, build: app.build, build_ms: 5, lines: 1 };
    if (method === 'get_code') {
      if (!(name in app.scenes)) return res.end(JSON.stringify({ error: `There is no scene "${name}".` }));
      result = { ...status, code: app.scenes[name] };
    } else if (method === 'peek_code') result = { scene: name, code: app.scenes[name] || '' };
    else if (method === 'set_code') {
      if (!(name in app.scenes)) app.active = name;
      app.scenes[name] = params.code;
      app.build++;
      result = params.code.includes('kugle')
        ? { ...status, ok: false, error: { line: 1, message: 'I don\'t know the command "kugle".' } }
        : { ...status, applied: true, build: app.build, pending: true };
    } else if (method === 'edit_code') {
      const edits = params.edits || [{ old_text: params.old_text, new_text: params.new_text }];
      let code = app.scenes[name];
      for (const e of edits) {
        if (!code.includes(e.old_text)) return res.end(JSON.stringify({ error: `old_text was not found in scene "${name}".` }));
        code = code.replace(e.old_text, e.new_text);
      }
      app.scenes[name] = code;
      app.build++;
      result = { ...status, applied: true, build: app.build, pending: true };
    } else if (method === 'wait_build') {
      if (app.slowBuild) return; // never answers: the server must give a clear message
      result = { ...status, build: params.build, waited_for: params.build };
    } else if (method === 'open_scene') {
      app.scenes[params.name] = app.scenes[params.name] || '';
      app.active = params.name;
      result = { ...status, scene: params.name, created: true, code: '' };
    }
    else if (method === 'screenshot') result = { ...status, images: (params.views || ['iso']).map((v) => ({ view: v, data: 'iVBORw0KGgo=' })) };
    else if (method === 'reference') result = '# Clay';
    else if (method === 'textures') result = { textures: [{ name: 'brick', looks: 'brick wall', size: 1, color2: '#d8d2c8' }, { name: 'wood', looks: 'wood grain', size: 1, color2: null }] };
    else if (method === 'sculpt') {
      app.lastSculpt = params;
      app.build++;
      result = { ...status, applied: true, build: app.build, pending: true, brush: params.brush || 'draw', radius: 0.1 };
    }
    else if (method === 'set_texture') {
      app.lastTexture = params;
      app.build++;
      result = { ...status, applied: true, build: app.build, pending: true, lines: [1] };
    }
    else return res.end(JSON.stringify({ error: 'not needed' }));
    res.end(JSON.stringify({ result }));
  });
});

function check(name, ok, info = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' → ' + info}`);
  if (!ok) fails++;
}

fake.listen(0, '127.0.0.1', async () => {
  fs.writeFileSync(bridgeFile, JSON.stringify({ port: fake.address().port, token: 'geheim', ready: true }));
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'electron', 'mcp-server.js'), '--bridge', bridgeFile], { env: { ...process.env, CLAYSTUDIO_WAIT_MS: '1500' } });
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
  check('error is reported', bad.result.isError && bad.result.content[0].text.includes('line 1'), JSON.stringify(bad));

  const shot = await rpc('tools/call', { name: 'set_code', arguments: { code: 'cube', screenshot: true } });
  check('set_code with image', shot.result.content.some((c) => c.type === 'image'), JSON.stringify(shot));

  const views = await rpc('tools/call', { name: 'screenshot', arguments: { views: ['front', 'top'] } });
  check('multiple views', views.result.content.filter((c) => c.type === 'image').length === 2, JSON.stringify(views));

  console.log('Textures:');
  const tl = await rpc('tools/call', { name: 'list_textures', arguments: {} });
  check('list_textures shows names and usage', /brick: brick wall/.test(tl.result.content[0].text) && /texture NAME|texture brick/.test(tl.result.content[0].text), JSON.stringify(tl));
  const st = await rpc('tools/call', { name: 'set_texture', arguments: { parts: ['wall'], texture: 'brick', size: 0.5, color2: 'white' } });
  check('set_texture passes parts, size and color', !st.result.isError && app.lastTexture.parts[0] === 'wall' && app.lastTexture.size === 0.5 && app.lastTexture.color2 === 'white', JSON.stringify(st));
  const st2 = await rpc('tools/call', { name: 'set_texture', arguments: { texture: 'brick' } });
  check('set_texture needs parts or lines', st2.result.isError, JSON.stringify(st2));

  const sc = await rpc('tools/call', { name: 'sculpt', arguments: { part: 'head', brush: 'carve', points: [[0, 1, 1]], radius: 0.1, mirror: true } });
  check('sculpt passes the stroke', !sc.result.isError && app.lastSculpt.part === 'head' && app.lastSculpt.brush === 'carve' && app.lastSculpt.mirror === true, JSON.stringify(sc));

  console.log('Scenes and builds:');
  check('new tools listed', ['wait_build', 'close_scene', 'rename_scene', 'restore_backup', 'list_scenes', 'open_scene'].every((n) => names.includes(n)), names.join());
  await rpc('tools/call', { name: 'open_scene', arguments: { name: 'Car' } });
  // The user opens another tab – the agent keeps working in "Car"
  app.active = 'My Model';
  const t0 = Date.now();
  const ed = await rpc('tools/call', { name: 'edit_code', arguments: { edits: [{ old_text: '', new_text: 'x' }] } });
  check('edit_code stays in its scene', seen.edit_code.scene === 'Car', JSON.stringify(seen.edit_code));
  check('edit_code waits for the build', seen.wait_build && seen.wait_build.build === app.build && /build \d+/.test(ed.result.content[0].text), JSON.stringify(ed));
  check('edit_code answers fast', Date.now() - t0 < 2000, String(Date.now() - t0));
  const multi = await rpc('tools/call', { name: 'edit_code', arguments: { edits: [{ old_text: 'x', new_text: 'cube' }, { old_text: 'cube', new_text: 'sphere' }] } });
  check('several edits in one call', !multi.result.isError && app.scenes.Car === 'sphere', JSON.stringify(multi) + app.scenes.Car);
  const miss = await rpc('tools/call', { name: 'edit_code', arguments: { old_text: 'pyramid', new_text: 'cone' } });
  check('error names the scene', miss.result.isError && /scene "Car"/.test(miss.result.content[0].text), JSON.stringify(miss));
  app.slowBuild = true;
  const slow = await rpc('tools/call', { name: 'set_code', arguments: { code: 'cube\ncube' } });
  check('timeout says the code is saved', /Code saved in scene "Car".*still running \(build \d+\)/.test(slow.result.content[0].text), JSON.stringify(slow));
  app.slowBuild = false;
  // The remembered scene was closed by the user: falls back to the open one
  delete app.scenes.Car;
  const back = await rpc('tools/call', { name: 'get_code', arguments: {} });
  check('closed scene falls back', !back.result.isError && /Scene: My Model/.test(back.result.content[0].text), JSON.stringify(back));

  const unknown = await rpc('foo/bar');
  check('unknown method', unknown.error?.code === -32601, JSON.stringify(unknown));

  // App not open and cannot be started → clear message
  fs.writeFileSync(bridgeFile, JSON.stringify({ port: 1, token: 'x' }));
  const off = await rpc('tools/call', { name: 'get_code', arguments: {} });
  check('ClayStudio not open', off.result.isError && /not open/.test(off.result.content[0].text), JSON.stringify(off));

  child.kill();
  fake.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n${fails} test(s) failed` : '\nAll MCP tests passed');
  process.exit(fails ? 1 : 0);
});
