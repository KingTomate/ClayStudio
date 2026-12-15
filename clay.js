/*
 * Clay – eine einfache Sprache, um 3D-Modelle zu bauen.
 *
 * Beispiel:
 *   color red
 *   cube size 2 at 0 1 0
 *
 * Clay.run(code) liefert eine Liste von Objekten (Formen und Gruppen),
 * die ClayStudio dann in 3D anzeigt. Diese Datei braucht kein three.js
 * und läuft im Browser und in Node.js.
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
  // Wörter der Sprache
  // ---------------------------------------------------------------------------

  // Einfache Formen (eine Zeile)
  const SHAPES = ['cube', 'box', 'sphere', 'cylinder', 'cone', 'pyramid', 'torus', 'capsule', 'plane', 'gem', 'text'];
  // Formen aus Punkten (Block mit "point"-Zeilen)
  const POINT_SHAPES = { lathe: 2, extrude: 2, pipe: 3 };
  // Formen verrechnen (Boolean)
  const CSG_WORDS = ['union', 'subtract', 'intersect'];
  const BLOCK_WORDS = ['repeat', 'group', 'define', 'if', 'else', 'end', 'mirror', 'array', ...CSG_WORDS, ...Object.keys(POINT_SHAPES)];
  const STATEMENT_WORDS = ['let', 'seed', 'color', 'material', 'opacity', 'point', 'fn'];
  const HELPER_WORDS = ['as', 'times', 'from', 'to', 'step', 'in'];

  // Eigenschaft -> [mindestens, höchstens] Werte
  const PROPS = {
    at: [3, 3], rotate: [1, 3], scale: [1, 3], size: [1, 3],
    radius: [1, 1], height: [1, 1], width: [1, 1], depth: [1, 1],
    tube: [1, 1], top: [1, 1], segments: [1, 1], round: [1, 1],
    color: [1, 3], material: [1, 1], opacity: [1, 1],
  };

  const COMMON_PROPS = ['at', 'rotate', 'scale', 'color', 'material', 'opacity', 'size'];
  const GROUP_PROPS = ['at', 'rotate', 'scale', 'color', 'material', 'opacity'];
  const SHAPE_PROPS = {
    text: ['depth', 'round'],
    lathe: ['segments'],
    extrude: ['depth', 'round'],
    pipe: ['radius', 'segments'],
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
  };

  const MATERIALS = ['normal', 'matte', 'shiny', 'metal', 'glass', 'glow'];

  // Deutsche Wörter dürfen auch benutzt werden
  const ALIASES = {
    'würfel': 'cube', wuerfel: 'cube', quader: 'box', kugel: 'sphere', zylinder: 'cylinder',
    kegel: 'cone', pyramide: 'pyramid', ring: 'torus', donut: 'torus', kapsel: 'capsule',
    ebene: 'plane', fläche: 'plane', flaeche: 'plane', edelstein: 'gem', kristall: 'gem',
    farbe: 'color', colour: 'color', bei: 'at', position: 'at', drehe: 'rotate', drehung: 'rotate',
    skaliere: 'scale', 'größe': 'size', groesse: 'size', 'höhe': 'height', hoehe: 'height',
    breite: 'width', tiefe: 'depth', dicke: 'tube', spitze: 'top', segmente: 'segments',
    deckkraft: 'opacity',
    setze: 'let', var: 'let', wiederhole: 'repeat', als: 'as', mal: 'times',
    gruppe: 'group', definiere: 'define', wenn: 'if', sonst: 'else', ende: 'end', zufallssaat: 'seed',
    rund: 'round', rundung: 'round', schrift: 'text',
    drehform: 'lathe', vase: 'lathe', profil: 'extrude', rohr: 'pipe', schlauch: 'pipe', punkt: 'point',
    vereine: 'union', plus: 'union', abziehen: 'subtract', minus: 'subtract', schneide: 'intersect',
    schnitt: 'intersect', spiegle: 'mirror', spiegel: 'mirror', spiegeln: 'mirror',
    reihe: 'array', kopien: 'array', funktion: 'fn', function: 'fn', von: 'from', bis: 'to', schritt: 'step',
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

  // Fallback, falls es kein CSS.supports gibt (z.B. in Node.js)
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
  const BLOCK_OPENERS = ['repeat', 'group', 'define', 'if', 'else', 'mirror', 'array', ...CSG_WORDS, ...Object.keys(POINT_SHAPES)];

  // ---------------------------------------------------------------------------
  // Hilfen für gute Fehlermeldungen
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
    return best && bestD <= Math.max(w.length >= 4 ? 2 : 1, Math.floor(w.length / 3)) ? ` Meintest du "${best}"?` : '';
  }

  // ---------------------------------------------------------------------------
  // Zeilen zerlegen
  // ---------------------------------------------------------------------------

  // Liefert die Stelle, an der ein Kommentar beginnt (# oder //), oder -1.
  // "#ff0000" am Wortanfang ist eine Farbe und kein Kommentar.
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

  // Trennt eine Zeile an Leerzeichen – aber nicht innerhalb von ( ) oder " ".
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
        if (depth < 0) throw new ClayError(`Hier ist eine "${ch}" zu viel.`, line);
      }
      if (/\s/.test(ch) && depth === 0) {
        if (cur) { out.push(cur); cur = ''; }
        continue;
      }
      cur += ch;
    }
    if (inStr) throw new ClayError('Ein Text in " " wurde nicht geschlossen.', line);
    if (depth > 0) throw new ClayError('Es fehlt eine ")" oder "]".', line);
    if (cur) out.push(cur);
    return out;
  }

  // ---------------------------------------------------------------------------
  // Rechenausdrücke:  2 + 3 * i,  sin(winkel) * 2,  hsl(i * 10)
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

  // Weiches "Rauschen" für Landschaften, Steine, Wellen (Werte 0 bis 1)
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
    if (!Array.isArray(v)) throw new ClayError('Hier wird eine Liste gebraucht, z.B. [1, 2, 3].');
    return v;
  };
  const range = (a, b, st = 1) => {
    if (b === undefined) { b = a; a = 0; } else b = num(b) + (num(st) > 0 ? 1e-9 : -1e-9);
    const out = [];
    for (let x = num(a); num(st) > 0 ? x < num(b) : x > num(b); x += num(st)) {
      out.push(Math.round(x * 1e9) / 1e9);
      if (out.length > 100000) throw new ClayError('range ist zu lang.');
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
  };
  const CONSTANTS = { pi: Math.PI, true: true, false: false, wahr: true, falsch: false };

  function num(v) {
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (Array.isArray(v)) throw new ClayError('Hier wird eine Zahl gebraucht, nicht eine Liste. Mit liste[i] bekommst du einen Eintrag.');
    if (typeof v !== 'number') throw new ClayError(`Hier wird eine Zahl gebraucht, nicht "${v}".`);
    if (!isFinite(v)) throw new ClayError('Das Ergebnis ist keine gültige Zahl (z.B. durch 0 geteilt?).');
    return v;
  }

  function tokenize(src) {
    const re = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|"([^"]*)"|([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)|(<=|>=|==|!=|[-+*/%^(),<>=\[\]]))/y;
    const out = [];
    while (re.lastIndex < src.length) {
      const start = re.lastIndex;
      const m = re.exec(src);
      if (!m) {
        const rest = src.slice(start).trim();
        if (!rest) break;
        throw new ClayError(`Das Zeichen "${rest[0]}" verstehe ich nicht.`);
      }
      if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
      else if (m[2] !== undefined) out.push({ t: 'str', v: m[2] });
      else if (m[3] !== undefined) out.push({ t: 'id', v: m[3] });
      else out.push({ t: 'op', v: m[4] });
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
          ? (e) => { const x = l(e), y = r(e); return typeof x === 'string' || typeof y === 'string' ? String(x) + String(y) : num(x) + num(y); }
          : (e) => num(l(e)) - num(r(e));
      }
      return a;
    }
    function parseMul() {
      let a = parseUnary();
      while (isOp(peek(), '*', '/', '%')) {
        const op = toks[p++].v;
        const l = a, r = parseUnary();
        if (op === '*') a = (e) => num(l(e)) * num(r(e));
        else if (op === '/') a = (e) => { const d = num(r(e)); if (d === 0) throw new ClayError('Durch 0 kann man nicht teilen.'); return num(l(e)) / d; };
        else a = (e) => num(l(e)) % num(r(e));
      }
      return a;
    }
    function parseUnary() {
      if (isOp(peek(), '-')) { p++; const a = parseUnary(); return (e) => -num(a(e)); }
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
        if (!isOp(toks[p++], ']')) throw new ClayError(`In "${src}" fehlt eine "]".`);
        a = (e) => {
          const L = base(e);
          if (!Array.isArray(L) && typeof L !== 'string') throw new ClayError('[ ] geht nur bei Listen und Texten.');
          if (!L.length) throw new ClayError('Die Liste ist leer.');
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
        if (!isOp(toks[p++], ']')) throw new ClayError(`In "${src}" fehlt eine "]".`);
        return (e) => items.map((f) => f(e));
      }
      if (!t) throw new ClayError(`Der Ausdruck "${src}" ist unvollständig.`);
      if (t.t === 'num' || t.t === 'str') { const v = t.v; return () => v; }
      if (isOp(t, '(')) {
        const a = parseOr();
        if (!isOp(toks[p++], ')')) throw new ClayError(`In "${src}" fehlt eine ")".`);
        return a;
      }
      if (t.t === 'id') {
        const name = t.v;
        const lower = name.toLowerCase();
        if (isOp(peek(), '(') && (lower === 'if' || lower === 'wenn')) {
          // if(bedingung, dann, sonst) – rechnet nur den Teil aus, der gebraucht wird
          p++;
          const c = parseOr();
          if (!isOp(toks[p++], ',')) throw new ClayError('So geht es:  if(bedingung, wert1, wert2)');
          const a = parseOr();
          if (!isOp(toks[p++], ',')) throw new ClayError('So geht es:  if(bedingung, wert1, wert2)');
          const b = parseOr();
          if (!isOp(toks[p++], ')')) throw new ClayError(`Bei "${name}(" fehlt eine ")".`);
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
          if (!isOp(toks[p++], ')')) throw new ClayError(`Bei "${name}(" fehlt eine ")".`);
          if (fn) return (e) => fn(...args.map((a) => a(e)));
          return (e) => callUserFn(e, name, args.map((a) => a(e)));
        }
        if (lower in CONSTANTS) { const v = CONSTANTS[lower]; return () => v; }
        return (e) => e.get(name);
      }
      throw new ClayError(`"${t.v}" passt an dieser Stelle nicht.`);
    }

    const fn = parseOr();
    if (p < toks.length) throw new ClayError(`"${toks[p].v}" passt in "${src}" nicht.`);
    exprCache.set(src, fn);
    return fn;
  }

  const evalExpr = (src, env) => compile(src)(env);

  // Eigene Funktionen:  fn hoch(x) = x * x
  function callUserFn(env, name, values) {
    const holder = env.lookup('%' + name.toLowerCase());
    if (!holder) {
      const own = [];
      for (let e = env; e; e = e.parent) for (const k of e.vars.keys()) if (k.startsWith('%')) own.push(k.slice(1));
      throw new ClayError(`Die Funktion "${name}" gibt es nicht.${suggest(name.toLowerCase(), [...Object.keys(FUNCS), ...own])}`);
    }
    const f = holder.vars.get('%' + name.toLowerCase());
    if (values.length !== f.params.length) {
      throw new ClayError(`"${f.name}" braucht ${f.params.length} Wert(e) (${f.params.join(', ')}), bekommen hat sie ${values.length}.`);
    }
    if (++state.fnDepth > 200) throw new ClayError(`"${f.name}" ruft sich zu oft selbst auf.`);
    try {
      const local = new Env(f.env);
      f.params.forEach((prm, i) => local.def(prm, values[i]));
      return compile(f.expr)(local);
    } finally {
      state.fnDepth--;
    }
  }

  // ---------------------------------------------------------------------------
  // Variablen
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
        throw new ClayError(`Die Variable "${name}" kenne ich nicht.${suggest(name, known)} Lege sie mit "let ${name} = ..." an.`);
      }
      return e.vars.get(name);
    }
    set(name, v) { (this.lookup(name) || this).vars.set(name, v); }
    def(name, v) { this.vars.set(name, v); }
  }

  // ---------------------------------------------------------------------------
  // Parser: Text -> Befehle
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
              ? '"end" gehört zu keinem Block (repeat, group, define oder if).'
              : '"else" geht nur innerhalb von "if".', line);
          }
          if (words.length > 1) throw new ClayError(`Nach "${words[0]}" darf nichts mehr stehen.`, line);
          return { body, endWord: k };
        }

        const assign = ASSIGN_RE.exec(text);
        if (k === 'let' || (assign && !SHAPES.includes(k) && !BLOCK_WORDS.includes(k))) {
          const rest = k === 'let' ? text.slice(words[0].length).trim() : text;
          const m = ASSIGN_RE.exec(rest);
          if (!m) throw new ClayError('So legst du eine Variable an:  let name = wert', line);
          if (!m[2].trim()) throw new ClayError('Nach "=" fehlt ein Wert.', line);
          if (isReserved(m[1])) throw new ClayError(`"${m[1]}" ist ein Befehlswort und kann kein Variablenname sein.`, line);
          body.push({ k: 'let', name: m[1], expr: m[2].trim(), line });
          continue;
        }

        if (k === 'repeat' && words.length >= 3 && ['from', 'in'].includes(kw(words[2]))) {
          // repeat i from 1 to 10 step 2   |   repeat farbe in ["red", "blue"]
          const varName = words[1];
          if (!isIdent(varName) || isReserved(varName)) throw new ClayError(`"${varName}" geht nicht als Name für den Zähler.`, line);
          let stmt;
          if (kw(words[2]) === 'in') {
            if (words.length !== 4) throw new ClayError('So geht es:  repeat farbe in ["red", "blue"]   (Liste ohne Leerzeichen oder in Klammern)', line);
            stmt = { k: 'each', varName, list: words[3] };
          } else {
            const w = words.slice(3);
            if (w.length < 3 || kw(w[1]) !== 'to' || (w.length !== 3 && (w.length !== 5 || kw(w[3]) !== 'step'))) {
              throw new ClayError('So geht es:  repeat i from 1 to 10   oder   repeat i from 0 to 1 step 0.1', line);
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
          if (!w.length) throw new ClayError('Wie viele Kopien? Zum Beispiel:  array 8 rotate 45', line);
          let varName = null;
          if (w.length >= 3 && kw(w[w.length - 2]) === 'as') {
            varName = w[w.length - 1];
            if (!isIdent(varName) || isReserved(varName)) throw new ClayError(`"${varName}" geht nicht als Name für den Zähler.`, line);
            w = w.slice(0, -2);
          }
          const blk = parseBlock(['end'], line, 'array');
          body.push({ k: 'array', count: w[0], words: w.slice(1), varName, body: blk.body, line });
          continue;
        }

        if (k === 'fn') {
          const m = /^([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)\s*\(([^)]*)\)\s*=(.+)$/.exec(text.slice(words[0].length).trim());
          if (!m) throw new ClayError('So geht eine eigene Funktion:  fn hoch(x) = x * x', line);
          const params = m[2].split(',').map((x) => x.trim()).filter(Boolean);
          for (const prm of params) if (!isIdent(prm)) throw new ClayError(`"${prm}" geht nicht als Name für einen Wert.`, line);
          if (FUNCS[m[1].toLowerCase()]) throw new ClayError(`"${m[1]}" gibt es schon als Funktion. Nimm einen anderen Namen.`, line);
          body.push({ k: 'fn', name: m[1], params, expr: m[3].trim(), line });
          continue;
        }

        if (k === 'repeat') {
          let w = words.slice(1);
          if (!w.length) throw new ClayError('Wie oft? Zum Beispiel:  repeat 5 as i', line);
          const count = w[0];
          w = w.slice(1);
          if (w.length && kw(w[0]) === 'times') w = w.slice(1);
          let varName = null;
          if (w.length) {
            if (kw(w[0]) !== 'as' || w.length !== 2 || !isIdent(w[1])) {
              throw new ClayError('So geht repeat:  repeat 5 as i   (für Rechnungen mit Leerzeichen: repeat (n * 2) as i)', line);
            }
            varName = w[1];
            if (isReserved(varName)) throw new ClayError(`"${varName}" ist ein Befehlswort und kann kein Variablenname sein.`, line);
          }
          const blk = parseBlock(['end'], line, 'repeat');
          body.push({ k: 'repeat', count, varName, body: blk.body, line });
          continue;
        }

        if (k === 'if') {
          const expr = text.slice(words[0].length).trim();
          if (!expr) throw new ClayError('Nach "if" fehlt eine Bedingung, z.B.  if i > 3', line);
          const blk = parseBlock(['end', 'else'], line, 'if');
          let elseBody = [];
          if (blk.endWord === 'else') elseBody = parseBlock(['end'], line, 'if').body;
          body.push({ k: 'if', expr, body: blk.body, elseBody, line });
          continue;
        }

        if (k === 'group') {
          const blk = parseBlock(['end'], line, 'group');
          body.push({ k: 'group', words: words.slice(1), body: blk.body, line });
          continue;
        }

        if (k === 'define') {
          const name = words[1];
          if (!name || !isIdent(name)) throw new ClayError('So geht define:  define baum hoehe   ...   end', line);
          if (isReserved(name) || kw(name) in PROPS) throw new ClayError(`"${name}" ist schon ein Befehlswort. Nimm einen anderen Namen.`, line);
          // Werte dürfen einen Standardwert haben:  define baum h=2 farbe="green"
          const params = words.slice(2).map((prm) => {
            const m = /^([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)(?:=(.+))?$/.exec(prm);
            if (!m || isReserved(m[1])) throw new ClayError(`"${prm}" geht nicht als Name für einen Wert.`, line);
            return { name: m[1], def: m[2] === undefined ? null : m[2] };
          });
          let seenDefault = false;
          for (const prm of params) {
            if (prm.def !== null) seenDefault = true;
            else if (seenDefault) throw new ClayError(`"${prm.name}" braucht auch einen Standardwert, weil ein Wert davor einen hat.`, line);
          }
          const blk = parseBlock(['end'], line, 'define');
          body.push({ k: 'define', name, params, body: blk.body, line });
          continue;
        }

        if (k === 'seed') {
          const expr = text.slice(words[0].length).trim();
          if (!expr) throw new ClayError('Nach "seed" fehlt eine Zahl, z.B.  seed 42', line);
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
          if (!axes.some(Boolean)) throw new ClayError('Wo soll gespiegelt werden? Zum Beispiel:  mirror x', line);
          const blk = parseBlock(['end'], line, words[0]);
          body.push({ k: 'mirror', axes, words: words.slice(w), body: blk.body, line });
          continue;
        }

        if (k === 'point') {
          body.push({ k: 'point', words: words.slice(1), line });
          continue;
        }

        if (k === 'color' || k === 'material' || k === 'opacity') {
          body.push({ k: 'style', words, line });
          continue;
        }

        if (SHAPES.includes(k)) {
          body.push({ k: 'shape', shape: k, words: words.slice(1), line });
          continue;
        }

        if (k in PROPS) {
          throw new ClayError(`"${words[0]}" ist eine Eigenschaft und muss hinter einer Form stehen, z.B.  cube ${words[0]} ...`, line);
        }
        if (!isIdent(words[0])) throw new ClayError(`Eine Zeile muss mit einem Befehl anfangen, nicht mit "${words[0]}".`, line);
        body.push({ k: 'call', name: words[0], words: words.slice(1), line });
      }
      if (endWords.length) {
        throw new ClayError(`Zum "${openWord}" in Zeile ${openLine} fehlt das "end".`, openLine);
      }
      return { body, endWord: null };
    }

    return parseBlock([], 0, '').body;
  }

  // ---------------------------------------------------------------------------
  // Farben und Materialien
  // ---------------------------------------------------------------------------

  // Alle Farbnamen aus dem Web (CSS), damit Clay überall gleich funktioniert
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
    throw new ClayError(`Die Farbe "${str}" kenne ich nicht.${suggest(l, [...Object.keys(COLOR_ALIASES), ...BASIC_COLORS])}`);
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
    throw new ClayError('Eine Farbe ist ein Name (red), ein Code (#ff8800), rgb(255, 0, 0) oder hsl(120).');
  }

  function resolveMaterial(word, env) {
    let v = word;
    if (env.has(word)) v = env.get(word);
    const l = String(v).toLowerCase();
    const m = MATERIAL_ALIASES[l] || l;
    if (!MATERIALS.includes(m)) {
      throw new ClayError(`Das Material "${v}" gibt es nicht. Es gibt: ${MATERIALS.join(', ')}.${suggest(l, MATERIALS)}`);
    }
    return m;
  }

  // ---------------------------------------------------------------------------
  // Eigenschaften lesen:  size 2 at 0 1 0 color red
  // ---------------------------------------------------------------------------

  function readProps(words, start, env, allowed) {
    const props = {};
    let i = start;
    while (i < words.length) {
      const w = words[i];
      const k = kw(w);
      if (!(k in PROPS)) {
        if (!isIdent(w) || env.has(w)) throw new ClayError(`Zu viele Werte: Mit "${w}" weiß ich nichts anzufangen.`);
        throw new ClayError(`"${w}" kenne ich hier nicht.${suggest(k, allowed)} Möglich: ${allowed.join(', ')}`);
      }
      if (!allowed.includes(k)) throw new ClayError(`"${w}" geht hier nicht. Möglich: ${allowed.join(', ')}`);
      const [min, max] = PROPS[k];
      const args = [];
      i++;
      while (i < words.length && args.length < max) {
        const next = words[i];
        const nk = kw(next);
        // Ein Eigenschaftswort beendet die Werte – außer es ist eine eigene Variable
        if (nk in PROPS && !env.has(next)) break;
        args.push(next);
        i++;
      }
      if (args.length < min) throw new ClayError(`Nach "${w}" ${min === 1 ? 'fehlt ein Wert' : 'müssen ' + min + ' Werte stehen'}.`);
      if (min === 1 && max === 3 && args.length === 2) throw new ClayError(`"${w}" braucht 1 oder 3 Werte, nicht 2.`);

      if (k === 'color') props.color = resolveColor(args, env);
      else if (k === 'material') props.material = resolveMaterial(args[0], env);
      else props[k] = args.map((a) => num(evalExpr(a, env)));
    }
    return props;
  }

  // ---------------------------------------------------------------------------
  // Ausführen
  // ---------------------------------------------------------------------------

  const LIMITS = { shapes: 20000, steps: 1000000, depth: 40 };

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
    return s;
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
    for (const p of ['width', 'height', 'depth', 'radius', 'tube', 'top', 'segments', 'round']) {
      if (props[p]) d[p] = props[p][0];
    }
    for (const [p, v] of Object.entries(d)) {
      if (typeof v !== 'number') continue;
      if (p === 'top' || p === 'round') {
        if (v < 0) throw new ClayError(`"${p}" darf nicht kleiner als 0 sein (ist ${v}).`);
      } else if (v <= 0) throw new ClayError(`"${p}" muss größer als 0 sein (ist ${v}).`);
    }
    if (d.round && (shape === 'cube' || shape === 'box')) {
      d.round = Math.min(d.round, Math.min(d.width, d.height, d.depth) / 2 - 1e-4);
    }
    if (d.segments != null) d.segments = Math.max(3, Math.min(128, Math.round(d.segments)));
    return Object.assign({ type: 'shape', shape, dims: d, color: style.color, material: style.material, opacity: style.opacity, line },
      transformOf(props));
  }

  function run(src) {
    const ast = parse(src);
    state.rng = mulberry32(1);
    state.fnDepth = 0;
    let steps = 0;
    let shapes = 0;

    function execBlock(stmts, ctx) {
      // "define" gilt im ganzen Block, auch vor der Zeile, in der es steht
      for (const s of stmts) {
        if (s.k === 'define') ctx.env.def('@' + s.name.toLowerCase(), { name: s.name, params: s.params, body: s.body, env: ctx.env });
        if (s.k === 'fn') ctx.env.def('%' + s.name.toLowerCase(), { name: s.name, params: s.params, expr: s.expr, env: ctx.env });
      }
      for (const s of stmts) {
        if (++steps > LIMITS.steps) throw new ClayError('Das sind zu viele Schritte – ist eine Schleife zu groß?', s.line);
        try {
          execStmt(s, ctx);
        } catch (err) {
          if (err instanceof ClayError) { if (err.line == null) err.line = s.line; throw err; }
          if (err instanceof RangeError) throw new ClayError('Zu tief verschachtelt.', s.line);
          throw new ClayError(err.message, s.line);
        }
      }
    }

    function child(ctx, extra) {
      return Object.assign({
        env: new Env(ctx.env), style: Object.assign({}, ctx.style), out: ctx.out, depth: ctx.depth,
        points: ctx.points, pointDim: ctx.pointDim, pointShape: ctx.pointShape,
      }, extra);
    }

    function countShape() {
      if (++shapes > LIMITS.shapes) throw new ClayError(`Mehr als ${LIMITS.shapes} Formen – das wird zu langsam.`);
    }

    function push(ctx, node) {
      if (!ctx.out) throw new ClayError(`In "${ctx.pointShape}" dürfen nur "point"-Zeilen stehen (und let, repeat, if).`);
      ctx.out.push(node);
    }

    function execStmt(s, ctx) {
      switch (s.k) {
        case 'define': return;
        case 'fn': return;
        case 'range': {
          const a = num(evalExpr(s.from, ctx.env)), b = num(evalExpr(s.to, ctx.env)), st = num(evalExpr(s.step, ctx.env));
          if (st === 0) throw new ClayError('"step" darf nicht 0 sein.');
          if (Math.abs((b - a) / st) > 100000) throw new ClayError('Diese Schleife ist zu lang (höchstens 100000 Runden).');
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
          if (n > 10000) throw new ClayError('array geht höchstens bis 10000 Kopien.');
          const props = readProps(s.words, 0, ctx.env, ['at', 'rotate', 'scale']);
          const step = transformOf(props);
          const node = { type: 'group', name: 'array', children: [], line: s.line, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
          for (let k = 0; k < n; k++) {
            const copy = {
              type: 'group', name: 'Kopie ' + (k + 1), children: [], line: s.line,
              position: step.position.map((v) => v * k),
              rotation: step.rotation.map((v) => v * k),
              scale: step.scale.map((v) => Math.pow(v, k)),
            };
            const c = child(ctx, { out: copy.children });
            if (s.varName) c.env.def(s.varName, k);
            execBlock(s.body, c);
            node.children.push(copy);
          }
          push(ctx, node);
          return;
        }
        case 'let':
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
              throw new ClayError('Welcher Text? Zum Beispiel:  text "Hallo" size 1');
            }
            content = String(evalExpr(w, ctx.env));
            if (!content.trim()) throw new ClayError('Der Text ist leer.');
            start = 1;
          }
          const props = readProps(s.words, start, ctx.env, allowed);
          countShape();
          const node = makeShape(s.shape, props, styleOf(ctx.style, props), s.line);
          if (content !== null) node.text = content;
          push(ctx, node);
          return;
        }
        case 'pointshape': {
          const allowed = [...GROUP_PROPS, ...SHAPE_PROPS[s.shape]];
          const props = readProps(s.words, 0, ctx.env, allowed);
          const c = child(ctx, { out: null, points: [], pointDim: POINT_SHAPES[s.shape], pointShape: s.shape });
          execBlock(s.body, c);
          const need = s.shape === 'extrude' ? 3 : 2;
          if (c.points.length < need) {
            throw new ClayError(`"${s.shape}" braucht mindestens ${need} Punkte (point-Zeilen), hat aber ${c.points.length}.`);
          }
          if (s.shape === 'lathe' && c.points.some((p) => p[0] < 0)) {
            throw new ClayError('Bei "lathe" muss der erste Wert jedes Punkts (der Abstand zur Mitte) 0 oder mehr sein.');
          }
          countShape();
          const node = makeShape(s.shape, props, styleOf(ctx.style, props), s.line);
          node.points = c.points;
          push(ctx, node);
          return;
        }
        case 'point': {
          if (!ctx.points) throw new ClayError('"point" geht nur innerhalb von lathe, extrude oder pipe.');
          const vals = s.words.map((w) => num(evalExpr(w, ctx.env)));
          if (vals.length !== ctx.pointDim) {
            throw new ClayError(`In "${ctx.pointShape}" braucht jeder Punkt ${ctx.pointDim} Zahlen (${ctx.pointDim === 2 ? 'x y' : 'x y z'}), nicht ${vals.length}.`);
          }
          ctx.points.push(vals);
          return;
        }
        case 'csg':
        case 'mirror': {
          const props = readProps(s.words, 0, ctx.env, GROUP_PROPS);
          const node = Object.assign({ type: s.k, children: [], line: s.line }, transformOf(props));
          if (s.k === 'csg') {
            node.op = s.shape;
            // Farbe/Material direkt am Block färben das ganze Ergebnis einheitlich
            node.override = props.color || props.material || props.opacity ? styleOf(ctx.style, props) : null;
          } else {
            node.axes = s.axes;
          }
          execBlock(s.body, child(ctx, { style: styleOf(ctx.style, props), out: node.children }));
          if (s.k === 'csg' && s.shape !== 'union' && node.children.length < 2) {
            throw new ClayError(`"${s.shape}" braucht mindestens 2 Formen: die erste, und was davon ${s.shape === 'subtract' ? 'abgezogen' : 'geschnitten'} wird.`);
          }
          if (s.k === 'csg' && node.children.length === 0) throw new ClayError('"union" braucht mindestens eine Form.');
          push(ctx, node);
          return;
        }
        case 'repeat': {
          const n = Math.floor(num(evalExpr(s.count, ctx.env)));
          if (n > 100000) throw new ClayError('repeat geht höchstens bis 100000.');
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
          execBlock(s.body, child(ctx, { style: styleOf(ctx.style, props), out: node.children }));
          push(ctx, node);
          return;
        }
        case 'call': {
          const holder = ctx.env.lookup('@' + s.name.toLowerCase());
          if (!holder) {
            const defs = [];
            for (let e = ctx.env; e; e = e.parent) for (const key of e.vars.keys()) if (key.startsWith('@')) defs.push(e.vars.get(key).name);
            throw new ClayError(`Den Befehl "${s.name}" kenne ich nicht.${suggest(s.name, [...SHAPES, ...STATEMENT_WORDS, ...BLOCK_WORDS, ...Object.keys(ALIASES), ...defs])}`);
          }
          const def = holder.vars.get('@' + s.name.toLowerCase());
          let i = 0;
          const args = [];
          while (i < s.words.length && args.length < def.params.length) {
            const w = s.words[i];
            if (kw(w) in PROPS && !ctx.env.has(w)) break;
            args.push(w);
            i++;
          }
          const required = def.params.filter((prm) => prm.def === null).length;
          if (args.length < required) {
            const names = def.params.map((prm) => (prm.def === null ? prm.name : `${prm.name}=${prm.def}`)).join(', ');
            throw new ClayError(`"${def.name}" braucht mindestens ${required} Wert(e) (${names}) – bekommen hat es ${args.length}.`);
          }
          const values = args.map((a) => evalExpr(a, ctx.env));
          for (let d = args.length; d < def.params.length; d++) values.push(evalExpr(def.params[d].def, def.env));
          if (ctx.depth + 1 > LIMITS.depth) throw new ClayError(`"${def.name}" ruft sich zu oft selbst auf.`);
          const env = new Env(def.env);
          def.params.forEach((prm, idx) => env.def(prm.name, values[idx]));
          if (ctx.points) {
            // Innerhalb von lathe/extrude/pipe darf ein eigener Befehl Punkte liefern
            if (i < s.words.length) throw new ClayError(`Mit "${s.words[i]}" weiß ich hier nichts anzufangen.`);
            execBlock(def.body, Object.assign({}, ctx, { env, depth: ctx.depth + 1 }));
            return;
          }
          const props = readProps(s.words, i, ctx.env, GROUP_PROPS);
          const node = Object.assign({ type: 'group', children: [], line: s.line, name: def.name }, transformOf(props));
          execBlock(def.body, { env, style: styleOf(ctx.style, props), out: node.children, depth: ctx.depth + 1 });
          push(ctx, node);
          return;
        }
      }
    }

    const nodes = [];
    execBlock(ast, { env: new Env(null), style: { color: '#d9cbb8', material: 'normal', opacity: 1 }, out: nodes, depth: 0 });
    return { nodes, shapes };
  }

  // Für Einrückung im Editor: beginnt die Zeile einen Block?
  function opensBlock(lineText) {
    const t = stripComment(lineText).trim();
    if (!t) return false;
    return BLOCK_OPENERS.includes(kw(t.split(/\s+/)[0]));
  }

  // ---------------------------------------------------------------------------
  // Für den Editor: eine Eigenschaft in einer Zeile ändern, z.B. "at" nachdem
  // ein Objekt mit der Maus verschoben wurde.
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
    // Darf die Eigenschaft geändert werden? (Nein, wenn dort gerechnet wird, z.B. "at x 0 0")
    editable(lineText, prop) {
      const info = lineInfo(lineText);
      if (!info || !info.words.length) return false;
      const f = findProp(info.words, prop);
      if (!f) return true;
      if (prop === 'color' || prop === 'material') return f.args.length > 0;
      return f.args.every((a) => LITERAL.test(a));
    },
    get(lineText, prop) {
      const info = lineInfo(lineText);
      const f = info && findProp(info.words, prop);
      return f ? f.args : null;
    },
    // values = Liste von Wörtern, oder null zum Entfernen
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
    run, parse, ClayError, commentIndex, opensBlock, kw, lineProp, SHAPE_PROPS,
    SHAPES, POINT_SHAPES, CSG_WORDS, PROPS, MATERIALS, FUNCS: Object.keys(FUNCS),
    BLOCK_WORDS, STATEMENT_WORDS, HELPER_WORDS, ALIASES, MATERIAL_ALIASES, COLOR_ALIASES,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Clay;
  else root.Clay = Clay;
})(typeof window !== 'undefined' ? window : globalThis);
