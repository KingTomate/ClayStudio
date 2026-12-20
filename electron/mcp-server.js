#!/usr/bin/env node
// ClayStudio MCP server
// ---------------------
// Connects Claude (Claude Desktop, Claude Code, ...) to the running
// ClayStudio app. Claude starts this script and talks to it over
// stdin/stdout (JSON-RPC, one message per line). The script forwards
// the requests over a local connection (127.0.0.1 + secret token)
// to ClayStudio. It needs no extra packages.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

let VERSION = '1.0.1';
try { const p = require('../package.json'); VERSION = p.clayVersion || p.version; } catch (e) { /* package.json not next to the server */ }
const PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : null;
}

function defaultBridgeFile() {
  const home = os.homedir();
  const base = process.platform === 'win32'
    ? process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
    : process.platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support')
      : process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(base, 'ClayStudio', 'mcp-bridge.json');
}

const BRIDGE_FILE = argValue('--bridge') || defaultBridgeFile();

// ---------------------------------------------------------------------------
// Connection to the app
// ---------------------------------------------------------------------------

function readBridge() {
  try { return JSON.parse(fs.readFileSync(BRIDGE_FILE, 'utf8')); } catch { return null; }
}

class NotRunning extends Error {}

function post(info, method, params, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    if (!info || !info.port || !info.token) return reject(new NotRunning('no connection info'));
    const body = JSON.stringify({ method, params });
    const req = http.request({
      host: '127.0.0.1',
      port: info.port,
      path: '/rpc',
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-claystudio-token': info.token, 'x-claystudio-server': VERSION },
      timeout: timeoutMs,
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        if (res.statusCode === 403) return reject(new NotRunning('wrong token'));
        try {
          const msg = JSON.parse(data);
          if (msg.error) reject(new Error(msg.error)); else resolve(msg.result);
        } catch (e) {
          reject(new Error('Invalid answer from ClayStudio.'));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('ClayStudio did not answer in time.')));
    req.on('error', (e) => reject(['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH'].includes(e.code) ? new NotRunning(e.message) : e));
    req.end(body);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Starts ClayStudio if it is not open
async function launchAndWait(old) {
  if (!old || !old.launch || !fs.existsSync(old.launch)) {
    throw new Error('ClayStudio is not open. Please start ClayStudio and try again.');
  }
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  spawn(old.launch, old.args || [], { detached: true, stdio: 'ignore', env, windowsHide: false }).unref();
  for (let t = 0; t < 90; t++) {
    await sleep(500);
    const info = readBridge();
    if (info && info.startedAt !== old.startedAt && info.ready) return info;
  }
  throw new Error('ClayStudio was started but did not respond. Please open ClayStudio manually.');
}

async function call(method, params = {}, timeoutMs) {
  let info = readBridge();
  try {
    return await post(info, method, params, timeoutMs);
  } catch (e) {
    if (!(e instanceof NotRunning)) throw e;
    info = await launchAndWait(info);
    return post(info, method, params, timeoutMs);
  }
}

// This connection keeps working in its own scene, even when the user opens
// another tab. It is the scene of the last answer (or the one named by the tool).
let currentScene = null;
async function sceneCall(method, a, extra = {}, timeoutMs) {
  const named = a.scene != null && String(a.scene).trim() ? String(a.scene).trim() : null;
  const scene = named || currentScene;
  try {
    const r = await call(method, { ...extra, scene }, timeoutMs);
    if (r && r.scene) currentScene = r.scene;
    return r;
  } catch (e) {
    // The remembered scene was closed or renamed by the user: use the open one
    if (!named && currentScene && /There is no scene/.test(e.message)) {
      currentScene = null;
      const r = await call(method, { ...extra, scene: null }, timeoutMs);
      if (r && r.scene) currentScene = r.scene;
      return r;
    }
    throw e;
  }
}

// After a change: wait for the model to be built (the change itself is saved at once)
async function afterChange(r) {
  if (!r || !r.pending) return r;
  try {
    return await call('wait_build', { scene: r.scene, build: r.build, timeout_ms: WAIT_MS - 15000 }, WAIT_MS);
  } catch (e) {
    return { ...r, timedOutMessage: `Code saved in scene "${r.scene}" (${r.lines} lines). The rebuild is still running (build ${r.build}). Call wait_build to get the result.` };
  }
}

// The app is newer than this server: Claude has to be restarted to see new tools
let appVersion = null;
function versionNote() {
  if (!appVersion) {
    const b = readBridge();
    appVersion = (b && b.version) || null;
  }
  return appVersion && appVersion !== VERSION
    ? `\n⚠ This ClayStudio connection is version ${VERSION}, but the app is ${appVersion}. Ask the user to restart Claude (or start a new Claude Code session) to get the newest tools.`
    : '';
}

// ---------------------------------------------------------------------------
// Tools for Claude
// ---------------------------------------------------------------------------

const VIEW_NAMES = ['iso', 'front34', 'rear34', 'front', 'back', 'left', 'right', 'top', 'current'];
// How long to wait for a rebuild before answering "still running"
const WAIT_MS = Number(process.env.CLAYSTUDIO_WAIT_MS) || 60000;
const SCENE_PROP = { type: 'string', description: 'Optional: name of the scene (tab) to work in. Without it, this connection keeps working in the scene it used last – even if the user opens another tab. Changes to a scene that is not open happen quietly in the background.' };

const TOOLS = [
  {
    name: 'language_reference',
    description: 'Returns the full reference of the Clay modeling language used by ClayStudio (shapes, properties, colors, materials, loops, lists, functions, define, array, boolean ops, mirror, lathe/extrude/pipe, text). Read this once before writing Clay code.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => text(await call('reference')),
  },
  {
    name: 'get_code',
    description: 'Returns the Clay code currently open in ClayStudio, the model title, and whether it runs without errors (with line number and message if not).',
    inputSchema: { type: 'object', properties: { scene: SCENE_PROP } },
    run: async (a) => {
      const r = await sceneCall('get_code', a);
      return text(`${statusText(r)}\n\nScene: ${r.scene}${r.background ? ' (in the background)' : ''}\n\n\`\`\`clay\n${r.code}\n\`\`\``);
    },
  },
  {
    name: 'set_code',
    description: 'Replaces the whole Clay code of a scene and rebuilds the 3D model (the user can undo with Ctrl+Z; the old code is also saved as a backup, see restore_backup). Returns errors with line numbers if the code does not run. Set screenshot=true to also get a picture of the result.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The complete Clay program.' },
        title: { type: 'string', description: 'Optional new model title (used as file name when saving/exporting).' },
        screenshot: { type: 'boolean', description: 'Also return an image of the model (iso view). Default false.' },
        scene: { type: 'string', description: 'Optional: scene (tab) to write into. A new tab with this name is made if it does not exist. Default: the open scene.' },
      },
      required: ['code'],
    },
    run: async (a) => withShot(await afterChange(await sceneCall('set_code', a, { code: a.code, title: a.title })), a.screenshot),
  },
  {
    name: 'edit_code',
    description: 'Changes part of the Clay code: replaces old_text (must occur exactly once) with new_text, then rebuilds. Several changes at once: edits = [{old_text, new_text}, …] – all are checked first, then applied together with one rebuild. Use for small fixes instead of rewriting everything.',
    inputSchema: {
      type: 'object',
      properties: {
        old_text: { type: 'string', description: 'Exact text to replace, unique in the code.' },
        new_text: { type: 'string', description: 'Replacement text.' },
        edits: { type: 'array', items: { type: 'object', properties: { old_text: { type: 'string' }, new_text: { type: 'string' } }, required: ['old_text', 'new_text'] }, description: 'Several replacements in one call (instead of old_text/new_text).' },
        screenshot: { type: 'boolean', description: 'Also return an image of the model. Default false.' },
        scene: SCENE_PROP,
      },
    },
    run: async (a) => {
      if (!(Array.isArray(a.edits) && a.edits.length) && typeof a.old_text !== 'string') throw new Error('Give old_text and new_text, or edits.');
      return withShot(await afterChange(await sceneCall('edit_code', a, { old_text: a.old_text, new_text: a.new_text, edits: a.edits })), a.screenshot);
    },
  },
  {
    name: 'sculpt',
    description: 'Sculpts a named part like clay with a brush stroke: draw (build up), carve (dig in), smooth (even out), flatten (towards a plane), grab (pull the surface "by" a distance). Points are world coordinates and snap onto the surface, so rough positions are fine. The stroke is saved as a "stroke" line in a  sculpt … end  block around the part (made automatically). Works in any scene, also one that is not open. Example: part "head", brush "carve", points [[-0.3, 1.9, 0.9]], radius 0.12 → an eye socket.',
    inputSchema: {
      type: 'object',
      properties: {
        part: { type: 'string', description: 'Name of the part (from  name "..."  in the code).' },
        brush: { type: 'string', enum: ['draw', 'carve', 'smooth', 'flatten', 'grab'], description: 'Default draw.' },
        points: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'The path of the stroke: world points [[x, y, z], …]. One point = a dab.' },
        radius: { type: 'number', description: 'Brush size in model units. Default: 8% of the part.' },
        strength: { type: 'number', description: 'draw/carve: how high or deep, in model units (default 0.3 × radius). smooth/flatten: 0 … 1 (default 0.5).' },
        by: { type: 'array', items: { type: 'number' }, description: 'grab only: how far to pull [dx, dy, dz].' },
        normal: { type: 'array', items: { type: 'number' }, description: 'flatten only: which way the flat plane faces. Default: the surface direction at the first point.' },
        mirror: { type: 'boolean', description: 'Also make the mirrored stroke on the other side (x → -x). Default false.' },
        snap: { type: 'boolean', description: 'Move the points onto the surface first. Default true.' },
        screenshot: { type: 'boolean', description: 'Also return an image of the model. Default false.' },
        scene: SCENE_PROP,
      },
      required: ['part', 'points'],
    },
    run: async (a) => {
      const r = await afterChange(await sceneCall('sculpt', a, {
        part: a.part, brush: a.brush, points: a.points, radius: a.radius, strength: a.strength, by: a.by, normal: a.normal, mirror: a.mirror, snap: a.snap,
      }));
      return withShot(r, a.screenshot);
    },
  },
  {
    name: 'sculta_reference',
    description: 'Exact, hard parts (clean holes, beveled edges, gears, threads, 3D text, CAD-like parts) can be written in Clay as a  sculta "name" at x y z … end  block that holds Sculta-Pipe code; ClayStudio runs it with the optional Sculta addon. Returns the Sculta-Pipe language reference and whether the addon is installed. Read it before writing a sculta block. topic (optional): deform, curves, uv, remesh or scene for more detail.',
    inputSchema: { type: 'object', properties: { topic: { type: 'string', description: 'Optional: deform, curves, uv, remesh or scene.' } } },
    run: async (a) => {
      const r = await call('sculta_reference', { topic: a.topic });
      if (!r.installed) {
        return text('The Sculta addon is NOT installed. Ask the user to click 🧩 Addons (top bar in ClayStudio) → "Download Sculta" (about 4 MB, from the official Sculta release). Until then, build hard parts with Clay (box … round, subtract, bevel, extrude, use gear).');
      }
      return text([
        `Sculta ${r.version} is installed. Use it inside Clay like this:`,
        '',
        'sculta "case" at 0 0 0 color #c04a30',
        '  body = box(4, 2, 0.4) | bevel(vertical, 0.2) | cut(cyl(0.5, 1))',
        'end',
        '',
        'Rules in ClayStudio: the lines between sculta and end are Sculta-Pipe, not Clay. Every named part is shown. In Sculta z points UP (ClayStudio turns the result so it stands upright; Clay y = Sculta z).',
        'The sculta line takes at / rotate / scale / name / color / material / texture. Without color the Sculta colors (| color(r,g,b), 0..1) are kept.',
        '{expr} inside the block is replaced by a Clay value (param sliders, let variables). File access is off (no load()). Not allowed inside smooth/sculpt; fine inside group, subtract, union.',
        'Errors from Sculta show up as normal build errors on the sculta line.',
        '',
        'Sculta-Pipe reference:',
        r.text,
      ].join('\n'));
    },
  },
  {
    name: 'list_textures',
    description: 'Lists the surface textures: ready-made patterns (wood, brick, marble, roof, rust, carbon …, tinted with the part color) and photo textures from the texture pack (oak_floor, red_brick, slate_roof, forest_floor, rusty_metal …, real colors) with their tile size. Use them in code as  texture NAME [tile size] [second color], e.g.  box … color #b0482c texture brick 0.5 – or give named parts a texture with set_texture.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => {
      const r = await call('textures');
      const rows = r.textures.map((t) => `- ${t.name}: ${t.looks} (tile ${t.size}${t.color2 ? ', second color ' + t.color2 : ''})`);
      const photos = (r.photos || []).map((t) => `- ${t.name}: ${t.looks} (${t.group}, tile ${t.size})`);
      return text([
        'Pattern textures (the pattern is tinted with the part\'s color; works on every shape, also smooth, subtract and loft):',
        ...rows,
        '',
        `Photo textures (real photos with their own colors, the part color is ignored)${r.photos_ready ? ' – installed:' : ' – NOT downloaded yet: they only show after the user clicks 🧩 Addons (top bar) → "Download textures". Ask the user before relying on them:'}`,
        ...photos,
        '',
        'In code:  cube color #8a5a30 texture wood  ·  wall … texture brick 0.4  ·  floor … texture checker 1 white  ·  texture none',
        '"texture …" alone on a line applies to all following shapes, like color. A picture file also works:  texture "C:/textures/wood.jpg" 2',
        'Tile size = how big one repeat of the pattern is in model units. Check the result with screenshot center + radius (close-up).',
      ].join('\n'));
    },
  },
  {
    name: 'set_texture',
    description: 'Gives named parts (or lines) a texture without editing the code by hand: writes  texture NAME [size] [second color]  into their lines and rebuilds. Example: parts ["walls", "chimney"], texture "brick", size 0.5. texture "none" removes it. See list_textures for the names.',
    inputSchema: {
      type: 'object',
      properties: {
        parts: { description: 'Name(s) of parts (from  name "..."  in the code).', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        lines: { description: 'Line number(s) instead of names.', anyOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' } }] },
        texture: { type: 'string', description: 'Texture name: a pattern (wood, planks, bark, marble, stone, brick, tiles, roof, checker, stripes, dots, grid, hex, scales, noise, concrete, sand, grass, brushed, rust, carbon, fabric, leather, camo), a photo texture from list_textures (oak_floor, red_brick, slate_roof …), a picture path, or "none".' },
        size: { type: 'number', description: 'Tile size in model units (how big one repeat is). Default depends on the texture.' },
        color2: { type: 'string', description: 'Second color for mortar, grout, veins, rust, the other checker squares … (name or #hex).' },
        screenshot: { type: 'boolean', description: 'Also return an image of the model. Default false.' },
        scene: SCENE_PROP,
      },
      required: ['texture'],
    },
    run: async (a) => {
      if (a.parts == null && a.lines == null) throw new Error('Give parts (names) or lines.');
      const r = await afterChange(await sceneCall('set_texture', a, { parts: a.parts, lines: a.lines, texture: a.texture, size: a.size, color2: a.color2 }));
      return withShot(r, a.screenshot);
    },
  },
  {
    name: 'screenshot',
    description: 'Renders the model and returns images so you can check how it looks. Views: iso (3/4 view, default), front34 (3/4 from the front, low), rear34 (3/4 from behind), front, back, left, right, top, or current (the user\'s camera). Pass several views to see the model from all sides. To check small details (a face, a hand, a logo), zoom in with focus (names given with  name "..."  in the code) or with center + radius. hide leaves named parts (floor, stage) out of the picture.',
    inputSchema: {
      type: 'object',
      properties: {
        views: { type: 'array', items: { type: 'string', enum: VIEW_NAMES }, description: 'Views to render (max 6). Default ["iso"].' },
        size: { type: 'number', description: 'Image width in pixels (200-1600). Default 900.' },
        focus: { description: 'Zoom in on named parts: a name (from  name "head"  in the code) or a list of names.', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        isolate: { type: 'boolean', description: 'With focus: hide all other parts.' },
        center: { type: 'array', items: { type: 'number' }, description: 'Zoom in on this world point [x, y, z] (instead of focus).' },
        radius: { type: 'number', description: 'With center: how much space around the point to show. Default 1.' },
        margin: { type: 'number', description: 'Extra space around focus/center, in model units.' },
        distance: { type: 'number', description: 'Camera distance from the middle of the picture, in model units (default: fits the view).' },
        hide: { description: 'Named parts to leave out of the picture.', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        scene: SCENE_PROP,
      },
    },
    run: async (a) => {
      const r = await sceneCall('screenshot', a, {
        views: a.views, size: a.size, focus: a.focus, isolate: a.isolate, center: a.center, radius: a.radius, margin: a.margin, distance: a.distance, hide: a.hide,
      }, 90000);
      const content = [{ type: 'text', text: statusText(r) }];
      for (const img of r.images) {
        content.push({ type: 'text', text: `View: ${img.view}` });
        content.push({ type: 'image', data: img.data, mimeType: 'image/png' });
      }
      return { content };
    },
  },
  {
    name: 'get_scene',
    description: 'Lists the objects of the built model as a tree: code line, kind, position/rotation/scale from the code, color/material and world-space bounding box (worldMin/worldMax). Filter with name or line to keep the answer short.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Only the part with this name (from  name "..."  in the code).' },
        line: { type: 'number', description: 'Only objects made in this code line.' },
        bbox: { type: 'boolean', description: 'Include world bounding boxes. Default true.' },
        depth: { type: 'number', description: 'How deep to list nested groups. Default 3.' },
        scene: SCENE_PROP,
      },
    },
    run: async (a) => {
      const r = await sceneCall('scene', a, { name: a.name, line: a.line, bbox: a.bbox, depth: a.depth });
      return text(`${statusText(r)}\n\n${JSON.stringify(r.items, null, 1)}`);
    },
  },
  {
    name: 'check_model',
    description: 'Checks the built model like a 3D printer would: triangles, size, and for every part whether its surface is closed (no holes, no open or broken edges). Lists open parts with their code line. Use it before export_model, especially for 3D printing.',
    inputSchema: { type: 'object', properties: { scene: SCENE_PROP } },
    run: async (a) => {
      const r = await call('check', { scene: a.scene });
      const lines = [`${r.parts} parts, ${r.triangles} triangles, size ${r.size.join(' × ')}.`,
        r.printable ? 'All parts are closed: ready for 3D printing.' : `${r.closedParts} of ${r.parts} parts are closed. Open parts (fix these for 3D printing):`];
      for (const p of r.openParts) lines.push(`- line ${p.line ?? '?'}: ${p.kind}${p.name ? ` "${p.name}"` : ''} – ${p.openEdges} open edges${p.badEdges ? `, ${p.badEdges} edges shared by more than 2 faces` : ''}`);
      if (r.moreOpenParts) lines.push(`… and ${r.moreOpenParts} more.`);
      return text(lines.join('\n'));
    },
  },
  {
    name: 'list_scenes',
    description: 'Lists the scenes (tabs) open in ClayStudio. Each scene is its own model with its own code. Tools that take "scene" work in that tab.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => {
      const r = await call('scenes');
      return text(r.scenes.map((sc) => `- ${sc.name}${sc.open ? ' (open)' : ''}: ${sc.lines} lines${sc.unsaved ? ', not saved to a file' : ''}`).join('\n'));
    },
  },
  {
    name: 'open_scene',
    description: 'Opens the scene (tab) with this name so the user sees it, or makes a new empty one. Use a new scene to build something new without overwriting the user\'s current model.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Name of the scene.' },
        create: { type: 'boolean', description: 'Make it if it does not exist. Default true.' },
      },
      required: ['name'],
    },
    run: async (a) => {
      const r = await call('open_scene', { name: a.name, create: a.create });
      currentScene = r.scene;
      return text(`${r.created ? 'Made the new scene' : 'Opened the scene'} "${r.scene}". ${statusText(r)}\n\n\`\`\`clay\n${r.code}\n\`\`\``);
    },
  },
  {
    name: 'close_scene',
    description: 'Closes a scene (tab). Its code is saved as a backup first (see restore_backup).',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Name of the scene.' } }, required: ['name'] },
    run: async (a) => {
      const r = await call('close_scene', { name: a.name });
      if (currentScene && currentScene.toLowerCase() === String(r.closed).toLowerCase()) currentScene = null;
      return text(`Closed "${r.closed}". Open scenes: ${r.scenes.map((x) => x.name).join(', ')}`);
    },
  },
  {
    name: 'rename_scene',
    description: 'Renames a scene (tab).',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, new_name: { type: 'string' } }, required: ['name', 'new_name'] },
    run: async (a) => {
      const r = await call('rename_scene', { name: a.name, new_name: a.new_name });
      if (currentScene && currentScene.toLowerCase() === String(r.renamed).toLowerCase()) currentScene = r.scene;
      return text(`Renamed "${r.renamed}" to "${r.scene}".`);
    },
  },
  {
    name: 'wait_build',
    description: 'Waits until the model of a scene is built and returns its status (errors, size, build time). set_code and edit_code already wait; use this when they said the rebuild is still running.',
    inputSchema: { type: 'object', properties: { build: { type: 'number', description: 'Build number to wait for (from the earlier answer). Default: the newest.' }, scene: SCENE_PROP } },
    run: async (a) => {
      const r = await sceneCall('wait_build', a, { build: a.build, timeout_ms: 45000 }, 60000);
      return text(r.timed_out ? `Still building (waiting for build ${r.waited_for}). Try wait_build again.\n${statusText(r)}` : statusText(r));
    },
  },
  {
    name: 'restore_backup',
    description: 'Before every set_code and close_scene the old code is saved as a backup (the newest 20 are kept). Without a name: lists the backups. With a name: puts that code back into the scene (undo works).',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'File name of the backup, from the list.' }, scene: SCENE_PROP } },
    run: async (a) => {
      if (!a.name) {
        const r = await call('backups');
        if (!r.backups.length) return text('There are no backups yet.');
        return text(`Backups (newest first, in ${r.dir}):\n` + r.backups.map((b) => `- ${b.name}  (${b.lines} lines, ${b.time})`).join('\n'));
      }
      const r = await sceneCall('restore_backup', a, { name: a.name });
      return text(`Restored ${r.restored}.\n${statusText(await afterChange(r))}`);
    },
  },
  {
    name: 'get_example',
    description: 'Without a name: lists the built-in example models. With a name: returns that example\'s Clay code (good for learning the style).',
    inputSchema: { type: 'object', properties: { name: { type: 'string' } } },
    run: async (a) => {
      const r = await call('examples', { name: a.name });
      return text(r.names ? 'Examples: ' + r.names.join(', ') : `\`\`\`clay\n${r.code}\n\`\`\``);
    },
  },
  {
    name: 'export_model',
    description: 'Exports the model to a file on the user\'s computer: stl (3D printing), obj, glb (with colors), or png (image). Without a path it is saved to Documents/ClayStudio. Returns the saved path.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['stl', 'obj', 'glb', 'png'] },
        path: { type: 'string', description: 'Optional absolute file path or folder.' },
        scene: SCENE_PROP,
      },
      required: ['format'],
    },
    run: async (a) => {
      const r = await call('export', { format: a.format, path: a.path, scene: a.scene || currentScene }, 120000);
      return text(`Saved: ${r.path}`);
    },
  },
];

