// ClayStudio – Editor und 3D-Ansicht.
// Wird mit esbuild zu app.bundle.js gebaut:  npm run build
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import fontData from './fonts/droid_sans_bold.typeface.json';

const Clay = window.Clay;
const CLAY_EXAMPLES = window.CLAY_EXAMPLES;
// Im Desktop-Programm (Electron) gibt es echte Datei-Dialoge
const desktop = window.claystudio || null;

const $ = (id) => document.getElementById(id);
const codeEl = $('code');
const hlEl = $('highlight');
const gutterEl = $('gutter');
const statusEl = $('status');
const statsEl = $('stats');
const view = $('view');
const STORAGE_KEY = 'claystudio.code';
const TITLE_KEY = 'claystudio.title';
const font = new FontLoader().parse(fontData);

if (desktop) document.body.classList.add('desktop');

// ============================================================================
// 3D-Szene
// ============================================================================

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
view.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x23252d);
scene.fog = new THREE.Fog(0x23252d, 60, 160);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 2000);
camera.position.set(8, 6, 10);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 1, 0);

scene.add(new THREE.HemisphereLight(0xfff4e6, 0x3a3f4f, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(6, 12, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

const grid = new THREE.GridHelper(40, 40, 0x6a6f7e, 0x363a46);
grid.position.y = 0.001;
scene.add(grid);

const shadowCatcher = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
  new THREE.ShadowMaterial({ opacity: 0.28 })
);
shadowCatcher.receiveShadow = true;
shadowCatcher.position.y = -0.03;
scene.add(shadowCatcher);

const modelRoot = new THREE.Group();
modelRoot.name = 'Modell';
scene.add(modelRoot);

let selectionBox = null;
let spinning = false;

function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);

renderer.setAnimationLoop(() => {
  if (spinning) modelRoot.rotation.y += 0.004;
  if (selectionBox) selectionBox.update();
  controls.update();
  renderer.render(scene, camera);
});

// ============================================================================
// Formen bauen
// ============================================================================

const DEG = Math.PI / 180;
const OPEN_SHAPES = new Set(['plane', 'lathe', 'pipe']);

function makeGeometry(n) {
  const d = n.dims;
  const seg = d.segments;
  switch (n.shape) {
    case 'cube':
    case 'box':
      return d.round > 0
        ? new RoundedBoxGeometry(d.width, d.height, d.depth, 4, d.round)
        : new THREE.BoxGeometry(d.width, d.height, d.depth);
    case 'sphere': return new THREE.SphereGeometry(d.radius, seg || 40, Math.max(2, Math.round((seg || 40) / 2)));
    case 'gem': return new THREE.IcosahedronGeometry(d.radius, 0);
    case 'cylinder': return new THREE.CylinderGeometry(d.top ?? d.radius, d.radius, d.height, seg || 40);
    case 'cone': return new THREE.ConeGeometry(d.radius, d.height, seg || 40);
    case 'pyramid': return new THREE.ConeGeometry(d.width * Math.SQRT1_2, d.height, 4).rotateY(Math.PI / 4);
    case 'torus': return new THREE.TorusGeometry(d.radius, d.tube, 20, seg || 48).rotateX(Math.PI / 2);
    case 'capsule': return new THREE.CapsuleGeometry(d.radius, Math.max(0.0001, d.height - 2 * d.radius), 10, seg || 24);
    case 'plane': return new THREE.PlaneGeometry(d.width, d.depth).rotateX(-Math.PI / 2);
    case 'text': {
      const g = new TextGeometry(n.text, {
        font, size: d.size, depth: d.depth, curveSegments: 8,
        bevelEnabled: d.round > 0, bevelThickness: d.round || 0, bevelSize: (d.round || 0) * 0.6, bevelSegments: 3,
      });
      g.center();
      return g;
    }
    case 'lathe':
      return new THREE.LatheGeometry(n.points.map(([x, y]) => new THREE.Vector2(x, y)), d.segments || 48);
    case 'extrude': {
      const shape = new THREE.Shape(n.points.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: d.depth, steps: 1,
        bevelEnabled: d.round > 0, bevelThickness: d.round || 0, bevelSize: d.round || 0, bevelSegments: 3,
      });
      g.translate(0, 0, -d.depth / 2);
      return g;
    }
    case 'pipe': {
      const curve = new THREE.CatmullRomCurve3(n.points.map((p) => new THREE.Vector3(...p)));
      const steps = Math.min(3000, Math.max(64, n.points.length * 6));
      return new THREE.TubeGeometry(curve, steps, d.radius, d.segments || 16, false);
    }
  }
  throw new Error('Unbekannte Form ' + n.shape);
}

