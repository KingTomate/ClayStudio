/*
 * Clay – a simple language for building 3D models.
 *
 * Example:
 *   color red
 *   cube size 2 at 0 1 0
 *
 * Clay.run(code) returns a list of objects (shapes and groups)
 * that ClayStudio then shows in 3D. This file doesn't need three.js
 * and runs in the browser and in Node.js.
 */
(function (root) {
  'use strict';

  class ClayError extends Error {
    constructor(message, line) {
      super(message);
      this.name = 'ClayError';
      this.line = line == null ? null : line;
    }
  }

  // ---------------------------------------------------------------------------
  // Words of the language
  // ---------------------------------------------------------------------------

  // Simple shapes (one line)
  const SHAPES = ['cube', 'box', 'sphere', 'cylinder', 'cone', 'pyramid', 'torus', 'capsule', 'plane', 'gem', 'text'];
  // Lines that start with one of these open a "deform" block
  const DEFORM_WORDS = ['bend', 'twist', 'taper'];
  // Shapes from points (block with "point" lines)
  const POINT_SHAPES = { lathe: 2, extrude: 2, pipe: 3, membrane: 3, mesh: 3 };
  // Combining shapes (boolean)
  const CSG_WORDS = ['union', 'subtract', 'intersect'];
  const BLOCK_WORDS = ['repeat', 'group', 'define', 'if', 'else', 'end', 'mirror', 'array', 'joint', 'smooth', 'sculpt', 'deform', 'loft', 'section',
    'sculta', 'scatter', 'along', 'bevel', 'shell', 'subdivide', ...CSG_WORDS, ...Object.keys(POINT_SHAPES)];
  const STATEMENT_WORDS = ['let', 'seed', 'color', 'material', 'opacity', 'texture', 'stroke', 'point', 'fn', 'pose', 'ellipse', 'rect', 'param', 'use', 'limb', 'ellipsoid'];
  const HELPER_WORDS = ['as', 'times', 'from', 'to', 'step', 'in'];

  // Property -> [min, max] values
  const PROPS = {
    at: [3, 3], rotate: [1, 3], scale: [1, 3], size: [1, 3], ground: [0, 0],
    radius: [1, 1], height: [1, 1], width: [1, 1], depth: [1, 1],
    tube: [1, 1], top: [1, 1], segments: [1, 1], round: [1, 1],
    color: [1, 3], material: [1, 1], opacity: [1, 1], texture: [1, 3],
    name: [1, 1], align: [1, 1], aim: [1, 3], on: [1, 1], offset: [1, 1],
    profile: [2, 2], facing: [1, 3], sag: [1, 1], scallop: [1, 1], soft: [0, 0], onto: [1, 1],
    roughness: [1, 1], metalness: [1, 1], gloss: [1, 1], power: [1, 1], reach: [1, 1], shadow: [0, 0], detail: [1, 1], caps: [0, 1], along: [3, 3], crease: [0, 1],
    bend: [1, 1], twist: [1, 1], taper: [1, 1],
  };
  // Properties whose value is a word or text, not a number
  const WORD_PROPS = ['name', 'align', 'on', 'onto'];

  const PLACE_PROPS = ['name', 'aim', 'on', 'offset', 'along'];
  const FINISH_PROPS = ['roughness', 'metalness', 'gloss'];
  const COMMON_PROPS = ['at', 'rotate', 'scale', 'color', 'material', 'opacity', 'texture', 'size', ...FINISH_PROPS, ...PLACE_PROPS];
  const GROUP_PROPS = ['at', 'rotate', 'scale', 'color', 'material', 'opacity', 'texture', ...FINISH_PROPS, ...PLACE_PROPS];
  const SHAPE_PROPS = {
    text: ['depth', 'round', 'align', 'facing'],
    lathe: ['segments'],
    extrude: ['depth', 'round'],
    pipe: ['radius', 'segments', 'profile', 'facing', 'onto'],
    mesh: ['soft'],
    membrane: ['depth', 'sag', 'scallop'],
    loft: ['segments', 'caps', 'round'],
    cube: ['width', 'height', 'depth', 'round'],
    box: ['width', 'height', 'depth', 'round'],
    sphere: ['radius', 'segments'],
    gem: ['radius'],
    cylinder: ['radius', 'height', 'top', 'segments'],
    cone: ['radius', 'height', 'segments'],
    pyramid: ['width', 'height'],
    torus: ['radius', 'tube', 'segments'],
    capsule: ['radius', 'height', 'segments'],
    plane: ['width', 'depth'],
  };
  const DEFAULTS = {
    cube: { width: 1, height: 1, depth: 1 },
    box: { width: 1, height: 1, depth: 1 },
    sphere: { radius: 0.5 },
    gem: { radius: 0.5 },
    cylinder: { radius: 0.5, height: 1 },
    cone: { radius: 0.5, height: 1 },
    pyramid: { width: 1, height: 1 },
    torus: { radius: 0.5, tube: 0.15 },
    capsule: { radius: 0.3, height: 1 },
    plane: { width: 4, depth: 4 },
    text: { size: 1, depth: 0.25 },
    lathe: { segments: 48 },
    extrude: { depth: 0.5 },
    pipe: { radius: 0.1 },
    membrane: { depth: 0.02 },
    mesh: {},
    loft: { segments: 48, caps: 1 },
  };

  const MATERIALS = ['normal', 'matte', 'shiny', 'metal', 'glass', 'glow'];

  // German words may be used too
  const ALIASES = {
    'würfel': 'cube', wuerfel: 'cube', quader: 'box', kugel: 'sphere', zylinder: 'cylinder',
    kegel: 'cone', pyramide: 'pyramid', ring: 'torus', donut: 'torus', kapsel: 'capsule',
    ebene: 'plane', fläche: 'plane', flaeche: 'plane', edelstein: 'gem', kristall: 'gem',
    farbe: 'color', colour: 'color', textur: 'texture', muster: 'texture', bei: 'at', position: 'at', drehe: 'rotate', drehung: 'rotate',
    skaliere: 'scale', 'größe': 'size', groesse: 'size', 'höhe': 'height', hoehe: 'height',
    breite: 'width', tiefe: 'depth', dicke: 'tube', spitze: 'top', segmente: 'segments',
    deckkraft: 'opacity',
    setze: 'let', var: 'let', wiederhole: 'repeat', als: 'as', mal: 'times',
    gruppe: 'group', definiere: 'define', wenn: 'if', sonst: 'else', ende: 'end', zufallssaat: 'seed',
    rund: 'round', rundung: 'round', schrift: 'text',
    drehform: 'lathe', vase: 'lathe', profil: 'extrude', rohr: 'pipe', schlauch: 'pipe', membran: 'membrane', flughaut: 'membrane', sweep: 'limb', vertex: 'point', netzform: 'mesh', eckpunkt: 'point', facette: 'face', licht: 'light',
    rough: 'roughness', rauheit: 'roughness', metallic: 'metalness', metallisch: 'metalness', shine: 'gloss', glanz: 'gloss', drauf: 'onto',
    helligkeit: 'power', reichweite: 'reach', schatten: 'shadow', punkt: 'point',
    vereine: 'union', plus: 'union', abziehen: 'subtract', minus: 'subtract', schneide: 'intersect',
    schnitt: 'intersect', spiegle: 'mirror', spiegel: 'mirror', spiegeln: 'mirror',
    reihe: 'array', kopien: 'array', funktion: 'fn', function: 'fn', von: 'from', bis: 'to', schritt: 'step', glied: 'limb', ellipsoid: 'ellipsoid', ellipsoide: 'ellipsoid',
    gelenk: 'joint', weich: 'smooth', formen: 'sculpt', modellieren: 'sculpt', strich: 'stroke', pinsel: 'stroke', verformen: 'deform', verforme: 'deform', biege: 'bend', biegen: 'bend',
    verdrehe: 'twist', verdrehen: 'twist', verjüngen: 'taper', verjuengen: 'taper', spitz: 'taper',
    querschnitt: 'section', rechteck: 'rect', ausrichtung: 'align', ziel: 'aim', richtung: 'aim',
    verteile: 'scatter', streue: 'scatter', entlang: 'along', fase: 'bevel', abrunden_kanten: 'bevel', hohl: 'shell',
    'hülle': 'shell', huelle: 'shell', unterteile: 'subdivide', glätte: 'subdivide', glaette: 'subdivide',
    regler: 'param', parameter: 'param', nimm: 'use', benutze: 'use',
    boden: 'ground', auf: 'on', abstand: 'offset', flach: 'profile', zeigt: 'facing', detail: 'detail', deckel: 'caps',
  };

  // Ready-made surface patterns:  texture wood  ·  texture brick 0.5  ·  texture checker 1 white
  // [name, what it looks like, tile size in units, default second color or null]
  const TEXTURE_LIST = [
    ['wood', 'wood grain with rings', 1, null],
    ['planks', 'wooden boards with gaps (floors, decks, fences)', 2, null],
    ['bark', 'tree bark with deep cracks', 1, null],
    ['marble', 'marble with dark veins', 2, '#5a5a5a'],
    ['stone', 'stone blocks / cobblestones', 1.5, null],
    ['brick', 'brick wall with mortar', 1, '#d8d2c8'],
    ['tiles', 'square tiles with dark grout (3rd value: grout color, e.g. white)', 1, null],
    ['roof', 'roof tiles / shingles in overlapping rows', 1, null],
    ['checker', 'checkerboard (second color: 3rd value)', 1, null],
    ['stripes', 'straight stripes', 1, null],
    ['dots', 'polka dots', 1, null],
    ['grid', 'thin grid lines', 1, null],
    ['hex', 'hexagon tiles / honeycomb', 1, null],
    ['scales', 'fish or dragon scales', 0.5, null],
    ['noise', 'soft blotchy variation (makes anything look less plastic)', 2, null],
    ['concrete', 'concrete / plaster with small pits', 2, null],
    ['sand', 'sand with ripples', 2, null],
    ['grass', 'grass / moss', 1, null],
    ['brushed', 'brushed metal', 1, null],
    ['rust', 'rust patches (on metal, cars, ships)', 2, '#8a3b12'],
    ['carbon', 'carbon fiber weave', 0.5, null],
    ['fabric', 'woven cloth', 0.4, null],
    ['leather', 'leather grain', 0.5, null],
    ['camo', 'camouflage blotches', 3, null],
  ];
  const TEXTURES = TEXTURE_LIST.map((t) => t[0]);
  // Photo textures from the texture pack (set by the app): name -> default tile size
  const PHOTO_TEXTURES = new Map();
  function setPhotoTextures(list) {
    PHOTO_TEXTURES.clear();
    for (const [name, size] of list) PHOTO_TEXTURES.set(String(name).toLowerCase(), Number(size) || 1);
  }
  const TEXTURE_ALIASES = {
    holz: 'wood', bretter: 'planks', dielen: 'planks', rinde: 'bark', marmor: 'marble', stein: 'stone', steine: 'stone',
    ziegel: 'brick', backstein: 'brick', bricks: 'brick', fliesen: 'tiles', dach: 'roof', dachziegel: 'roof', shingles: 'roof', rooftiles: 'roof', kacheln: 'tiles', tile: 'tiles', schach: 'checker',
    karo: 'checker', checkers: 'checker', streifen: 'stripes', punkte: 'dots', gitter: 'grid', waben: 'hex', honeycomb: 'hex',
    schuppen: 'scales', rauschen: 'noise', beton: 'concrete', putz: 'concrete', gras: 'grass', moos: 'grass', moss: 'grass',
    'gebürstet': 'brushed', gebuerstet: 'brushed', rost: 'rust', karbon: 'carbon', carbonfaser: 'carbon', stoff: 'fabric',
    cloth: 'fabric', leder: 'leather', tarnung: 'camo', camouflage: 'camo', plank: 'planks', boards: 'planks', cobble: 'stone',
  };

  const MATERIAL_ALIASES = {
    matt: 'matte', 'glänzend': 'shiny', glaenzend: 'shiny', metall: 'metal',
    glas: 'glass', leuchtend: 'glow', leuchten: 'glow', plastik: 'normal', standard: 'normal',
  };

  const COLOR_ALIASES = {
    rot: 'red', blau: 'blue', 'grün': 'green', gruen: 'green', gelb: 'yellow', schwarz: 'black',
    'weiß': 'white', weiss: 'white', grau: 'gray', lila: 'purple', violett: 'violet', rosa: 'pink',
    braun: 'saddlebrown', 'türkis': 'turquoise', tuerkis: 'turquoise', silber: 'silver',
    hellblau: 'lightblue', dunkelblau: 'darkblue', hellgrün: 'lightgreen', hellgruen: 'lightgreen',
    dunkelgrün: 'darkgreen', dunkelgruen: 'darkgreen', hellgrau: 'lightgray', dunkelgrau: 'dimgray',
    dunkelrot: 'darkred', himmelblau: 'skyblue', beige: 'beige', gold: 'gold', orange: 'orange',
  };

  // Fallback when there is no CSS.supports (e.g. in Node.js)
  const BASIC_COLORS = ['red', 'blue', 'green', 'yellow', 'black', 'white', 'gray', 'grey', 'purple',
    'violet', 'pink', 'orange', 'brown', 'saddlebrown', 'sienna', 'turquoise', 'silver', 'gold',
    'lightblue', 'darkblue', 'lightgreen', 'darkgreen', 'lightgray', 'dimgray', 'darkred', 'skyblue',
    'beige', 'tomato', 'firebrick', 'forestgreen', 'olivedrab', 'yellowgreen', 'darkolivegreen',
    'royalblue', 'navy', 'teal', 'cyan', 'magenta', 'lime', 'coral', 'salmon', 'tan', 'wheat',
    'ivory', 'khaki', 'crimson', 'hotpink', 'lightskyblue', 'steelblue', 'chocolate', 'peru',
    'indigo', 'maroon', 'olive', 'aqua', 'lavender', 'mintcream', 'snow', 'slategray', 'deepskyblue'];

  const kw = (word) => {
    const l = String(word).toLowerCase();
    return ALIASES[l] || l;
  };

  const ALL_KEYWORDS = new Set([...SHAPES, ...BLOCK_WORDS, ...STATEMENT_WORDS, ...HELPER_WORDS]);
  const isReserved = (name) => ALL_KEYWORDS.has(kw(name));
  const isIdent = (s) => /^[A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*$/.test(s);
  const BLOCK_OPENERS = ['repeat', 'group', 'define', 'if', 'else', 'mirror', 'array', 'joint', 'smooth', 'sculpt', 'deform', 'loft', 'section',
    'sculta', 'scatter', 'along', 'bevel', 'shell', 'subdivide',
    ...DEFORM_WORDS, ...CSG_WORDS, ...Object.keys(POINT_SHAPES)];

  // ---------------------------------------------------------------------------
  // Helpers for good error messages
  // ---------------------------------------------------------------------------

  function distance(a, b) {
    const d = [];
    for (let i = 0; i <= a.length; i++) d.push([i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return d[a.length][b.length];
  }

  function suggest(word, options) {
    const w = String(word).toLowerCase();
    let best = null;
    let bestD = Infinity;
    for (const o of options) {
      const dd = distance(w, o.toLowerCase());
      if (dd < bestD) { bestD = dd; best = o; }
    }
    return best && bestD <= Math.max(w.length >= 4 ? 2 : 1, Math.floor(w.length / 3)) ? ` Did you mean "${best}"?` : '';
  }

  // ---------------------------------------------------------------------------
  // Splitting lines
  // ---------------------------------------------------------------------------

  // Returns where a comment starts (# or //), or -1.
  // "#ff0000" at the start of a word is a color, not a comment.
  function commentIndex(s) {
    let inStr = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (c === '/' && s[i + 1] === '/') return i;
      if (c === '#') {
        const m = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\wÄÖÜäöüß])/.exec(s.slice(i));
        if (m) { i += m[0].length - 1; continue; }
        return i;
      }
    }
    return -1;
  }

  function stripComment(s) {
    const i = commentIndex(s);
    return i < 0 ? s : s.slice(0, i);
  }

  // Splits a line at spaces – but not inside ( ) or " ".
  function splitWords(s, line) {
    const out = [];
    let cur = '';
    let depth = 0;
    let inStr = false;
    for (const ch of s) {
      if (inStr) { cur += ch; if (ch === '"') inStr = false; continue; }
      if (ch === '"') { inStr = true; cur += ch; continue; }
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') {
        depth--;
        if (depth < 0) throw new ClayError(`There is one "${ch}" too many here.`, line);
      }
      if (/\s/.test(ch) && depth === 0) {
        if (cur) { out.push(cur); cur = ''; }
        continue;
      }
      cur += ch;
    }
    if (inStr) throw new ClayError('A text in " " was not closed.', line);
    if (depth > 0) throw new ClayError('A ")" or "]" is missing.', line);
    if (cur) out.push(cur);
    return out;
  }

  // ---------------------------------------------------------------------------
  // Expressions:  2 + 3 * i,  sin(angle) * 2,  hsl(i * 10)
  // ---------------------------------------------------------------------------

  const DEG = Math.PI / 180;
  const state = { rng: mulberry32(1), fnDepth: 0 };

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(num(v))));
  const random = (a, b) => {
    if (a === undefined) return state.rng();
    if (b === undefined) return state.rng() * num(a);
    return num(a) + state.rng() * (num(b) - num(a));
  };
  const randint = (a, b) => Math.floor(num(a) + state.rng() * (num(b) - num(a) + 1));

  // Smooth "noise" for landscapes, rocks, waves (values 0 to 1)
  function hash3(x, y, z) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x = 0, y = 0, z = 0) {
    [x, y, z] = [num(x), num(y), num(z)];
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const f = (t) => t * t * (3 - 2 * t);
    const u = f(x - xi), v = f(y - yi), w = f(z - zi);
    const L = (a, b, t) => a + (b - a) * t;
    const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
    return L(
      L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v),
      L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
  }
  const list = (v) => {
    if (!Array.isArray(v)) throw new ClayError('A list is needed here, e.g. [1, 2, 3].');
    return v;
  };
  const range = (a, b, st = 1) => {
    if (b === undefined) { b = a; a = 0; } else b = num(b) + (num(st) > 0 ? 1e-9 : -1e-9);
    const out = [];
    for (let x = num(a); num(st) > 0 ? x < num(b) : x > num(b); x += num(st)) {
      out.push(Math.round(x * 1e9) / 1e9);
      if (out.length > 100000) throw new ClayError('range is too long.');
    }
    return out;
  };

  const FUNCS = {
    len: (v) => (typeof v === 'string' ? v.length : list(v).length), anzahl: (v) => list(v).length,
    pick: (v) => { list(v); return v[Math.floor(state.rng() * v.length)]; },
    range, bereich: range,
    lerp: (a, b, t) => num(a) + (num(b) - num(a)) * num(t),
    clamp: (x, a, b) => Math.min(num(b), Math.max(num(a), num(x))),
    noise, rauschen: noise,
    atan2: (y, x) => Math.atan2(num(y), num(x)) / DEG,
    asin: (x) => Math.asin(num(x)) / DEG, acos: (x) => Math.acos(num(x)) / DEG,
    sin: (d) => Math.sin(num(d) * DEG),
    cos: (d) => Math.cos(num(d) * DEG),
    tan: (d) => Math.tan(num(d) * DEG),
    sqrt: (x) => Math.sqrt(num(x)), wurzel: (x) => Math.sqrt(num(x)),
    abs: (x) => Math.abs(num(x)), betrag: (x) => Math.abs(num(x)),
    floor: (x) => Math.floor(num(x)), abrunden: (x) => Math.floor(num(x)),
    ceil: (x) => Math.ceil(num(x)), aufrunden: (x) => Math.ceil(num(x)),
    round: (x) => Math.round(num(x)), runde: (x) => Math.round(num(x)),
    min: (...a) => Math.min(...a.map(num)), max: (...a) => Math.max(...a.map(num)),
    pow: (a, b) => Math.pow(num(a), num(b)),
    mod: (a, b) => ((num(a) % num(b)) + num(b)) % num(b),
    random, zufall: random,
    randint, zufallszahl: randint,
    rgb: (r, g, b) => `rgb(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)})`,
    hsl: (h, s = 80, l = 60) =>
      `hsl(${(((num(h) % 360) + 360) % 360).toFixed(2)}, ${Math.max(0, Math.min(100, num(s)))}%, ${Math.max(0, Math.min(100, num(l)))}%)`,

    // Vectors
    vec: (...v) => { if (v.length < 2 || v.length > 4) throw new ClayError('vec needs 2 to 4 numbers, e.g. vec(1, 2, 3).'); return v.map(num); },
    length: (v) => Math.sqrt(vec3(v, 'length').reduce((t, x) => t + x * x, 0)),
    normalize: (v) => { const w = vec3(v, 'normalize'); const l = Math.hypot(...w); if (!l) throw new ClayError('normalize: the vector has length 0.'); return w.map((x) => x / l); },
    dot: (a, b) => { const x = vec3(a, 'dot'), y = vec3(b, 'dot'); return x.reduce((t, v, i) => t + v * y[i], 0); },
    cross: (a, b) => { const [x1, y1, z1] = vec3(a, 'cross'), [x2, y2, z2] = vec3(b, 'cross'); return [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2]; },
    // Smooth curves through a list of points
    spline: (pts, t) => splineOf(pts).at(num(t)),
    spline_dir: (pts, t) => splineOf(pts).dir(num(t)),
    curve: (pts, n = 32) => splineOf(pts).points(Math.round(num(n))),
    kurve: (pts, n = 32) => splineOf(pts).points(Math.round(num(n))),
    // Surfaces of named parts
    surface: (name, dir) => surfaceQuery(name, dir, false),
    surface_normal: (name, dir) => surfaceQuery(name, dir, true),
    oberfläche: (name, dir) => surfaceQuery(name, dir, false),
  };
  // Catmull-Rom curve through points, evenly spaced by length (t = 0 … 1)
  const splineCache = new WeakMap();
  function splineOf(pts, closed = false) {
    if (!Array.isArray(pts) || pts.length < 2 || !pts.every((p) => Array.isArray(p))) {
      throw new ClayError('A curve needs a list of at least 2 points, e.g. [vec(0, 0, 0), vec(1, 2, 0), vec(2, 0, 1)].');
    }
    const key = closed ? 'closed' : 'open';
    let cache = splineCache.get(pts);
    if (cache && cache[key]) return cache[key];
    const dim = pts[0].length;
    const P = pts.map((p) => {
      if (p.length !== dim) throw new ClayError('All points of a curve need the same number of values.');
      return p.map(num);
    });
    const n = P.length;
    const get = (i) => (closed ? P[((i % n) + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
    const segs = closed ? n : n - 1;
    const raw = (u) => {
      const i = Math.max(0, Math.min(Math.floor(u), segs - 1));
      const t = u - i, t2 = t * t, t3 = t2 * t;
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      return p1.map((_, k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
        + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3));
    };
    const steps = 24 * segs;
    const us = [0], ls = [0];
    let prev = raw(0), total = 0;
    for (let j = 1; j <= steps; j++) {
      const u = (j / steps) * segs;
      const q = raw(u);
      total += Math.hypot(...q.map((v, k) => v - prev[k]));
      us.push(u); ls.push(total); prev = q;
    }
    const uAt = (t) => {
      const L = Math.max(0, Math.min(1, t)) * total;
      if (!total) return 0;
      let lo = 0, hi = ls.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ls[mid] < L) lo = mid; else hi = mid; }
      const f = (L - ls[lo]) / ((ls[hi] - ls[lo]) || 1);
      return us[lo] + (us[hi] - us[lo]) * f;
    };
    const r6 = (v) => Math.round(v * 1e6) / 1e6;
    const sp = {
      length: total,
      at: (t) => raw(uAt(t)).map(r6),
      dir: (t) => {
        const u = uAt(t), e = 1e-3;
        const a = raw(Math.max(0, u - e)), b = raw(Math.min(segs, u + e));
        const d = b.map((v, k) => v - a[k]);
        const l = Math.hypot(...d) || 1;
        return d.map((v) => r6(v / l));
      },
      points: (m) => {
        if (!(m >= 2) || m > 10000) throw new ClayError('curve(points, n): n must be 2 to 10000.');
        const out = [];
        for (let j = 0; j < m; j++) out.push(sp.at(closed ? j / m : j / (m - 1)));
        return out;
      },
    };
    if (!cache) { cache = {}; splineCache.set(pts, cache); }
    cache[key] = sp;
    return sp;
  }

  function vec3(v, fname) {
    if (!Array.isArray(v) || v.length !== 3) throw new ClayError(`${fname} needs a vector with 3 numbers, e.g. vec(0, 1, 0).`);
    return v.map(num);
  }
  const CONSTANTS = { pi: Math.PI, true: true, false: false, wahr: true, falsch: false };

  function num(v) {
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (Array.isArray(v)) throw new ClayError('A number is needed here, not a list. Use list[i] to get one item.');
    if (typeof v !== 'number') throw new ClayError(`A number is needed here, not "${v}".`);
    if (!isFinite(v)) throw new ClayError('The result is not a valid number (divided by 0?).');
    return v;
  }

  // Math that also works on vectors (lists of numbers), value by value:
  //   vec(1, 2, 3) + vec(0, 1, 0)  ->  [1, 3, 3]      vec(1, 2, 3) * 2  ->  [2, 4, 6]
  function arith(x, y, f) {
    const ax = Array.isArray(x), ay = Array.isArray(y);
    if (!ax && !ay) return f(num(x), num(y));
    if (ax && ay && x.length !== y.length) {
      throw new ClayError(`These two vectors have a different number of values (${x.length} and ${y.length}).`);
    }
    const n = ax ? x.length : y.length;
    const out = [];
    for (let i = 0; i < n; i++) out.push(f(num(ax ? x[i] : x), num(ay ? y[i] : y)));
    return out;
  }

  function tokenize(src) {
const re = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|"([^"]*)"|(#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\wÄÖÜäöüß]))|([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)|(<=|>=|==|!=|[-+*/%^(),<>=\[\]]))/y;
    const out = [];
    while (re.lastIndex < src.length) {
      const start = re.lastIndex;
      const m = re.exec(src);
      if (!m) {
        const rest = src.slice(start).trim();
        if (!rest) break;
        throw new ClayError(`I don't understand the character "${rest[0]}".`);
      }
      if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
      else if (m[2] !== undefined) out.push({ t: 'str', v: m[2] });
      else if (m[3] !== undefined) out.push({ t: 'str', v: m[3] });
      else if (m[4] !== undefined) out.push({ t: 'id', v: m[4] });
      else out.push({ t: 'op', v: m[5] });
    }
    return out;
  }

  const exprCache = new Map();

  function compile(src) {
    if (exprCache.has(src)) return exprCache.get(src);
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const isOp = (t, ...ops) => t && t.t === 'op' && ops.includes(t.v);
    const isWord = (t, ...ws) => t && t.t === 'id' && ws.includes(t.v.toLowerCase());

    function parseOr() {
      let a = parseAnd();
      while (isWord(peek(), 'or', 'oder')) {
        p++;
        const l = a, r = parseAnd();
        a = (e) => l(e) || r(e);
      }
      return a;
    }
    function parseAnd() {
      let a = parseNot();
      while (isWord(peek(), 'and', 'und')) {
        p++;
        const l = a, r = parseNot();
        a = (e) => l(e) && r(e);
      }
      return a;
    }
    function parseNot() {
      if (isWord(peek(), 'not', 'nicht')) {
        p++;
        const a = parseNot();
        return (e) => !a(e);
      }
      return parseCmp();
    }
    function parseCmp() {
      const a = parseAdd();
      const t = peek();
      if (isOp(t, '<', '>', '<=', '>=', '==', '!=', '=')) {
        p++;
        const b = parseAdd();
        switch (t.v) {
          case '<': return (e) => num(a(e)) < num(b(e));
          case '>': return (e) => num(a(e)) > num(b(e));
          case '<=': return (e) => num(a(e)) <= num(b(e));
          case '>=': return (e) => num(a(e)) >= num(b(e));
          case '!=': return (e) => a(e) !== b(e);
          default: return (e) => a(e) === b(e);
        }
      }
      return a;
    }
    function parseAdd() {
      let a = parseMul();
      while (isOp(peek(), '+', '-')) {
        const op = toks[p++].v;
        const l = a, r = parseMul();
        a = op === '+'
          ? (e) => { const x = l(e), y = r(e); return typeof x === 'string' || typeof y === 'string' ? String(x) + String(y) : arith(x, y, (u, v) => u + v); }
          : (e) => arith(l(e), r(e), (u, v) => u - v);
      }
      return a;
    }
    function parseMul() {
      let a = parseUnary();
      while (isOp(peek(), '*', '/', '%')) {
        const op = toks[p++].v;
        const l = a, r = parseUnary();
        if (op === '*') a = (e) => arith(l(e), r(e), (u, v) => u * v);
        else if (op === '/') a = (e) => arith(l(e), r(e), (u, v) => { if (v === 0) throw new ClayError('You can\'t divide by 0.'); return u / v; });
        else a = (e) => arith(l(e), r(e), (u, v) => u % v);
      }
      return a;
    }
    function parseUnary() {
      if (isOp(peek(), '-')) { p++; const a = parseUnary(); return (e) => arith(a(e), -1, (u, v) => u * v); }
      if (isOp(peek(), '+')) { p++; return parseUnary(); }
      return parsePow();
    }
    function parsePow() {
      const base = parsePostfix();
      if (isOp(peek(), '^')) {
        p++;
        const ex = parseUnary();
        return (e) => Math.pow(num(base(e)), num(ex(e)));
      }
      return base;
    }
    function parsePostfix() {
      let a = parsePrimary();
      while (isOp(peek(), '[')) {
        p++;
        const base = a, ix = parseOr();
        if (!isOp(toks[p++], ']')) throw new ClayError(`A "]" is missing in "${src}".`);
        a = (e) => {
          const L = base(e);
          if (!Array.isArray(L) && typeof L !== 'string') throw new ClayError('[ ] only works on lists and texts.');
          if (!L.length) throw new ClayError('The list is empty.');
          const i = Math.floor(num(ix(e)));
          return L[((i % L.length) + L.length) % L.length];
        };
      }
      return a;
    }
    function parsePrimary() {
      const t = toks[p++];
      if (isOp(t, '[')) {
        const items = [];
        if (!isOp(peek(), ']')) {
          items.push(parseOr());
          while (isOp(peek(), ',')) { p++; items.push(parseOr()); }
        }
        if (!isOp(toks[p++], ']')) throw new ClayError(`A "]" is missing in "${src}".`);
        return (e) => items.map((f) => f(e));
      }
      if (!t) throw new ClayError(`The expression "${src}" is incomplete.`);
      if (t.t === 'num' || t.t === 'str') { const v = t.v; return () => v; }
      if (isOp(t, '(')) {
        const a = parseOr();
        if (!isOp(toks[p++], ')')) throw new ClayError(`A ")" is missing in "${src}".`);
        return a;
      }
      if (t.t === 'id') {
        const name = t.v;
        const lower = name.toLowerCase();
        if (isOp(peek(), '(') && (lower === 'if' || lower === 'wenn')) {
          // if(condition, then, else) – only evaluates the part that is needed
          p++;
          const c = parseOr();
          if (!isOp(toks[p++], ',')) throw new ClayError('This is how it works:  if(condition, value1, value2)');
          const a = parseOr();
          if (!isOp(toks[p++], ',')) throw new ClayError('This is how it works:  if(condition, value1, value2)');
          const b = parseOr();
          if (!isOp(toks[p++], ')')) throw new ClayError(`A ")" is missing after "${name}(".`);
          return (e) => (c(e) ? a(e) : b(e));
        }
        if (isOp(peek(), '(')) {
          p++;
          const fn = FUNCS[lower];
          const args = [];
          if (!isOp(peek(), ')')) {
            args.push(parseOr());
            while (isOp(peek(), ',')) { p++; args.push(parseOr()); }
          }
          if (!isOp(toks[p++], ')')) throw new ClayError(`A ")" is missing after "${name}(".`);
          if (fn) return (e) => fn(...args.map((a) => a(e)));
          return (e) => callUserFn(e, name, args.map((a) => a(e)));
        }
        if (lower in CONSTANTS) { const v = CONSTANTS[lower]; return () => v; }
        return (e) => e.get(name);
      }
      throw new ClayError(`"${t.v}" doesn't fit here.`);
    }

    const fn = parseOr();
    if (p < toks.length) throw new ClayError(`"${toks[p].v}" doesn't fit in "${src}".`);
    exprCache.set(src, fn);
    return fn;
  }

  const evalExpr = (src, env) => compile(src)(env);

  // Custom functions:  fn square(x) = x * x
  function callUserFn(env, name, values) {
    const holder = env.lookup('%' + name.toLowerCase());
    if (!holder) {
      const own = [];
      for (let e = env; e; e = e.parent) for (const k of e.vars.keys()) if (k.startsWith('%')) own.push(k.slice(1));
      throw new ClayError(`There is no function "${name}".${suggest(name.toLowerCase(), [...Object.keys(FUNCS), ...own])}`);
    }
    const f = holder.vars.get('%' + name.toLowerCase());
    if (values.length !== f.params.length) {
      throw new ClayError(`"${f.name}" needs ${f.params.length} value(s) (${f.params.join(', ')}), but got ${values.length}.`);
    }
    if (++state.fnDepth > 200) throw new ClayError(`"${f.name}" calls itself too many times.`);
    try {
      const local = new Env(f.env);
      f.params.forEach((prm, i) => local.def(prm, values[i]));
      return compile(f.expr)(local);
    } finally {
      state.fnDepth--;
    }
  }

  // ---------------------------------------------------------------------------
  // Variables
  // ---------------------------------------------------------------------------

  class Env {
    constructor(parent) { this.vars = new Map(); this.parent = parent; }
    lookup(name) {
      let e = this;
      while (e) { if (e.vars.has(name)) return e; e = e.parent; }
      return null;
    }
    has(name) { return this.lookup(name) !== null; }
    get(name) {
      const e = this.lookup(name);
      if (!e) {
        const known = [];
        for (let x = this; x; x = x.parent) for (const k of x.vars.keys()) if (!k.startsWith('@')) known.push(k);
        throw new ClayError(`I don't know the variable "${name}".${suggest(name, known)} Create it with "let ${name} = ...".`);
      }
      return e.vars.get(name);
    }
    set(name, v) { (this.lookup(name) || this).vars.set(name, v); }
    def(name, v) { this.vars.set(name, v); }
  }

  // ---------------------------------------------------------------------------
  // Parser: text -> statements
  // ---------------------------------------------------------------------------

  const ASSIGN_RE = /^([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)\s*=(?!=)(.*)$/;

  function parse(src) {
    const lines = String(src).replace(/\r/g, '').split('\n');
    let i = 0;

    function parseBlock(endWords, openLine, openWord) {
      const body = [];
      while (i < lines.length) {
        const line = i + 1;
        const text = stripComment(lines[i]).trim();
        i++;
        if (!text) continue;
        const words = splitWords(text, line);
        const k = kw(words[0]);

        if (k === 'end' || k === 'else') {
          if (!endWords.includes(k)) {
            throw new ClayError(k === 'end'
              ? '"end" doesn\'t belong to any block (repeat, group, define or if).'
              : '"else" only works inside "if".', line);
          }
          if (words.length > 1) throw new ClayError(`Nothing may come after "${words[0]}".`, line);
          return { body, endWord: k };
        }

        if (k === 'sculta') {
          // sculta "case" at 0 0 0   ...Sculta-Pipe code...   end
          // The lines inside are not Clay: they go unchanged to the Sculta addon.
          const raw = [];
          let closed = false;
          while (i < lines.length) {
            const t = lines[i].replace(/#.*$/, '').trim().toLowerCase();
            i++;
            if (t === 'end' || t === 'ende') { closed = true; break; }
            if (/^(end|ende)\s/.test(t)) throw new ClayError('Nothing may come after "end". Put at, color … on the "sculta" line.', i);
            raw.push(lines[i - 1]);
          }
          if (!closed) throw new ClayError('"sculta" needs an "end" on its own line.', line);
          let w = words.slice(1);
          let nameWord = null;
          if (w.length && /^".*"$/.test(w[0])) { nameWord = w[0]; w = w.slice(1); }
          body.push({ k: 'sculta', nameWord, words: w, code: raw.join('\n'), line });
          continue;
        }

        const assign = ASSIGN_RE.exec(text);
        if (k === 'let' || (assign && !SHAPES.includes(k) && !BLOCK_WORDS.includes(k))) {
          const rest = k === 'let' ? text.slice(words[0].length).trim() : text;
          const m = ASSIGN_RE.exec(rest);
          if (!m) throw new ClayError('This is how you create a variable:  let name = value', line);
          if (!m[2].trim()) throw new ClayError('A value is missing after "=".', line);
          if (isReserved(m[1])) throw new ClayError(`"${m[1]}" is a command word and can't be a variable name.`, line);
          body.push({ k: 'let', name: m[1], expr: m[2].trim(), line });
          continue;
        }

        if (k === 'repeat' && words.length >= 3 && ['from', 'in'].includes(kw(words[2]))) {
          // repeat i from 1 to 10 step 2   |   repeat c in ["red", "blue"]
          const varName = words[1];
          if (!isIdent(varName) || isReserved(varName)) throw new ClayError(`"${varName}" can't be used as the counter name.`, line);
          let stmt;
          if (kw(words[2]) === 'in') {
            if (words.length !== 4) throw new ClayError('This is how it works:  repeat c in ["red", "blue"]', line);
            stmt = { k: 'each', varName, list: words[3] };
          } else {
            const w = words.slice(3);
            if (w.length < 3 || kw(w[1]) !== 'to' || (w.length !== 3 && (w.length !== 5 || kw(w[3]) !== 'step'))) {
              throw new ClayError('This is how it works:  repeat i from 1 to 10   or   repeat i from 0 to 1 step 0.1', line);
            }
            stmt = { k: 'range', varName, from: w[0], to: w[2], step: w[4] || '1' };
          }
          const blk = parseBlock(['end'], line, 'repeat');
          body.push(Object.assign(stmt, { body: blk.body, line }));
          continue;
        }

        if (k === 'array') {
          // array 12 rotate 30 as k   ...   end
          let w = words.slice(1);
          if (!w.length) throw new ClayError('How many copies? For example:  array 8 rotate 45', line);
          let varName = null;
          if (w.length >= 3 && kw(w[w.length - 2]) === 'as') {
            varName = w[w.length - 1];
            if (!isIdent(varName) || isReserved(varName)) throw new ClayError(`"${varName}" can't be used as the counter name.`, line);
            w = w.slice(0, -2);
          }
          const blk = parseBlock(['end'], line, 'array');
          body.push({ k: 'array', count: w[0], words: w.slice(1), varName, body: blk.body, line });
          continue;
        }

        if (k === 'fn') {
          const m = /^([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)\s*\(([^)]*)\)\s*=(.+)$/.exec(text.slice(words[0].length).trim());
          if (!m) throw new ClayError('This is how a custom function works:  fn square(x) = x * x', line);
          const params = m[2].split(',').map((x) => x.trim()).filter(Boolean);
          for (const prm of params) if (!isIdent(prm)) throw new ClayError(`"${prm}" can't be used as a value name.`, line);
          if (FUNCS[m[1].toLowerCase()]) throw new ClayError(`"${m[1]}" already exists as a function. Pick another name.`, line);
          body.push({ k: 'fn', name: m[1], params, expr: m[3].trim(), line });
          continue;
        }

        if (k === 'repeat') {
          let w = words.slice(1);
          if (!w.length) throw new ClayError('How many times? For example:  repeat 5 as i', line);
          const count = w[0];
          w = w.slice(1);
          if (w.length && kw(w[0]) === 'times') w = w.slice(1);
          let varName = null;
          if (w.length) {
            if (kw(w[0]) !== 'as' || w.length !== 2 || !isIdent(w[1])) {
              throw new ClayError('This is how repeat works:  repeat 5 as i   (for math with spaces: repeat (n * 2) as i)', line);
            }
            varName = w[1];
            if (isReserved(varName)) throw new ClayError(`"${varName}" is a command word and can't be a variable name.`, line);
          }
          const blk = parseBlock(['end'], line, 'repeat');
          body.push({ k: 'repeat', count, varName, body: blk.body, line });
          continue;
        }

        if (k === 'if') {
          const expr = text.slice(words[0].length).trim();
          if (!expr) throw new ClayError('A condition is missing after "if", e.g.  if i > 3', line);
          const blk = parseBlock(['end', 'else'], line, 'if');
          let elseBody = [];
          if (blk.endWord === 'else') elseBody = parseBlock(['end'], line, 'if').body;
          body.push({ k: 'if', expr, body: blk.body, elseBody, line });
          continue;
        }

        if (k === 'joint') {
          // joint elbow at 0 -0.3 0   ...   end   (a group that turns around "at")
          if (words.length < 2 || kw(words[1]) in PROPS) throw new ClayError('A joint needs a name:  joint elbow at 0 1.2 0   ...   end', line);
          const blk = parseBlock(['end'], line, 'joint');
          body.push({ k: 'joint', nameWord: words[1], words: words.slice(2), body: blk.body, line });
          continue;
        }

        if (k === 'pose') {
          // pose elbow rotate -80 0 0
          if (words.length < 3) throw new ClayError('This is how pose works:  pose elbow rotate -80 0 0', line);
          body.push({ k: 'pose', nameWord: words[1], words: words.slice(2), line });
          continue;
        }

        if (k === 'smooth' || k === 'sculpt') {
          // smooth 0.1   ...   end   (blends shapes softly into each other)
          // sculpt   ...   stroke draw …   end   (the same, plus brush strokes)
          let w = words.slice(1);
          let amount = null;
          if (w.length && !(kw(w[0]) in PROPS)) { amount = w[0]; w = w.slice(1); }
          const blk = parseBlock(['end'], line, k);
          body.push({ k: 'smooth', sculpt: k === 'sculpt', amount, words: w, body: blk.body, line });
          continue;
        }

        if (k === 'stroke') {
          body.push({ k: 'stroke', words: words.slice(1), line });
          continue;
        }

        if (k === 'deform' || DEFORM_WORDS.includes(k)) {
          // deform bend 30 twist 45 taper 0.5   ...   end    (or just:  bend 30 ... end)
          const blk = parseBlock(['end'], line, words[0]);
          body.push({ k: 'deform', words: k === 'deform' ? words.slice(1) : words, body: blk.body, line });
          continue;
        }

        if (k === 'loft' || k === 'section') {
          const blk = parseBlock(['end'], line, words[0]);
          body.push({ k, words: words.slice(1), body: blk.body, line });
          continue;
        }

        if (k === 'ellipse' || k === 'rect') {
          body.push({ k: 'outline', shape: k, words: words.slice(1), line });
          continue;
        }

        if (k === 'scatter' || k === 'along') {
          if (words.length < (k === 'scatter' ? 2 : 3)) {
            throw new ClayError(k === 'scatter'
              ? 'This is how scatter works:  scatter 40 on "ground"   ...   end   (or: scatter 40 area 10 10)'
              : 'This is how along works:  along path 12 as i   ...   end   (path is a list of points)', line);
          }
          const blk = parseBlock(['end'], line, words[0]);
          body.push({ k, words: words.slice(1), body: blk.body, line });
          continue;
        }

        if (k === 'bevel' || k === 'shell' || k === 'subdivide') {
          let w = words.slice(1);
          let amount = null;
          if (w.length && !(kw(w[0]) in PROPS)) { amount = w[0]; w = w.slice(1); }
          const blk = parseBlock(['end'], line, words[0]);
          body.push({ k: 'modify', op: k, amount, words: w, body: blk.body, line });
          continue;
        }

        if (k === 'param') {
          // param height 2 from 0.5 to 5 step 0.1   (makes a slider)
          const name = words[1];
          if (!name || !isIdent(name) || words.length < 3) throw new ClayError('This is how a slider works:  param height 2 from 0.5 to 5', line);
          if (isReserved(name)) throw new ClayError(`"${name}" is a command word and can't be a slider name.`, line);
          body.push({ k: 'param', name, words: words.slice(2), line });
          continue;
        }

        if (k === 'use') {
          // use wheel radius 0.5 spokes 8 at 1 0 0
          if (words.length < 2 || !isIdent(words[1])) throw new ClayError('Which part? For example:  use wheel radius 0.5   (all parts: Help → Parts)', line);
          body.push({ k: 'use', name: words[1], words: words.slice(2), line });
          continue;
        }

        if (k === 'group') {
          const blk = parseBlock(['end'], line, 'group');
          body.push({ k: 'group', words: words.slice(1), body: blk.body, line });
          continue;
        }

        if (k === 'define') {
          const name = words[1];
          if (!name || !isIdent(name)) throw new ClayError('This is how define works:  define tree height   ...   end', line);
          if (isReserved(name) || kw(name) in PROPS) throw new ClayError(`"${name}" is already a command word. Pick another name.`, line);
          // Values may have a default:  define tree h=2 c="green"
          const params = words.slice(2).map((prm) => {
            const m = /^([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)(?:=(.+))?$/.exec(prm);
            if (!m || isReserved(m[1])) throw new ClayError(`"${prm}" can't be used as a value name.`, line);
            return { name: m[1], def: m[2] === undefined ? null : m[2] };
          });
          let seenDefault = false;
          for (const prm of params) {
            if (prm.def !== null) seenDefault = true;
            else if (seenDefault) throw new ClayError(`"${prm.name}" also needs a default value, because a value before it has one.`, line);
          }
          const blk = parseBlock(['end'], line, 'define');
          body.push({ k: 'define', name, params, body: blk.body, line });
          continue;
        }

        if (k === 'limb') {
          body.push({ k: 'limb', words: words.slice(1), line });
          continue;
        }

        if (k === 'seed') {
          const expr = text.slice(words[0].length).trim();
          if (!expr) throw new ClayError('A number is missing after "seed", e.g.  seed 42', line);
          body.push({ k: 'seed', expr, line });
          continue;
        }

        if (k in POINT_SHAPES || CSG_WORDS.includes(k)) {
          const blk = parseBlock(['end'], line, words[0]);
          body.push({ k: k in POINT_SHAPES ? 'pointshape' : 'csg', shape: k, words: words.slice(1), body: blk.body, line });
          continue;
        }

        if (k === 'mirror') {
          const axes = [false, false, false];
          let w = 1;
          while (w < words.length && /^[xyz]+$/i.test(words[w])) {
            for (const ch of words[w].toLowerCase()) axes['xyz'.indexOf(ch)] = true;
            w++;
          }
          if (!axes.some(Boolean)) throw new ClayError('Mirror along which axis? For example:  mirror x', line);
          const blk = parseBlock(['end'], line, words[0]);
          body.push({ k: 'mirror', axes, words: words.slice(w), body: blk.body, line });
          continue;
        }

        if (k === 'face' || k === 'light') {
          body.push({ k, words: words.slice(1), line });
          continue;
        }
        if (k === 'point') {
          body.push({ k: 'point', words: words.slice(1), line });
          continue;
        }

        if (k === 'color' || k === 'material' || k === 'opacity' || k === 'texture') {
          body.push({ k: 'style', words, line });
          continue;
        }

        if (SHAPES.includes(k)) {
          body.push({ k: 'shape', shape: k, words: words.slice(1), line });
          continue;
        }

        if (k === 'ellipsoid') {
          // ellipsoid 0.3 0.4 0.6 = a sphere stretched to these three radii (x y z)
          body.push({ k: 'shape', shape: 'sphere', ellipsoid: true, words: words.slice(1), line });
          continue;
        }

        if (k in PROPS) {
          throw new ClayError(`"${words[0]}" is a property and must come after a shape, e.g.  cube ${words[0]} ...`, line);
        }
        if (!isIdent(words[0])) throw new ClayError(`A line must start with a command, not with "${words[0]}".`, line);
        body.push({ k: 'call', name: words[0], words: words.slice(1), line });
      }
      if (endWords.length) {
        throw new ClayError(`The "${openWord}" in line ${openLine} is missing its "end".`, openLine);
      }
      return { body, endWord: null };
    }

    return parseBlock([], 0, '').body;
  }

  // ---------------------------------------------------------------------------
  // Colors and materials
  // ---------------------------------------------------------------------------

  // All web (CSS) color names, so Clay works the same everywhere
  const CSS_COLORS = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));
  function isCssColor(name) {
    return CSS_COLORS.has(name);
  }

  function colorFromString(s) {
    const str = String(s).trim();
    const l = str.toLowerCase();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(str)) return l;
    if (COLOR_ALIASES[l]) return COLOR_ALIASES[l];
    if (/^(rgb|hsl)\(/.test(l)) return l;
    if (/^[a-z]+$/.test(l) && isCssColor(l)) return l;
    throw new ClayError(`I don't know the color "${str}".${suggest(l, [...BASIC_COLORS, ...Object.keys(COLOR_ALIASES)])}`);
  }

  function resolveColor(args, env) {
    if (args.length === 3) {
      const [r, g, b] = args.map((a) => num(evalExpr(a, env)));
      return `rgb(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)})`;
    }
    const w = args[0];
    if (/^#/.test(w) || (/^[A-Za-zÄÖÜäöüß]+$/.test(w) && !env.has(w))) return colorFromString(w);
    const v = evalExpr(w, env);
    if (typeof v === 'string') return colorFromString(v);
    throw new ClayError('A color is a name (red), a code (#ff8800), rgb(255, 0, 0) or hsl(120).');
  }

  // texture NAME [tile size] [second color]   ·   texture none   ·   texture "C:/pictures/wood.jpg" 2
  function resolveTexture(args, env) {
    const raw = wordValue(args[0], env);
    const l = raw.toLowerCase();
    if (['none', 'off', 'keine', 'kein', 'aus'].includes(l)) {
      if (args.length > 1) throw new ClayError('"texture none" takes no more values.');
      return { name: 'none' };
    }
    const size = args.length > 1 ? num(evalExpr(args[1], env)) : null;
    if (size !== null && !(size > 0)) throw new ClayError('The tile size after the texture name must be greater than 0, e.g.  texture brick 0.5');
    if (/[./\\:]/.test(raw)) {
      if (args.length > 2) throw new ClayError('A picture texture takes no second color.');
      return { image: raw, size: size ?? 1 };
    }
    const name = TEXTURE_ALIASES[l] || l;
    const info = TEXTURE_LIST.find((t) => t[0] === name);
    if (!info && PHOTO_TEXTURES.has(l)) {
      // A photo from the texture pack: real colors, so no second color
      if (args.length > 2) throw new ClayError(`"${raw}" is a photo texture with its own colors – it takes no second color.`);
      return { photo: l, size: size ?? PHOTO_TEXTURES.get(l) };
    }
    if (!info) {
      const all = [...TEXTURES, ...PHOTO_TEXTURES.keys()];
      throw new ClayError(`There is no texture "${raw}". Patterns: ${TEXTURES.join(', ')}.${PHOTO_TEXTURES.size ? ` Photos: ${[...PHOTO_TEXTURES.keys()].join(', ')}.` : ''}${suggest(l, all)}`);
    }
    const t = { name, size: size ?? info[2] };
    if (args.length > 2) t.color2 = resolveColor([args[2]], env);
    else if (info[3]) t.color2 = info[3];
    return t;
  }

  function resolveMaterial(word, env) {
    let v = word;
    if (env.has(word)) v = env.get(word);
    const l = String(v).toLowerCase();
    const m = MATERIAL_ALIASES[l] || l;
    if (!MATERIALS.includes(m)) {
      throw new ClayError(`There is no material "${v}". Available: ${MATERIALS.join(', ')}.${suggest(l, MATERIALS)}`);
    }
    return m;
  }

  // ---------------------------------------------------------------------------
  // Geometry: matrices, rotations and distance fields.
  // Used for "on" (placing on surfaces), "aim", surface() and by the
  // editor for "smooth" blocks. Works without three.js.
  // ---------------------------------------------------------------------------

  // 4x4 matrices: 16 numbers, column by column (like three.js)
  const Mat = {
    identity: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    mul(a, b) {
      const o = new Array(16);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
      }
      return o;
    },
    // Rotation matrix (3x3, row by row) for Euler angles in degrees, order XYZ like three.js
    rot3(r) {
      const a = Math.cos(r[0] * DEG), b = Math.sin(r[0] * DEG);
      const c = Math.cos(r[1] * DEG), d = Math.sin(r[1] * DEG);
      const e = Math.cos(r[2] * DEG), f = Math.sin(r[2] * DEG);
      const ae = a * e, af = a * f, be = b * e, bf = b * f;
      return [
        [c * e, -c * f, d],
        [af + be * d, ae - bf * d, -b * c],
        [bf - ae * d, be + af * d, a * c],
      ];
    },
    compose(pos, rotDeg, scale) {
      const R = Mat.rot3(rotDeg);
      const m = Mat.identity();
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = R[r][c] * scale[c];
      m[12] = pos[0]; m[13] = pos[1]; m[14] = pos[2];
      return m;
    },
    invert(m) {
      const [n11, n21, n31, n41, n12, n22, n32, n42, n13, n23, n33, n43, n14, n24, n34, n44] = m;
      const t11 = n23 * n34 * n42 - n24 * n33 * n42 + n24 * n32 * n43 - n22 * n34 * n43 - n23 * n32 * n44 + n22 * n33 * n44;
      const t12 = n14 * n33 * n42 - n13 * n34 * n42 - n14 * n32 * n43 + n12 * n34 * n43 + n13 * n32 * n44 - n12 * n33 * n44;
      const t13 = n13 * n24 * n42 - n14 * n23 * n42 + n14 * n22 * n43 - n12 * n24 * n43 - n13 * n22 * n44 + n12 * n23 * n44;
      const t14 = n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34;
      const det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14;
      if (det === 0) return Mat.identity();
      const i = 1 / det;
      return [
        t11 * i,
        (n24 * n33 * n41 - n23 * n34 * n41 - n24 * n31 * n43 + n21 * n34 * n43 + n23 * n31 * n44 - n21 * n33 * n44) * i,
        (n22 * n34 * n41 - n24 * n32 * n41 + n24 * n31 * n42 - n21 * n34 * n42 - n22 * n31 * n44 + n21 * n32 * n44) * i,
        (n23 * n32 * n41 - n22 * n33 * n41 - n23 * n31 * n42 + n21 * n33 * n42 + n22 * n31 * n43 - n21 * n32 * n43) * i,
        t12 * i,
        (n13 * n34 * n41 - n14 * n33 * n41 + n14 * n31 * n43 - n11 * n34 * n43 - n13 * n31 * n44 + n11 * n33 * n44) * i,
        (n14 * n32 * n41 - n12 * n34 * n41 - n14 * n31 * n42 + n11 * n34 * n42 + n12 * n31 * n44 - n11 * n32 * n44) * i,
        (n12 * n33 * n41 - n13 * n32 * n41 + n13 * n31 * n42 - n11 * n33 * n42 - n12 * n31 * n43 + n11 * n32 * n43) * i,
        t13 * i,
        (n14 * n23 * n41 - n13 * n24 * n41 - n14 * n21 * n43 + n11 * n24 * n43 + n13 * n21 * n44 - n11 * n23 * n44) * i,
        (n12 * n24 * n41 - n14 * n22 * n41 + n14 * n21 * n42 - n11 * n24 * n42 - n12 * n21 * n44 + n11 * n22 * n44) * i,
        (n13 * n22 * n41 - n12 * n23 * n41 - n13 * n21 * n42 + n11 * n23 * n42 + n12 * n21 * n43 - n11 * n22 * n43) * i,
        t14 * i,
        (n13 * n24 * n31 - n14 * n23 * n31 + n14 * n21 * n33 - n11 * n24 * n33 - n13 * n21 * n34 + n11 * n23 * n34) * i,
        (n14 * n22 * n31 - n12 * n24 * n31 - n14 * n21 * n32 + n11 * n24 * n32 + n12 * n21 * n34 - n11 * n22 * n34) * i,
        (n12 * n23 * n31 - n13 * n22 * n31 + n13 * n21 * n32 - n11 * n23 * n32 - n12 * n21 * n33 + n11 * n22 * n33) * i,
      ];
    },
    point: (m, p) => [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ],
    dir: (m, v) => [
      m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
      m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
      m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
    ],
    // For normals: world -> local direction (transpose of the 3x3 part)
    dirT: (m, v) => [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[4] * v[0] + m[5] * v[1] + m[6] * v[2],
      m[8] * v[0] + m[9] * v[1] + m[10] * v[2],
    ],
  };

  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };

  // Euler angles (degrees, XYZ) from a 3x3 rotation matrix (rows)
  function eulerFrom(R) {
    const m13 = Math.max(-1, Math.min(1, R[0][2]));
    const y = Math.asin(m13);
    let x, z;
    if (Math.abs(m13) < 0.9999999) { x = Math.atan2(-R[1][2], R[2][2]); z = Math.atan2(-R[0][1], R[0][0]); } else { x = Math.atan2(R[2][1], R[1][1]); z = 0; }
    const clean = (v) => { const d = Math.round((v / DEG) * 1e6) / 1e6; return Object.is(d, -0) ? 0 : d; };
    return [clean(x), clean(y), clean(z)];
  }
  const mul3 = (A, B) => A.map((row) => [0, 1, 2].map((c) => row[0] * B[0][c] + row[1] * B[1][c] + row[2] * B[2][c]));

  // Turns one local axis (y for aim, z for text facing) towards dir. The local x axis
  // points along "alongDir" (laid onto the surface) – without it, as close as possible
  // to the world x axis (world z when dir itself points along x).
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function frameTowards(dir, alongDir, axis) {
    const d = unit(dir);
    if (!d) throw new ClayError('"aim" needs a direction that is not 0 0 0.');
    const flat = (h) => { const k = dot3(h, d); return unit([h[0] - d[0] * k, h[1] - d[1] * k, h[2] - d[2] * k]); };
    let x = alongDir ? flat(alongDir) : null;
    if (alongDir && !x) throw new ClayError('"along" must not point the same way as the surface normal.');
    if (!x) x = Math.abs(d[0]) < 0.99 ? flat([1, 0, 0]) : flat([0, 0, d[0] > 0 ? -1 : 1]);
    // Columns are where the local x, y, z axes point
    let X, Y, Z;
    if (axis === 'z') { Z = d; X = x; Y = cross3(Z, X); } else { Y = d; X = x; Z = cross3(X, Y); }
    return [[X[0], Y[0], Z[0]], [X[1], Y[1], Z[1]], [X[2], Y[2], Z[2]]];
  }
  function aimRotation(dir, rotation, alongDir = null) {
    return eulerFrom(mul3(frameTowards(dir, alongDir, 'y'), Mat.rot3(rotation)));
  }
  function combineRotation(base, extra) {
    return eulerFrom(mul3(Mat.rot3(base), Mat.rot3(extra)));
  }

  // --- Distance fields: how far is a point from the surface? (< 0 = inside) ---

  const len2 = (x, y) => Math.sqrt(x * x + y * y);
  function sdBox(x, y, z, hx, hy, hz, r) {
    const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  }
  // Cone stump around y: half height h, radius r1 at the bottom, r2 at the top
  function sdCone(x, y, z, h, r1, r2) {
    const qx = len2(x, z), qy = y;
    const k2x = r2 - r1, k2y = 2 * h;
    const cax = qx - Math.min(qx, qy < 0 ? r1 : r2), cay = Math.abs(qy) - h;
    const t = Math.max(0, Math.min(1, ((r2 - qx) * k2x + (h - qy) * k2y) / (k2x * k2x + k2y * k2y)));
    const cbx = qx - r2 + k2x * t, cby = qy - h + k2y * t;
    const s = cbx < 0 && cay < 0 ? -1 : 1;
    return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
  }
  // Signed distance to a closed 2D outline
  function sdPoly(px, py, pts) {
    let d = Infinity, s = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[j];
      const ex = bx - ax, ey = by - ay, wx = px - ax, wy = py - ay;
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
      const dx = wx - ex * t, dy = wy - ey * t;
      d = Math.min(d, dx * dx + dy * dy);
      const c1 = py >= ay, c2 = py < by, c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d);
  }
  function sdSegment(p, a, b, ra, rb) {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
    const wx = p[0] - a[0], wy = p[1] - a[1], wz = p[2] - a[2];
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey + wz * ez) / (ex * ex + ey * ey + ez * ez || 1)));
    return Math.hypot(wx - ex * t, wy - ey * t, wz - ez * t) - (ra + (rb - ra) * t);
  }

  // A limb piece with an oval cross-section: "wide" times as wide (sideways) as high
  function sdWideSegment(p, a, b, ra, rb, wa, wb) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const ee = dot3(e, e) || 1;
    const t = Math.max(0, Math.min(1, dot3(w, e) / ee));
    const q = [w[0] - e[0] * t, w[1] - e[1] * t, w[2] - e[2] * t];
    const T = unit(e) || [0, 0, 1];
    const up = Math.abs(T[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    const k = dot3(up, T);
    const N = unit([up[0] - T[0] * k, up[1] - T[1] * k, up[2] - T[2] * k]);
    const B = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
    const r = ra + (rb - ra) * t, wr = r * (wa + (wb - wa) * t);
    // past the ends (t clamped) q also points along the limb: round ends like half an ellipsoid
    const u = dot3(q, N) / r, v = dot3(q, B) / wr, along = dot3(q, T) / r;
    return (Math.hypot(u, v, along) - 1) * Math.min(r, wr);
  }

  // --- membrane: a curved skin stretched between points (wings, sails, fins, leaves) ---
  // Each edge between two points can curve inwards ("scallop", like between the fingers of a wing),
  // the middle bulges out by "sag". Built as a closed slab "depth" thick.
  function membraneMesh(n, U = 16, V = 12) {
    const pts = n.points, d = n.dims;
    const m = pts.length;
    const c = [0, 1, 2].map((a) => pts.reduce((s, q) => s + q[a], 0) / m);
    // Newell normal of the outline
    let nn = [0, 0, 0];
    for (let i = 0; i < m; i++) {
      const a = pts[i], b = pts[(i + 1) % m];
      nn[0] += (a[1] - b[1]) * (a[2] + b[2]); nn[1] += (a[2] - b[2]) * (a[0] + b[0]); nn[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    nn = unit(nn) || [0, 0, 1];
    const sag = d.sag || 0, half = (d.depth || 0.02) / 2;
    const scal = (i) => (pts[i].length > 3 ? pts[i][3] : d.scallop || 0);
    const rim = [];
    for (let i = 0; i < m; i++) {
      const a = pts[i], b = pts[(i + 1) % m], s = scal(i);
      for (let k = 0; k < U; k++) {
        const u = k / U, bow = s * Math.sin(Math.PI * u);
        const e = [0, 1, 2].map((ax) => a[ax] + (b[ax] - a[ax]) * u);
        rim.push(e.map((v, ax) => v + (c[ax] - v) * bow));
      }
    }
    const R = rim.length;
    // How far each point bulges: like a soap film pushed by air (0 at the edge, smooth inside).
    // Solved on an even grid in the plane of the membrane, so corners make no creases.
    const flat = (j, k) => { const v = j / V, e = rim[k % R]; return [0, 1, 2].map((ax) => c[ax] + (e[ax] - c[ax]) * v); };
    const h = [];
    for (let j = 0; j <= V; j++) h.push(new Float64Array(R));
    if (sag) {
      const e1 = unit(cross3(nn, Math.abs(nn[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const e2 = cross3(nn, e1);
      const to2 = (q) => { const r = [q[0] - c[0], q[1] - c[1], q[2] - c[2]]; return [dot3(r, e1), dot3(r, e2)]; };
      const poly = rim.map(to2);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const G = 64, cs = Math.max(x1 - x0, y1 - y0) / (G - 3) || 1;
      x0 -= cs; y0 -= cs;
      const inPoly = (x, y) => {
        let ins = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i], [xj, yj] = poly[j];
          if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
        }
        return ins;
      };
      const mask = new Uint8Array(G * G), g = new Float64Array(G * G);
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) mask[i + j * G] = inPoly(x0 + i * cs, y0 + j * cs) ? 1 : 0;
      // over-relaxed Gauss-Seidel for  laplace(h) = -1
      for (let it = 0; it < 350; it++) {
        for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) {
          const id = i + j * G;
          if (!mask[id]) continue;
          const nv = (g[id - 1] + g[id + 1] + g[id - G] + g[id + G] + 1) / 4;
          g[id] += 1.85 * (nv - g[id]);
        }
      }
      const sample = (q) => {
        const [x, y] = to2(q);
        const fx = Math.max(0, Math.min(G - 1.001, (x - x0) / cs)), fy = Math.max(0, Math.min(G - 1.001, (y - y0) / cs));
        const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, at = (a2, b2) => g[a2 + b2 * G];
        return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
      };
      let top = 0;
      for (let j = 0; j < V; j++) for (let k = 0; k < R; k++) { h[j][k] = sample(flat(j, k)); top = Math.max(top, h[j][k]); }
      for (const row of h) for (let k = 0; k < R; k++) row[k] /= top || 1;
    }
    const mid = (j, k) => {
      const v = j / V, e = rim[k % R], bulge = sag * h[j][k % R];
      return [0, 1, 2].map((ax) => c[ax] + (e[ax] - c[ax]) * v + nn[ax] * bulge);
    };
    const pos = [], idx = [];
    const add = (q, side) => { pos.push(q[0] + nn[0] * half * side, q[1] + nn[1] * half * side, q[2] + nn[2] * half * side); return pos.length / 3 - 1; };
    const layer = (side) => {
      const center = add(mid(0, 0), side);
      const ids = [];
      for (let j = 1; j <= V; j++) { const row = []; for (let k = 0; k < R; k++) row.push(add(mid(j, k), side)); ids.push(row); }
      const tri = (a, b, cc) => (side > 0 ? idx.push(a, b, cc) : idx.push(a, cc, b));
      for (let k = 0; k < R; k++) tri(center, ids[0][k], ids[0][(k + 1) % R]);
      for (let j = 0; j < V - 1; j++) {
        for (let k = 0; k < R; k++) {
          const a = ids[j][k], b = ids[j][(k + 1) % R], e = ids[j + 1][k], f = ids[j + 1][(k + 1) % R];
          tri(a, e, f); tri(a, f, b);
        }
      }
      return ids[V - 1];
    };
    const top = layer(1), bottom = layer(-1);
    // The thin band around the edge (own vertices, so the edge stays sharp)
    for (let k = 0; k < R; k++) {
      const k2 = (k + 1) % R;
      const q = [top[k], top[k2], bottom[k], bottom[k2]].map((i) => add([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], 0));
      idx.push(q[0], q[2], q[3], q[0], q[3], q[1]);
    }
    // Which way round the outline goes decides the side: keep the top facing +normal
    return { pos, idx, normal: nn };
  }
  function sdTriangle(p, a, b, c) {
    const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], cb = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], ac = [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
    const pa = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], pb = [p[0] - b[0], p[1] - b[1], p[2] - b[2]], pc = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    const nor = [ba[1] * ac[2] - ba[2] * ac[1], ba[2] * ac[0] - ba[0] * ac[2], ba[0] * ac[1] - ba[1] * ac[0]];
    const cr = (x, y) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    const sg = (x) => (x >= 0 ? 1 : -1);
    const inside = sg(dot3(cr(ba, nor), pa)) + sg(dot3(cr(cb, nor), pb)) + sg(dot3(cr(ac, nor), pc)) < 2;
    const seg = (e, q) => { const h = Math.max(0, Math.min(1, dot3(e, q) / (dot3(e, e) || 1))); return [e[0] * h - q[0], e[1] * h - q[1], e[2] * h - q[2]]; };
    if (inside) return Math.sqrt(Math.min(dot3(seg(ba, pa), seg(ba, pa)), dot3(seg(cb, pb), seg(cb, pb)), dot3(seg(ac, pc), seg(ac, pc))));
    const dn = dot3(nor, pa);
    return Math.sqrt((dn * dn) / (dot3(nor, nor) || 1));
  }
  function sdMembrane(n, p) {
    if (!n._sdfTris) {
      const half = { ...n, dims: { ...n.dims, depth: 0 } };
      const mm = membraneMesh(half, 4, 3);
      const P = (i) => [mm.pos[i * 3], mm.pos[i * 3 + 1], mm.pos[i * 3 + 2]];
      const tris = [];
      const nTop = (mm.idx.length / 3) / 2 | 0;
      for (let i = 0; i < nTop; i++) tris.push([P(mm.idx[i * 3]), P(mm.idx[i * 3 + 1]), P(mm.idx[i * 3 + 2])]);
      Object.defineProperty(n, '_sdfTris', { value: tris, enumerable: false });
    }
    let best = Infinity;
    for (const [a, b, c] of n._sdfTris) best = Math.min(best, sdTriangle(p, a, b, c));
    return best - (n.dims.depth || 0.02) / 2;
  }

  function sdShape(n, p) {
    const d = n.dims;
    const [x, y, z] = p;
    switch (n.shape) {
      case 'cube': case 'box': return sdBox(x, y, z, d.width / 2, d.height / 2, d.depth / 2, d.round || 0);
      case 'sphere': return Math.hypot(x, y, z) - d.radius;
      case 'gem': {
        let m = -Infinity;
        for (const nrm of GEM_NORMALS) m = Math.max(m, nrm[0] * x + nrm[1] * y + nrm[2] * z);
        return m - d.radius * 0.7946544722917661;
      }
      case 'cylinder': return sdCone(x, y, z, d.height / 2, d.radius, d.top ?? d.radius);
      case 'cone': return sdCone(x, y, z, d.height / 2, d.radius, 0);
      case 'pyramid': return sdCone(x, y, z, d.height / 2, d.width * 0.6, 0);
      case 'torus': return len2(len2(x, z) - d.radius, y) - d.tube;
      case 'capsule': {
        const a = Math.max(0, d.height / 2 - d.radius);
        return Math.hypot(x, y - Math.max(-a, Math.min(a, y)), z) - d.radius;
      }
      case 'plane': return sdBox(x, y, z, d.width / 2, 0.001, d.depth / 2, 0);
      case 'text': return sdBox(x, y, z, (d.size * 0.62 * (n.text || 'x').length) / 2, d.size / 2, d.depth / 2, 0);
      case 'lathe': return sdPoly(len2(x, z), y, n.points);
      case 'extrude': {
        const a = sdPoly(x, y, n.points), b = Math.abs(z) - d.depth / 2;
        return Math.min(Math.max(a, b), 0) + len2(Math.max(a, 0), Math.max(b, 0));
      }
      case 'pipe': {
        if (d.profile) return sdFlatPipe(n, p);
        let best = Infinity;
        const r = (q) => (q.length > 3 && !n.dims.profile ? q[3] : d.radius);
        if (n.wide) {
          for (let i = 1; i < n.points.length; i++) best = Math.min(best, sdWideSegment(p, n.points[i - 1], n.points[i], r(n.points[i - 1]), r(n.points[i]), n.wide[i - 1], n.wide[i]));
          return best;
        }
        for (let i = 1; i < n.points.length; i++) best = Math.min(best, sdSegment(p, n.points[i - 1], n.points[i], r(n.points[i - 1]), r(n.points[i])));
        return best;
      }
      case 'membrane': return sdMembrane(n, p);
      case 'mesh': {
        let f = meshFieldCache.get(n);
        if (!f) { f = meshField(n.points.flat(), n.faces.flat(), n.closed); meshFieldCache.set(n, f); }
        return f(p);
      }
      case 'loft': return loftField(n)(p);
    }
    return Math.hypot(x, y, z) - 0.5;
  }

  // Faces of the gem (an icosahedron, like in the 3D view)
  const GEM_NORMALS = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
    const out = [];
    for (let i = 0; i < f.length; i += 3) out.push(unit([0, 1, 2].map((k) => v[f[i]][k] + v[f[i + 1]][k] + v[f[i + 2]][k])));
    return out;
  })();

  // Flat strap (pipe profile w t): a thin box along every piece of the path
  function sdFlatPipe(n, p) {
    const d = n.dims, pts = n.points;
    const base = d.profile[0];
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const T = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      if (!T) continue;
      const hint = d.facing || (Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
      const k = dot3(hint, T);
      const N = unit([hint[0] - T[0] * k, hint[1] - T[1] * k, hint[2] - T[2] * k]) || [0, 1, 0];
      const B = cross3(T, N);
      const wa = a.length > 3 ? a[3] : base, wb = b.length > 3 ? b[3] : base;
      const w = (wa + wb) / 2;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const q = [p[0] - (a[0] + b[0]) / 2, p[1] - (a[1] + b[1]) / 2, p[2] - (a[2] + b[2]) / 2];
      best = Math.min(best, sdBox(dot3(q, B), dot3(q, N), dot3(q, T), w / 2, (d.profile[1] * (w / base)) / 2, len / 2 + w * 0.01, 0));
    }
    return best;
  }

  // --- Loft: the same surface the 3D view builds, measured exactly -------------------

  // A section outline with "count" evenly spaced points, counter-clockwise from +x
  function resampleLoop(points, count) {
    let pts = points.map((q) => [q[0], q[1]]);
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
      area += x1 * z2 - x2 * z1;
    }
    if (area > 0) pts.reverse();
    const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length;
    const cz = pts.reduce((a, q) => a + q[1], 0) / pts.length;
    let best = 0, bestA = Infinity;
    pts.forEach((q, i) => { const a = Math.abs(Math.atan2(q[1] - cz, q[0] - cx)); if (a < bestA) { bestA = a; best = i; } });
    pts = [...pts.slice(best), ...pts.slice(0, best)];
    const lens = [0];
    for (let i = 1; i <= pts.length; i++) {
      const [x1, z1] = pts[i - 1], [x2, z2] = pts[i % pts.length];
      lens.push(lens[i - 1] + Math.hypot(x2 - x1, z2 - z1));
    }
    const total = lens[pts.length] || 1;
    const out = [];
    let k = 0;
    for (let i = 0; i < count; i++) {
      const want = (i / count) * total;
      while (k < pts.length - 1 && lens[k + 1] < want) k++;
      const t = (want - lens[k]) / ((lens[k + 1] - lens[k]) || 1);
      const [x1, z1] = pts[k], [x2, z2] = pts[(k + 1) % pts.length];
      out.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
    }
    return out;
  }

  const ringCenter = (ring) => ring.reduce((a, v) => [a[0] + v[0] / ring.length, a[1] + v[1] / ring.length, a[2] + v[2] / ring.length], [0, 0, 0]);

  // All rings of the loft surface (Catmull-Rom between the sections; "crease" sections
  // make a sharp edge; "round" rounds the edges of both ends)
  const ringCache = new WeakMap();
  function loftRings(n) {
    if (ringCache.has(n)) return ringCache.get(n);
    const count = n.dims.segments || 48;
    const secs = n.sections;
    const rings = secs.map((sec) => {
      const m = Mat.compose(sec.position, sec.rotation, sec.scale);
      return resampleLoop(sec.points, count).map(([x, z]) => Mat.point(m, [x, 0, z]));
    });
    const sub = rings.length > 2 ? 6 : 1;
    let all = [];
    for (let r = 0; r < rings.length - 1; r++) {
      const p0 = secs[r].crease ? rings[r] : rings[Math.max(0, r - 1)];
      const p1 = rings[r], p2 = rings[r + 1];
      const p3 = secs[r + 1].crease ? rings[r + 1] : rings[Math.min(rings.length - 1, r + 2)];
      for (let st = 0; st < sub; st++) {
        const t = st / sub, t2 = t * t, t3 = t2 * t;
        all.push(p1.map((_, i) => [0, 1, 2].map((ax) => {
          const a = p0[i][ax], b = p1[i][ax], c = p2[i][ax], e = p3[i][ax];
          return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
        })));
      }
    }
    all.push(rings[rings.length - 1]);
    const r = n.dims.round || 0;
    if (r > 0 && n.dims.caps) all = roundLoftEnds(all, r);
    ringCache.set(n, all);
    return all;
  }

  // Rounded edges at both ends: the end ring shrinks by r while the rings before it
  // follow a quarter circle, so the length of the loft stays the same
  function roundLoftEnds(all, r) {
    const fillet = (rings) => {
      const end = rings[0];
      const c = ringCenter(end);
      // Direction into the loft
      const T = unit(ringCenter(rings[Math.min(rings.length - 1, 1)]).map((v, i) => v - c[i])) || [0, 1, 0];
      const keep = rings.filter((ring) => dot3(ringCenter(ring).map((v, i) => v - c[i]), T) > r * 1.01);
      const steps = 6;
      const out = [];
      for (let j = steps; j >= 0; j--) {
        const th = (j / steps) * Math.PI / 2;
        const back = r * (1 - Math.sin(th)), shrink = r * (1 - Math.cos(th));
        out.push(end.map((v) => {
          const to = unit([c[0] - v[0], c[1] - v[1], c[2] - v[2]]) || [0, 0, 0];
          const sh = Math.min(shrink, Math.hypot(c[0] - v[0], c[1] - v[1], c[2] - v[2]) * 0.95);
          return [v[0] + T[0] * back + to[0] * sh, v[1] + T[1] * back + to[1] * sh, v[2] + T[2] * back + to[2] * sh];
        }));
      }
      return [...out, ...keep];
    };
    const start = fillet(all);
    return fillet(start.reverse()).reverse();
  }

  // Triangles of the loft, the same as in the 3D view
  function loftTriangles(n) {
    const all = loftRings(n);
    const count = all[0].length;
    const pos = [];
    for (const ring of all) for (const v of ring) pos.push(v[0], v[1], v[2]);
    const idx = [];
    for (let r = 0; r < all.length - 1; r++) {
      for (let i = 0; i < count; i++) {
        const a = r * count + i, b = r * count + ((i + 1) % count), c = a + count, e = b + count;
        idx.push(a, c, b, b, c, e);
      }
    }
    const P = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
    const faceNormal = (a, b, c) => { const A = P(a), B = P(b), C = P(c); return cross3([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]); };
    // The sides point outwards: sum over all side faces of (normal · direction away from the ring's middle)
    let out = 0;
    for (let r = 0; r < all.length - 1; r++) {
      const c = ringCenter(all[r]);
      for (let i = 0; i < count; i++) {
        const t = 6 * (r * count + i);
        const nv = faceNormal(idx[t], idx[t + 1], idx[t + 2]);
        const v = P(idx[t]);
        out += dot3(nv, [v[0] - c[0], v[1] - c[1], v[2] - c[2]]);
      }
    }
    if (out < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    // Caps point away from the rest of the loft
    if (n.dims.caps) {
      for (const [ri, ni] of [[0, Math.min(1, all.length - 1)], [all.length - 1, Math.max(0, all.length - 2)]]) {
        const c = ringCenter(all[ri]);
        const inward = ringCenter(all[ni]);
        const ci = pos.length / 3;
        pos.push(c[0], c[1], c[2]);
        const tris = [];
        for (let i = 0; i < count; i++) tris.push([ci, ri * count + i, ri * count + ((i + 1) % count)]);
        let sum = [0, 0, 0];
        for (const [a, b, d] of tris) { const nv = faceNormal(a, b, d); sum = [sum[0] + nv[0], sum[1] + nv[1], sum[2] + nv[2]]; }
        const flip = dot3(sum, [c[0] - inward[0], c[1] - inward[1], c[2] - inward[2]]) < 0;
        for (const [a, b, d] of tris) if (flip) idx.push(a, d, b); else idx.push(a, b, d);
      }
    }
    return { pos, idx };
  }

  // Distance to a triangle mesh with a bounding-box tree; the sign comes from the
  // smooth (vertex) normal at the closest point
  function meshField(pos, idx, closed) {
    const T = idx.length / 3;
    const vn = new Float64Array(pos.length);
    for (let t = 0; t < T; t++) {
      const a = idx[3 * t] * 3, b = idx[3 * t + 1] * 3, c = idx[3 * t + 2] * 3;
      const e1 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
      const e2 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
      const fn = cross3(e1, e2);
      for (const v of [a, b, c]) { vn[v] += fn[0]; vn[v + 1] += fn[1]; vn[v + 2] += fn[2]; }
    }
    const order = Array.from({ length: T }, (_, i) => i);
    const cen = (t) => [0, 1, 2].map((k) => (pos[idx[3 * t] * 3 + k] + pos[idx[3 * t + 1] * 3 + k] + pos[idx[3 * t + 2] * 3 + k]) / 3);
    const cents = order.map(cen);
    const nodes = [];
    const build = (start, end) => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = start; i < end; i++) {
        const t = order[i];
        for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) {
          const x = pos[idx[3 * t + v] * 3 + k];
          if (x < lo[k]) lo[k] = x;
          if (x > hi[k]) hi[k] = x;
        }
      }
      const id = nodes.length;
      const node = { lo, hi, start, end, left: -1, right: -1 };
      nodes.push(node);
      if (end - start > 8) {
        const ax = [0, 1, 2].reduce((m, k) => (hi[k] - lo[k] > hi[m] - lo[m] ? k : m), 0);
        const part = order.slice(start, end).sort((p, q) => cents[p][ax] - cents[q][ax]);
        for (let i = start; i < end; i++) order[i] = part[i - start];
        const mid = (start + end) >> 1;
        node.left = build(start, mid);
        node.right = build(mid, end);
      }
      return id;
    };
    build(0, T);
    // Closest point on a triangle (Ericson), with the weights of the three corners
    const closest = (p, t, out) => {
      const ia = idx[3 * t] * 3, ib = idx[3 * t + 1] * 3, ic = idx[3 * t + 2] * 3;
      const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
      const abx = pos[ib] - ax, aby = pos[ib + 1] - ay, abz = pos[ib + 2] - az;
      const acx = pos[ic] - ax, acy = pos[ic + 1] - ay, acz = pos[ic + 2] - az;
      const apx = p[0] - ax, apy = p[1] - ay, apz = p[2] - az;
      const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
      let u, v, w;
      if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else {
        const bpx = p[0] - pos[ib], bpy = p[1] - pos[ib + 1], bpz = p[2] - pos[ib + 2];
        const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
        const cpx = p[0] - pos[ic], cpy = p[1] - pos[ic + 1], cpz = p[2] - pos[ic + 2];
        const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
        if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; }
        else if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; }
        else if (vc <= 0 && d1 >= 0 && d3 <= 0) { const s1 = d1 / (d1 - d3); u = 1 - s1; v = s1; w = 0; }
        else if (vb <= 0 && d2 >= 0 && d6 <= 0) { const s1 = d2 / (d2 - d6); u = 1 - s1; v = 0; w = s1; }
        else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const s1 = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - s1; w = s1; }
        else { const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; u = 1 - v - w; }
      }
      out[0] = ax + abx * v + acx * w; out[1] = ay + aby * v + acy * w; out[2] = az + abz * v + acz * w;
      out[3] = u; out[4] = v; out[5] = w;
      return (p[0] - out[0]) ** 2 + (p[1] - out[1]) ** 2 + (p[2] - out[2]) ** 2;
    };
    const tmp = new Float64Array(6), best = new Float64Array(6);
    const stack = [];
    return (p) => {
      let bestD = Infinity, bestT = -1;
      stack.length = 0;
      stack.push(0);
      while (stack.length) {
        const nd = nodes[stack.pop()];
        let bd = 0;
        for (let k = 0; k < 3; k++) {
          const e = p[k] < nd.lo[k] ? nd.lo[k] - p[k] : p[k] > nd.hi[k] ? p[k] - nd.hi[k] : 0;
          bd += e * e;
        }
        if (bd >= bestD) continue;
        if (nd.left < 0) {
          for (let i = nd.start; i < nd.end; i++) {
            const t = order[i];
            const dd = closest(p, t, tmp);
            if (dd < bestD) { bestD = dd; bestT = t; best.set(tmp); }
          }
        } else {
          stack.push(nd.left, nd.right);
        }
      }
      const dist = Math.sqrt(bestD);
      if (!closed) return dist - 0.001;
      const ia = idx[3 * bestT] * 3, ib = idx[3 * bestT + 1] * 3, ic = idx[3 * bestT + 2] * 3;
      const nx = vn[ia] * best[3] + vn[ib] * best[4] + vn[ic] * best[5];
      const ny = vn[ia + 1] * best[3] + vn[ib + 1] * best[4] + vn[ic + 1] * best[5];
      const nz = vn[ia + 2] * best[3] + vn[ib + 2] * best[4] + vn[ic + 2] * best[5];
      const side = (p[0] - best[0]) * nx + (p[1] - best[1]) * ny + (p[2] - best[2]) * nz;
      return side < 0 ? -dist : dist;
    };
  }

  const loftFieldCache = new WeakMap();
  const meshFieldCache = new WeakMap();
  function loftField(n) {
    let f = loftFieldCache.get(n);
    if (!f) {
      const { pos, idx } = loftTriangles(n);
      f = meshField(pos, idx, !!n.dims.caps);
      loftFieldCache.set(n, f);
    }
    return f;
  }

  const sminK = (a, b, k) => {
    if (k <= 0) return Math.min(a, b);
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  };

  const invCache = new WeakMap();
  function nodeInverse(n) {
    let m = invCache.get(n);
    if (!m) { m = Mat.invert(Mat.compose(n.position, n.rotation, n.scale)); invCache.set(n, m); }
    return m;
  }

  // The color of the closest part, set by sdfNode
  let fieldColor = null;

  // Distance from p (in the parent's coordinates of n) to the surface of n
  function sdfNode(n, p) {
    const q = Mat.point(nodeInverse(n), p);
    const sc = Math.min(Math.abs(n.scale[0]), Math.abs(n.scale[1]), Math.abs(n.scale[2])) || 1e-4;
    return sdfInner(n, q) * sc;
  }
  function sdfChildren(list, q, k) {
    let best = Infinity, color = null;
    for (const c of list) {
      const d = sdfNode(c, q);
      if (k > 0 && best < Infinity) {
        if (d < best) color = fieldColor;
        best = sminK(best, d, k);
      } else if (d < best) { best = d; color = fieldColor; }
    }
    fieldColor = color;
    return best;
  }
  function sdfInner(n, q) {
    switch (n.type) {
      case 'shape':
        fieldColor = n.color;
        return sdShape(n, q);
      case 'smooth':
        return smoothField(n, q);
      case 'mirror': {
        let best = sdfChildren(n.children, q, 0), color = fieldColor;
        const axes = [0, 1, 2].filter((i) => n.axes[i]);
        for (let mask = 1; mask < 1 << axes.length; mask++) {
          const m = q.slice();
          axes.forEach((ax, bit) => { if (mask & (1 << bit)) m[ax] = -m[ax]; });
          const d = sdfChildren(n.children, m, 0);
          if (d < best) { best = d; color = fieldColor; }
        }
        fieldColor = color;
        return best;
      }
      case 'csg': {
        if (n.op === 'union') return sdfChildren(n.children, q, 0);
        let a = sdfNode(n.children[0], q);
        const color = fieldColor;
        for (const c of n.children.slice(1)) {
          const d = sdfNode(c, q);
          a = n.op === 'subtract' ? Math.max(a, -d) : Math.max(a, d);
        }
        fieldColor = n.override ? n.override.color : color;
        return a;
      }
      default:
        return sdfChildren(n.children || [], q, 0);
    }
  }

  // --- Sculpting: brush strokes change the field of a sculpt block -------------------
  //   stroke draw 0.2 0.05 at x y z x y z …     builds up along the path
  //   stroke carve 0.2 0.05 at …                digs in
  //   stroke smooth 0.3 0.5 at …                evens out bumps
  //   stroke flatten 0.3 0.5 normal 0 1 0 at …  pushes towards a flat plane
  //   stroke grab 0.4 by 0 0.3 0 at x y z       pulls the surface around a point
  const BRUSHES = { draw: 'draw', add: 'draw', build: 'draw', auftragen: 'draw', carve: 'carve', dig: 'carve', graben: 'carve',
    smooth: 'smooth', soften: 'smooth', glätten: 'smooth', glaetten: 'smooth', flatten: 'flatten', abflachen: 'flatten',
    grab: 'grab', pull: 'grab', move: 'grab', ziehen: 'grab' };
  const BRUSH_NAMES = ['draw', 'carve', 'smooth', 'flatten', 'grab'];

  function readStroke(words, env) {
    if (!words.length) throw new ClayError('Which brush?  stroke draw 0.2 0.05 at 0 1 0 0.1 1 0');
    const type = BRUSHES[String(words[0]).toLowerCase()];
    if (!type) throw new ClayError(`There is no brush "${words[0]}". Brushes: ${BRUSH_NAMES.join(', ')}.${suggest(String(words[0]).toLowerCase(), BRUSH_NAMES)}`);
    const parts = { head: [] };
    let cur = 'head';
    for (const w of words.slice(1)) {
      const k = String(w).toLowerCase();
      if (k === 'at' || k === 'bei' || k === 'by' || k === 'um' || k === 'normal') { cur = { bei: 'at', um: 'by' }[k] || k; parts[cur] = []; continue; }
      const v = evalExpr(w, env);
      if (Array.isArray(v)) parts[cur].push(...v.flat().map(num)); else parts[cur].push(num(v));
    }
    const [r, strength] = parts.head;
    if (!(r > 0)) throw new ClayError(`The brush size comes first and must be greater than 0, e.g.  stroke ${type} 0.2 …`);
    const at = parts.at || [];
    if (at.length < 3 || at.length % 3) throw new ClayError('After "at" come the points of the stroke: x y z for each point.');
    const pts = [];
    for (let i = 0; i < at.length; i += 3) pts.push([at[i], at[i + 1], at[i + 2]]);
    const st = { type, r, pts };
    if (type === 'draw' || type === 'carve') st.s = strength ?? r * 0.25;
    else if (type === 'smooth' || type === 'flatten') st.s = Math.max(0, Math.min(1, strength ?? 0.5));
    if (type === 'grab') {
      if (!parts.by || parts.by.length !== 3) throw new ClayError('A grab stroke needs how far to pull:  stroke grab 0.4 by 0 0.3 0 at x y z');
      st.by = parts.by;
      st.steps = Math.max(1, Math.min(40, Math.ceil(Math.hypot(...st.by) / (r * 0.3))));
    }
    if (type === 'flatten') {
      const nrm = parts.normal && parts.normal.length === 3 ? parts.normal : [0, 1, 0];
      st.normal = unit(nrm);
    }
    // Box around everything the stroke can change (for speed)
    const pad = r + (st.by ? Math.hypot(...st.by) : 0) + (type === 'smooth' ? r * 0.4 : 0);
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let i = 0; i < 3; i++) { box[i] = Math.min(box[i], p[i] - pad); box[i + 3] = Math.max(box[i + 3], p[i] + pad); }
    if (st.by) for (let i = 0; i < 3; i++) { box[i] = Math.min(box[i], pts[0][i] + st.by[i] - pad); box[i + 3] = Math.max(box[i + 3], pts[0][i] + st.by[i] + pad); }
    st.box = box;
    return st;
  }

  const brushFall = (t) => (t >= 1 ? 0 : (1 - t * t) * (1 - t * t));
  function pathDist(pts, p) {
    let best = Infinity;
    if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1], p[2] - pts[0][2]);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const ab0 = b[0] - a[0], ab1 = b[1] - a[1], ab2 = b[2] - a[2];
      const len = ab0 * ab0 + ab1 * ab1 + ab2 * ab2;
      let t = len > 0 ? ((p[0] - a[0]) * ab0 + (p[1] - a[1]) * ab1 + (p[2] - a[2]) * ab2) / len : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(p[0] - a[0] - ab0 * t, p[1] - a[1] - ab1 * t, p[2] - a[2] - ab2 * t);
      if (d < best) best = d;
    }
    return best;
  }
  const SMOOTH_DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  // The field after the first k strokes
  function strokeField(S, p, k, noSmooth, base) {
    let add = 0;
    while (k > 0) {
      const s = S[k - 1];
      const b = s.box;
      if (p[0] < b[0] || p[0] > b[3] || p[1] < b[1] || p[1] > b[4] || p[2] < b[2] || p[2] > b[5]) { k--; continue; }
      if (s.type === 'draw' || s.type === 'carve') {
        const w = brushFall(pathDist(s.pts, p) / s.r);
        if (w > 0) add += (s.type === 'draw' ? -s.s : s.s) * w;
        k--;
        continue;
      }
      if (s.type === 'grab') {
        // A long pull is done in small steps, so the clay stretches instead of tearing off
        const c = s.pts[0];
        const n = s.steps;
        const st0 = s.by[0] / n, st1 = s.by[1] / n, st2 = s.by[2] / n;
        for (let j = n - 1; j >= 0; j--) {
          const cx = c[0] + st0 * (j + 1), cy = c[1] + st1 * (j + 1), cz = c[2] + st2 * (j + 1);
          const w = brushFall(Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz) / s.r);
          if (w > 0) p = [p[0] - st0 * w, p[1] - st1 * w, p[2] - st2 * w];
        }
        k--;
        continue;
      }
      if (s.type === 'smooth' && noSmooth) { k--; continue; }
      const w = brushFall(pathDist(s.pts, p) / s.r) * s.s;
      if (w <= 0) { k--; continue; }
      const d0 = strokeField(S, p, k - 1, noSmooth, base);
      if (s.type === 'flatten') {
        const c = s.pts[0];
        const plane = (p[0] - c[0]) * s.normal[0] + (p[1] - c[1]) * s.normal[1] + (p[2] - c[2]) * s.normal[2];
        return add + d0 + (plane - d0) * w;
      }
      // smooth: move towards the average of the neighbours (evens out bumps and dents)
      const h = s.r * 0.35;
      let sum = 0;
      for (const o of SMOOTH_DIRS) sum += strokeField(S, [p[0] + o[0] * h, p[1] + o[1] * h, p[2] + o[2] * h], k - 1, true, base);
      return add + d0 + (sum / 6 - d0) * Math.min(1, w * 1.5);
    }
    return add + base(p);
  }

  // smooth, bevel (rounded edges) and shell (hollow) share one field
  const BLUR_DIRS = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]]
    .map((v) => v.map((x) => x / Math.sqrt(3)));
  function smoothField(n, q, band = 0) {
    const raw0 = (p) => {
      let d = sdfChildren(n.children, p, n.k);
      if (n.shell) d = Math.max(d, -(d + n.shell));
      return d;
    };
    const raw = n.strokes && n.strokes.length ? (p) => {
      const d = strokeField(n.strokes, p, n.strokes.length, false, raw0);
      return d;
    } : raw0;
    let d = raw(q);
    const color = fieldColor;
    if (n.displace && Math.abs(d) < n.displace.amount * 2 + band + n.displace.size) d -= n.displace.amount * displacePattern(n.displace, q);
    if (n.blur > 0 && Math.abs(d) < n.blur * 0.75 + band) {
      // Averaging the distance around the point rounds all edges by about "blur"
      let sum = d;
      for (const o of BLUR_DIRS) sum += raw([q[0] + o[0] * n.blur, q[1] + o[1] * n.blur, q[2] + o[2] * n.blur]);
      d = sum / (BLUR_DIRS.length + 1);
    }
    fieldColor = color;
    return d;
  }

  // --- displace: real bumps in the surface of a smooth block ------------------
  //   smooth 0.05 displace 0.01 0.05 scales     (how high, how big, pattern)
  const DISPLACE = { noise: 'noise', rauschen: 'noise', bumps: 'noise', beulen: 'noise', scales: 'scales', schuppen: 'scales', cells: 'scales',
    wrinkles: 'wrinkles', falten: 'wrinkles', ridges: 'wrinkles', bark: 'bark', rinde: 'bark' };
  const DISPLACE_NAMES = ['noise', 'scales', 'wrinkles', 'bark'];
  function cells(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let f1 = 9, f2 = 9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const cx = xi + i, cy = yi + j, cz = zi + k;
      const dx = cx + hash3(cx, cy, cz) - x, dy = cy + hash3(cy, cz, cx) - y, dz = cz + hash3(cz, cx, cy) - z;
      const dd = dx * dx + dy * dy + dz * dz;
      if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
    }
    return [Math.sqrt(f1), Math.sqrt(f2)];
  }
  function displacePattern(dp, q) {
    const x = q[0] / dp.size, y = q[1] / dp.size, z = q[2] / dp.size;
    switch (dp.pattern) {
      case 'scales': {
        // raised cells with grooves in between
        const [f1, f2] = cells(x, y, z);
        const e = Math.min(1, (f2 - f1) / 0.35);
        return e * (2 - e) - 0.5;
      }
      case 'wrinkles': return 0.5 - Math.abs(noise(x, y * 3, z) * 2 - 1);
      case 'bark': return 0.5 - Math.abs(noise(x * 3, y * 0.5, z * 3) * 2 - 1) - 0.3 * noise(x * 6, y * 2, z * 6);
      default: return (noise(x, y, z) * 0.65 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.35 - 0.5) * 2;
    }
  }

  // --- Named parts and surfaces ------------------------------------------------

  function findNamed(name) {
    const key = String(name).toLowerCase();
    const list = state.named.get(key);
    if (!list || !list.length) {
      const known = [...state.named.keys()];
      throw new ClayError(`There is no part named "${name}" yet. Give a part a name with  name "${name}"  – it must come before this line.${suggest(key, known)}`);
    }
    return list[list.length - 1];
  }

  // Distance and normal in world coordinates for a registered part
  function worldField(entry) {
    // a lamp or an empty group has no surface to put things on
    if (!Number.isFinite(sdfNode(entry.node, [0, 0, 0]))) throw new ClayError(`"${entry.node.label}" has no surface (a light or an empty part), so nothing can be placed on it.`);
    const inv = entry.parentInv || (entry.parentInv = Mat.invert(entry.parentMat));
    const sc = Math.cbrt(Math.abs(
      entry.parentMat[0] * (entry.parentMat[5] * entry.parentMat[10] - entry.parentMat[9] * entry.parentMat[6])
      - entry.parentMat[4] * (entry.parentMat[1] * entry.parentMat[10] - entry.parentMat[9] * entry.parentMat[2])
      + entry.parentMat[8] * (entry.parentMat[1] * entry.parentMat[6] - entry.parentMat[5] * entry.parentMat[2]))) || 1;
    const f = (w) => sdfNode(entry.node, Mat.point(inv, w)) * sc;
    const normal = (w, e) => unit([
      f([w[0] + e, w[1], w[2]]) - f([w[0] - e, w[1], w[2]]),
      f([w[0], w[1] + e, w[2]]) - f([w[0], w[1] - e, w[2]]),
      f([w[0], w[1], w[2] + e]) - f([w[0], w[1], w[2] - e]),
    ]) || [0, 1, 0];
    return { f, normal };
  }

  // Moves a point (world) onto the closest surface point of a part
  function projectOnto(entry, w) {
    const { f, normal } = worldField(entry);
    let p = w.slice();
    const e = 1e-4 * (1 + Math.hypot(...p));
    let d = f(p);
    for (let i = 0; i < 48 && Math.abs(d) >= 1e-6; i++) {
      const nrm = normal(p, e);
      // Smaller steps when the field is rough (e.g. near edges of cut shapes)
      const step = i < 24 ? 1 : 0.5;
      p = [p[0] - nrm[0] * d * step, p[1] - nrm[1] * d * step, p[2] - nrm[2] * d * step];
      d = f(p);
    }
    return { point: p, normal: normal(p, e), miss: Math.abs(d) };
  }

  // World center of a part (center of its own coordinate system)
  function partCenter(entry) {
    return Mat.point(entry.parentMat, entry.node.position);
  }

  // surface("head", vec(0, 0, 1)): point on the surface of "head" in that direction
  function surfaceQuery(name, dir, wantNormal) {
    const entry = findNamed(name);
    const frame = state.mat || Mat.identity();
    const dWorld = unit(Mat.dir(frame, vec3(dir, wantNormal ? 'surface_normal' : 'surface')));
    if (!dWorld) throw new ClayError('The direction for surface() must not be 0 0 0.');
    const { f } = worldField(entry);
    const c = partCenter(entry);
    // March from far outside towards the center along the direction
    let t = 0;
    let far = 1;
    while (f([c[0] + dWorld[0] * far, c[1] + dWorld[1] * far, c[2] + dWorld[2] * far]) < 0 && far < 1e5) far *= 2;
    t = far;
    for (let i = 0; i < 200; i++) {
      const p = [c[0] + dWorld[0] * t, c[1] + dWorld[1] * t, c[2] + dWorld[2] * t];
      const d = f(p);
      if (Math.abs(d) < 1e-6 * (1 + far)) break;
      t -= d;
      if (t < 0) { t = 0; break; }
    }
    const hit = projectOnto(entry, [c[0] + dWorld[0] * t, c[1] + dWorld[1] * t, c[2] + dWorld[2] * t]);
    const inv = Mat.invert(frame);
    if (wantNormal) return unit(Mat.dirT(frame, hit.normal)).map((v) => Math.round(v * 1e6) / 1e6);
    return Mat.point(inv, hit.point).map((v) => Math.round(v * 1e6) / 1e6);
  }

  // "on", "offset" and "aim" turn into a final position and rotation
  function placeNode(node, props) {
    let normalLocal = null;
    if (props.on) {
      const entry = findNamed(props.on);
      const frame = state.mat || Mat.identity();
      const target = Mat.point(frame, node.position);
      const hit = projectOnto(entry, target);
      if (hit.miss > 0.01) {
        warn(`"on ${props.on}" could not find the surface exactly: the part is ${hit.miss.toFixed(3)} away from it.`, node.line);
      }
      const off = props.offset ? props.offset[0] : 0;
      const w = [hit.point[0] + hit.normal[0] * off, hit.point[1] + hit.normal[1] * off, hit.point[2] + hit.normal[2] * off];
      node.position = Mat.point(Mat.invert(frame), w).map((v) => Math.round(v * 1e6) / 1e6);
      normalLocal = unit(Mat.dirT(frame, hit.normal));
    } else if (props.offset) {
      throw new ClayError('"offset" only works together with "on", e.g.  on "head" offset 0.02');
    }
    if (props.aim) {
      let dir = props.aim;
      if (dir === 'out') {
        if (!normalLocal) throw new ClayError('"aim out" only works together with "on", e.g.  on "head" aim out');
        dir = normalLocal;
      }
      node.rotation = aimRotation(dir, node.rotation, props.along || null);
    } else if (props.along) {
      throw new ClayError('"along" only works together with "aim", e.g.  on "body" aim out along 0 0 1');
    }
  }

  // ---------------------------------------------------------------------------
  // Reading properties:  size 2 at 0 1 0 color red
  // ---------------------------------------------------------------------------

  // A name can be written as a word (name head), a text (name "head") or math (name (side + "_arm"))
  function wordValue(word, env) {
    if (isIdent(word) && !env.has(word)) return word;
    const v = evalExpr(word, env);
    if (Array.isArray(v)) throw new ClayError('A name or word is needed here, not a list.');
    return String(v);
  }

  function readProps(words, start, env, allowed) {
    const props = {};
    let i = start;
    while (i < words.length) {
      const w = words[i];
      const k = kw(w);
      if (!(k in PROPS)) {
        if (!isIdent(w) || env.has(w)) throw new ClayError(`Too many values: I don't know what to do with "${w}".`);
        throw new ClayError(`I don't know "${w}" here.${suggest(k, allowed)} Possible: ${allowed.join(', ')}`);
      }
      if (!allowed.includes(k)) throw new ClayError(`"${w}" doesn't work here. Possible: ${allowed.join(', ')}`);
      const [min, max] = PROPS[k];
      const args = [];
      i++;
      while (i < words.length && args.length < max) {
        const next = words[i];
        const nk = kw(next);
        // A property word ends the values – unless it is a user variable
        if (nk in PROPS && !env.has(next)) break;
        args.push(next);
        i++;
      }
      if (!args.length) {
        // Words that also work alone:  caps  crease
        if (min === 0) { props[k] = [1]; continue; }
        throw new ClayError(`"${w}" needs ${min === 1 ? 'a value' : min + ' values'}.`);
      }

      if (k === 'color') props.color = resolveColor(args, env);
      else if (k === 'material') props.material = resolveMaterial(args[0], env);
      else if (k === 'texture') props.texture = resolveTexture(args, env);
      else if (WORD_PROPS.includes(k)) {
        props[k] = wordValue(args[0], env);
        if (k === 'align') {
          const a = { left: 'left', links: 'left', center: 'center', centre: 'center', mitte: 'center', right: 'right', rechts: 'right' }[props.align.toLowerCase()];
          if (!a) throw new ClayError('"align" can be left, center or right.');
          props.align = a;
        }
      } else if (k === 'aim' && args.length === 1 && ['out', 'außen', 'aussen', 'raus'].includes(String(args[0]).toLowerCase())) {
        props.aim = 'out';
      } else {
        // Vectors count as several values:  at v  is the same as  at v[0] v[1] v[2]
        const vals = [];
        for (const a of args) {
          const v = evalExpr(a, env);
          if (Array.isArray(v)) vals.push(...v.map(num)); else vals.push(num(v));
        }
        if (vals.length < min || vals.length > max) {
          throw new ClayError(min === max
            ? `"${w}" needs ${min === 1 ? 'one value' : min + ' values'}${vals.length ? `, not ${vals.length}` : ''}.`
            : `"${w}" needs ${min} to ${max} values, not ${vals.length}.`);
        }
        if (min === 1 && max === 3 && vals.length === 2) throw new ClayError(`"${w}" needs 1 or 3 values, not 2.`);
        props[k] = vals;
      }
    }
    return props;
  }

  // ---------------------------------------------------------------------------
  // Parts library:  use wheel radius 0.5 spokes 8 at 1 0.5 0
  // Every part is normal Clay code. Values not given keep their default.
  // ---------------------------------------------------------------------------

  const LIBRARY = {
    dragon: { doc: 'Realistic dragon with scaly skin, wings, curved horns, teeth, claws and a long tail, facing +z (about 5 long, 3 high). Colors: skin, belly, wing, horn, eye; wings = how far the wings are raised (0 = flat, 90 = straight up)', src: `
define dragon size=1 skin="#2f5e34" belly="#c9b27a" wing="#6e2424" horn="#e8dcc0" eye="#ffb400" wings=45
  group scale size
    smooth 0.08 detail 170 displace 0.018 0.11 scales texture scales 0.15
      // body: ribcage, chest, hips, belly
      sphere 1 at 0 1.18 0.2 scale 0.44 0.5 0.75 color skin
      sphere 1 at 0 1.22 0.7 scale 0.4 0.5 0.4 color skin
      sphere 1 at 0 1.16 -0.6 scale 0.42 0.42 0.45 color skin
      sphere 1 at 0 0.86 0.15 scale 0.34 0.24 0.7 color belly
      // neck and throat
      limb from 0 1.4 0.85 to 0 1.9 1.25 to 0 2.35 1.42 to 0 2.52 1.62 radius 0.38 0.25 0.18 0.16 color skin
      limb from 0 1.12 1.0 to 0 1.72 1.45 to 0 2.22 1.62 radius 0.22 0.15 0.11 color belly
      // head: skull, brows, cheeks, snout, lower jaw
      sphere 1 at 0 2.6 1.75 scale 0.22 0.2 0.26 color skin
      mirror x
        sphere 1 at 0.11 2.71 1.9 scale 0.07 0.05 0.13 color skin
        sphere 1 at 0.13 2.5 1.78 scale 0.08 0.1 0.13 color skin
      end
      limb from 0 2.6 1.85 to 0 2.53 2.3 radius 0.16 0.095 color skin
      limb from 0 2.42 1.72 to 0 2.38 2.22 radius 0.11 0.065 color belly
      // tail: long, thin at the end, swings to the side
      limb from 0 1.15 -0.95 to 0.12 0.9 -1.7 to 0.45 0.55 -2.4 to 0.85 0.35 -3.0 to 1.0 0.3 -3.5 radius 0.36 0.03 wide 1.25 1.4 color skin
      mirror x
        // front leg: upper arm, forearm, foot
        limb from 0.33 1.15 0.75 to 0.4 0.68 0.86 radius 0.19 0.13 color skin
        limb from 0.4 0.68 0.86 to 0.38 0.14 0.8 radius 0.12 0.08 color skin
        sphere 1 at 0.38 0.08 0.92 scale 0.12 0.08 0.18 color skin
        // hind leg: haunch, thigh, shin, ankle, foot
        sphere 1 at 0.3 1.0 -0.55 scale 0.2 0.38 0.38 color skin
        limb from 0.35 1.15 -0.6 to 0.45 0.7 -0.3 radius 0.3 0.16 color skin
        limb from 0.45 0.7 -0.3 to 0.42 0.35 -0.72 radius 0.13 0.09 color skin
        limb from 0.42 0.35 -0.72 to 0.42 0.1 -0.6 radius 0.09 0.08 color skin
        sphere 1 at 0.42 0.07 -0.46 scale 0.13 0.08 0.2 color skin
      end
    end
    mirror x
      // claws
      repeat c in [-1, 0, 1]
        limb from (0.38 + c * 0.07) 0.1 (1.04 - abs(c) * 0.03) to (0.38 + c * 0.09) 0.02 (1.14 - abs(c) * 0.03) radius 0.03 0.006 color horn
        limb from (0.42 + c * 0.08) 0.1 (-0.3 - abs(c) * 0.03) to (0.42 + c * 0.1) 0.02 (-0.2 - abs(c) * 0.03) radius 0.034 0.006 color horn
      end
      // horns curving back, small horns on the cheeks
      limb from 0.11 2.74 1.65 to 0.19 2.95 1.38 to 0.21 3.0 1.05 radius 0.065 0.012 color horn
      limb from 0.19 2.58 1.62 to 0.33 2.62 1.4 to 0.36 2.68 1.25 radius 0.04 0.008 color horn
      // eye with a slit pupil, nostril, teeth
      sphere 0.045 at 0.15 2.66 1.96 color eye material glow
      sphere 0.03 at 0.175 2.665 1.98 scale 0.35 1 0.35 color black material shiny
      sphere 0.022 at 0.055 2.57 2.33 color #101010
      repeat 6 as i
        cone 0.013 0.055 at 0.085 2.45 (1.86 + i * 0.065) rotate 180 0 0 color horn
      end
    end
    // spikes along the neck, back and tail
    repeat p in [[2.62, 1.55, 0.09], [2.42, 1.4, 0.11], [2.18, 1.3, 0.13], [1.92, 1.12, 0.15], [1.7, 0.85, 0.17], [1.66, 0.45, 0.18], [1.66, 0.05, 0.18], [1.6, -0.35, 0.17], [1.52, -0.75, 0.15], [1.28, -1.25, 0.13], [1.05, -1.75, 0.11], [0.82, -2.25, 0.09], [0.62, -2.75, 0.07], [0.5, -3.2, 0.05]]
      let x = if(p[1] < -1.5, (p[1] + 1.5) * -0.35, 0)
      cone (p[2] * 0.5) (p[2] * 1.5) at x (p[0] + 0.1 + p[2] * 0.5) p[1] rotate -25 0 0 color horn
    end
    // wings: membrane with finger bones, raised by "wings" degrees
    mirror x
      group at 0.32 1.62 0.45 rotate 0 0 wings
        group rotate 90 0 0 scale 1.9
          // the skin curves in between the finger tips and bulges a little
          membrane depth 0.012 sag -0.03 color wing
            point 0 0.15 0
            point 0.5 0.3 0 0
            point 1.7 0.1 0 0.22
            point 1.5 -0.5 0 0.28
            point 1.15 -0.9 0 0.3
            point 0.6 -1.0 0 0.22
            point 0 -0.75 0 0
          end
          limb from 0 0.15 0 to 0.5 0.3 0 to 1.7 0.1 0 radius 0.045 0.025 0.012 color skin
          repeat q in [[1.5, -0.5], [1.15, -0.9], [0.6, -1.0]]
            limb from 0.5 0.3 0 to (q[0]) (q[1]) 0 radius 0.022 0.008 color skin
          end
          limb from 1.7 0.1 0 to 1.78 0.18 0 radius 0.012 0.003 color horn
        end
      end
    end
  end
end
` },
    animal: { doc: 'Any realistic four-legged animal, sizes in meters, facing +z: length (body), height (at the shoulder), body (thickness, 1 = normal), neck, head, snout (1 = normal), ear (0 none, 1 pointy, 2 floppy), tail, curl (tail angle, negative = hanging), hoof 1. Colors: skin, belly, dark, eye', src: `
define animal length=0.75 height=0.58 body=1 neck=1 head=1 snout=1 ear=2 tail=1 curl=35 hoof=0 skin="#c8954f" belly="#e2c08a" dark="#3a2414" eye="#1a1008"
  let u = height
  let l = length
  let g = body
  let hy = u * (1.0 + 0.32 * neck)
  let hz = l * (0.47 + 0.12 * neck) + u * 0.06
  let hs = u * 0.155 * head
  smooth (u * 0.07) detail 140
    // body: ribcage, chest, waist, hips
    sphere 1 at 0 (u * 0.77) (l * 0.12) scale (u * 0.2 * g) (u * 0.25 * g) (l * 0.36) color skin
    sphere 1 at 0 (u * 0.74) (l * 0.34) scale (u * 0.19 * g) (u * 0.25 * g) (l * 0.17) color skin
    sphere 1 at 0 (u * 0.62) (l * 0.12) scale (u * 0.15 * g) (u * 0.1 * g) (l * 0.26) color belly
    sphere 1 at 0 (u * 0.82) (-l * 0.15) scale (u * 0.16 * g) (u * 0.16 * g) (l * 0.26) color skin
    sphere 1 at 0 (u * 0.86) (-l * 0.36) scale (u * 0.18 * g) (u * 0.18 * g) (l * 0.17) color skin
    // neck
    limb from 0 (u * 0.86) (l * 0.38) to 0 (hy - hs * 0.3) (hz - hs * 0.4) radius (u * 0.15 * g) (hs * 0.72) color skin
    // head: skull, cheeks, muzzle, lower jaw
    sphere 1 at 0 hy hz scale (hs * 0.95) (hs * 0.9) (hs * 1.1) color skin
    mirror x
      sphere 1 at (hs * 0.5) (hy - hs * 0.35) (hz + hs * 0.35) scale (hs * 0.48) (hs * 0.55) (hs * 0.7) color skin
    end
    limb from 0 (hy - hs * 0.15) (hz + hs * 0.6) to 0 (hy - hs * 0.35) (hz + hs * (0.7 + 1.5 * snout)) radius (hs * 0.55) (hs * 0.4) color skin
    limb from 0 (hy - hs * 0.7) (hz + hs * 0.3) to 0 (hy - hs * 0.75) (hz + hs * (0.55 + 1.4 * snout)) radius (hs * 0.36) (hs * 0.28) color belly
    // legs: shoulder, forearm, wrist, paw – and thigh, gaskin, hock, paw
    mirror x
      let fx = u * 0.11 * g
      let fz = l * 0.38
      limb from fx (u * 0.82) (fz + l * 0.02) to fx (u * 0.52) (fz - l * 0.05) radius (u * 0.09 * g) (u * 0.06) color skin
      limb from fx (u * 0.52) (fz - l * 0.05) to fx (u * 0.12) (fz - l * 0.03) radius (u * 0.052) (u * 0.038) color skin
      limb from fx (u * 0.12) (fz - l * 0.03) to fx (u * 0.05) fz radius (u * 0.038) (u * 0.042) color skin
      let bx = u * 0.13 * g
      let bz = -l * 0.36
      limb from bx (u * 0.86) bz to bx (u * 0.55) (bz + l * 0.11) radius (u * 0.13 * g) (u * 0.07) color skin
      limb from bx (u * 0.56) (bz + l * 0.11) to bx (u * 0.28) (bz - l * 0.07) radius (u * 0.065) (u * 0.04) color skin
      limb from bx (u * 0.28) (bz - l * 0.07) to bx (u * 0.07) (bz - l * 0.04) radius (u * 0.038) (u * 0.036) color skin
      if not hoof
        sphere 1 at fx (u * 0.04) (fz + u * 0.03) scale (u * 0.055) (u * 0.045) (u * 0.075) color skin
        sphere 1 at bx (u * 0.04) (bz - l * 0.02 + u * 0.03) scale (u * 0.055) (u * 0.045) (u * 0.075) color skin
      end
    end
    // tail
    limb from 0 (u * 0.93) (-l * 0.5) to 0 (u * (0.93 + sin(curl) * 0.22 * tail)) (-l * 0.5 - u * cos(curl) * 0.28 * tail) to 0 (u * (0.93 + sin(curl) * 0.3 * tail - 0.12 * tail)) (-l * 0.5 - u * cos(curl) * 0.52 * tail) radius (u * 0.045) (u * 0.032) (u * 0.014) color skin
  end
  // hooves
  if hoof
    mirror x
      cylinder radius (u * 0.05) top (u * 0.042) height (u * 0.06) at (u * 0.11 * body) (u * 0.03) (l * 0.38) color dark material matte
      cylinder radius (u * 0.05) top (u * 0.042) height (u * 0.06) at (u * 0.13 * body) (u * 0.03) (-l * 0.4) color dark material matte
    end
  end
  // nose, eyes, ears
  sphere (hs * 0.24) at 0 (hy - hs * 0.22) (hz + hs * (0.75 + 1.5 * snout + 0.3)) scale 1.25 0.9 0.9 color dark material shiny
  mirror x
    sphere (hs * 0.15) at (hs * 0.48) (hy + hs * 0.12) (hz + hs * 0.8) color eye material shiny
    if ear == 1
      cone (hs * 0.36) (hs * 0.85) at (hs * 0.5) (hy + hs * 0.95) (hz - hs * 0.15) rotate -10 0 -14 scale 1 1 0.45 color skin
    end
    if ear == 2
      sphere 1 at (hs * 0.88) (hy - hs * 0.15) (hz - hs * 0.05) rotate 0 0 -12 scale (hs * 0.13) (hs * 0.62) (hs * 0.4) color dark
    end
  end
end
` },
    dog: { doc: 'Realistic dog (Labrador, 0.57 m at the shoulder) with floppy ears, facing +z. Colors: skin, belly, dark (nose), ear; size scales it', src: `
define dog size=1 skin="#d4a15a" belly="#e8c58e" dark="#2a1a10" ear="#c08c48"
  group scale size
    smooth 0.04 detail 150 texture noise 0.08
      // body: ribcage, chest, loin, rump, belly
      ellipsoid 0.15 0.16 0.24 at 0 0.45 0.1 color skin
      ellipsoid 0.13 0.16 0.12 at 0 0.43 0.28 color skin
      ellipsoid 0.12 0.12 0.18 at 0 0.47 -0.13 color skin
      ellipsoid 0.13 0.13 0.13 at 0 0.48 -0.28 color skin
      ellipsoid 0.11 0.06 0.2 at 0 0.33 0.08 color belly
      // neck and head
      limb from 0 0.5 0.28 to 0 0.62 0.4 radius 0.1 0.072 color skin
      ellipsoid 0.075 0.075 0.088 at 0 0.67 0.44 color skin
      mirror x
        ellipsoid 0.05 0.055 0.06 at 0.045 0.635 0.475 color skin
      end
      limb from 0 0.655 0.49 to 0 0.64 0.6 radius 0.05 0.042 color skin
      limb from 0 0.605 0.47 to 0 0.605 0.58 radius 0.034 0.028 color belly
      mirror x
        // front leg: upper arm, forearm, wrist, paw
        limb from 0.09 0.52 0.27 to 0.088 0.32 0.23 radius 0.062 0.045 color skin
        limb from 0.088 0.32 0.23 to 0.082 0.08 0.245 radius 0.036 0.028 color skin
        limb from 0.082 0.08 0.245 to 0.082 0.03 0.265 radius 0.027 0.03 color skin
        ellipsoid 0.033 0.022 0.044 at 0.082 0.022 0.28 color skin
        // hind leg: thigh, gaskin, hock, paw
        limb from 0.09 0.5 -0.28 to 0.1 0.32 -0.19 radius 0.085 0.05 color skin
        limb from 0.1 0.32 -0.19 to 0.09 0.15 -0.3 radius 0.042 0.026 color skin
        limb from 0.09 0.15 -0.3 to 0.085 0.04 -0.28 radius 0.025 0.026 color skin
        ellipsoid 0.033 0.022 0.044 at 0.085 0.022 -0.26 color skin
      end
      // tail hangs down in a soft curve
      limb from 0 0.53 -0.38 to 0 0.47 -0.5 to 0 0.34 -0.56 radius 0.036 0.026 0.012 color skin
    end
    // floppy ears, nose, eyes
    mirror x
      ellipsoid 0.016 0.065 0.042 at 0.078 0.635 0.43 rotate 8 0 -10 color ear
      sphere 0.012 at 0.036 0.687 0.515 color #120a05 material shiny
    end
    ellipsoid 0.023 0.017 0.016 at 0 0.655 0.635 color dark material shiny
  end
end
` },
    cat: { doc: 'Realistic cat (0.25 m at the shoulder) with whiskers, slit pupils and a raised tail, facing +z. Colors: skin, belly, dark, eye, pink (ears, nose); size scales it', src: `
define cat size=1 skin="#d08a4a" belly="#f2dcc0" dark="#3a2414" eye="#9ab02a" pink="#e8a0a0"
  group scale size
    smooth 0.02 detail 150 texture noise 0.05
      // body
      ellipsoid 0.072 0.08 0.13 at 0 0.2 0.04 color skin
      ellipsoid 0.066 0.076 0.07 at 0 0.19 0.13 color skin
      ellipsoid 0.072 0.075 0.085 at 0 0.205 -0.12 color skin
      ellipsoid 0.058 0.045 0.12 at 0 0.145 0 color belly
      // neck and round head with a short muzzle
      limb from 0 0.22 0.14 to 0 0.27 0.185 radius 0.05 0.04 color skin
      ellipsoid 0.05 0.045 0.047 at 0 0.29 0.2 color skin
      mirror x
        ellipsoid 0.03 0.03 0.03 at 0.025 0.275 0.222 color skin
        ellipsoid 0.014 0.012 0.012 at 0.012 0.268 0.247 color belly
      end
      ellipsoid 0.015 0.01 0.012 at 0 0.256 0.238 color belly
      mirror x
        // front leg
        limb from 0.04 0.2 0.13 to 0.038 0.11 0.12 radius 0.028 0.02 color skin
        limb from 0.038 0.11 0.12 to 0.036 0.025 0.125 radius 0.018 0.014 color skin
        ellipsoid 0.016 0.012 0.02 at 0.036 0.012 0.135 color skin
        // hind leg
        limb from 0.045 0.2 -0.13 to 0.048 0.12 -0.08 radius 0.042 0.022 color skin
        limb from 0.048 0.12 -0.08 to 0.044 0.06 -0.15 radius 0.018 0.012 color skin
        limb from 0.044 0.06 -0.15 to 0.04 0.015 -0.13 radius 0.012 0.013 color skin
        ellipsoid 0.016 0.012 0.02 at 0.04 0.012 -0.118 color skin
      end
      // tail curving up
      limb from 0 0.22 -0.19 to 0 0.2 -0.28 to 0 0.26 -0.36 to 0 0.36 -0.38 radius 0.019 0.012 color skin
    end
    // ears with pink inside, eyes with slit pupils, nose, whiskers
    mirror x
      cone 0.022 0.045 at 0.03 0.33 0.195 rotate -5 0 -18 scale 1 1 0.5 color skin
      cone 0.014 0.03 at 0.0305 0.327 0.2 rotate -5 0 -18 scale 1 1 0.35 color pink
      ellipsoid 0.012 0.011 0.006 at 0.021 0.299 0.238 color eye material shiny
      ellipsoid 0.003 0.009 0.004 at 0.022 0.299 0.242 color black material shiny
      repeat i in [-1, 0, 1]
        limb from 0.014 0.268 0.255 to 0.085 (0.266 + i * 0.012) 0.255 radius 0.0015 0.0006 color #f4f4f4
      end
    end
    ellipsoid 0.008 0.005 0.004 at 0 0.282 0.249 color pink
  end
end
` },
    person: { doc: 'A standing person, facing +z. height in meters (1.75); colors skin, shirt, pants, shoes, hair', src: `
define person height=1.75 skin="#e0ac88" shirt="#3a5f8a" pants="#2e2e38" shoes="#1e1e1e" hair="#3a2414"
  group scale (height / 1.75)
    smooth 0.04 detail 150
      // torso: chest, waist, hips
      ellipsoid 0.17 0.2 0.11 at 0 1.32 0 color shirt
      ellipsoid 0.14 0.14 0.095 at 0 1.08 0 color shirt
      ellipsoid 0.165 0.12 0.11 at 0 0.93 0 color pants
      // neck and head
      limb from 0 1.48 0 to 0 1.58 0.01 radius 0.055 0.05 color skin
      ellipsoid 0.085 0.11 0.1 at 0 1.68 0.01 color skin
      ellipsoid 0.06 0.05 0.06 at 0 1.6 0.04 color skin
      ellipsoid 0.016 0.025 0.02 at 0 1.66 0.105 color skin
      mirror x
        // arm: shoulder, upper arm, forearm, hand
        ellipsoid 0.055 0.05 0.055 at 0.165 1.44 0 color shirt
        limb from 0.19 1.42 0 to 0.235 1.15 -0.02 radius 0.048 0.04 color shirt
        limb from 0.24 1.15 -0.02 to 0.26 0.9 0.03 radius 0.038 0.03 color skin
        ellipsoid 0.022 0.05 0.035 at 0.265 0.84 0.04 color skin
        // leg: thigh, shin, shoe
        limb from 0.09 0.9 0 to 0.1 0.5 0.01 radius 0.085 0.055 color pants
        limb from 0.1 0.5 0.01 to 0.1 0.09 -0.01 radius 0.052 0.04 color pants
        limb from 0.1 0.05 -0.03 to 0.1 0.04 0.13 radius 0.045 0.04 color shoes
      end
    end
    // hair, eyes, ears
    ellipsoid 0.09 0.07 0.1 at 0 1.75 -0.005 color hair
    mirror x
      sphere 0.012 at 0.032 1.69 0.095 color #2a1a10 material shiny
      ellipsoid 0.012 0.025 0.018 at 0.085 1.68 0 color skin
    end
  end
end
` },
    bird: { doc: 'Small songbird (robin, about 0.2 m high), facing +z. Colors: body, belly, wing, beak; size scales it', src: `
define bird size=1 body="#c8442a" belly="#e8a060" wing="#5a2a1a" beak="#e8b020"
  group scale size
    smooth 0.01 detail 120
      ellipsoid 0.05 0.045 0.07 at 0 0.12 0 rotate -15 0 0 color body
      ellipsoid 0.04 0.035 0.05 at 0 0.105 0.02 color belly
      ellipsoid 0.032 0.032 0.034 at 0 0.17 0.055 color body
    end
    cone 0.012 0.03 at 0 0.165 0.1 rotate 90 0 0 color beak
    mirror x
      sphere 0.006 at 0.022 0.178 0.075 color black material shiny
      ellipsoid 0.012 0.03 0.065 at 0.045 0.13 -0.015 rotate -20 0 0 color wing
      limb from 0.012 0.085 0.0 to 0.013 0.04 0.005 to 0.012 0.01 0.0 radius 0.004 0.003 color beak
      limb from 0.012 0.01 0.0 to 0.012 0.005 0.02 radius 0.002 0.0015 color beak
    end
    ellipsoid 0.03 0.006 0.06 at 0 0.1 -0.09 rotate -25 0 0 color wing
  end
end
` },
    fish: { doc: 'Fish with scales and fins, swimming along +z (0.4 m long, its middle at y = 0.3). Colors: body, belly, fin; size scales it', src: `
define fish size=1 body="#3a7ab0" belly="#e8eef2" fin="#2a5a88"
  group scale size
    smooth 0.02 detail 120 texture scales 0.02
      ellipsoid 0.05 0.09 0.2 at 0 0.3 0 color body
      ellipsoid 0.04 0.05 0.16 at 0 0.25 0.01 color belly
      limb from 0 0.3 -0.15 to 0 0.3 -0.24 radius 0.035 0.012 color body
    end
    // tail fin, top fin, side fins, eyes, mouth
    extrude depth 0.006 at 0 0.3 -0.24 rotate 0 90 0 color fin
      point 0 0
      point 0.12 0.08
      point 0.1 0
      point 0.12 -0.08
    end
    extrude depth 0.006 at 0 0.37 0 rotate 0 90 0 color fin
      point 0.08 0
      point -0.05 0.07
      point -0.1 0.02
    end
    mirror x
      ellipsoid 0.004 0.02 0.04 at 0.045 0.26 0.07 rotate 20 30 0 color fin
      sphere 0.016 at 0.035 0.33 0.13 color white material shiny
      sphere 0.009 at 0.045 0.33 0.135 color black material shiny
    end
    ellipsoid 0.012 0.008 0.006 at 0 0.29 0.198 color #803040
  end
end
` },
    snake: { doc: 'Snake lying in an S-curve with its head raised, facing +z. length in meters (2); colors skin, belly, tongue', src: `
define snake length=2 skin="#5a7a2a" belly="#d8c890" tongue="#c02020"
  group scale (length / 2)
    smooth 0.015 detail 140 texture scales 0.02
      // body: an S-curve on the ground, the front part rises up
      pipe radius 0.04 color skin
        repeat 40 as i
          let t = i / 39
          let y = 0.042 + max(0, t - 0.8) * 1.1
          point (sin(t * 540) * 0.25 * (1.1 - t)) y (t * 1.6 - 0.9) (0.008 + sin(min(1, t * 1.6) * 90) * 0.037)
        end
      end
      ellipsoid 0.038 0.026 0.058 at 0 0.27 0.73 rotate 10 0 0 color skin
    end
    mirror x
      sphere 0.008 at 0.026 0.285 0.76 color #e0c020 material shiny
    end
    limb from 0 0.262 0.785 to 0 0.258 0.82 radius 0.003 0.002 color tongue
  end
end
` },
    spider: { doc: 'Spider with eight bent legs (about 0.3 m wide). Colors: body, marks; size scales it', src: `
define spider size=1 body="#2a2420" marks="#c04020"
  group scale size
    smooth 0.01 detail 120
      ellipsoid 0.05 0.04 0.06 at 0 0.08 -0.06 color body
      ellipsoid 0.03 0.022 0.035 at 0 0.065 0.02 color body
    end
    ellipsoid 0.02 0.008 0.02 at 0 0.12 -0.07 color marks
    mirror x
      repeat i in [0, 1, 2, 3]
        let a = 50 - i * 32
        let dx = sin(a + 90) * 0.0
        limb from 0.02 0.065 (0.03 - i * 0.012) to (0.02 + cos(a) * 0.07) 0.12 (0.03 - i * 0.012 + sin(a) * 0.07) to (0.02 + cos(a) * 0.13) 0.0 (0.03 - i * 0.012 + sin(a) * 0.13) radius 0.006 0.003 color body
      end
      sphere 0.005 at 0.008 0.075 0.052 color #c02020 material shiny
    end
  end
end
` },
    car: { doc: 'Car about 4.3 m long with wheels, windows and lights, facing +z. Colors: paint, tint (windows), trim', src: `
define car paint="#b02020" tint="#1a2530" trim="#202020"
  // a car about 4.3 long, facing +z
  smooth 0.06 detail 120
    box 1.75 0.5 4.2 round 0.18 at 0 0.55 0 color paint material shiny
    ellipsoid 0.86 0.2 0.6 at 0 0.66 1.55 color paint material shiny
  end
  // cabin: glass all around, roof and pillars in the paint color
  box 1.55 0.34 1.9 round 0.14 at 0 0.93 -0.3 color tint material glass
  box 1.5 0.06 1.35 round 0.03 at 0 1.1 -0.38 color paint material shiny
  mirror x
    box 0.06 0.34 0.08 at 0.72 0.93 0.55 rotate -30 0 0 color paint material shiny
    // wheels, lights, mirrors
    use wheel radius 0.34 width 0.24 at 0.8 0.34 1.3
    use wheel radius 0.34 width 0.24 at 0.8 0.34 -1.35
    ellipsoid 0.16 0.06 0.03 at 0.62 0.62 2.08 color #f4f0d0 material glow
    ellipsoid 0.16 0.05 0.03 at 0.65 0.66 -2.08 color #ff2020 material glow
    ellipsoid 0.06 0.04 0.08 at 0.86 0.92 0.6 color paint material shiny
  end
  box 1.0 0.12 0.04 at 0 0.42 2.1 color trim
  box 1.6 0.1 0.06 at 0 0.35 -2.08 color trim
end
` },
    airplane: { doc: 'Small propeller airplane about 8 m long, facing +z. Colors: paint, stripe, tint (cockpit)', src: `
define airplane paint="#f2f2f2" stripe="#1a4a9a" tint="#1a2530"
  // small airplane about 8 long, facing +z
  smooth 0.08 detail 120
    limb from 0 1.5 3.6 to 0 1.55 2 to 0 1.6 -1 to 0 1.9 -4.2 radius 0.25 0.65 0.6 0.12 color paint
  end
  ellipsoid 0.45 0.32 0.9 at 0 2.05 1.4 color tint material glass
  // wings, tail, propeller, wheels
  mirror x
    extrude depth 0.12 at 0 1.4 0.6 rotate 90 0 0 color paint
      point 0 0.7
      point 4.6 0.2
      point 4.6 -0.6
      point 0 -0.9
    end
    box 0.6 0.13 0.25 at 3.8 1.41 0 color stripe
    extrude depth 0.06 at 0 1.9 -3.8 rotate 90 0 0 color paint
      point 0 0.5
      point 1.5 -0.1
      point 1.5 -0.5
      point 0 -0.6
    end
    limb from 0.6 1.3 1.1 to 0.8 0.35 1.1 radius 0.05 0.04 color #808080
    use wheel radius 0.22 width 0.12 at 0.82 0.22 1.1
  end
  extrude depth 0.06 at 0 1.9 -3.6 rotate 0 90 0 color stripe
    point 0.6 0
    point -0.6 1.4
    point -1.1 1.4
    point -0.8 0
  end
  sphere 0.2 at 0 1.5 3.75 color #303030 material metal
  repeat i in [0, 120, 240]
    box 0.12 1.3 0.04 at 0 1.5 3.85 rotate 0 0 i color #303030 material metal
  end
end
` },
    boat: { doc: 'Sailing boat about 6 m long with deck, cabin, mast and two sails, facing +z. Colors: paint (cabin), hull, deck', src: `
define boat paint="#f0f0f0" hull="#1a3a6a" deck="#b08050"
  // a small sailing boat about 6 long, facing +z
  subtract
    smooth 0.1 detail 120
      ellipsoid 1.1 0.9 3.0 at 0 0.6 0 color hull
      limb from 0 0.6 2 to 0 0.6 3.1 radius 0.6 0.05 color hull
    end
    box 4 2 8 at 0 1.85 0
  end
  box 1.9 0.06 5.2 round 0.03 at 0 0.82 -0.1 color deck texture planks 0.3
  box 1.1 0.5 1.4 round 0.08 at 0 1.1 -1.0 color paint
  cylinder 0.06 6 at 0 3.8 0.5 color #c0a070
  extrude depth 0.02 at 0 1.1 0.55 rotate 0 90 0 color white
    point 0 0
    point 0 5.2
    point -2.2 0
  end
  extrude depth 0.02 at 0 1.4 0.65 rotate 0 -90 0 color white
    point 0 0
    point 0 4.6
    point -2.4 0
  end
end
` },
    flower: { doc: 'Flower on a stem. height in meters (0.5), count = number of petals; colors petals, center, stem', src: `
define flower height=0.5 petals="#e04070" center="#f0c020" stem="#3a7a2a" count=10
  limb from 0 0 0 to 0.02 (height * 0.5) 0 to 0 height 0.02 radius 0.008 0.006 color stem
  ellipsoid 0.05 0.008 0.02 at 0.04 (height * 0.4) 0 rotate 0 0 25 color stem
  group at 0 height 0.02 rotate 20 0 0
    sphere 0.022 at 0 0.01 0 scale 1 0.6 1 color center texture dots 0.01 #a06010
    repeat count as i
      ellipsoid 0.045 0.006 0.018 at (cos(i * 360 / count) * 0.045) 0.005 (sin(i * 360 / count) * 0.045) rotate 0 (-i * 360 / count) 10 color petals
    end
  end
end
` },
    cactus: { doc: 'Cactus with two arms, spines and a flower on top. height in meters (1.6); colors skin, spines', src: `
define cactus height=1.6 skin="#4a7a3a" spines="#f0e8c0"
  smooth 0.05 detail 120
    limb from 0 0 0 to 0 (height * 0.6) 0 to 0 height 0 radius 0.2 0.19 0.15 color skin
    limb from 0 (height * 0.42) 0 to 0.32 (height * 0.45) 0 to 0.36 (height * 0.75) 0 radius 0.1 0.09 0.08 color skin
    limb from 0 (height * 0.55) 0 to -0.28 (height * 0.56) 0 to -0.3 (height * 0.8) 0 radius 0.09 0.08 0.07 color skin
  end
  seed 2
  repeat 70 as i
    let a = random(0, 360)
    let y = random(0.05, height * 0.98)
    let r = 0.2 - y / height * 0.05
    cone 0.006 0.04 at (cos(a) * r) y (sin(a) * r) rotate 0 (-a) -90 color spines
  end
  sphere 0.05 at 0 (height + 0.03) 0 color #e04060
end
` },
    horse: { doc: 'Realistic horse with mane, tail and hooves (about 1.6 m at the withers), facing +z. Colors: skin, dark (mane, tail), hoof, white (blaze); size scales it', src: `
define horse size=1 skin="#6e3b1e" dark="#2a1a12" hoof="#3a3330" white="#f2efe8"
  group scale size
    smooth 0.05 detail 150
      // body: ribcage, chest, belly, hindquarters
      sphere 1 at 0 1.22 0.08 scale 0.31 0.36 0.6 color skin
      sphere 1 at 0 1.22 0.48 scale 0.27 0.34 0.28 color skin
      sphere 1 at 0 1.06 0.05 scale 0.26 0.22 0.48 color skin
      sphere 1 at 0 1.28 -0.45 scale 0.32 0.34 0.36 color skin
      sphere 1 at 0 1.5 0.42 scale 0.09 0.12 0.25 color skin
      mirror x
        sphere 1 at 0.12 1.18 -0.62 scale 0.15 0.24 0.17 color skin
        sphere 1 at 0.15 1.24 0.56 scale 0.1 0.22 0.17 color skin
      end
      // neck with crest
      limb from 0 1.3 0.58 to 0 1.62 0.82 to 0 1.86 0.98 radius 0.25 0.17 0.12 color skin
      limb from 0 1.5 0.45 to 0 1.8 0.78 to 0 1.98 0.93 radius 0.1 0.08 0.07 color skin
      // head: forehead, flat cheeks, lower jaw, muzzle
      limb from 0 1.99 1.03 to 0 1.66 1.43 radius 0.105 0.068 color skin
      mirror x
        sphere 1 at 0.06 1.85 1.03 scale 0.05 0.12 0.12 color skin
      end
      limb from 0 1.82 0.99 to 0 1.6 1.36 radius 0.075 0.058 color skin
      sphere 1 at 0 1.6 1.43 scale 0.072 0.072 0.075 color skin
      // legs: front (shoulder, forearm, knee, cannon, fetlock, pastern)
      mirror x
        limb from 0.16 1.25 0.62 to 0.16 0.98 0.52 radius 0.12 0.095 color skin
        limb from 0.16 0.98 0.52 to 0.15 0.58 0.56 radius 0.095 0.055 color skin
        limb from 0.15 0.58 0.56 to 0.15 0.2 0.56 radius 0.045 0.04 color skin
        sphere 0.052 at 0.15 0.18 0.565 color skin
        limb from 0.15 0.18 0.565 to 0.15 0.08 0.62 radius 0.038 0.045 color skin
      // hind legs (thigh, stifle, gaskin, hock, cannon)
        limb from 0.17 1.22 -0.55 to 0.18 0.86 -0.38 radius 0.17 0.1 color skin
        limb from 0.18 0.86 -0.38 to 0.16 0.55 -0.66 radius 0.1 0.055 color skin
        sphere 0.058 at 0.16 0.55 -0.67 color skin
        limb from 0.16 0.55 -0.67 to 0.16 0.2 -0.62 radius 0.047 0.04 color skin
        sphere 0.052 at 0.16 0.18 -0.62 color skin
        limb from 0.16 0.18 -0.62 to 0.16 0.08 -0.56 radius 0.038 0.045 color skin
      end
      // dock of the tail
      limb from 0 1.38 -0.8 to 0 1.28 -0.92 radius 0.065 0.05 color skin
    end
    // hooves
    mirror x
      cylinder radius 0.052 top 0.045 height 0.08 at 0.15 0.04 0.635 rotate 8 0 0 color hoof material matte
      cylinder radius 0.052 top 0.045 height 0.08 at 0.16 0.04 -0.545 rotate 8 0 0 color hoof material matte
    end
    // eyes, nostrils, ears
    mirror x
      sphere 0.026 at 0.095 1.93 1.1 color #120a06 material shiny
      sphere 0.018 at 0.035 1.6 1.5 scale 1 1.3 0.5 color #1a0e08
      cone 0.035 0.15 at 0.055 2.1 0.99 rotate -15 0 -12 scale 1 1 0.55 color skin
    end
    // blaze on the face
    limb from 0 2.04 1.1 to 0 1.71 1.47 radius 0.032 0.022 color white
    // mane: hair strands on the crest, falling to the right side
    seed 3
    repeat 40 as i
      let t = i / 39
      let y = 1.6 + t * 0.47
      let z = 0.44 + t * 0.49
      limb from 0 (y + 0.04) z to (0.1 + random(0, 0.02)) (y - 0.06 - random(0, 0.04)) (z + 0.03) to (0.15 + random(0, 0.03)) (y - 0.22 - random(0, 0.08)) (z + 0.05) radius 0.045 0.012 color dark
    end
    limb from 0 2.1 0.98 to 0 2.02 1.16 to 0 1.96 1.2 radius 0.035 0.01 color dark
    // tail: many long hairs
    repeat 30 as i
      let a = random(0, 360)
      let r = random(0, 0.05)
      limb from 0 1.3 -0.92 to (cos(a) * r) 1.0 (-1.02 - random(0, 0.04)) to (cos(a) * r * 2.2) (0.55 + random(-0.08, 0.08)) (-1.0 + sin(a) * r * 1.5) radius 0.03 0.006 color dark
    end
  end
end
` },
    wheel: { doc: 'Car or bike wheel, standing up, axle along x. style "star", "y" or "disc"; tread = number of tyre grooves (0 = smooth); brake 1 = brake disc and caliper. The spokes face -x, the brake +x: for wheels on the other side use rotate 0 180 0', src: `
define wheel radius=0.5 width=0.25 spokes=6 style="star" tread=0 brake=0 caliper="red" rim="silver"
  group rotate 0 0 90
    torus radius (radius * 0.8) tube (radius * 0.2) scale 1 (width / (radius * 0.4)) 1 color #222222 material matte
    if tread > 0
      array tread rotate 0 (360 / tread) 0
        box width (radius * 0.05) height (width * 0.8) depth (radius * 0.04) at 0 0 (radius * 0.99) color #151515 material matte
      end
    end
    torus radius (radius * 0.6) tube (radius * 0.05) scale 1 (width * 0.7 / (radius * 0.1)) 1 color rim material metal
    cylinder radius (radius * 0.16) height (width * 0.8) color rim material metal
    if style == "disc"
      cylinder radius (radius * 0.58) height (width * 0.12) at 0 (width * 0.22) 0 color rim material metal
      array spokes rotate 0 (360 / spokes) 0
        cylinder radius (radius * 0.06) height (width * 0.14) at 0 (width * 0.23) (radius * 0.36) color #333333 material metal
      end
    else
      array spokes rotate 0 (360 / spokes) 0
        if style == "y"
          box width (radius * 0.07) height (width * 0.22) depth (radius * 0.2) at 0 (width * 0.2) (radius * 0.24) color rim material metal
          box width (radius * 0.05) height (width * 0.22) depth (radius * 0.26) at (radius * 0.06) (width * 0.2) (radius * 0.44) rotate 0 25 0 color rim material metal
          box width (radius * 0.05) height (width * 0.22) depth (radius * 0.26) at (radius * -0.06) (width * 0.2) (radius * 0.44) rotate 0 -25 0 color rim material metal
        else
          box width (radius * 0.07) height (width * 0.25) depth (radius * 0.5) at 0 0 (radius * 0.36) color rim material metal
        end
      end
    end
    if brake > 0
      cylinder radius (radius * 0.46) height (width * 0.07) at 0 (width * -0.12) 0 color #8a8a8a material metal
      box width (radius * 0.2) height (width * 0.22) depth (radius * 0.3) at 0 (width * -0.12) (radius * 0.4) color caliper material shiny
    end
  end
end` },
    window: { doc: 'Window with frame, cross bars and glass (center at its middle)', src: `
define window width=1 height=1.2 frame=0.08 depth=0.1
  box width width height frame depth depth at 0 ((height - frame) / 2) 0
  box width width height frame depth depth at 0 ((frame - height) / 2) 0
  box width frame height height depth depth at ((width - frame) / 2) 0 0
  box width frame height height depth depth at ((frame - width) / 2) 0 0
  box width (frame * 0.6) height height depth (depth * 0.7)
  box width width height (frame * 0.6) depth (depth * 0.7)
  box width (width - frame) height (height - frame) depth (depth * 0.2) color lightblue material glass opacity 0.45
end` },
    door: { doc: 'Door with panels and a knob (stands on y = 0)', src: `
define door width=0.9 height=2 depth=0.08 knob="gold"
  box width width height height depth depth at 0 (height / 2) 0
  box width (width * 0.7) height (height * 0.36) depth (depth * 1.25) at 0 (height * 0.73) 0 round 0.01
  box width (width * 0.7) height (height * 0.36) depth (depth * 1.25) at 0 (height * 0.28) 0 round 0.01
  sphere radius (width * 0.05) at (width * 0.36) (height * 0.48) (depth / 2 + width * 0.05) color knob material metal
end` },
    tree: { doc: 'Leafy tree (stands on y = 0)', src: `
define tree height=3 leaves=1
  cylinder radius (height * 0.05) top (height * 0.03) height (height * 0.55) at 0 (height * 0.275) 0 color saddlebrown material matte
  smooth (height * 0.08) detail 40
    sphere radius (height * 0.24 * leaves) at 0 (height * 0.66) 0 color forestgreen material matte
    sphere radius (height * 0.18 * leaves) at (height * 0.16) (height * 0.55) (height * 0.05) color forestgreen
    sphere radius (height * 0.18 * leaves) at (height * -0.13) (height * 0.57) (height * -0.08) color forestgreen
    sphere radius (height * 0.15 * leaves) at (height * 0.02) (height * 0.84) (height * 0.03) color forestgreen
  end
end` },
    pine: { doc: 'Pine tree made of cones (stands on y = 0)', src: `
define pine height=3 layers=4
  cylinder radius (height * 0.04) height (height * 0.3) at 0 (height * 0.15) 0 color saddlebrown material matte
  repeat layers as i
    cone radius (height * 0.3 * (1 - i / (layers + 1))) height (height * 0.35) at 0 (height * (0.3 + i * 0.6 / layers)) 0 color darkgreen material matte
  end
end` },
    chair: { doc: 'Chair (stands on y = 0, back towards -z)', src: `
define chair height=0.9 width=0.45 legs=0.04
  let seat = height * 0.5
  box width width height 0.05 depth width at 0 seat 0
  box width width height (height - seat) depth 0.05 at 0 ((height + seat) / 2) ((0.05 - width) / 2)
  mirror x z
    box width legs height seat depth legs at ((width - legs) / 2) (seat / 2) ((width - legs) / 2)
  end
end` },
    table: { doc: 'Table (stands on y = 0)', src: `
define table width=1.4 depth=0.8 height=0.75 thick=0.05
  box width width height thick depth depth at 0 (height - thick / 2) 0 round (thick / 3)
  mirror x z
    box width 0.06 height (height - thick) depth 0.06 at (width / 2 - 0.08) ((height - thick) / 2) (depth / 2 - 0.08)
  end
end` },
    stairs: { doc: 'Stairs going up along +z (starts at y = 0)', src: `
define stairs steps=8 width=1 rise=0.18 run=0.28
  repeat steps as i
    box width width height (rise * (i + 1)) depth run at 0 (rise * (i + 1) / 2) (i * run + run / 2)
  end
end` },
    gear: { doc: 'Gear wheel lying flat (axis = y)', src: `
define gear radius=1 teeth=16 thick=0.3 hole=0.25
  subtract
    union
      cylinder radius (radius * 0.86) height thick segments (teeth * 4)
      array teeth rotate 0 (360 / teeth) 0
        box width (radius * 2.6 / teeth) height thick depth (radius * 0.3) at 0 0 (radius * 0.92) round (radius * 0.02)
      end
    end
    cylinder radius hole height (thick * 2)
  end
end` },
    screw: { doc: 'Screw with head and thread (stands on y = 0)', src: `
define screw length=1 radius=0.06
  cylinder radius (radius * 2) top (radius * 1.6) height (radius * 0.9) at 0 (length + radius * 0.45) 0 material metal
  cylinder radius radius height length at 0 (length / 2) 0 material metal
  repeat floor(length / (radius * 0.7)) as i
    torus radius radius tube (radius * 0.2) at 0 (i * radius * 0.7 + radius * 0.4) 0 rotate 6 0 0 material metal
  end
  cone radius radius height (radius * 1.5) at 0 (radius * -0.7) 0 rotate 180 0 0 material metal
end` },
    head: { doc: 'Cartoon head with nose, ears and eyes (center in its middle)', src: `
define head size=1 skin="peachpuff" eyes="#222222"
  smooth (size * 0.08) detail 64
    sphere radius (size * 0.5) scale 0.9 1 0.95 color skin
    sphere radius (size * 0.11) at 0 (size * -0.02) (size * 0.46) color skin
    sphere radius (size * 0.11) at (size * 0.45) 0 0 scale 0.5 1 0.8 color skin
    sphere radius (size * 0.11) at (size * -0.45) 0 0 scale 0.5 1 0.8 color skin
  end
  mirror x
    sphere radius (size * 0.07) at (size * 0.16) (size * 0.1) (size * 0.42) color eyes material shiny
  end
  box width (size * 0.2) height (size * 0.03) depth (size * 0.03) at 0 (size * -0.2) (size * 0.44) color #aa3333
end` },
    fence: { doc: 'Fence along x (stands on y = 0)', src: `
define fence length=4 height=1 posts=6
  repeat posts as i
    box width 0.08 height height depth 0.08 at (i * length / (posts - 1) - length / 2) (height / 2) 0 color saddlebrown material matte
  end
  box width length height 0.08 depth 0.04 at 0 (height * 0.75) 0 color saddlebrown material matte
  box width length height 0.08 depth 0.04 at 0 (height * 0.35) 0 color saddlebrown material matte
end` },
    lamp: { doc: 'Street lamp with a glowing light (stands on y = 0)', src: `
define lamp height=3 light="lightyellow"
  cylinder radius 0.12 height 0.2 at 0 0.1 0 color #333333 material metal
  cylinder radius 0.04 height height at 0 (height / 2) 0 color #333333 material metal
  sphere radius 0.15 at 0 (height + 0.1) 0 color light material glow
  cone radius 0.22 height 0.15 at 0 (height + 0.25) 0 color #333333 material metal
end` },
    rock: { doc: 'Lumpy rock (lies on y = 0)', src: `
define rock size=1 bumps=6 variant=1
  smooth (size * 0.25) detail 40
    repeat bumps as i
      sphere radius (size * (0.25 + noise(i, variant) * 0.25)) at (size * (noise(i, 1, variant) - 0.5) * 0.8) (size * 0.25) (size * (noise(i, 2, variant) - 0.5) * 0.8) color gray material matte
    end
  end
end` },
  };

  // ---------------------------------------------------------------------------
  // Running
  // ---------------------------------------------------------------------------

  const LIMITS = { shapes: 20000, steps: 1000000, depth: 40 };

  const hasMembrane = (nodes) => nodes.some((n) => n.shape === 'membrane' || (n.children && hasMembrane(n.children)));
  const hasSculta = (nodes) => nodes.some((n) => n.type === 'sculta' || (n.children && hasSculta(n.children)));

  function transformOf(props) {
    let rotation = [0, 0, 0];
    if (props.rotate) rotation = props.rotate.length === 1 ? [0, props.rotate[0], 0] : props.rotate.slice();
    let scale = [1, 1, 1];
    if (props.scale) scale = props.scale.length === 1 ? [props.scale[0], props.scale[0], props.scale[0]] : props.scale.slice();
    return { position: props.at ? props.at.slice() : [0, 0, 0], rotation, scale };
  }

  function styleOf(base, props) {
    const s = Object.assign({}, base);
    if (props.color) s.color = props.color;
    if (props.material) s.material = props.material;
    if (props.opacity) s.opacity = Math.max(0, Math.min(1, props.opacity[0]));
    if (props.texture) s.texture = props.texture.name === 'none' ? null : props.texture;
    // roughness / metalness / gloss ride along in the material:  "metal|r=0.4|m=1"
    if (props.roughness || props.metalness || props.gloss) {
      const [kind, ...rest] = String(s.material || 'normal').split('|');
      const f = Object.fromEntries(rest.map((x) => [x[0], x.slice(2)]));
      const c01 = (v, w) => { if (!(v >= 0 && v <= 1)) throw new ClayError(`"${w}" goes from 0 to 1 (it is ${v}).`); return Math.round(v * 1000) / 1000; };
      if (props.roughness) f.r = c01(props.roughness[0], 'roughness');
      if (props.metalness) f.m = c01(props.metalness[0], 'metalness');
      if (props.gloss) f.g = c01(props.gloss[0], 'gloss');
      s.material = [kind, ...Object.keys(f).sort().map((k) => k + '=' + f[k])].join('|');
    }
    return s;
  }

  // Short form for sizes:  cube 2  ·  box 2 1 3  ·  sphere 0.5  ·  cylinder 0.3 2  ·  torus 1 0.2
  const SHORT_SIZES = {
    cube: [['size'], ['width', 'height', 'depth']], box: [['size'], ['width', 'height', 'depth']],
    sphere: [['radius']], gem: [['radius']],
    cylinder: [['radius'], ['radius', 'height']], cone: [['radius'], ['radius', 'height']], capsule: [['radius'], ['radius', 'height']],
    torus: [['radius'], ['radius', 'tube']], pyramid: [['size'], ['width', 'height']], plane: [['size'], ['width', 'depth']],
    text: [['size']],
  };
  const SHORT_HELP = {
    cube: 'cube 2  or  cube 2 1 3 (width height depth)', box: 'box 2  or  box 2 1 3 (width height depth)',
    sphere: 'sphere 0.5 (radius)', gem: 'gem 0.5 (radius)', cylinder: 'cylinder 0.3 2 (radius height)', cone: 'cone 0.3 1 (radius height)',
    capsule: 'capsule 0.3 1 (radius height)', torus: 'torus 1 0.2 (radius tube)', pyramid: 'pyramid 1 2 (width height)',
    plane: 'plane 4  or  plane 4 6 (width depth)', text: 'text "Hi" 0.5 (size)',
  };
  function shortSize(shape, vals, props) {
    const forms = SHORT_SIZES[shape];
    const form = forms && forms.find((f) => f.length === vals.length);
    if (!form) throw new ClayError(forms ? `"${shape}" with values in front works like this:  ${SHORT_HELP[shape]}` : `"${shape}" doesn't take values in front.`);
    form.forEach((name, i) => { if (!props[name]) props[name] = [vals[i]]; });
  }

  // ground: moves a shape up or down so its lowest point is at y = 0 (or at the y of "at")
  function putOnGround(node) {
    const d = node.dims;
    let h;
    switch (node.shape) {
      case 'cube': case 'box': h = [d.width / 2, d.height / 2, d.depth / 2]; break;
      case 'sphere': case 'gem': h = [d.radius, d.radius, d.radius]; break;
      case 'cylinder': { const r = Math.max(d.radius, d.top ?? d.radius); h = [r, d.height / 2, r]; break; }
      case 'cone': case 'capsule': h = [d.radius, d.height / 2, d.radius]; break;
      case 'pyramid': h = [d.width * 0.71, d.height / 2, d.width * 0.71]; break;
      case 'torus': h = [d.radius + d.tube, d.tube, d.radius + d.tube]; break;
      case 'plane': h = [d.width / 2, 0, d.depth / 2]; break;
      case 'text': h = [d.size * 0.31 * (node.text || 'x').length, d.size / 2, d.depth / 2]; break;
      default: throw new ClayError(`"ground" doesn't work with "${node.shape}" yet.`);
    }
    const R = Mat.rot3(node.rotation);
    let low = Infinity;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const c = [sx * h[0] * node.scale[0], sy * h[1] * node.scale[1], sz * h[2] * node.scale[2]];
      low = Math.min(low, R[1][0] * c[0] + R[1][1] * c[1] + R[1][2] * c[2]);
    }
    node.position[1] -= low;
  }

  function makeShape(shape, props, style, line) {
    const d = Object.assign({}, DEFAULTS[shape]);
    const s = props.size;
    if (s) {
      const three = s.length === 3;
      switch (shape) {
        case 'cube': case 'box':
          [d.width, d.height, d.depth] = three ? s : [s[0], s[0], s[0]]; break;
        case 'sphere': case 'gem': case 'torus':
          d.radius = s[0] / 2; break;
        case 'cylinder': case 'cone': case 'capsule':
          d.radius = s[0] / 2; d.height = three ? s[1] : s[0]; break;
        case 'pyramid':
          d.width = s[0]; d.height = three ? s[1] : s[0]; break;
        case 'plane':
          d.width = s[0]; d.depth = three ? s[2] : s[0]; break;
        case 'text':
          d.size = s[0]; break;
      }
    }
    for (const p of ['width', 'height', 'depth', 'radius', 'tube', 'top', 'segments', 'round', 'caps']) {
      if (props[p]) d[p] = props[p][0];
    }
    for (const [p, v] of Object.entries(d)) {
      if (typeof v !== 'number') continue;
      if (p === 'top' || p === 'round' || p === 'caps') {
        if (v < 0) throw new ClayError(`"${p}" can't be less than 0 (it is ${v}).`);
      } else if (v <= 0) throw new ClayError(`"${p}" must be greater than 0 (it is ${v}).`);
    }
    if (d.round && (shape === 'cube' || shape === 'box')) {
      d.round = Math.min(d.round, Math.min(d.width, d.height, d.depth) / 2 - 1e-4);
    }
    if (d.segments != null) d.segments = Math.max(3, Math.min(128, Math.round(d.segments)));
    return Object.assign({ type: 'shape', shape, dims: d, color: style.color, material: style.material, opacity: style.opacity, texture: style.texture || null, line },
      transformOf(props));
  }

  // Ready-made parts:  use wheel radius 0.5
  const libCache = new Map();
  function libraryDef(name) {
    const key = String(name).toLowerCase();
    const own = state.library && Object.keys(state.library).find((k) => k.toLowerCase() === key);
    const src = own ? state.library[own] : LIBRARY[key] ? LIBRARY[key].src : null;
    if (!src) return null;
    if (libCache.has(src)) return libCache.get(src);
    const env = new Env(null);
    let def = null;
    for (const st of parse(src)) {
      if (st.k === 'define') {
        const d = { name: st.name, params: st.params, body: st.body, env, lib: true };
        env.def('@' + st.name.toLowerCase(), d);
        if (st.name.toLowerCase() === key) def = d;
      }
      if (st.k === 'fn') env.def('%' + st.name.toLowerCase(), { name: st.name, params: st.params, expr: st.expr, env });
    }
    if (!def) throw new ClayError(`The library part "${name}" has no "define ${name}".`);
    libCache.set(src, def);
    return def;
  }
  function partNames(env) {
    const names = new Set(Object.keys(LIBRARY));
    if (state.library) Object.keys(state.library).forEach((k) => names.add(k));
    for (let e = env; e; e = e.parent) for (const k of e.vars.keys()) if (k.startsWith('@')) names.add(e.vars.get(k).name);
    return [...names];
  }

  // Random points on the surface of a named part (world coordinates)
  function surfaceSampler(name, rng, topOnly) {
    const entry = findNamed(name);
    const { f } = worldField(entry);
    const c = partCenter(entry);
    let R = 0;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const d = unit([x, y, z]);
      if (!d) continue;
      let t = 1e4;
      for (let i = 0; i < 300; i++) {
        const v = f([c[0] + d[0] * t, c[1] + d[1] * t, c[2] + d[2] * t]);
        if (v < 1e-4) break;
        t -= v;
        if (t <= 0) { t = 0; break; }
      }
      R = Math.max(R, t);
    }
    R = Math.max(R, 1e-3);
    // Only points close to the surface count, so every area gets the same share
    const band = R * 0.04;
    return () => {
      for (let tries = 0; tries < 2000; tries++) {
        const p = [c[0] + (rng() * 2 - 1) * R, c[1] + (rng() * 2 - 1) * R, c[2] + (rng() * 2 - 1) * R];
        if (Math.abs(f(p)) > band) continue;
        const hit = projectOnto(entry, p);
        if (Math.abs(f(hit.point)) > 1e-3 * (1 + R)) continue;
        if (topOnly && hit.normal[1] < 0.5) continue;
        return hit;
      }
      return null;
    };
  }

  // For live views: closes blocks that are still open, so half-written code can run
  function autoClose(src) {
    const lines = String(src).replace(/\r/g, '').split('\n');
    let depth = 0;
    let raw = false;
    for (const l of lines) {
      if (raw) { if (/^(end|ende)(\s|$)/i.test(l.replace(/#.*$/, '').trim())) { raw = false; depth = Math.max(0, depth - 1); } continue; }
      const t = stripComment(l).trim();
      if (!t) continue;
      const w = kw(t.split(/\s+/)[0]);
      if (w === 'sculta') { raw = true; depth++; continue; }
      if (w === 'end') depth = Math.max(0, depth - 1);
      else if (w !== 'else' && opensBlock(l)) depth++;
    }
    return lines.join('\n') + '\nend'.repeat(depth);
  }

  function warn(message, line) {
    if (!state.warnings) return;
    if (state.warnings.length < 50 && !state.warnings.some((w) => w.message === message && w.line === line)) state.warnings.push({ message, line });
  }

  function run(src, opts = {}) {
    const ast = parse(src);
    state.ast = ast;
    state.warnings = [];
    state.rng = mulberry32(1);
    state.paramValues = opts.params || null;
    state.params = new Map();
    state.library = opts.library || null;
    state.fnDepth = 0;
    state.named = new Map();
    state.poses = new Map();
    state.mat = Mat.identity();
    state.lights = 0;
    let steps = 0;
    let shapes = 0;

    function execBlock(stmts, ctx) {
      // "define" applies to the whole block, even before the line it is on
      for (const s of stmts) {
        if (s.k === 'define') ctx.env.def('@' + s.name.toLowerCase(), { name: s.name, params: s.params, body: s.body, env: ctx.env });
        if (s.k === 'fn') ctx.env.def('%' + s.name.toLowerCase(), { name: s.name, params: s.params, expr: s.expr, env: ctx.env });
      }
      for (const s of stmts) {
        if (++steps > LIMITS.steps) throw new ClayError('Too many steps – is a loop too big?', s.line);
        try {
          state.mat = ctx.mat;
          execStmt(s, ctx);
        } catch (err) {
          if (err instanceof ClayError) { if (err.line == null) err.line = s.line; throw err; }
          if (err instanceof RangeError) throw new ClayError('Nested too deeply.', s.line);
          throw new ClayError(err.message, s.line);
        }
      }
    }

    function child(ctx, extra) {
      return Object.assign({
        env: new Env(ctx.env), style: Object.assign({}, ctx.style), out: ctx.out, depth: ctx.depth,
        points: ctx.points, pointDim: ctx.pointDim, pointShape: ctx.pointShape, mat: ctx.mat, loft: ctx.loft,
        strokes: ctx.strokes, strokeMat: ctx.strokeMat, faces: ctx.faces,
      }, extra);
    }

    // Coordinate system of a node's children (in world coordinates)
    const frameOf = (ctx, node) => Mat.mul(ctx.mat, Mat.compose(node.position, node.rotation, node.scale));

    // Name, "on", "offset" and "aim" for any part
    function place(node, props) {
      if (props.name) node.label = props.name;
      placeNode(node, props);
    }

    // mesh: check the faces, split them into triangles, make them all face outwards
    function finishMesh(node, faces) {
      const V = node.points.length;
      if (!faces.length) throw new ClayError('"mesh" needs at least one "face" line, e.g.  face 1 2 3');
      const tris = [];
      for (const f of faces) {
        const ids = f.ids.map((x) => {
          if (!Number.isInteger(x) || x < 1 || x > V) throw new ClayError(`"face" uses vertex ${x}, but there ${V === 1 ? 'is' : 'are'} only ${V} vertex lines. Vertices are counted from 1.`, f.line);
          return x - 1;
        });
        if (new Set(ids).size !== ids.length) throw new ClayError('A face can\'t use the same vertex twice.', f.line);
        for (let i = 1; i < ids.length - 1; i++) tris.push([ids[0], ids[i], ids[i + 1]]);
      }
      // closed if every edge belongs to exactly two triangles
      const edges = new Map();
      for (const [a, b, c] of tris) for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = Math.min(x, y) + ',' + Math.max(x, y); edges.set(k, (edges.get(k) || 0) + 1); }
      node.closed = [...edges.values()].every((v) => v === 2);
      if (node.closed) {
        let vol = 0;
        const P = node.points;
        for (const [a, b, c] of tris) vol += dot3(P[a], cross3(P[b], P[c]));
        if (vol < 0) for (const tr of tris) tr.reverse();
      }
      node.faces = tris;
      if (node.dims.soft == null) node.dims.soft = 0;
      if (tris.length > 200000) throw new ClayError('A mesh can have at most 200000 triangles.');
    }

    // "offset" together with "onto" lifts a line off the surface
    function takeLift(props) {
      if (!props.onto) return 0;
      const lift = props.offset ? props.offset[0] : 0;
      delete props.offset;
      return lift;
    }

    // pipe … onto "blade":  every point of the line lands exactly on the surface
    function layOnto(ctx, node, name, lift) {
      const entry = findNamed(name);
      const F = frameOf(ctx, node), inv = Mat.invert(F);
      const pts = node.points;
      let total = 0;
      const lens = [];
      for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); lens.push(l); total += l; }
      const step = Math.max(total / 160, 1e-6);
      const dense = [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.min(200, Math.ceil(lens[i - 1] / step)));
        for (let k = 0; k < n; k++) { const t = k / n; dense.push(a.map((v, j) => v + ((b[j] ?? v) - v) * t)); }
      }
      dense.push(pts[pts.length - 1].slice());
      let worst = 0;
      node.points = dense.map((p) => {
        const hit = projectOnto(entry, Mat.point(F, p.slice(0, 3)));
        worst = Math.max(worst, hit.miss);
        const w = [0, 1, 2].map((k) => hit.point[k] + hit.normal[k] * lift);
        return [...Mat.point(inv, w).map((v) => Math.round(v * 1e6) / 1e6), ...p.slice(3)];
      });
      if (worst > 0.01) warn(`"onto ${name}": some points could not reach the surface exactly (${worst.toFixed(3)} away).`, node.line);
    }

    function countShape() {
      if (++shapes > LIMITS.shapes) throw new ClayError(`More than ${LIMITS.shapes} shapes – that would get too slow.`);
    }

    function push(ctx, node) {
      if (!ctx.out) {
        if (ctx.loft && !ctx.points) throw new ClayError('Only "section", "ellipse" and "rect" (and let, repeat, if) are allowed inside "loft".');
        throw new ClayError(`Only "point" lines (and let, repeat, if) are allowed inside "${ctx.pointShape}".`);
      }
      ctx.out.push(node);
      if (node.label) {
        const key = node.label.toLowerCase();
        if (!state.named.has(key)) state.named.set(key, []);
        state.named.get(key).push({ node, parentMat: ctx.mat });
      }
    }

    // Shapes for a loft: a closed outline lying flat (x z), with its own position
    function addSection(ctx, points, props) {
      if (!ctx.loft) throw new ClayError('"section", "ellipse" and "rect" only work inside "loft".');
      if (points.length < 3) throw new ClayError(`A section needs at least 3 points, but has ${points.length}.`);
      const t = transformOf(props);
      const cx = points.reduce((a, p) => a + p[0], 0) / points.length;
      const cz = points.reduce((a, p) => a + p[1], 0) / points.length;
      const m = Mat.compose(t.position, t.rotation, t.scale);
      const avgScale = (Math.abs(t.scale[0]) + Math.abs(t.scale[2])) / 2;
      const radius = points.reduce((a, p) => a + Math.hypot(p[0] - cx, p[1] - cz), 0) / points.length * avgScale;
      ctx.loft.push(Object.assign({ points, center: Mat.point(m, [cx, 0, cz]), radius, crease: !!(props.crease && props.crease[0]) }, t));
    }

    // Runs a custom command (define) or a library part
    function instance(def, values, words, start, ctx, s) {
      if (ctx.depth + 1 > LIMITS.depth) throw new ClayError(`"${def.name}" calls itself too many times.`);
      const env = new Env(def.env);
      def.params.forEach((prm, idx) => env.def(prm.name, values[idx]));
      if (ctx.points) {
        // Inside lathe/extrude/pipe a custom command may produce points
        if (start < words.length) throw new ClayError(`I don't know what to do with "${words[start]}" here.`);
        execBlock(def.body, Object.assign({}, ctx, { env, depth: ctx.depth + 1 }));
        return;
      }
      const props = readProps(words, start, ctx.env, GROUP_PROPS);
      const node = Object.assign({ type: 'group', children: [], line: s.line, name: def.name }, transformOf(props));
      place(node, props);
      execBlock(def.body, { env, style: styleOf(ctx.style, props), out: node.children, depth: ctx.depth + 1, mat: frameOf(ctx, node) });
      push(ctx, node);
    }

    function execStmt(s, ctx) {
      switch (s.k) {
        case 'define': return;
        case 'fn': return;
        case 'range': {
          const a = num(evalExpr(s.from, ctx.env)), b = num(evalExpr(s.to, ctx.env)), st = num(evalExpr(s.step, ctx.env));
          if (st === 0) throw new ClayError('"step" can\'t be 0.');
          if (Math.abs((b - a) / st) > 100000) throw new ClayError('This loop is too long (at most 100000 rounds).');
          const eps = Math.abs(st) * 1e-9;
          for (let x = a; st > 0 ? x <= b + eps : x >= b - eps; x += st) {
            const c = child(ctx);
            c.env.def(s.varName, Math.round(x * 1e9) / 1e9);
            execBlock(s.body, c);
          }
          return;
        }
        case 'each': {
          const items = evalExpr(s.list, ctx.env);
          const arr = typeof items === 'string' ? [...items] : list(items);
          for (const item of arr) {
            const c = child(ctx);
            c.env.def(s.varName, item);
            execBlock(s.body, c);
          }
          return;
        }
        case 'array': {
          const n = Math.floor(num(evalExpr(s.count, ctx.env)));
          if (n > 10000) throw new ClayError('array allows at most 10000 copies.');
          const props = readProps(s.words, 0, ctx.env, ['at', 'rotate', 'scale']);
          const step = transformOf(props);
          const node = { type: 'group', name: 'array', children: [], line: s.line, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
          for (let k = 0; k < n; k++) {
            const copy = {
              type: 'group', name: 'Copy ' + (k + 1), children: [], line: s.line,
              position: step.position.map((v) => v * k),
              rotation: step.rotation.map((v) => v * k),
              scale: step.scale.map((v) => Math.pow(v, k)),
            };
            const c = child(ctx, { out: copy.children, mat: frameOf(ctx, copy) });
            if (s.varName) c.env.def(s.varName, k);
            execBlock(s.body, c);
            node.children.push(copy);
          }
          push(ctx, node);
          return;
        }
        case 'let':
          if (CSS_COLORS.has(String(s.name).toLowerCase()) && !ctx.env.has(s.name)) {
            warn(`"${s.name}" is also a color name. From here on, "color ${s.name}" uses your variable, not the color.`, s.line);
          }
          ctx.env.set(s.name, evalExpr(s.expr, ctx.env));
          return;
        case 'seed':
          state.rng = mulberry32(Math.round(num(evalExpr(s.expr, ctx.env))));
          return;
        case 'style': {
          const k = kw(s.words[0]);
          const props = readProps(s.words, 0, ctx.env, [k]);
          ctx.style = styleOf(ctx.style, props);
          return;
        }
        case 'shape': {
          const allowed = [...COMMON_PROPS, ...SHAPE_PROPS[s.shape]];
          let start = 0;
          let content = null;
          if (s.shape === 'text') {
            const w = s.words[0];
            if (w === undefined || (kw(w) in PROPS && !ctx.env.has(w))) {
              throw new ClayError('Which text? For example:  text "Hello" size 1');
            }
            content = String(evalExpr(w, ctx.env));
            if (!content.trim()) throw new ClayError('The text is empty.');
            start = 1;
          }
          // Short form: the first values are the size   cube 2 · sphere 0.5 · cylinder 0.3 2
          const lead = [];
          while (start < s.words.length) {
            const w = s.words[start];
            if (kw(w) in PROPS || (isIdent(w) && !ctx.env.has(w))) break;
            const v = evalExpr(w, ctx.env);
            if (Array.isArray(v)) lead.push(...v.flat().map(num)); else lead.push(num(v));
            start++;
          }
          const props = readProps(s.words, start, ctx.env, [...allowed, 'ground']);
          let radii = null;
          if (s.ellipsoid) {
            if (lead.length !== 1 && lead.length !== 3) throw new ClayError('This is how ellipsoid works:  ellipsoid 0.3 0.4 0.6 at 0 1 0   (radius in x, y and z)');
            if (lead.some((r) => !(r > 0))) throw new ClayError('The radii of an ellipsoid must be greater than 0.');
            radii = lead.length === 1 ? [lead[0], lead[0], lead[0]] : lead;
            props.radius = [1];
          } else if (lead.length) shortSize(s.shape, lead, props);
          countShape();
          const node = makeShape(s.shape, props, styleOf(ctx.style, props), s.line);
          if (content !== null) node.text = content;
          if (radii) node.scale = node.scale.map((v, i) => v * radii[i]);
          if (props.ground) {
            if (props.on) throw new ClayError('"ground" and "on" don\'t go together: "on" already puts the shape on a surface.');
            putOnGround(node);
          }
          if (props.align) node.dims.align = props.align;
          if (props.facing) {
            if (props.facing.length !== 3) throw new ClayError('"facing" needs a direction with 3 values, e.g.  facing 0 1 0  (text lying flat, readable from above)');
            // The front of the text (local z) faces this way; the writing runs along x
            const up = unit(props.facing);
            if (!up) throw new ClayError('"facing" must not be 0 0 0.');
            const along = props.along || (Math.abs(up[1]) > 0.99 ? [1, 0, 0] : null);
            node.rotation = eulerFrom(mul3(frameTowards(up, along, 'z'), Mat.rot3(node.rotation)));
            delete props.along;
          }
          place(node, props);
          push(ctx, node);
          return;
        }
        case 'pointshape': {
          const allowed = [...GROUP_PROPS, ...SHAPE_PROPS[s.shape]];
          const props = readProps(s.words, 0, ctx.env, allowed);
          const c = child(ctx, { out: null, points: [], pointDim: POINT_SHAPES[s.shape], pointShape: s.shape, faces: s.shape === 'mesh' ? [] : null });
          execBlock(s.body, c);
          const need = s.shape === 'extrude' || s.shape === 'membrane' || s.shape === 'mesh' ? 3 : 2;
          if (c.points.length < need) {
            throw new ClayError(`"${s.shape}" needs at least ${need} points (point lines), but has ${c.points.length}.`);
          }
          if (s.shape === 'lathe' && c.points.some((p) => p[0] < 0)) {
            throw new ClayError('In "lathe" the first value of each point (the distance from the center) must be 0 or more.');
          }
          countShape();
          const node = makeShape(s.shape, props, styleOf(ctx.style, props), s.line);
          node.points = c.points;
          if (s.shape === 'mesh') finishMesh(node, c.faces);
          if (s.shape === 'membrane') {
            node.dims.sag = props.sag ? props.sag[0] : 0;
            node.dims.scallop = props.scallop ? props.scallop[0] : 0;
            if (!(node.dims.scallop >= 0 && node.dims.scallop < 1)) throw new ClayError('"scallop" (how far the edges curve in) must be 0 to 0.9.');
          }
          if (s.shape === 'pipe') {
            if (props.profile) {
              if (props.profile[0] <= 0 || props.profile[1] <= 0) throw new ClayError('Both "profile" values (width and thickness) must be greater than 0.');
              node.dims.profile = props.profile;
            }
            if (props.facing) {
              if (props.facing.length !== 3) throw new ClayError('"facing" needs a direction with 3 values, e.g.  facing 0 0 1');
              node.dims.facing = props.facing;
            }
          }
          const lift = takeLift(props);
          place(node, props);
          if (props.onto) layOnto(ctx, node, props.onto, lift);
          push(ctx, node);
          return;
        }
        case 'limb': {
          // limb from 0 1 0 to 0 0.5 0.1 to 0 0 0.2 radius 0.12 0.06
          // A rounded limb through the points that gets thinner: legs, necks, tails, fingers, muscles
          const w = s.words;
          const help = 'This is how limb works:  limb from 0 1 0 to 0 0.2 0.1 radius 0.15 0.08   (more points: … to x y z to x y z)';
          const isWord = (x, word) => kw(x) === word && !ctx.env.has(x);
          const stop = (x) => (kw(x) in PROPS || ['from', 'to', 'wide', 'breit'].includes(kw(x))) && !ctx.env.has(x);
          let i = 0;
          const pts = [];
          let radii = null, wides = null;
          const readNums = () => {
            const vals = [];
            while (i < w.length && !stop(w[i])) {
              const v = evalExpr(w[i], ctx.env);
              if (Array.isArray(v)) vals.push(...v.flat().map(num)); else vals.push(num(v));
              i++;
            }
            return vals;
          };
          while (i < w.length) {
            if (isWord(w[i], pts.length ? 'to' : 'from')) {
              i++;
              const v = readNums();
              if (v.length !== 3) throw new ClayError(`After "${pts.length ? 'to' : 'from'}" come 3 numbers (x y z), not ${v.length}. ${help}`);
              pts.push(v);
              continue;
            }
            if (isWord(w[i], 'radius')) {
              i++;
              radii = readNums();
              if (!radii.length) throw new ClayError('"radius" needs a value: one for all, two (start and end) or one per point.');
              continue;
            }
            if (isWord(w[i], 'wide') || isWord(w[i], 'breit')) {
              i++;
              wides = readNums();
              if (!wides.length) throw new ClayError('"wide" needs a value: how many times wider than high (1 = round, 1.5 = oval), one for all, two or one per point.');
              continue;
            }
            break;
          }
          if (pts.length < 2) throw new ClayError(help);
          radii = radii || [0.1];
          if (radii.some((r) => !(r > 0))) throw new ClayError('Every radius of a limb must be greater than 0.');
          const spread = (vals, what) => {
            if (vals.length === 1) return pts.map(() => vals[0]);
            if (vals.length === pts.length) return vals;
            if (vals.length === 2) {
              // start and end: in between it changes with the distance along the limb
              const len = [0];
              for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(...[0, 1, 2].map((a) => pts[k][a] - pts[k - 1][a])));
              const total = len[len.length - 1] || 1;
              return len.map((l) => vals[0] + (vals[1] - vals[0]) * (l / total));
            }
            throw new ClayError(`A limb with ${pts.length} points takes 1, 2 or ${pts.length} ${what} values, not ${vals.length}.`);
          };
          const rs = spread(radii, 'radius');
          const ws = wides && spread(wides, 'wide');
          if (ws && ws.some((v) => !(v > 0))) throw new ClayError('Every "wide" value must be greater than 0 (1 = round).');
          const props = readProps(w, i, ctx.env, [...GROUP_PROPS, 'segments', 'onto']);
          countShape();
          const node = makeShape('pipe', props, styleOf(ctx.style, props), s.line);
          node.dims.radius = rs[0];
          node.points = pts.map((pt, k) => [pt[0], pt[1], pt[2], rs[k]]);
          node.limb = true;
          if (ws && ws.some((v) => v !== 1)) { node.wide = ws; node.dims.facing = [0, 1, 0]; }
          const lift = takeLift(props);
          place(node, props);
          if (props.onto) layOnto(ctx, node, props.onto, lift);
          push(ctx, node);
          return;
        }
        case 'face': {
          if (!ctx.faces && ctx.env.has('@face')) return execStmt({ k: 'call', name: 'face', words: s.words, line: s.line }, ctx);
          if (!ctx.faces) throw new ClayError('"face" only works inside  mesh … end , e.g.  face 1 2 3  (numbers of the vertex lines, counted from 1).');
          const vals = [];
          for (const x of s.words) { const v = evalExpr(x, ctx.env); if (Array.isArray(v)) vals.push(...v.flat().map(num)); else vals.push(num(v)); }
          if (vals.length < 3) throw new ClayError(`A face needs at least 3 corners (vertex numbers), e.g.  face 1 2 3 , not ${vals.length}.`);
          ctx.faces.push({ ids: vals, line: s.line });
          return;
        }
        case 'light': {
          // light at 0 3 0 color orange power 2 reach 8 shadow
          if (ctx.env.has('@light')) return execStmt({ k: 'call', name: 'light', words: s.words, line: s.line }, ctx);
          const props = readProps(s.words, 0, ctx.env, ['at', 'color', 'power', 'reach', 'shadow', 'name']);
          if (++state.lights > 16) throw new ClayError('A model can have at most 16 lights.');
          const power = props.power ? props.power[0] : 1;
          if (!(power > 0)) throw new ClayError('"power" (how bright) must be greater than 0, e.g.  power 2');
          const reach = props.reach ? props.reach[0] : 0;
          if (reach < 0) throw new ClayError('"reach" (how far the light shines, in meters) can\'t be less than 0. 0 = no limit.');
          const node = { type: 'light', name: 'Light', children: [], line: s.line, position: props.at || [0, 3, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
            color: props.color ? styleOf(ctx.style, props).color : '#ffffff', power, reach, shadow: !!props.shadow };
          if (props.name) node.label = props.name;
          push(ctx, node);
          return;
        }
        case 'stroke': {
          if (!ctx.strokes) throw new ClayError('"stroke" only works inside a  sculpt … end  block.');
          if (ctx.strokeMat !== ctx.mat) throw new ClayError('"stroke" must stand directly inside  sculpt , not inside another block.');
          ctx.strokes.push(readStroke(s.words, ctx.env));
          return;
        }
        case 'point': {
          if (!ctx.points) throw new ClayError('"point" only works inside lathe, extrude, pipe or membrane.');
          const vals = [];
          if (s.words.length === 1) {
            // point curve(path, 40)  adds all points of a list
            const many = evalExpr(s.words[0], ctx.env);
            if (Array.isArray(many) && many.length && many.every(Array.isArray)) {
              for (const p of many) {
                if (p.length !== ctx.pointDim) throw new ClayError(`Every point needs ${ctx.pointDim} numbers here, not ${p.length}.`);
                ctx.points.push(p.map(num));
              }
              return;
            }
          }
          for (const w of s.words) {
            const kk = kw(w);
            if ((kk === 'radius' || kk === 'width') && ctx.pointShape === 'pipe' && !ctx.env.has(w)) continue;
            const v = evalExpr(w, ctx.env);
            if (Array.isArray(v)) vals.push(...v.map(num)); else vals.push(num(v));
          }
          if ((ctx.pointShape === 'pipe' || ctx.pointShape === 'membrane') && vals.length === 4) {
            if (ctx.pointShape === 'membrane' && !(vals[3] >= 0 && vals[3] < 1)) throw new ClayError('The 4th value of a membrane point (how far the edge to the next point curves in) must be 0 to 0.9.');
            if (ctx.pointShape === 'pipe' && vals[3] <= 0) throw new ClayError('The radius of a point must be greater than 0.');
            ctx.points.push(vals);
            return;
          }
          if (vals.length !== ctx.pointDim) {
            throw new ClayError(`In "${ctx.pointShape}" every point needs ${ctx.pointDim} numbers (${ctx.pointDim === 2 ? (ctx.pointShape === 'section' ? 'x z' : 'x y') : 'x y z'}${ctx.pointShape === 'pipe' ? ', optionally a 4th: radius' : ''}), not ${vals.length}.`);
          }
          ctx.points.push(vals);
          return;
        }
        case 'csg':
        case 'mirror': {
          const props = readProps(s.words, 0, ctx.env, GROUP_PROPS);
          const node = Object.assign({ type: s.k, children: [], line: s.line }, transformOf(props));
          place(node, props);
          if (s.k === 'csg') {
            node.op = s.shape;
            // Color/material on the block itself paints the whole result the same
            node.override = props.color || props.material || props.opacity || props.texture ? styleOf(ctx.style, props) : null;
          } else {
            node.axes = s.axes;
          }
          execBlock(s.body, child(ctx, { style: styleOf(ctx.style, props), out: node.children, mat: frameOf(ctx, node) }));
          if (s.k === 'csg' && s.shape !== 'union' && node.children.length < 2) {
            throw new ClayError(`"${s.shape}" needs at least 2 shapes: the first one, and what gets ${s.shape === 'subtract' ? 'subtracted from' : 'intersected with'} it.`);
          }
          if (s.k === 'csg' && node.children.length === 0) throw new ClayError('"union" needs at least one shape.');
          push(ctx, node);
          return;
        }
        case 'repeat': {
          const n = Math.floor(num(evalExpr(s.count, ctx.env)));
          if (n > 100000) throw new ClayError('repeat allows at most 100000.');
          for (let k = 0; k < n; k++) {
            const c = child(ctx);
            if (s.varName) c.env.def(s.varName, k);
            execBlock(s.body, c);
          }
          return;
        }
        case 'if': {
          const ok = Boolean(evalExpr(s.expr, ctx.env));
          execBlock(ok ? s.body : s.elseBody, child(ctx));
          return;
        }
        case 'group': {
          const props = readProps(s.words, 0, ctx.env, GROUP_PROPS);
          const node = Object.assign({ type: 'group', children: [], line: s.line }, transformOf(props));
          place(node, props);
          execBlock(s.body, child(ctx, { style: styleOf(ctx.style, props), out: node.children, mat: frameOf(ctx, node) }));
          push(ctx, node);
          return;
        }
        case 'sculta': {
          const props = readProps(s.words, 0, ctx.env, GROUP_PROPS);
          if (s.nameWord && !props.name) props.name = wordValue(s.nameWord, ctx.env);
          // {expr} inside the code is replaced by its Clay value, so sliders and variables work
          const code = s.code.replace(/\{([^{}\n]+)\}/g, (_m, expr) => {
            const v = evalExpr(expr.trim(), ctx.env);
            if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
            if (Array.isArray(v)) return '(' + v.map((x) => Math.round(num(x) * 1e6) / 1e6).join(', ') + ')';
            return String(v);
          });
          if (!/\S/.test(code)) throw new ClayError('The sculta block is empty. For example:  body = box(2, 1, 0.5) | bevel(vertical, 0.1)', s.line);
          countShape();
          const style = styleOf(ctx.style, props);
          const node = Object.assign({ type: 'sculta', code, children: [], line: s.line, color: props.color ? style.color : null,
            material: style.material, opacity: style.opacity, texture: style.texture || null }, transformOf(props));
          place(node, props);
          push(ctx, node);
          return;
        }
        case 'joint': {
          const name = wordValue(s.nameWord, ctx.env);
          const props = readProps(s.words, 0, ctx.env, GROUP_PROPS.filter((p) => p !== 'name'));
          const node = Object.assign({ type: 'group', joint: name, label: name, children: [], line: s.line }, transformOf(props));
          placeNode(node, props);
          const pose = state.poses.get(name.toLowerCase());
          if (pose) { node.rotation = combineRotation(node.rotation, pose); node.posed = true; }
          execBlock(s.body, child(ctx, { style: styleOf(ctx.style, props), out: node.children, mat: frameOf(ctx, node) }));
          push(ctx, node);
          return;
        }
        case 'pose': {
          const name = wordValue(s.nameWord, ctx.env);
          const props = readProps(s.words, 0, ctx.env, ['rotate']);
          if (!props.rotate) throw new ClayError('This is how pose works:  pose elbow rotate -80 0 0');
          state.poses.set(name.toLowerCase(), transformOf(props).rotation);
          return;
        }
        case 'smooth': {
          const word = s.sculpt ? 'sculpt' : 'smooth';
          const amount = s.amount === null ? (s.sculpt ? 0.03 : 0.1) : num(evalExpr(s.amount, ctx.env));
          if (amount < 0) throw new ClayError(`How soft? The value after "${word}" must be 0 or more, e.g.  ${word} 0.1`);
          // displace amount size [pattern]
          let words = s.words, displace = null;
          const di = words.findIndex((x) => ['displace', 'verschiebe', 'relief'].includes(String(x).toLowerCase()) && !ctx.env.has(x));
          if (di >= 0) {
            const help = 'This is how displace works:  smooth 0.05 displace 0.01 0.05 scales   (height, size of the bumps, pattern: ' + DISPLACE_NAMES.join(', ') + ')';
            const a = words[di + 1], b = words[di + 2];
            if (a === undefined || b === undefined || kw(a) in PROPS || kw(b) in PROPS) throw new ClayError(help);
            displace = { amount: num(evalExpr(a, ctx.env)), size: num(evalExpr(b, ctx.env)), pattern: 'noise' };
            if (!(displace.size > 0)) throw new ClayError('The size of the bumps (2nd value after displace) must be greater than 0. ' + help);
            let used = 3;
            const pw = words[di + 3];
            if (pw !== undefined && !(kw(pw) in PROPS) && !ctx.env.has(pw)) {
              const pat = DISPLACE[String(pw).toLowerCase()];
              if (!pat) throw new ClayError(`There is no displace pattern "${pw}". Patterns: ${DISPLACE_NAMES.join(', ')}.${suggest(String(pw).toLowerCase(), Object.keys(DISPLACE))}`);
              displace.pattern = pat;
              used = 4;
            }
            words = [...words.slice(0, di), ...words.slice(di + used)];
          }
          const props = readProps(words, 0, ctx.env, [...GROUP_PROPS, 'detail']);
          const style = styleOf(ctx.style, props);
          const node = Object.assign({ type: 'smooth', k: amount, children: [], line: s.line }, transformOf(props));
          if (displace) node.displace = displace;
          node.detail = props.detail ? Math.max(16, Math.min(200, Math.round(props.detail[0]))) : s.sculpt ? 100 : 72;
          if (s.sculpt) {
            node.sculpt = true;
            node.strokes = [];
            place(node, props);
            const frame = frameOf(ctx, node);
            execBlock(s.body, child(ctx, { style, out: node.children, mat: frame, strokes: node.strokes, strokeMat: frame }));
            if (!node.children.length) throw new ClayError('"sculpt" needs at least one shape inside to start from, e.g.  sphere radius 1');
            if (hasSculta(node.children)) throw new ClayError('A sculta part can\'t be inside "sculpt". Put it next to the sculpt block.');
            node.material = style.material;
            node.opacity = style.opacity;
            node.texture = style.texture || null;
            node.override = props.color ? style : null;
            push(ctx, node);
            return;
          }
          node.material = style.material;
          node.opacity = style.opacity;
          node.texture = style.texture || null;
          node.override = props.color ? style : null;
          place(node, props);
          execBlock(s.body, child(ctx, { style, out: node.children, mat: frameOf(ctx, node) }));
          if (!node.children.length) throw new ClayError('"smooth" needs at least one shape inside.');
          if (hasSculta(node.children)) throw new ClayError(`A sculta part can't be inside "${s.op || 'smooth'}". Put it next to the block, or use subtract / union.`);
          if (hasMembrane(node.children)) throw new ClayError(`A membrane can't be inside "${s.op || 'smooth'}". Put it after the smooth block (it is already curved and smooth).`);
          push(ctx, node);
          return;
        }
        case 'deform': {
          const props = readProps(s.words, 0, ctx.env, [...GROUP_PROPS, ...DEFORM_WORDS]);
          const node = Object.assign({ type: 'deform', children: [], line: s.line }, transformOf(props));
          node.bend = props.bend ? props.bend[0] : 0;
          node.twist = props.twist ? props.twist[0] : 0;
          node.taper = props.taper ? props.taper[0] : 1;
          if (node.taper < 0) throw new ClayError('"taper" must be 0 or more (1 = no change, 0.5 = half as wide at the top).');
          place(node, props);
          execBlock(s.body, child(ctx, { style: styleOf(ctx.style, props), out: node.children, mat: frameOf(ctx, node) }));
          push(ctx, node);
          return;
        }
        case 'loft': {
          const props = readProps(s.words, 0, ctx.env, [...GROUP_PROPS, ...SHAPE_PROPS.loft]);
          const c = child(ctx, { out: null, loft: [], points: null, pointShape: 'loft' });
          execBlock(s.body, c);
          if (c.loft.length < 2) throw new ClayError(`"loft" needs at least 2 sections (ellipse, rect or section), but has ${c.loft.length}.`);
          countShape();
          const node = makeShape('loft', props, styleOf(ctx.style, props), s.line);
          node.sections = c.loft;
          place(node, props);
          push(ctx, node);
          return;
        }
        case 'section': {
          if (!ctx.loft) throw new ClayError('"section" only works inside "loft".');
          const props = readProps(s.words, 0, ctx.env, ['at', 'rotate', 'scale', 'crease']);
          const c = child(ctx, { out: null, points: [], pointDim: 2, pointShape: 'section', loft: null });
          execBlock(s.body, c);
          addSection(ctx, c.points, props);
          return;
        }
        case 'outline': {
          if (!ctx.loft) throw new ClayError(`"${s.shape}" only works inside "loft".`);
          let i = 0;
          const vals = [];
          while (i < s.words.length && vals.length < 2 && !(kw(s.words[i]) in PROPS && !ctx.env.has(s.words[i]))) {
            const v = evalExpr(s.words[i], ctx.env);
            if (Array.isArray(v)) vals.push(...v.map(num)); else vals.push(num(v));
            i++;
          }
          if (vals.length === 1) vals.push(vals[0]);
          if (vals.length !== 2) throw new ClayError(`This is how it works:  ${s.shape} 0.4 0.3 at 0 1 0   (width and depth)`);
          if (vals[0] <= 0 || vals[1] <= 0) throw new ClayError(`The width and depth of "${s.shape}" must be greater than 0.`);
          const props = readProps(s.words, i, ctx.env, s.shape === 'rect' ? ['at', 'rotate', 'scale', 'round', 'crease'] : ['at', 'rotate', 'scale', 'crease']);
          const [w, d] = [vals[0] / 2, vals[1] / 2];
          const pts = [];
          if (s.shape === 'ellipse') {
            for (let a = 0; a < 64; a++) pts.push([Math.cos((a / 64) * 2 * Math.PI) * w, Math.sin((a / 64) * 2 * Math.PI) * d]);
          } else {
            const r = Math.min(props.round ? props.round[0] : 0, w, d);
            const corners = [[w - r, d - r, 0], [-(w - r), d - r, 90], [-(w - r), -(d - r), 180], [w - r, -(d - r), 270]];
            for (const [cx, cz, start] of corners) {
              const n = r > 0 ? 8 : 1;
              for (let a = 0; a < n; a++) {
                const ang = (start + (n === 1 ? 45 : (a / (n - 1)) * 90)) * DEG;
                pts.push(r > 0 ? [cx + Math.cos(ang) * r, cz + Math.sin(ang) * r] : [cx, cz]);
              }
            }
          }
          addSection(ctx, pts, props);
          return;
        }
        case 'call':
        case 'use': {
          // Own commands (define) and ready-made parts (library) work the same way:
          //   tower 5 "red"            values in order
          //   tower h 5 c red          or by name (a color may be written without quotes)
          //   dragon wings 70 at 2 0 0 a ready-made part needs no "use"
          const holder = ctx.env.lookup('@' + s.name.toLowerCase());
          let def = holder ? holder.vars.get('@' + s.name.toLowerCase()) : null;
          if (!def) {
            try { def = libraryDef(s.name); } catch (err) { if (!(err instanceof ClayError)) throw err; def = null; }
          }
          if (!def) {
            if (s.k === 'use') {
              const names = partNames(ctx.env);
              throw new ClayError(`There is no part "${s.name}".${suggest(s.name.toLowerCase(), names)} Parts: ${names.join(', ')}.`);
            }
            const defs = [];
            for (let e = ctx.env; e; e = e.parent) for (const key of e.vars.keys()) if (key.startsWith('@')) defs.push(e.vars.get(key).name);
            // A define with this name somewhere else (inside another block) is not visible here
            let hidden = null;
            const look = (list) => { for (const st of list || []) { if (hidden) return; if (st.k === 'define' && st.name.toLowerCase() === s.name.toLowerCase()) hidden = st; look(st.body); look(st.elseBody); } };
            look(state.ast);
            if (hidden) throw new ClayError(`"${s.name}" is defined in line ${hidden.line}, but inside another block, so it can't be used here. Move "define ${hidden.name}" out of that block (for example to the top level).`);
            throw new ClayError(`I don't know the command "${s.name}".${suggest(s.name, [...SHAPES, ...STATEMENT_WORDS, ...BLOCK_WORDS, ...Object.keys(ALIASES), ...defs, ...Object.keys(LIBRARY)])}`);
          }
          // A value for a text parameter (a color) may be a bare word or #hex
          const argValue = (w, prm) => {
            const str = typeof prm.def === 'string' && /^["']/.test(prm.def.trim());
            if (str && typeof w === 'string' && (/^#[0-9a-f]{3,8}$/i.test(w) || (isIdent(w) && !ctx.env.has(w)))) return w;
            return evalExpr(w, ctx.env);
          };
          const values = def.params.map(() => undefined);
          const byName = (w) => (typeof w === 'string' && (s.k === 'use' || !ctx.env.has(w)) ? def.params.findIndex((prm) => prm.name.toLowerCase() === w.toLowerCase()) : -1);
          let i = 0, pos = 0, named = false;
          while (i < s.words.length) {
            const w = s.words[i];
            const idx = byName(w);
            if (idx >= 0 && i + 1 < s.words.length) {
              values[idx] = argValue(s.words[i + 1], def.params[idx]);
              named = true;
              i += 2;
              continue;
            }
            // values in order (only for own commands, and only before the first name)
            const strParam = pos < def.params.length && typeof def.params[pos].def === 'string' && /^["']/.test(def.params[pos].def.trim());
            const unknownWord = typeof w === 'string' && isIdent(w) && !ctx.env.has(w) && !strParam;
            if (s.k === 'call' && !named && pos < def.params.length && !unknownWord && !(kw(w) in PROPS && !ctx.env.has(w))) {
              values[pos] = argValue(w, def.params[pos]);
              pos++;
              i++;
              continue;
            }
            break;
          }
          // Values by name may also come after at, rotate …:  flower at 1 0 0 height 0.4
          let rest = s.words;
          if (i < s.words.length) {
            rest = s.words.slice(0, i);
            for (let j = i; j < s.words.length; j++) {
              const w = s.words[j];
              const idx = typeof w === 'string' && !ctx.env.has(w) && j > i ? def.params.findIndex((prm) => prm.name.toLowerCase() === w.toLowerCase()) : -1;
              if (idx >= 0 && j + 1 < s.words.length) {
                values[idx] = argValue(s.words[j + 1], def.params[idx]);
                named = true;
                j++;
              } else rest.push(w);
            }
          }
          if (i < rest.length && !(kw(rest[i]) in PROPS)) {
            const own = def.params.map((prm) => prm.name);
            if (s.k === 'call' && !named && pos >= def.params.length) throw new ClayError(`"${def.name}" takes ${def.params.length} value(s) (${own.join(', ')}), but got more: "${rest[i]}".`);
            throw new ClayError(`"${def.name}" has no value "${rest[i]}".${suggest(String(rest[i]).toLowerCase(), own)} Its values: ${own.join(', ') || 'none'}.`);
          }
          const missing = def.params.filter((prm, idx) => values[idx] === undefined && prm.def === null);
          if (missing.length) {
            if (s.k === 'call' && !def.lib) {
              const required = def.params.filter((prm) => prm.def === null).length;
              const names = def.params.map((prm) => (prm.def === null ? prm.name : `${prm.name}=${prm.def}`)).join(', ');
              throw new ClayError(`"${def.name}" needs at least ${required} value(s) (${names}), but got ${pos}.`);
            }
            throw new ClayError(`"${def.name}" needs a value for "${missing[0].name}", e.g.  ${def.name} ${missing[0].name} 1`);
          }
          def.params.forEach((prm, idx) => { if (values[idx] === undefined) values[idx] = evalExpr(prm.def, def.env); });
          try {
            instance(def, values, rest, i, ctx, s);
          } catch (err) {
            // A typo in a value name:  flower hight 2  →  Did you mean "height"?
            const m = err instanceof ClayError && /^I don't know "([^"]+)" here/.exec(err.message);
            if (m) {
              const own = def.params.map((prm) => prm.name);
              const hint = suggest(m[1].toLowerCase(), own);
              if (hint) err.message = `"${def.name}" has no value "${m[1]}".${hint} Its values: ${own.join(', ')}.`;
            }
            if (def.lib && err instanceof ClayError && !String(err.message).startsWith('In the part')) {
              err.message = `In the part "${def.name}": ${err.message}`;
              err.line = s.line;
            }
            throw err;
          }
          return;
        }
        case 'param': {
          const w = s.words;
          let min = null, max = null, step = null;
          for (let i = 1; i < w.length; i += 2) {
            const k2 = kw(w[i]);
            if (i + 1 >= w.length || !['from', 'to', 'step'].includes(k2)) {
              throw new ClayError(`I don't know "${w[i]}" here. This is how it works:  param height 2 from 0.5 to 5 step 0.1`);
            }
            const v = num(evalExpr(w[i + 1], ctx.env));
            if (k2 === 'from') min = v; else if (k2 === 'to') max = v; else step = v;
          }
          const def = num(evalExpr(w[0], ctx.env));
          if (min === null) min = def < 0 ? def * 2 : 0;
          if (max === null) max = def > 0 ? def * 2 : def < 0 ? 0 : 1;
          if (min > max) [min, max] = [max, min];
          if (step === null || step <= 0) {
            const span = max - min;
            step = [def, min, max].every(Number.isInteger) && span >= 10 ? 1 : span <= 2 ? 0.01 : span <= 20 ? 0.05 : 0.5;
          }
          let value = def;
          const over = state.paramValues ? state.paramValues[s.name] : undefined;
          if (typeof over === 'number' && Number.isFinite(over)) value = over;
          ctx.env.set(s.name, value);
          if (!state.params.has(s.name)) state.params.set(s.name, { name: s.name, value, default: def, min, max, step, line: s.line });
          return;
        }
        case 'scatter': {
          const w = s.words;
          const n = Math.floor(num(evalExpr(w[0], ctx.env)));
          if (n > 10000) throw new ClayError('scatter allows at most 10000 copies.');
          let target = null, area = null, seedV = null, varName = null, top = false, upright = false;
          const rest = [];
          for (let i = 1; i < w.length; i++) {
            const k2 = kw(w[i]);
            const isVar = ctx.env.has(w[i]);
            if (k2 === 'on' && i + 1 < w.length) target = wordValue(w[++i], ctx.env);
            else if (!isVar && ['area', 'bereich'].includes(k2) && i + 2 < w.length) {
              area = [num(evalExpr(w[i + 1], ctx.env)), num(evalExpr(w[i + 2], ctx.env))];
              i += 2;
            } else if (k2 === 'seed' && i + 1 < w.length) seedV = num(evalExpr(w[++i], ctx.env));
            else if (k2 === 'as' && i + 1 < w.length) varName = w[++i];
            else if (!isVar && ['top', 'oben'].includes(k2)) top = true;
            else if (!isVar && ['upright', 'aufrecht', 'gerade'].includes(k2)) upright = true;
            else rest.push(w[i]);
          }
          if (!target && !area) throw new ClayError('Scatter where? For example:  scatter 40 on "ground"   or   scatter 40 area 10 10');
          if (varName && (!isIdent(varName) || isReserved(varName))) throw new ClayError(`"${varName}" can't be used as the counter name.`);
          const props = readProps(rest, 0, ctx.env, ['color', 'material', 'opacity', 'name']);
          const rng = mulberry32(seedV === null ? 7919 * s.line + n : Math.round(seedV));
          const node = { type: 'group', name: 'scatter', children: [], line: s.line, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
          if (props.name) node.label = props.name;
          const inv = Mat.invert(ctx.mat);
          const sample = area
            ? () => ({ local: [(rng() - 0.5) * area[0], 0, (rng() - 0.5) * area[1]], normal: null })
            : (() => {
              const next = surfaceSampler(target, rng, top);
              return () => {
                const hit = next();
                return hit && { local: Mat.point(inv, hit.point), normal: unit(Mat.dirT(ctx.mat, hit.normal)) };
              };
            })();
          const style = styleOf(ctx.style, props);
          for (let k = 0; k < n; k++) {
            const hit = sample();
            if (!hit) continue;
            const spin = Math.round(rng() * 3600) / 10;
            const rotation = upright || !hit.normal ? [0, spin, 0] : aimRotation(hit.normal, [0, spin, 0]);
            const copy = {
              type: 'group', name: 'Copy ' + (k + 1), children: [], line: s.line,
              position: hit.local.map((v) => Math.round(v * 1e6) / 1e6), rotation, scale: [1, 1, 1],
            };
            const c = child(ctx, { style, out: copy.children, mat: Mat.mul(ctx.mat, Mat.compose(copy.position, copy.rotation, copy.scale)) });
            if (varName) c.env.def(varName, k);
            execBlock(s.body, c);
            node.children.push(copy);
          }
          push(ctx, node);
          return;
        }
        case 'along': {
          const w = s.words;
          const pts = evalExpr(w[0], ctx.env);
          const n = Math.floor(num(evalExpr(w[1], ctx.env)));
          if (n < 1 || n > 10000) throw new ClayError('along needs 1 to 10000 copies, e.g.  along path 12');
          let follow = false, closed = false, varName = null;
          const rest = [];
          for (let i = 2; i < w.length; i++) {
            const k2 = kw(w[i]);
            const isVar = ctx.env.has(w[i]);
            if (!isVar && ['follow', 'folge', 'folgen'].includes(k2)) follow = true;
            else if (!isVar && ['closed', 'geschlossen', 'loop'].includes(k2)) closed = true;
            else if (k2 === 'as' && i + 1 < w.length) varName = w[++i];
            else rest.push(w[i]);
          }
          if (varName && (!isIdent(varName) || isReserved(varName))) throw new ClayError(`"${varName}" can't be used as the counter name.`);
          const sp = splineOf(pts, closed);
          if (sp.at(0).length !== 3) throw new ClayError('"along" needs points with 3 values (x y z), e.g. vec(0, 1, 0).');
          const props = readProps(rest, 0, ctx.env, ['color', 'material', 'opacity', 'name']);
          const node = { type: 'group', name: 'along', children: [], line: s.line, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
          if (props.name) node.label = props.name;
          const style = styleOf(ctx.style, props);
          for (let k = 0; k < n; k++) {
            const t = closed ? k / n : n === 1 ? 0 : k / (n - 1);
            const copy = {
              type: 'group', name: 'Copy ' + (k + 1), children: [], line: s.line,
              position: sp.at(t), rotation: follow ? aimRotation(sp.dir(t), [0, 0, 0]) : [0, 0, 0], scale: [1, 1, 1],
            };
            const c = child(ctx, { style, out: copy.children, mat: Mat.mul(ctx.mat, Mat.compose(copy.position, copy.rotation, copy.scale)) });
            if (varName) c.env.def(varName, k);
            execBlock(s.body, c);
            node.children.push(copy);
          }
          push(ctx, node);
          return;
        }
        case 'modify': {
          const props = readProps(s.words, 0, ctx.env, [...GROUP_PROPS, 'detail']);
          const style = styleOf(ctx.style, props);
          const amount = s.amount === null ? null : num(evalExpr(s.amount, ctx.env));
          let node;
          if (s.op === 'subdivide') {
            const levels = amount === null ? 2 : Math.round(amount);
            if (levels < 1 || levels > 4) throw new ClayError('subdivide can be 1 to 4 (how often it smooths), e.g.  subdivide 2');
            node = Object.assign({ type: 'subdivide', levels, children: [], line: s.line }, transformOf(props));
            node.override = props.color || props.material || props.opacity || props.texture ? style : null;
          } else {
            const a = amount === null ? 0.05 : amount;
            if (!(a > 0)) throw new ClayError(`The value after "${s.op}" must be greater than 0, e.g.  ${s.op} 0.05`);
            node = Object.assign({ type: 'smooth', op: s.op, k: 0, children: [], line: s.line }, transformOf(props));
            if (s.op === 'bevel') node.blur = a; else node.shell = a;
            node.detail = props.detail ? Math.max(16, Math.min(200, Math.round(props.detail[0]))) : 80;
            node.material = style.material;
            node.opacity = style.opacity;
            node.texture = style.texture || null;
            node.override = props.color ? style : null;
          }
          place(node, props);
          execBlock(s.body, child(ctx, { style, out: node.children, mat: frameOf(ctx, node) }));
          if (!node.children.length) throw new ClayError(`"${s.op}" needs at least one shape inside.`);
          push(ctx, node);
          return;
        }
      }
    }

    const nodes = [];
    execBlock(ast, { env: new Env(null), style: { color: '#d9cbb8', material: 'normal', opacity: 1, texture: null }, out: nodes, depth: 0, mat: Mat.identity() });
    // Poses written after their joint
    if (state.poses.size) {
      const walk = (list) => list.forEach((n) => {
        if (n.joint && !n.posed) {
          const pose = state.poses.get(n.joint.toLowerCase());
          if (pose) { n.rotation = combineRotation(n.rotation, pose); n.posed = true; }
        }
        if (n.children) walk(n.children);
      });
      walk(nodes);
    }
    state.named = new Map();
    return { nodes, shapes, params: [...state.params.values()], warnings: state.warnings };
  }

  // For indentation in the editor: does the line start a block?
  function opensBlock(lineText) {
    const t = stripComment(lineText).trim();
    if (!t) return false;
    return BLOCK_OPENERS.includes(kw(t.split(/\s+/)[0]));
  }

  // ---------------------------------------------------------------------------
  // For the editor: change one property in a line, e.g. "at" after
  // an object was moved with the mouse.
  // ---------------------------------------------------------------------------

  const LITERAL = /^[-+]?(\d+\.?\d*|\.\d+)$/;

  function lineInfo(lineText) {
    const ci = commentIndex(lineText);
    const code = ci < 0 ? lineText : lineText.slice(0, ci);
    let words;
    try { words = splitWords(code.trim(), 0); } catch (e) { return null; }
    return { indent: /^\s*/.exec(code)[0], words, comment: ci < 0 ? '' : lineText.slice(ci) };
  }

  function findProp(words, prop) {
    for (let i = 1; i < words.length; i++) {
      if (kw(words[i]) !== prop) continue;
      let j = i + 1;
      while (j < words.length && j - i - 1 < PROPS[prop][1] && !(kw(words[j]) in PROPS)) j++;
      return { index: i, args: words.slice(i + 1, j) };
    }
    return null;
  }

  const lineProp = {
    // May the property be changed? (No if it contains math, e.g. "at x 0 0")
    editable(lineText, prop) {
      const info = lineInfo(lineText);
      if (!info || !info.words.length) return false;
      if (prop === 'rotate' && findProp(info.words, 'aim')) return false;
      if (prop === 'at' && findProp(info.words, 'on')) return false;
      const f = findProp(info.words, prop);
      if (!f) return true;
      if (prop === 'color' || prop === 'material' || prop === 'texture') return f.args.length > 0;
      return f.args.every((a) => LITERAL.test(a));
    },
    get(lineText, prop) {
      const info = lineInfo(lineText);
      const f = info && findProp(info.words, prop);
      return f ? f.args : null;
    },
    // values = list of words, or null to remove
    set(lineText, prop, values) {
      const info = lineInfo(lineText);
      if (!info) return null;
      const { indent, words, comment } = info;
      const f = findProp(words, prop);
      if (f) {
        if (values === null) words.splice(f.index, 1 + f.args.length);
        else words.splice(f.index + 1, f.args.length, ...values);
      } else if (values !== null) {
        words.push(prop, ...values);
      }
      return indent + words.join(' ') + (comment ? '  ' + comment : '');
    },
  };

  const Clay = {
    run, parse, ClayError, commentIndex, opensBlock, kw, lineProp, SHAPE_PROPS, autoClose, LIBRARY,
    // For the editor: distance fields for "smooth" blocks
    geom: { Mat, sdfNode, sminK, smoothField, membraneMesh, loftRings, loftField, loftTriangles, color: () => fieldColor },
    SHAPES, POINT_SHAPES, CSG_WORDS, PROPS, MATERIALS, TEXTURES, TEXTURE_LIST, BRUSH_NAMES, setPhotoTextures,
    photoTextures: () => [...PHOTO_TEXTURES.keys()], FUNCS: Object.keys(FUNCS),
    BLOCK_WORDS, STATEMENT_WORDS, HELPER_WORDS, ALIASES, MATERIAL_ALIASES, COLOR_ALIASES,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Clay;
  else root.Clay = Clay;
})(typeof window !== 'undefined' ? window : globalThis);