function text(t) { return { content: [{ type: 'text', text: String(t) }] }; }

function statusText(r) {
  if (r.timedOutMessage) return r.timedOutMessage + versionNote();
  const where = r.scene ? `Scene "${r.scene}"${r.background ? ' (background, checked without building)' : ''}: ` : '';
  let head = r.ok
    ? `${where}runs without errors: ${r.shapes} shapes${r.size ? `, size ${r.size.join(' × ')}` : ''}.`
    : `${where}ERROR${r.error && r.error.line ? ` in line ${r.error.line}` : ''}: ${r.error ? r.error.message : '?'}${r.error && r.error.stale ? ' (from an older build – a newer one is still running)' : ''} (The view still shows the last working model.)`;
  if (r.build != null) head += ` [build ${r.build}${r.build_ms != null ? `, ${r.build_ms} ms` : ''}${r.lines ? `, ${r.lines} lines` : ''}${r.pending ? ', a newer build is still running' : ''}]`;
  if (r.warnings && r.warnings.length) head += '\nWarnings:\n' + r.warnings.map((w) => `- ${w.line ? 'line ' + w.line + ': ' : ''}${w.message}`).join('\n');
  return head + versionNote();
}

async function withShot(r, shot) {
  const out = text(statusText(r));
  if (shot && r.ok && !r.timedOutMessage) {
    const s = await call('screenshot', { views: ['iso'], scene: r.scene }, 90000);
    out.content.push({ type: 'image', data: s.images[0].data, mimeType: 'image/png' });
  }
  if (!r.ok && !(r.error && r.error.stale)) out.isError = true;
  return out;
}