const materialCache = new Map();

function makeMaterial(color, kind, opacity, doubleSide) {
  const key = [color, kind, opacity, doubleSide].join('|');
  if (materialCache.has(key)) return materialCache.get(key);
  const c = new THREE.Color(color);
  let m;
  switch (kind) {
    case 'matte': m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, metalness: 0 }); break;
    case 'shiny': m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }); break;
    case 'metal': m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 1 }); break;
    case 'glass': m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.05, metalness: 0, transmission: 1, thickness: 0.6, ior: 1.5 }); break;
    case 'glow': m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6, roughness: 0.5 }); break;
    default: m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 });
  }
  if (opacity < 1) { m.transparent = true; m.opacity = opacity; m.depthWrite = false; }
  if (doubleSide) m.side = THREE.DoubleSide;
  m.name = `${kind}-${c.getHexString()}`;
  materialCache.set(key, m);
  return m;
}

function setupMesh(mesh, castShadow = true) {
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

// Kopiert die Form eines Meshes mit seiner Lage fest in neue Punkte.
// Bei Spiegelungen wird die Reihenfolge der Dreiecks-Ecken umgedreht,
// damit die Außenseite außen bleibt.
function bakedGeometry(mesh, matrix) {
  let g = mesh.geometry.clone();
  g.applyMatrix4(matrix);
  if (matrix.determinant() < 0) {
    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      g.index.needsUpdate = true;
    } else {
      for (const attr of Object.values(g.attributes)) {
        const a = attr.array, s = attr.itemSize;
        for (let v = 0; v < attr.count; v += 3) {
          for (let k = 0; k < s; k++) {
            const i1 = (v + 1) * s + k, i2 = (v + 2) * s + k;
            const t = a[i1]; a[i1] = a[i2]; a[i2] = t;
          }
        }
        attr.needsUpdate = true;
      }
    }
  }
  return g;
}

function meshesOf(obj) {
  const list = [];
  obj.updateMatrixWorld(true);
  obj.traverse((o) => { if (o.isMesh) list.push(o); });
  return list;
}

// --- Spiegeln ---------------------------------------------------------------

function mirroredCopy(inner, sx, sy, sz) {
  const copy = new THREE.Group();
  const m = new THREE.Matrix4().makeScale(sx, sy, sz);
  for (const mesh of meshesOf(inner)) {
    const g = bakedGeometry(mesh, m.clone().multiply(mesh.matrixWorld));
    const c = setupMesh(new THREE.Mesh(g, mesh.material), mesh.castShadow);
    c.userData.line = mesh.userData.line;
    c.name = mesh.name;
    copy.add(c);
  }
  return copy;
}

// --- Boolean (union / subtract / intersect) ---------------------------------

const evaluator = new Evaluator();
evaluator.useGroups = true;
evaluator.attributes = ['position', 'normal'];
const CSG_OPS = { union: ADDITION, subtract: SUBTRACTION, intersect: INTERSECTION };

// CSG-Ergebnisse werden zwischengespeichert, damit das Tippen flüssig bleibt
let csgCache = new Map();
let csgCacheNext = new Map();
const cacheKey = (n) => JSON.stringify(n, (k, v) => (k === 'line' ? undefined : v));

function toBrush(obj) {
  let result = null;
  for (const mesh of meshesOf(obj)) {
    const g = bakedGeometry(mesh, mesh.matrixWorld);
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const b = new Brush(g, mesh.material);
    b.updateMatrixWorld();
    result = result ? evaluator.evaluate(result, b, ADDITION) : b;
  }
  return result;
}

function buildCsg(n) {
  const key = cacheKey(n);
  let cached = csgCache.get(key) || csgCacheNext.get(key);
  if (!cached) {
    const brushes = n.children.map((c) => toBrush(buildNode(c))).filter(Boolean);
    let result = brushes[0];
    for (let i = 1; i < brushes.length; i++) result = evaluator.evaluate(result, brushes[i], CSG_OPS[n.op]);
    const mats = Array.isArray(result.material) ? result.material : [result.material];
    cached = { geometry: result.geometry, materials: mats };
  }
  csgCacheNext.set(key, cached);
  let material = cached.materials.length === 1 ? cached.materials[0] : cached.materials;
  if (n.override) {
    const o = n.override;
    material = makeMaterial(o.color, o.material, o.opacity, false);
  }
  const mesh = setupMesh(new THREE.Mesh(cached.geometry, material));
  mesh.userData.cached = true;
  mesh.name = n.op;
  return mesh;
}

// --- Alles zusammen ---------------------------------------------------------

function buildNode(n) {
  let obj;
  if (n.type === 'group') {
    obj = new THREE.Group();
    obj.name = n.name || 'Gruppe';
    for (const c of n.children) obj.add(buildNode(c));
  } else if (n.type === 'mirror') {
    obj = new THREE.Group();
    obj.name = 'Spiegelung';
    const inner = new THREE.Group();
    for (const c of n.children) inner.add(buildNode(c));
    obj.add(inner);
    // Alle Kombinationen der Achsen: bei "mirror x z" also x, z und xz
    const axes = [0, 1, 2].filter((i) => n.axes[i]);
    for (let mask = 1; mask < 1 << axes.length; mask++) {
      const s = [1, 1, 1];
      axes.forEach((ax, bit) => { if (mask & (1 << bit)) s[ax] = -1; });
      obj.add(mirroredCopy(inner, ...s));
    }
  } else if (n.type === 'csg') {
    try {
      obj = buildCsg(n);
    } catch (e) {
      throw new Clay.ClayError(`"${n.op}" hat nicht geklappt: ${e.message}`, n.line);
    }
  } else {
    obj = new THREE.Mesh(makeGeometry(n), makeMaterial(n.color, n.material, n.opacity, OPEN_SHAPES.has(n.shape)));
    obj.name = n.shape;
    setupMesh(obj, n.material !== 'glow' && n.opacity > 0.3);
  }
  obj.position.fromArray(n.position);
  obj.rotation.set(n.rotation[0] * DEG, n.rotation[1] * DEG, n.rotation[2] * DEG);
  obj.scale.fromArray(n.scale.map((v) => (v === 0 ? 1e-4 : v)));
  obj.traverse((o) => { if (o.userData.line == null) o.userData.line = n.line; });
  return obj;
}

function clearModel() {
  clearSelection();
  modelRoot.traverse((o) => { if (o.isMesh && !o.userData.cached) o.geometry.dispose(); });
  modelRoot.clear();
}

function updateLightForModel() {
  const box = new THREE.Box3().setFromObject(modelRoot);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(4, box.getSize(new THREE.Vector3()).length() / 2);
  sun.target.position.copy(center);
  sun.position.copy(center).add(new THREE.Vector3(0.5, 1, 0.65).normalize().multiplyScalar(radius * 2.5));
  const cam = sun.shadow.camera;
  cam.left = cam.bottom = -radius * 1.3;
  cam.right = cam.top = radius * 1.3;
  cam.near = 0.1;
  cam.far = radius * 6;
  cam.updateProjectionMatrix();
}

function fitView() {
  const box = new THREE.Box3().setFromObject(modelRoot);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = Math.max(1, box.getSize(new THREE.Vector3()).length());
  const dist = (size / 2) / Math.tan((camera.fov * DEG) / 2) * 1.15;
  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1e-6) dir.set(1, 0.7, 1.3);
  dir.normalize();
  if (dir.y < 0.15) { dir.y = 0.5; dir.normalize(); }
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(dir, dist);
  camera.near = Math.max(0.01, dist / 200);
  camera.far = dist * 100;
  camera.updateProjectionMatrix();
}

// ============================================================================
// Code ausführen
// ============================================================================

let errorLine = null;
let selectedLine = null;

function showError(e) {
  errorLine = e.line || null;
  statusEl.className = 'error';
  statusEl.textContent = (e.line ? `Zeile ${e.line}: ` : '') + e.message;
  statusEl.title = e.line ? 'Klicken, um zur Zeile zu springen' : '';
  renderHighlight();
}