const INSTRUCTIONS = [
  'ClayStudio is a 3D modeling app. Models are written in the Clay language (simple line-based code, English or German keywords).',
  'Workflow: 1) call language_reference once; 2) write the model with set_code; 3) if it reports an error, fix it with edit_code;',
  '4) look at the result with screenshot (try several views) and improve proportions, colors and details; 5) export_model when the user wants a file.',
  'The Y axis points up; the ground is at y = 0. Prefer define/group/array/repeat to keep code short. Write comments in the user\'s language.',
  'For figures and organic shapes: blend parts with smooth, build limbs inside joint blocks and set poses with pose, place details with on "part" (+ aim out),',
  'use loft for clothing and pipe profile for straps. Give important parts a name and check details with screenshot focus.',
  'Ready-made, realistic parts in one line (real meters, facing +z, on the floor): dragon, horse, dog, cat, bird, fish, snake, spider, animal (any four-legged animal), person, car, airplane, boat, flower, cactus, tree, pine – plus wheel, window, door, … Use them instead of building these from scratch; values by name anywhere in the line, colors without quotes.',
  'For anything else follow the recipe in the language reference ("Building anything realistic"): real sizes, ellipsoid rx ry rz for body masses, limb from … to … radius r1 r2 (wide 1.4 for oval/flat) for legs/necks/tails/horns, all in one smooth 0.04 block, texture noise/scales for skin plus displace 0.01 0.1 scales|wrinkles|noise|bark on the smooth block for real bumps, details (eyes, claws, hair) outside. Wings, sails, fins, leaves: membrane sag 0.05 with point x y z [scallop] lines around the outline (not inside smooth).',
  'Faceted shapes (gems, crystals, low-poly): mesh … vertex x y z … face 1 2 3 … end (counted from 1). Veins, seams, cables on a body: pipe/limb … onto "name" offset r. Exact materials: roughness, metalness, gloss (0–1). Lamps: light at x y z color power reach shadow. Before exporting for 3D printing call check_model: it lists parts with open edges.',
  'Short forms save code: cube 2, box 2 1 3, sphere 0.5, cylinder 0.3 2; ground puts a shape on the floor; own commands take values by name (tower h 3), colors without quotes.',
  'For big scenes: use ready-made parts (use wheel / window / door / tree / pine / chair / table / stairs / gear / screw / head / fence / lamp / rock),',
  'scatter copies on a surface, place copies along a curve with along, round edges with bevel, hollow with shell, smooth with subdivide, and add param sliders for sizes.',
  'ClayStudio can have several scenes (tabs): to build something new without overwriting the user\'s model, call open_scene with a new name first.',
  'The user watches you work live: changed lines light up and the model grows line by line.',
  'Your connection remembers its scene: after open_scene or set_code with scene, later tools work there even if the user opens another tab.',
  'edit_code takes several edits at once (one rebuild). Before set_code the old code is backed up (restore_backup).',
  'Sculpt details like clay with the sculpt tool (draw, carve, smooth, flatten, grab on a named part: eye sockets, muscles, wrinkles, noses) – or write  sculpt … stroke … end  blocks yourself.',
  'Photo textures (texture pack, if the user downloaded it): texture oak_floor / red_brick / slate_roof / forest_floor / rusty_metal … – see list_textures.',
  'For exact, hard parts (clean holes, bevels, gears, threads, CAD-like parts) there is the optional Sculta addon: a  sculta "name" … end  block with Sculta-Pipe code – call sculta_reference first.',
  'Make surfaces look real with textures: add  texture brick / wood / planks / marble / stone / tiles / roof / rust / grass / concrete / carbon / fabric …  to a shape (tinted by its color, optional tile size and second color), or call set_texture for named parts. list_textures shows them all.',
].join(' ');