function rebuild() {
  const src = codeEl.value;
  localStorage.setItem(STORAGE_KEY, src);
  let result;
  const t0 = performance.now();
  try {
    result = Clay.run(src);
  } catch (e) {
    showError(e);
    return false;
  }
  const newRoot = new THREE.Group();
  csgCacheNext = new Map();
  try {
    for (const n of result.nodes) newRoot.add(buildNode(n));
  } catch (e) {
    newRoot.traverse((o) => { if (o.isMesh && !o.userData.cached) o.geometry.dispose(); });
    showError(e.line ? e : { message: 'Fehler beim Bauen: ' + e.message });
    return false;
  }
  // Nicht mehr gebrauchte CSG-Ergebnisse freigeben
  for (const [k, v] of csgCache) if (!csgCacheNext.has(k)) v.geometry.dispose();
  csgCache = csgCacheNext;

  errorLine = null;
  clearModel();
  for (const c of [...newRoot.children]) modelRoot.add(c);
  updateLightForModel();
  statusEl.className = 'ok';
  statusEl.textContent = 'Alles gut';
  statusEl.title = '';
  const ms = Math.round(performance.now() - t0);
  statsEl.textContent = `${result.shapes} ${result.shapes === 1 ? 'Form' : 'Formen'} · ${ms} ms`;
  renderHighlight();
  return true;
}

let runTimer = 0;
function scheduleRun() {
  clearTimeout(runTimer);
  runTimer = setTimeout(rebuild, 220);
}

statusEl.addEventListener('click', () => { if (errorLine) goToLine(errorLine); });

// ============================================================================
// Editor mit Farben
// ============================================================================

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SHAPE_WORDS = new Set([...Clay.SHAPES, ...Object.keys(Clay.POINT_SHAPES)]);
const BLOCK_WORDS = new Set(Clay.BLOCK_WORDS.filter((w) => !SHAPE_WORDS.has(w)));
const STMT_WORDS = new Set([...Clay.STATEMENT_WORDS, ...Clay.HELPER_WORDS]);
const PROP_WORDS = new Set(Object.keys(Clay.PROPS));
const FUNC_WORDS = new Set(Clay.FUNCS);
const MAT_WORDS = new Set([...Clay.MATERIALS, ...Object.keys(Clay.MATERIAL_ALIASES)]);
const TOKEN_RE = /("[^"]*"?)|(#[0-9a-fA-F]{3,6}\b)|(\d+(?:\.\d+)?|\.\d+)|([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)|([^"#\dA-Za-zÄÖÜäöüß_]+|.)/g;

function cssColorOf(word) {
  const l = word.toLowerCase();
  const c = Clay.COLOR_ALIASES[l] || l;
  return CSS.supports('color', c) ? c : null;
}

function highlightLine(line, defined) {
  const ci = Clay.commentIndex(line);
  const code = ci < 0 ? line : line.slice(0, ci);
  const comment = ci < 0 ? '' : line.slice(ci);
  let out = '';
  let prev = null;
  let first = true;
  code.replace(TOKEN_RE, (m, str, hex, numTok, word) => {
    const e = escapeHtml(m);
    if (str) out += `<span class="t-str">${e}</span>`;
    else if (hex) out += `<span class="t-num t-color" style="border-color:${m}">${e}</span>`;
    else if (numTok) out += `<span class="t-num">${e}</span>`;
    else if (word) {
      const k = Clay.kw(word);
      const lower = word.toLowerCase();
      let cls = '';
      let style = '';
      if (SHAPE_WORDS.has(k)) cls = 't-shape';
      else if (BLOCK_WORDS.has(k)) cls = 't-block';
      else if (STMT_WORDS.has(k)) cls = 't-stmt';
      else if (PROP_WORDS.has(k)) cls = 't-prop';
      else if (FUNC_WORDS.has(lower)) cls = 't-func';
      else if (prev === 'material' && MAT_WORDS.has(lower)) cls = 't-mat';
      else if (prev === 'color' && cssColorOf(word)) { cls = 't-color'; style = `border-color:${cssColorOf(word)}`; }
      else if (first && defined.has(lower)) cls = 't-call';
      out += cls ? `<span class="${cls}"${style ? ` style="${style}"` : ''}>${e}</span>` : e;
      prev = k;
      first = false;
      return m;
    } else out += e;
    if (!/^\s+$/.test(m)) first = false;
    return m;
  });
  if (comment) out += `<span class="t-com">${escapeHtml(comment)}</span>`;
  return out;
}

function renderHighlight() {
  const lines = codeEl.value.split('\n');
  const defined = new Set();
  for (const l of lines) {
    const m = /^\s*(define|definiere)\s+([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)/i.exec(l);
    if (m) defined.add(m[2].toLowerCase());
  }
  let html = '';
  let gutter = '';
  lines.forEach((l, i) => {
    const n = i + 1;
    const cls = n === errorLine ? 'err' : n === selectedLine ? 'sel' : '';
    html += `<span class="line${cls ? ' mark ' + cls : ''}">${highlightLine(l, defined)}</span>\n`;
    gutter += `<span class="${cls}">${n}</span>\n`;
  });
  hlEl.innerHTML = html + ' ';
  gutterEl.innerHTML = gutter + ' ';
  syncScroll();
}

function syncScroll() {
  hlEl.scrollTop = codeEl.scrollTop;
  hlEl.scrollLeft = codeEl.scrollLeft;
  gutterEl.scrollTop = codeEl.scrollTop;
}

codeEl.addEventListener('scroll', syncScroll);
codeEl.addEventListener('input', () => { selectedLine = null; setDirty(true); renderHighlight(); scheduleRun(); });

function insertText(text) {
  // execCommand behält die Rückgängig-Funktion (Strg+Z)
  if (!document.execCommand('insertText', false, text)) {
    codeEl.setRangeText(text, codeEl.selectionStart, codeEl.selectionEnd, 'end');
    codeEl.dispatchEvent(new Event('input'));
  }
}

function currentLineRange() {
  const v = codeEl.value;
  const start = v.lastIndexOf('\n', codeEl.selectionStart - 1) + 1;
  let end = v.indexOf('\n', codeEl.selectionEnd);
  if (end < 0) end = v.length;
  return [start, end];
}

codeEl.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const v = codeEl.value;
    if (codeEl.selectionStart === codeEl.selectionEnd && !e.shiftKey) { insertText('  '); return; }
    const [start, end] = currentLineRange();
    const block = v.slice(start, end);
    const changed = e.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^/gm, '  ');
    codeEl.setSelectionRange(start, end);
    insertText(changed);
    codeEl.setSelectionRange(start, start + changed.length);
    return;
  }
  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    const v = codeEl.value;
    const lineStart = v.lastIndexOf('\n', codeEl.selectionStart - 1) + 1;
    const line = v.slice(lineStart, codeEl.selectionStart);
    let indent = /^\s*/.exec(line)[0];
    if (Clay.opensBlock(line)) indent += '  ';
    insertText('\n' + indent);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === '/') {
    e.preventDefault();
    const [start, end] = currentLineRange();
    const lines = codeEl.value.slice(start, end).split('\n');
    const allCommented = lines.every((l) => /^\s*\/\//.test(l) || !l.trim());
    const changed = lines.map((l) => (!l.trim() ? l : allCommented ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.replace(/^(\s*)/, '$1// '))).join('\n');
    codeEl.setSelectionRange(start, end);
    insertText(changed);
    codeEl.setSelectionRange(start, start + changed.length);
  }
});

function goToLine(n) {
  const lines = codeEl.value.split('\n');
  let start = 0;
  for (let i = 0; i < n - 1 && i < lines.length; i++) start += lines[i].length + 1;
  codeEl.focus({ preventScroll: true });
  codeEl.setSelectionRange(start, start + (lines[n - 1] || '').length);
  const lh = parseFloat(getComputedStyle(codeEl).lineHeight) || 21;
  codeEl.scrollTop = Math.max(0, (n - 1) * lh - codeEl.clientHeight / 3);
  syncScroll();
}

// ============================================================================
// Auf Objekte klicken
// ============================================================================

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;

function clearSelection() {
  if (selectionBox) { scene.remove(selectionBox); selectionBox.dispose(); selectionBox = null; }
}

renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; spinning = false; updateToggle(); });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  downAt = null;
  if (moved > 4) return;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(modelRoot.children, true)[0];
  clearSelection();
  if (!hit) { selectedLine = null; renderHighlight(); return; }
  selectionBox = new THREE.BoxHelper(hit.object, 0xffc27a);
  scene.add(selectionBox);
  selectedLine = hit.object.userData.line;
  renderHighlight();
  goToLine(selectedLine);
});