// ---------------------------------------------------------------------------
// JSON-RPC over stdin/stdout
// ---------------------------------------------------------------------------

function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }

async function handle(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notification, no answer needed
  try {
    let result;
    switch (method) {
      case 'initialize': {
        const asked = params && params.protocolVersion;
        result = {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[PROTOCOLS.length - 1],
          capabilities: { tools: {} },
          serverInfo: { name: 'claystudio', title: 'ClayStudio', version: VERSION },
          instructions: INSTRUCTIONS,
        };
        break;
      }
      case 'ping': result = {}; break;
      case 'tools/list':
        result = { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
        break;
      case 'tools/call': {
        const tool = TOOLS.find((t) => t.name === (params && params.name));
        if (!tool) { send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Unbekanntes Werkzeug: ' + (params && params.name) } }); return; }
        try {
          result = await tool.run((params && params.arguments) || {});
        } catch (e) {
          result = { content: [{ type: 'text', text: e.message || String(e) }], isError: true };
        }
        break;
      }
      case 'resources/list': result = { resources: [] }; break;
      case 'prompts/list': result = { prompts: [] }; break;
      default:
        send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
        return;
    }
    send({ jsonrpc: '2.0', id, result });
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message || String(e) } });
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let nl;
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    if (Array.isArray(msg)) msg.forEach(handle); else handle(msg);
  }
});
process.stdin.on('end', () => process.exit(0));