// ============================================================================
// Dateien
// ============================================================================

let currentPath = null;
let dirty = false;

function fileBase() {
  return ($('title').value.trim() || 'modell').replace(/[\\/:*?"<>|]+/g, '_');
}

function setDirty(v) {
  dirty = v;
  document.title = `${dirty ? '• ' : ''}${$('title').value || 'Modell'} – ClayStudio`;
  if (desktop) desktop.setDirty(dirty);
}

function flash(msg) {
  statusEl.className = 'ok';
  statusEl.textContent = msg;
  setTimeout(() => { if (!errorLine && statusEl.textContent === msg) statusEl.textContent = 'Alles gut'; }, 3000);
}

function download(bytes, name, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Speichert Daten: im Programm mit Datei-Dialog, im Browser als Download
async function saveBytes(bytes, ext, mime) {
  const name = fileBase() + '.' + ext;
  if (desktop) {
    const path = await desktop.saveFile({ name, ext, data: bytes });
    if (path) flash('Gespeichert: ' + path);
    return path;
  }
  download(bytes, name, mime);
  flash('Heruntergeladen: ' + name);
  return name;
}

function loadFile(name, text, path = null) {
  currentPath = path;
  $('title').value = name.replace(/\.(clay|txt)$/i, '');
  localStorage.setItem(TITLE_KEY, $('title').value);
  setCode(text);
  setDirty(false);
}

async function saveClay(saveAs = false) {
  const text = codeEl.value;
  if (desktop) {
    const path = await desktop.saveClay({ path: saveAs ? null : currentPath, name: fileBase() + '.clay', text });
    if (!path) return;
    currentPath = path;
    $('title').value = path.split(/[\\/]/).pop().replace(/\.clay$/i, '');
    flash('Gespeichert: ' + path);
  } else {
    download(text, fileBase() + '.clay', 'text/plain');
    flash('Gespeichert als ' + fileBase() + '.clay');
  }
  setDirty(false);
}

async function openClay() {
  if (!confirmDiscard()) return;
  if (desktop) {
    const f = await desktop.openClay();
    if (f) loadFile(f.name, f.text, f.path);
  } else {
    $('file-input').click();
  }
}

function confirmDiscard() {
  return !dirty || isUnchanged() || confirm('Dein aktueller Code ist nicht gespeichert. Trotzdem weiter?');
}

async function exportModel(kind) {
  if (!modelRoot.children.length && kind !== 'png') { flash('Das Modell ist leer.'); return; }
  const spin = modelRoot.rotation.y;
  modelRoot.rotation.y = 0;
  modelRoot.updateMatrixWorld(true);
  try {
    if (kind === 'stl') {
      // 3D-Drucker erwarten "Z nach oben"
      const wrapper = new THREE.Group();
      wrapper.rotation.x = Math.PI / 2;
      wrapper.add(modelRoot.clone());
      wrapper.updateMatrixWorld(true);
      const dv = new STLExporter().parse(wrapper, { binary: true });
      await saveBytes(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength), 'stl', 'model/stl');
    } else if (kind === 'obj') {
      await saveBytes(new TextEncoder().encode(new OBJExporter().parse(modelRoot)), 'obj', 'text/plain');
    } else if (kind === 'glb') {
      const glb = await new GLTFExporter().parseAsync(modelRoot, { binary: true });
      await saveBytes(new Uint8Array(glb), 'glb', 'model/gltf-binary');
    } else if (kind === 'png') {
      clearSelection();
      renderer.render(scene, camera);
      const blob = await new Promise((res) => renderer.domElement.toBlob(res));
      await saveBytes(new Uint8Array(await blob.arrayBuffer()), 'png', 'image/png');
    }
  } catch (e) {
    flash('Export fehlgeschlagen: ' + e.message);
  } finally {
    modelRoot.rotation.y = spin;
  }
}

document.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => {
  $('export-menu').open = false;
  exportModel(b.dataset.export);
}));
document.addEventListener('click', (e) => {
  if (!$('export-menu').contains(e.target)) $('export-menu').open = false;
});

function setCode(src, fit = true) {
  codeEl.value = src;
  codeEl.scrollTop = 0;
  selectedLine = null;
  renderHighlight();
  if (rebuild() && fit) fitView();
}

function isUnchanged() {
  const v = codeEl.value.trim();
  return !v || Object.values(CLAY_EXAMPLES).some((ex) => ex.trim() === v);
}

function newModel() {
  if (!confirmDiscard()) return;
  currentPath = null;
  $('title').value = 'Mein Modell';
  setCode('// Mein Modell\n\ncube size 1 at 0 0.5 0\n');
  setDirty(false);
  codeEl.focus();
}

const exSelect = $('examples');
for (const name of Object.keys(CLAY_EXAMPLES)) exSelect.add(new Option(name, name));
exSelect.addEventListener('change', () => {
  const name = exSelect.value;
  exSelect.value = '';
  if (!name || !confirmDiscard()) return;
  currentPath = null;
  $('title').value = name;
  localStorage.setItem(TITLE_KEY, name);
  setCode(CLAY_EXAMPLES[name]);
  setDirty(false);
});

$('btn-new').addEventListener('click', newModel);
$('btn-open').addEventListener('click', openClay);
$('btn-save').addEventListener('click', () => saveClay(false));
$('file-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) loadFile(f.name, await f.text());
});
$('title').addEventListener('input', () => { localStorage.setItem(TITLE_KEY, $('title').value); setDirty(dirty); });

// Datei auf das Fenster ziehen = öffnen
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f && confirmDiscard()) loadFile(f.name, await f.text(), desktop ? desktop.pathOf(f) : null);
});

// ============================================================================
// Knöpfe, Tastatur, Menü
// ============================================================================

function updateToggle() {
  $('btn-grid').classList.toggle('active', grid.visible);
  $('btn-spin').classList.toggle('active', spinning);
}
function toggleGrid() { grid.visible = !grid.visible; updateToggle(); }
function toggleHelp(force) {
  const open = $('help').classList.toggle('open', force);
  $('btn-help').classList.toggle('active', open);
}
$('btn-fit').addEventListener('click', fitView);
$('btn-grid').addEventListener('click', toggleGrid);
$('btn-spin').addEventListener('click', () => { spinning = !spinning; if (!spinning) modelRoot.rotation.y = 0; updateToggle(); });
$('btn-help').addEventListener('click', () => toggleHelp());
$('help-close').addEventListener('click', () => toggleHelp(false));

window.addEventListener('keydown', (e) => {
  if (desktop) return; // im Programm macht das Menü die Tastenkürzel
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveClay(e.shiftKey); }
  if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); openClay(); }
  if (mod && e.key === 'Enter') { e.preventDefault(); fitView(); }
  if (e.key === 'F1') { e.preventDefault(); toggleHelp(); }
});

if (desktop) {
  desktop.onMenu((action) => {
    switch (action) {
      case 'new': return newModel();
      case 'open': return openClay();
      case 'save': return saveClay(false);
      case 'save-as': return saveClay(true);
      case 'export-stl': return exportModel('stl');
      case 'export-obj': return exportModel('obj');
      case 'export-glb': return exportModel('glb');
      case 'export-png': return exportModel('png');
      case 'fit': return fitView();
      case 'grid': return toggleGrid();
      case 'help': return toggleHelp();
    }
  });
  desktop.onOpenFile((f) => { if (confirmDiscard()) loadFile(f.name, f.text, f.path); });
}

// Trennlinie zwischen Code und 3D verschieben
const divider = $('divider');
divider.addEventListener('pointerdown', (e) => {
  divider.setPointerCapture(e.pointerId);
  divider.classList.add('dragging');
  const move = (ev) => {
    const pct = Math.min(75, Math.max(20, (ev.clientX / window.innerWidth) * 100));
    $('left').style.width = pct + '%';
  };
  const up = () => {
    divider.classList.remove('dragging');
    divider.removeEventListener('pointermove', move);
    divider.removeEventListener('pointerup', up);
  };
  divider.addEventListener('pointermove', move);
  divider.addEventListener('pointerup', up);
});

// ============================================================================
// Start
// ============================================================================

(async () => {
  $('title').value = localStorage.getItem(TITLE_KEY) || 'Mein Modell';
  updateToggle();
  resize();
  const initial = desktop ? await desktop.initialFile() : null;
  if (initial) loadFile(initial.name, initial.text, initial.path);
  else setCode(localStorage.getItem(STORAGE_KEY) ?? CLAY_EXAMPLES['Start']);
  setDirty(false);
})();
