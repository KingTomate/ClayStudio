// ClayStudio – Editor, 3D-Ansicht im Blender-Stil und Verbindung zu Claude.
// Wird mit esbuild zu app.bundle.js gebaut:  npm run build
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { ViewHelper } from 'three/addons/helpers/ViewHelper.js';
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
const CLAY_TEMPLATES = window.CLAY_TEMPLATES || [];
// Im Desktop-Programm (Electron) gibt es echte Datei-Dialoge und die Claude-Verbindung
const desktop = window.claystudio || null;

const $ = (id) => document.getElementById(id);
const codeEl = $('code');
const hlEl = $('highlight');
const gutterEl = $('gutter');
const statusEl = $('status');
const statsEl = $('stats');
const viewport = $('viewport');
const STORAGE_KEY = 'claystudio.code';
const TITLE_KEY = 'claystudio.title';
const font = new FontLoader().parse(fontData);
const DEG = Math.PI / 180;

if (desktop) document.body.classList.add('desktop');

// Zahlen schön für den Code: 1.50000001 -> 1.5,  -0 -> 0
const fmt = (v) => {
  const r = Math.round(v * 1000) / 1000;
  return String(Object.is(r, -0) ? 0 : r);
};

// ============================================================================
// 3D-Szene
// ============================================================================

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.autoClear = false;
const canvas = renderer.domElement;
canvas.tabIndex = 0;
viewport.prepend(canvas);

const BG = 0x3a3a3a;
const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 90, 240);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

// Zwei Kameras wie in Blender: Perspektive und Orthografisch (Taste 5)
const perspCam = new THREE.PerspectiveCamera(45, 1, 0.05, 2000);
perspCam.position.set(8, 6, 10);
const orthoCam = new THREE.OrthographicCamera(-5, 5, 5, -5, -1000, 1000);
orthoCam.userData.half = 5;
let camera = perspCam;
let autoOrtho = false;

const controls = new OrbitControls(camera, canvas);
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

// Boden-Raster mit roter X- und grüner Z-Achse
const grid = new THREE.Group();
grid.add(new THREE.GridHelper(60, 60, 0x575757, 0x4a4a4a));
const axisLine = (a, b, color) => new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([a, b]),
  new THREE.LineBasicMaterial({ color })
);
grid.add(axisLine(new THREE.Vector3(-30, 0.002, 0), new THREE.Vector3(30, 0.002, 0), 0xc44a57));
grid.add(axisLine(new THREE.Vector3(0, 0.002, -30), new THREE.Vector3(0, 0.002, 30), 0x7aa33a));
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

// Pfeile zum Verschieben / Drehen / Skalieren
const gizmo = new TransformControls(camera, canvas);
gizmo.setSize(0.9);
scene.add(gizmo.getHelper());

// Achsen-Würfel oben rechts (klickbar)
const viewHelper = new ViewHelper(camera, canvas);
viewHelper.location = { top: 8, right: 8, bottom: null, left: null };
viewHelper.center = controls.target;

let selectionBox = null;
let spinning = false;

function updateOrtho() {
  const w = viewport.clientWidth || 1, h = viewport.clientHeight || 1;
  const half = orthoCam.userData.half;
  orthoCam.left = (-half * w) / h;
  orthoCam.right = (half * w) / h;
  orthoCam.top = half;
  orthoCam.bottom = -half;
  orthoCam.updateProjectionMatrix();
}

function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  perspCam.aspect = w / h;
  perspCam.updateProjectionMatrix();
  updateOrtho();
}
new ResizeObserver(resize).observe(viewport);

let lastFrame = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (spinning) modelRoot.rotation.y += 0.004;
  if (viewHelper.animating) viewHelper.update(dt);
  if (selectionBox) selectionBox.update();
  controls.update();
  renderer.clear();
  renderer.render(scene, camera);
  viewHelper.render(renderer);
});

// ============================================================================
// Formen bauen
// ============================================================================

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
  const g = mesh.geometry.clone();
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
    // Klick auf die Spiegel-Kopie wählt das Original aus
    let a = mesh;
    while (a && a.userData.path == null) a = a.parent;
    c.userData.pickAs = a ? a.userData.path : null;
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
    const brushes = n.children.map((c) => toBrush(buildNode(c, null))).filter(Boolean);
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

// Jedes Objekt bekommt einen "Pfad" (z.B. "2/0/3"), damit es nach dem
// Neubauen wiedergefunden wird.
let buildingMap = new Map();
let objByPath = new Map();

function buildNode(n, path) {
  const sub = (i) => (path == null ? null : `${path}/${i}`);
  let obj;
  if (n.type === 'group') {
    obj = new THREE.Group();
    obj.name = n.name || 'Gruppe';
    n.children.forEach((c, i) => obj.add(buildNode(c, sub(i))));
  } else if (n.type === 'mirror') {
    obj = new THREE.Group();
    obj.name = 'Spiegelung';
    const inner = new THREE.Group();
    n.children.forEach((c, i) => inner.add(buildNode(c, sub(i))));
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
  if (path != null) {
    obj.userData.node = n;
    obj.userData.path = path;
    buildingMap.set(path, obj);
  }
  return obj;
}

function disposeTree(root) {
  root.traverse((o) => { if (o.isMesh && !o.userData.cached) o.geometry.dispose(); });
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

// ============================================================================
// Kamera: Zentrieren, Ansichten, Perspektive
// ============================================================================

function visibleBox(obj) {
  const box = new THREE.Box3();
  obj.updateWorldMatrix(true, true);
  obj.traverse((o) => {
    if (!o.isMesh) return;
    for (let a = o; a; a = a.parent) if (!a.visible) return;
    box.expandByObject(o);
  });
  return box;
}

function fitView(target = modelRoot) {
  const box = visibleBox(target);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = Math.max(0.5, box.getSize(new THREE.Vector3()).length());
  const dist = (size / 2) / Math.tan((perspCam.fov * DEG) / 2) * 1.15;
  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1e-6) dir.set(1, 0.7, 1.3);
  dir.normalize();
  if (camera === perspCam && dir.y < 0.15) { dir.y = 0.5; dir.normalize(); }
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(dir, dist);
  perspCam.near = Math.max(0.01, dist / 200);
  perspCam.far = dist * 100;
  perspCam.updateProjectionMatrix();
  orthoCam.userData.half = (size / 2) * 1.1;
  orthoCam.zoom = 1;
  orthoCam.near = -dist * 50;
  orthoCam.far = dist * 50;
  updateOrtho();
}

function setOrtho(on) {
  const next = on ? orthoCam : perspCam;
  if (next !== camera) {
    const dist = camera.position.distanceTo(controls.target) || 10;
    if (on) {
      orthoCam.userData.half = dist * Math.tan((perspCam.fov * DEG) / 2);
      orthoCam.zoom = 1;
      orthoCam.near = -dist * 50;
      orthoCam.far = dist * 50;
      orthoCam.position.copy(camera.position);
    } else {
      const half = orthoCam.userData.half / orthoCam.zoom;
      const d = half / Math.tan((perspCam.fov * DEG) / 2);
      const dir = camera.position.clone().sub(controls.target).normalize();
      perspCam.position.copy(controls.target).addScaledVector(dir, d);
    }
    next.quaternion.copy(camera.quaternion);
    camera = next;
    controls.object = next;
    gizmo.camera = next;
    viewHelper.camera = next;
    updateOrtho();
  }
  if (!on) autoOrtho = false;
  $('btn-ortho').textContent = on ? 'Ortho' : 'Persp';
  $('btn-ortho').classList.toggle('on', on);
}

const VIEWS = {
  front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0],
  top: [0, 1, 0.0001], bottom: [0, -1, 0.0001], iso: [1, 0.7, 1.3],
};

function setView(name, opposite = false) {
  const dir = new THREE.Vector3(...VIEWS[name]).normalize();
  if (opposite) dir.negate();
  const dist = camera.position.distanceTo(controls.target) || 10;
  camera.position.copy(controls.target).addScaledVector(dir, dist);
  camera.lookAt(controls.target);
  // Wie Blender: Vorne/Rechts/Oben automatisch ohne Perspektive
  setOrtho(name !== 'iso');
  autoOrtho = name !== 'iso';
  controls.update();
  document.querySelectorAll('#view-seg button').forEach((b) => b.classList.toggle('on', b.dataset.view === name && !opposite));
}

// ============================================================================
// Darstellung: Material, Einfarbig, Draht, Röntgen (Taste Z)
// ============================================================================

const SHADE_MATS = {
  wire: new THREE.MeshBasicMaterial({ color: 0xd9d9d9, wireframe: true }),
  solid: new THREE.MeshStandardMaterial({ color: 0xbdbdbd, roughness: 0.75, metalness: 0 }),
  xray: new THREE.MeshStandardMaterial({ color: 0xcfd8e6, roughness: 0.6, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }),
};
const SHADINGS = ['material', 'solid', 'wire', 'xray'];
let shading = 'material';

function applyShading() {
  modelRoot.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.mat) o.userData.mat = o.material;
    o.material = shading === 'material' ? o.userData.mat : SHADE_MATS[shading];
  });
  shadowCatcher.visible = shading === 'material' || shading === 'solid';
  document.querySelectorAll('#shade-seg button').forEach((b) => b.classList.toggle('on', b.dataset.shade === shading));
}
function setShading(s) { shading = s; applyShading(); }

// ============================================================================
// Code ausführen
// ============================================================================

let errorLine = null;
let selectedLine = null;
let lastError = null;
let lastResult = null;
let lineUses = new Map();

function showError(e) {
  errorLine = e.line || null;
  lastError = { line: e.line || null, message: e.message };
  statusEl.className = 'error';
  statusEl.textContent = (e.line ? `Zeile ${e.line}: ` : '') + e.message;
  statusEl.title = e.line ? 'Klicken, um zur Zeile zu springen' : '';
  renderHighlight();
}

function countLines(nodes, map = new Map()) {
  for (const n of nodes) {
    map.set(n.line, (map.get(n.line) || 0) + 1);
    if (n.children) countLines(n.children, map);
  }
  return map;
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
  buildingMap = new Map();
  try {
    result.nodes.forEach((n, i) => newRoot.add(buildNode(n, String(i))));
  } catch (e) {
    disposeTree(newRoot);
    showError(e.line ? e : { message: 'Fehler beim Bauen: ' + e.message });
    return false;
  }
  // Nicht mehr gebrauchte CSG-Ergebnisse freigeben
  for (const [k, v] of csgCache) if (!csgCacheNext.has(k)) v.geometry.dispose();
  csgCache = csgCacheNext;

  errorLine = null;
  lastError = null;
  lastResult = result;
  lineUses = countLines(result.nodes);
  gizmo.detach();
  disposeTree(modelRoot);
  modelRoot.clear();
  for (const c of [...newRoot.children]) modelRoot.add(c);
  objByPath = buildingMap;
  applyShading();
  applyHidden();
  updateLightForModel();
  statusEl.className = 'ok';
  statusEl.textContent = 'Alles gut';
  statusEl.title = '';
  const ms = Math.round(performance.now() - t0);
  statsEl.textContent = `${result.shapes} ${result.shapes === 1 ? 'Form' : 'Formen'} · ${ms} ms`;
  restoreSelection();
  renderTree();
  renderHighlight();
  return true;
}

let runTimer = 0;
function scheduleRun() {
  clearTimeout(runTimer);
  runTimer = setTimeout(rebuild, 220);
}
function rebuildNow() {
  clearTimeout(runTimer);
  return rebuild();
}

statusEl.addEventListener('click', () => { if (errorLine) goToLine(errorLine); });

// ============================================================================
// Editor mit Farben
// ============================================================================

const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
      else if (FUNC_WORDS.has(lower) || defined.has('%' + lower)) cls = 't-func';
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
    let m = /^\s*(define|definiere)\s+([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)/i.exec(l);
    if (m) defined.add(m[2].toLowerCase());
    m = /^\s*(fn|funktion|function)\s+([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)/i.exec(l);
    if (m) defined.add('%' + m[2].toLowerCase());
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

function lineOffset(n) {
  const lines = codeEl.value.split('\n');
  let start = 0;
  for (let i = 0; i < n - 1 && i < lines.length; i++) start += lines[i].length + 1;
  return [start, start + (lines[n - 1] || '').length];
}

function scrollToLine(n) {
  const lh = parseFloat(getComputedStyle(codeEl).lineHeight) || 21;
  const top = (n - 1) * lh;
  if (top < codeEl.scrollTop || top > codeEl.scrollTop + codeEl.clientHeight - lh * 2) {
    codeEl.scrollTop = Math.max(0, top - codeEl.clientHeight / 3);
  }
  syncScroll();
}

function goToLine(n) {
  const [start, end] = lineOffset(n);
  codeEl.focus({ preventScroll: true });
  codeEl.setSelectionRange(start, end);
  scrollToLine(n);
}

const codeLine = (n) => codeEl.value.split('\n')[n - 1] ?? '';

// Ändert den Code so, dass Strg+Z funktioniert, und baut sofort neu
function applyEdit(start, end, text) {
  const back = document.activeElement;
  const top = codeEl.scrollTop;
  codeEl.focus({ preventScroll: true });
  codeEl.setSelectionRange(start, end);
  insertText(text);
  codeEl.scrollTop = top;
  if (back && back !== codeEl && back !== document.body && back.focus) back.focus({ preventScroll: true });
  return rebuildNow();
}

function replaceLines(from, to, text) {
  const [start] = lineOffset(from);
  const [, end] = lineOffset(to);
  return applyEdit(start, end, text);
}

function undoRedo(redo) {
  const el = document.activeElement;
  if (el && el !== codeEl && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
    document.execCommand(redo ? 'redo' : 'undo');
    return;
  }
  codeEl.focus({ preventScroll: true });
  document.execCommand(redo ? 'redo' : 'undo');
  if (el && el !== codeEl && el !== document.body && el.focus) el.focus({ preventScroll: true });
  rebuildNow();
}

// ============================================================================
// Auswahl, Verschieben, Bearbeiten
// ============================================================================

const SHAPE_NAMES = {
  cube: 'Würfel', box: 'Quader', sphere: 'Kugel', cylinder: 'Zylinder', cone: 'Kegel', pyramid: 'Pyramide',
  torus: 'Ring', capsule: 'Kapsel', plane: 'Fläche', gem: 'Edelstein', text: 'Text', lathe: 'Drehform',
  extrude: 'Profil', pipe: 'Rohr',
};
const SHAPE_ICONS = {
  cube: '■', box: '▬', sphere: '●', cylinder: '▮', cone: '▲', pyramid: '◭', torus: '◎', capsule: '⬭',
  plane: '▭', gem: '◆', text: 'T', lathe: '⚱', extrude: '★', pipe: '〰',
};
const PROP_NAMES = {
  width: 'Breite', height: 'Höhe', depth: 'Tiefe', radius: 'Radius', tube: 'Dicke', top: 'Radius oben',
  segments: 'Unterteilung', round: 'Rundung',
};
const MATERIAL_NAMES = { normal: 'Normal', matte: 'Matt', shiny: 'Glänzend', metal: 'Metall', glass: 'Glas', glow: 'Leuchtend' };

function nodeLabel(n) {
  if (n.type === 'group') {
    if (n.name === 'array') return ['⁂', 'Kopien (array)'];
    if (/^Kopie \d+$/.test(n.name || '')) return ['▫', n.name];
    return ['▣', n.name || 'Gruppe'];
  }
  if (n.type === 'csg') return [{ union: '⊕', subtract: '⊖', intersect: '⊗' }[n.op], { union: 'Verschmelzen', subtract: 'Abziehen', intersect: 'Schnittmenge' }[n.op]];
  if (n.type === 'mirror') return ['⇋', 'Spiegeln ' + ['x', 'y', 'z'].filter((_, i) => n.axes[i]).join(' ')];
  const name = SHAPE_NAMES[n.shape] || n.shape;
  return [SHAPE_ICONS[n.shape] || '■', n.shape === 'text' ? `${name} „${n.text}“` : name];
}

let selPath = null;
let pendingSelectLine = null;
let tool = 'select';
let snapOn = false;
let ctrlDown = false;
const hiddenPaths = new Set();

const selObj = () => (selPath == null ? null : objByPath.get(selPath) || null);
const selNode = () => selObj()?.userData.node || null;

// Warum kann man dieses Objekt nicht direkt bearbeiten? (null = man kann)
function editReason(n) {
  if (!n) return 'Nichts ausgewählt.';
  if (n.type === 'csg' || n.type === 'mirror' || n.name === 'array' || /^Kopie \d+$/.test(n.name || '')) {
    return 'Dieser Block wird im Code bearbeitet. Tipp: Pack ihn in eine group, dann kannst du die Gruppe verschieben.';
  }
  if ((lineUses.get(n.line) || 0) > 1) {
    return 'Dieses Objekt entsteht mehrmals aus derselben Zeile (repeat, array oder define). Ändere es im Code – oder wähle mit Alt+Klick die ganze Gruppe.';
  }
  return null;
}

const canEditProp = (n, prop) => !editReason(n) && Clay.lineProp.editable(codeLine(n.line), prop);

function setProps(lineNo, changes) {
  let text = codeLine(lineNo);
  for (const [prop, vals] of Object.entries(changes)) {
    if (!Clay.lineProp.editable(text, prop)) {
      flash(`"${prop}" wird in Zeile ${lineNo} ausgerechnet – ändere es dort im Code.`);
      return false;
    }
    text = Clay.lineProp.set(text, prop, vals);
    if (text == null) return false;
  }
  if (text === codeLine(lineNo)) return true;
  return replaceLines(lineNo, lineNo, text);
}

function removeSelectionBox() {
  if (selectionBox) { scene.remove(selectionBox); selectionBox.dispose(); selectionBox = null; }
}

function select(path, opts = {}) {
  removeSelectionBox();
  gizmo.detach();
  const obj = path == null ? null : objByPath.get(path);
  selPath = obj ? path : null;
  if (!obj) {
    selectedLine = null;
  } else {
    if (spinning) { spinning = false; modelRoot.rotation.y = 0; updateToggle(); }
    selectionBox = new THREE.BoxHelper(obj, 0xf0a040);
    scene.add(selectionBox);
    selectedLine = obj.userData.node.line;
    // Eltern im Outliner aufklappen
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) expanded.add(parts.slice(0, i).join('/'));
    if (opts.scroll !== false) scrollToLine(selectedLine);
    attachGizmo(opts.quiet);
  }
  if (opts.render !== false) { renderHighlight(); renderTree(); }
  renderProps();
}

function attachGizmo(quiet) {
  gizmo.detach();
  const obj = selObj();
  if (!obj || tool === 'select') return;
  const n = obj.userData.node;
  const prop = { translate: 'at', rotate: 'rotate', scale: 'scale' }[tool];
  if (!canEditProp(n, prop)) {
    if (!quiet) flash(editReason(n) || `"${prop}" wird in Zeile ${n.line} ausgerechnet – ändere es im Code.`);
    return;
  }
  gizmo.setMode(tool);
  gizmo.attach(obj);
}

function setTool(t) {
  tool = t;
  document.querySelectorAll('#tool-seg button').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  attachGizmo();
}

function updateSnap() {
  const on = snapOn !== ctrlDown;
  gizmo.setTranslationSnap(on ? 0.5 : null);
  gizmo.setRotationSnap(on ? 15 * DEG : null);
  gizmo.setScaleSnap(on ? 0.25 : null);
  $('btn-snap').classList.toggle('on', snapOn);
}

function restoreSelection() {
  if (pendingSelectLine != null) {
    let best = null;
    for (const [p, o] of objByPath) {
      if (o.userData.node.line !== pendingSelectLine) continue;
      if (best == null || p.split('/').length < best.split('/').length) best = p;
    }
    pendingSelectLine = null;
    select(best, { render: false, quiet: true });
    return;
  }
  if (selPath == null) { select(null, { render: false }); return; }
  const o = objByPath.get(selPath);
  const same = o && (o.userData.node.type === lastSelKind.type && o.userData.node.shape === lastSelKind.shape);
  select(same ? selPath : null, { render: false, scroll: false, quiet: true });
}
let lastSelKind = {};

// Nach dem Ziehen mit den Pfeilen: neue Werte in den Code schreiben
function commitTransform() {
  const obj = selObj();
  if (!obj) return;
  const n = obj.userData.node;
  let prop, vals;
  if (gizmo.mode === 'translate') {
    prop = 'at';
    vals = obj.position.toArray().map(fmt);
  } else if (gizmo.mode === 'rotate') {
    prop = 'rotate';
    vals = [obj.rotation.x, obj.rotation.y, obj.rotation.z].map((r) => fmt(r / DEG));
    if (vals[0] === '0' && vals[2] === '0') vals = [vals[1]];
  } else {
    prop = 'scale';
    vals = obj.scale.toArray().map(fmt);
    if (vals[0] === vals[1] && vals[1] === vals[2]) vals = [vals[0]];
  }
  setProps(n.line, { [prop]: vals });
}

gizmo.addEventListener('dragging-changed', (e) => {
  controls.enabled = !e.value;
  if (!e.value) commitTransform();
});
gizmo.addEventListener('objectChange', () => {
  if (selectionBox) selectionBox.update();
  updatePropsLive();
});

// Rechnet den Bereich eines Blocks aus (Zeile mit "group" bis zum passenden "end")
function firstWordOf(text) {
  const ci = Clay.commentIndex(text);
  const t = (ci < 0 ? text : text.slice(0, ci)).trim();
  return t ? Clay.kw(t.split(/\s+/)[0]) : '';
}
function blockRange(lineNo) {
  const lines = codeEl.value.split('\n');
  if (!Clay.opensBlock(lines[lineNo - 1] || '')) return [lineNo, lineNo];
  let depth = 0;
  for (let i = lineNo - 1; i < lines.length; i++) {
    const first = firstWordOf(lines[i]);
    if (first === 'else') continue;
    if (Clay.opensBlock(lines[i])) depth++;
    else if (first === 'end' && --depth === 0) return [lineNo, i + 1];
  }
  return [lineNo, lines.length];
}

function duplicateSelected() {
  const n = selNode();
  if (!n) return flash('Erst ein Objekt anklicken.');
  const why = editReason(n);
  if (why) return flash(why);
  const [from, to] = blockRange(n.line);
  const lines = codeEl.value.split('\n').slice(from - 1, to);
  if (Clay.lineProp.editable(lines[0], 'at')) {
    const at = (Clay.lineProp.get(lines[0], 'at') || ['0', '0', '0']).map(Number);
    at[0] += 1;
    lines[0] = Clay.lineProp.set(lines[0], 'at', at.map(fmt));
  }
  const [, end] = lineOffset(to);
  pendingSelectLine = to + 1;
  applyEdit(end, end, '\n' + lines.join('\n'));
  flash('Dupliziert – mit G kannst du es verschieben.');
}

function deleteSelected() {
  const n = selNode();
  if (!n) return;
  const why = editReason(n);
  if (why) return flash(why);
  const [from, to] = blockRange(n.line);
  const v = codeEl.value;
  let [start] = lineOffset(from);
  let [, end] = lineOffset(to);
  if (end < v.length) end += 1; // Zeilenumbruch mitnehmen
  else if (start > 0) start -= 1;
  selPath = null;
  applyEdit(start, end, '');
  flash('Gelöscht – Strg+Z holt es zurück.');
}

function toggleHide() {
  if (selPath == null) return;
  hiddenPaths.add(selPath);
  applyHidden();
  select(null);
  renderTree();
}
function showAll() { hiddenPaths.clear(); applyHidden(); renderTree(); }
function applyHidden() {
  for (const [p, o] of objByPath) o.visible = !hiddenPaths.has(p);
}

function addTemplate(t) {
  const p = controls.target;
  const x = fmt(Math.round(p.x * 2) / 2), z = fmt(Math.round(p.z * 2) / 2);
  const code = t.code.replace(/\{x\}/g, x).replace(/\{z\}/g, z);
  const v = codeEl.value;
  const prefix = !v.length || v.endsWith('\n\n') ? '' : v.endsWith('\n') ? '\n' : '\n\n';
  // ausgewählt wird die Zeile nach dem Kommentar
  pendingSelectLine = (v + prefix).split('\n').length + 1;
  applyEdit(v.length, v.length, prefix + `// ${t.name}\n` + code + '\n');
}

// --- Klicken im 3D-Bild -------------------------------------------------------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;
let gizmoHit = false;
let lastMouse = { x: 200, y: 200 };

function pickAt(x, y) {
  const r = canvas.getBoundingClientRect();
  pointer.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  for (const hit of raycaster.intersectObjects(modelRoot.children, true)) {
    let visible = true;
    for (let a = hit.object; a; a = a.parent) if (!a.visible) visible = false;
    if (!visible) continue;
    if (hit.object.userData.pickAs != null) return hit.object.userData.pickAs;
    for (let o = hit.object; o; o = o.parent) if (o.userData.path != null) return o.userData.path;
  }
  return null;
}

gizmo.addEventListener('mouseDown', () => { gizmoHit = true; });

canvas.addEventListener('pointerdown', (e) => {
  canvas.focus({ preventScroll: true });
  downAt = [e.clientX, e.clientY];
  closeAddMenu();
});
canvas.addEventListener('pointermove', (e) => {
  lastMouse = { x: e.clientX, y: e.clientY };
  // Wie Blender: beim Drehen der Ansicht zurück zur Perspektive
  if (downAt && (e.buttons & 1) && autoOrtho && !gizmoHit && camera === orthoCam
      && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) {
    setOrtho(false);
    document.querySelectorAll('#view-seg button').forEach((b) => b.classList.remove('on'));
  }
});
canvas.addEventListener('pointerup', (e) => {
  const start = downAt;
  downAt = null;
  if (gizmoHit) { gizmoHit = false; return; }
  if (!start || e.button !== 0) return;
  if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) return;
  if (viewHelper.handleClick(e)) { setOrtho(false); return; }
  const path = pickAt(e.clientX, e.clientY);
  select(path == null ? null : e.altKey ? path.split('/')[0] : path);
});

// ============================================================================
// Outliner (Szene) und Eigenschaften
// ============================================================================

const expanded = new Set();
const MAX_ROWS = 1500;

function renderTree() {
  const rows = [];
  let total = 0;
  const walk = (nodes, prefix, depth) => {
    nodes.forEach((n, i) => {
      const path = prefix == null ? String(i) : `${prefix}/${i}`;
      total++;
      if (rows.length < MAX_ROWS) {
        const [icon, name] = nodeLabel(n);
        const kids = n.type !== 'csg' && n.children && n.children.length;
        const open = expanded.has(path);
        const color = n.type === 'shape' || n.shape ? n.color : '';
        rows.push(`<div class="tree-row${path === selPath ? ' selected' : ''}" data-path="${path}" style="padding-left:${6 + depth * 14}px">`
          + `<span class="tw" data-twisty>${kids ? (open ? '▾' : '▸') : ''}</span>`
          + `<span class="ic"${color ? ` style="color:${escapeHtml(color)}"` : ''}>${icon}</span>`
          + `<span class="nm">${escapeHtml(name)}</span>`
          + `<span class="ln">${n.line}</span>`
          + `<span class="eye${hiddenPaths.has(path) ? ' off' : ''}" data-eye title="Verstecken / zeigen (H)">${hiddenPaths.has(path) ? '○' : '◉'}</span>`
          + '</div>');
        if (kids && open) walk(n.children, path, depth + 1);
      } else if (n.children && n.type !== 'csg') {
        walk(n.children, path, depth + 1);
      }
    });
  };
  if (lastResult) walk(lastResult.nodes, null, 0);
  if (rows.length >= MAX_ROWS) rows.push(`<div class="tree-more">… und noch mehr</div>`);
  $('tree').innerHTML = rows.join('') || '<p class="tree-more">Noch nichts gebaut.</p>';
  $('outliner-count').textContent = lastResult ? `· ${lastResult.shapes} Formen` : '';
  const sel = $('tree').querySelector('.selected');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}

$('tree').addEventListener('click', (e) => {
  const row = e.target.closest('.tree-row');
  if (!row) return;
  const path = row.dataset.path;
  if (e.target.closest('[data-twisty]')) {
    if (expanded.has(path)) expanded.delete(path); else expanded.add(path);
    renderTree();
    return;
  }
  if (e.target.closest('[data-eye]')) {
    if (hiddenPaths.has(path)) hiddenPaths.delete(path); else hiddenPaths.add(path);
    applyHidden();
    renderTree();
    return;
  }
  select(path);
});
$('tree').addEventListener('dblclick', (e) => {
  const row = e.target.closest('.tree-row');
  const o = row && objByPath.get(row.dataset.path);
  if (o) { fitView(o); goToLine(o.userData.node.line); }
});

function cssHex(color) {
  try { return '#' + new THREE.Color(color).getHexString(); } catch { return '#cccccc'; }
}

function renderProps() {
  const body = $('props-body');
  const obj = selObj();
  if (!obj) {
    body.innerHTML = '<p class="empty">Klick auf ein Objekt, um es zu bearbeiten.<br><br>'
      + '<b>Umschalt+A</b> fügt etwas hinzu.<br><b>G / R / S</b> verschiebt, dreht, skaliert.<br><b>Alt+Klick</b> wählt die ganze Gruppe.</p>';
    $('selinfo').textContent = '';
    return;
  }
  const n = obj.userData.node;
  lastSelKind = { type: n.type, shape: n.shape };
  const [icon, name] = nodeLabel(n);
  const reason = editReason(n);
  const dis = (prop) => (canEditProp(n, prop) ? '' : 'disabled');
  const vec = (label, prop, vals, step) => `<div class="prop-row"><label>${label}</label><div class="prop-vec">`
    + vals.map((v, i) => `<input type="number" step="${step}" data-vec="${prop}" data-i="${i}" value="${fmt(v)}" ${dis(prop)}>`).join('')
    + '</div></div>';
  let html = `<div class="prop-title"><span>${icon}</span><b>${escapeHtml(name)}</b><a data-goto title="Im Code zeigen">Zeile ${n.line} ↗</a></div>`;
  html += '<div class="prop-group">Lage</div>';
  html += vec('Ort', 'at', n.position, 0.1);
  html += vec('Drehung °', 'rotate', n.rotation, 5);
  html += vec('Skalierung', 'scale', n.scale, 0.1);
  if (n.shape) {
    const props = (Clay.SHAPE_PROPS[n.shape] || []).filter((p) => p !== 'segments' || n.dims.segments != null);
    if (props.length) html += '<div class="prop-group">Form</div>';
    for (const p of props) {
      const v = n.dims[p] ?? (p === 'top' ? n.dims.radius : p === 'round' ? 0 : '');
      html += `<div class="prop-row"><label>${PROP_NAMES[p] || p}</label><input type="number" step="${p === 'segments' ? 1 : 0.1}" min="0" data-dim="${p}" value="${v === '' ? '' : fmt(v)}" ${dis(p)}></div>`;
    }
    html += '<div class="prop-group">Aussehen</div>';
    html += `<div class="prop-row"><label>Farbe</label><input type="color" data-color value="${cssHex(n.color)}" ${dis('color')}></div>`;
    html += `<div class="prop-row"><label>Material</label><select data-material ${dis('material')}>`
      + Clay.MATERIALS.map((m) => `<option value="${m}"${m === n.material ? ' selected' : ''}>${MATERIAL_NAMES[m] || m}</option>`).join('')
      + '</select></div>';
    html += `<div class="prop-row"><label>Deckkraft</label><input type="number" min="0" max="1" step="0.1" data-dim="opacity" value="${fmt(n.opacity)}" ${dis('opacity')}></div>`;
  }
  if (reason) html += `<p class="prop-note">${escapeHtml(reason)}</p>`;
  else html += '<p class="prop-note">Änderungen hier schreiben direkt in deinen Code (Strg+Z macht sie rückgängig).</p>';
  html += '<div class="prop-buttons">'
    + `<button class="btn" data-act="focus" title="Objekt zeigen (.)">Zeigen</button>`
    + `<button class="btn" data-act="dup" title="Umschalt+D" ${reason ? 'disabled' : ''}>Duplizieren</button>`
    + `<button class="btn" data-act="del" title="X / Entf" ${reason ? 'disabled' : ''}>Löschen</button>`
    + '</div>';
  body.innerHTML = html;
  $('selinfo').textContent = `Ausgewählt: ${name} · Zeile ${n.line}`;
}

function updatePropsLive() {
  const obj = selObj();
  if (!obj) return;
  const vals = {
    at: obj.position.toArray(),
    rotate: [obj.rotation.x / DEG, obj.rotation.y / DEG, obj.rotation.z / DEG],
    scale: obj.scale.toArray(),
  };
  $('props-body').querySelectorAll('[data-vec]').forEach((inp) => { inp.value = fmt(vals[inp.dataset.vec][+inp.dataset.i]); });
}

$('props-body').addEventListener('change', (e) => {
  const n = selNode();
  if (!n) return;
  const t = e.target;
  if (t.dataset.vec) {
    const prop = t.dataset.vec;
    let vals = [...$('props-body').querySelectorAll(`[data-vec="${prop}"]`)].map((i) => fmt(parseFloat(i.value) || 0));
    if (prop === 'rotate' && vals[0] === '0' && vals[2] === '0') vals = [vals[1]];
    if (prop === 'scale' && vals[0] === vals[1] && vals[1] === vals[2]) vals = [vals[0]];
    setProps(n.line, { [prop]: vals });
  } else if (t.dataset.dim) {
    const v = parseFloat(t.value);
    if (!isFinite(v)) return;
    setProps(n.line, { [t.dataset.dim]: [fmt(v)] });
  } else if (t.hasAttribute('data-color')) {
    setProps(n.line, { color: [t.value] });
  } else if (t.hasAttribute('data-material')) {
    setProps(n.line, { material: [t.value] });
  }
});
$('props-body').addEventListener('click', (e) => {
  if (e.target.closest('[data-goto]')) { const n = selNode(); if (n) goToLine(n.line); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'focus') { const o = selObj(); if (o) fitView(o); }
  if (act === 'dup') duplicateSelected();
  if (act === 'del') deleteSelected();
});

// --- Menü "Hinzufügen" --------------------------------------------------------

function openAddMenu(x, y) {
  const menu = $('add-menu');
  let html = '';
  let group = null;
  CLAY_TEMPLATES.forEach((t, i) => {
    if (t.group !== group) { group = t.group; html += `<h5>${escapeHtml(group)}</h5>`; }
    html += `<button data-tpl="${i}"><span>${t.icon}</span>${escapeHtml(t.name)}</button>`;
  });
  menu.innerHTML = html;
  menu.hidden = false;
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 8)) + 'px';
  menu.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 8)) + 'px';
}
function closeAddMenu() { $('add-menu').hidden = true; }
$('add-menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tpl]');
  if (!b) return;
  closeAddMenu();
  addTemplate(CLAY_TEMPLATES[+b.dataset.tpl]);
  canvas.focus({ preventScroll: true });
});
$('btn-add').addEventListener('click', (e) => {
  e.stopPropagation();
  const r = $('btn-add').getBoundingClientRect();
  if ($('add-menu').hidden) openAddMenu(r.left, r.bottom + 4); else closeAddMenu();
});
document.addEventListener('pointerdown', (e) => {
  if (!$('add-menu').hidden && !$('add-menu').contains(e.target) && e.target !== $('btn-add')) closeAddMenu();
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
  setTimeout(() => {
    if (statusEl.textContent !== msg) return;
    if (errorLine) showError(lastError); else statusEl.textContent = 'Alles gut';
  }, 3500);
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

const EXPORT_MIME = { stl: 'model/stl', obj: 'text/plain', glb: 'model/gltf-binary', png: 'image/png' };

// Macht aus dem Modell die Bytes einer Datei
async function exportBytes(kind) {
  if (!EXPORT_MIME[kind]) throw new Error('Unbekanntes Format: ' + kind);
  if (!modelRoot.children.length && kind !== 'png') throw new Error('Das Modell ist leer.');
  const spin = modelRoot.rotation.y;
  const shade = shading;
  modelRoot.rotation.y = 0;
  setShading('material');
  modelRoot.updateMatrixWorld(true);
  try {
    if (kind === 'stl') {
      // 3D-Drucker erwarten "Z nach oben"
      const wrapper = new THREE.Group();
      wrapper.rotation.x = Math.PI / 2;
      wrapper.add(modelRoot.clone());
      wrapper.updateMatrixWorld(true);
      const dv = new STLExporter().parse(wrapper, { binary: true });
      return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    }
    if (kind === 'obj') return new TextEncoder().encode(new OBJExporter().parse(modelRoot));
    if (kind === 'glb') return new Uint8Array(await new GLTFExporter().parseAsync(modelRoot, { binary: true }));
    // PNG ohne Auswahl-Rahmen und Pfeile
    const helper = gizmo.getHelper();
    const hv = helper.visible;
    helper.visible = false;
    if (selectionBox) selectionBox.visible = false;
    renderer.clear();
    renderer.render(scene, camera);
    const blob = await new Promise((res) => canvas.toBlob(res));
    helper.visible = hv;
    if (selectionBox) selectionBox.visible = true;
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    modelRoot.rotation.y = spin;
    setShading(shade);
  }
}

async function exportModel(kind) {
  try {
    await saveBytes(await exportBytes(kind), kind, EXPORT_MIME[kind]);
  } catch (e) {
    flash('Export fehlgeschlagen: ' + e.message);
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
  selPath = null;
  hiddenPaths.clear();
  expanded.clear();
  renderHighlight();
  if (rebuildNow() && fit) fitView();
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
  $('btn-grid').classList.toggle('on', grid.visible);
  $('btn-spin').classList.toggle('on', spinning);
}
function toggleGrid() { grid.visible = !grid.visible; updateToggle(); }
function toggleHelp(force) {
  const open = $('help').classList.toggle('open', force);
  $('btn-help').classList.toggle('active', open);
}
function fitSelectionOrAll() { const o = selObj(); fitView(o || modelRoot); }

$('btn-fit').addEventListener('click', () => fitView());
$('btn-grid').addEventListener('click', toggleGrid);
$('btn-spin').addEventListener('click', () => {
  spinning = !spinning;
  if (spinning) select(null); else modelRoot.rotation.y = 0;
  updateToggle();
});
$('btn-snap').addEventListener('click', () => { snapOn = !snapOn; updateSnap(); });
$('btn-ortho').addEventListener('click', () => setOrtho(camera !== orthoCam));
$('btn-help').addEventListener('click', () => toggleHelp());
$('help-close').addEventListener('click', () => toggleHelp(false));
document.querySelectorAll('#tool-seg button').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('#view-seg button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
document.querySelectorAll('#shade-seg button').forEach((b) => b.addEventListener('click', () => setShading(b.dataset.shade)));

const isTyping = (el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.isContentEditable);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Control' && !ctrlDown) { ctrlDown = true; updateSnap(); }
  const mod = e.ctrlKey || e.metaKey;
  // Im Browser gibt es kein Programm-Menü: Tastenkürzel selbst machen
  if (!desktop) {
    const k = e.key.toLowerCase();
    if (mod && k === 's') { e.preventDefault(); saveClay(e.shiftKey); return; }
    if (mod && k === 'o') { e.preventDefault(); openClay(); return; }
    if (mod && e.key === 'Enter') { e.preventDefault(); fitView(); return; }
    if (e.key === 'F1') { e.preventDefault(); toggleHelp(); return; }
    if (mod && !isTyping(document.activeElement) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      undoRedo(k === 'y' || e.shiftKey);
      return;
    }
  }
  if (e.key === 'Escape' && !$('add-menu').hidden) { closeAddMenu(); return; }
  if (e.key === 'Escape' && !$('claude-dialog').hidden) { $('claude-dialog').hidden = true; return; }
  if (isTyping(document.activeElement)) return;

  // Ansichten wie auf dem Ziffernblock in Blender (Strg = von der anderen Seite)
  const digit = /^(Numpad|Digit)(\d)$/.exec(e.code);
  if (digit && !e.altKey) {
    const v = { 1: 'front', 3: 'right', 7: 'top', 0: 'iso' }[digit[2]];
    if (v) { e.preventDefault(); setView(v, mod); return; }
    if (digit[2] === '5') { e.preventDefault(); setOrtho(camera !== orthoCam); return; }
  }
  if (mod) return;
  const k = e.key.toLowerCase();
  let handled = true;
  if (e.shiftKey && k === 'a') openAddMenu(lastMouse.x, lastMouse.y);
  else if (e.shiftKey && k === 'd') duplicateSelected();
  else if (e.altKey && k === 'h') showAll();
  else if (e.shiftKey || e.altKey) handled = false;
  else if (k === 'g') setTool('translate');
  else if (k === 'r') setTool('rotate');
  else if (k === 's') setTool('scale');
  else if (k === 'escape') { if (tool !== 'select') setTool('select'); else select(null); }
  else if (k === 'x' || k === 'delete') deleteSelected();
  else if (k === 'h') toggleHide();
  else if (k === 'z') setShading(SHADINGS[(SHADINGS.indexOf(shading) + 1) % SHADINGS.length]);
  else if (k === 'home') fitView();
  else if (k === '.' || e.code === 'NumpadDecimal') fitSelectionOrAll();
  else handled = false;
  if (handled) e.preventDefault();
});
window.addEventListener('keyup', (e) => { if (e.key === 'Control') { ctrlDown = false; updateSnap(); } });
window.addEventListener('blur', () => { if (ctrlDown) { ctrlDown = false; updateSnap(); } });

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
      case 'undo': return undoRedo(false);
      case 'redo': return undoRedo(true);
      case 'add': return openAddMenu(lastMouse.x, lastMouse.y);
      case 'claude': return openClaude();
    }
  });
  desktop.onOpenFile((f) => { if (confirmDiscard()) loadFile(f.name, f.text, f.path); });
}

// Trennlinien verschieben
function makeDivider(el, apply) {
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    el.classList.add('dragging');
    const move = (ev) => apply(ev.clientX);
    const up = () => {
      el.classList.remove('dragging');
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  });
}
makeDivider($('divider'), (x) => { $('left').style.width = Math.min(70, Math.max(15, (x / window.innerWidth) * 100)) + '%'; });
makeDivider($('divider2'), (x) => { $('side').style.width = Math.min(520, Math.max(200, window.innerWidth - x)) + 'px'; });

// ============================================================================
// Claude (MCP): Claude kann Modelle bauen, ansehen und exportieren
// ============================================================================

function statusInfo() {
  const box = visibleBox(modelRoot);
  const size = box.isEmpty() ? [0, 0, 0] : box.getSize(new THREE.Vector3()).toArray().map((v) => +fmt(v));
  return {
    ok: !lastError,
    error: lastError,
    shapes: lastResult ? lastResult.shapes : 0,
    objects: lastResult ? lastResult.nodes.length : 0,
    size,
    title: $('title').value,
  };
}

function sceneInfo() {
  const out = [];
  const walk = (nodes, prefix, depth) => {
    nodes.forEach((n, i) => {
      const path = prefix == null ? String(i) : `${prefix}/${i}`;
      if (out.length >= 400) return;
      const o = objByPath.get(path);
      const box = o ? visibleBox(o) : null;
      out.push({
        path, line: n.line, kind: nodeLabel(n)[1],
        position: n.position, rotation: n.rotation, scale: n.scale,
        ...(n.color ? { color: n.color, material: n.material } : {}),
        ...(box && !box.isEmpty() ? { worldMin: box.min.toArray().map((v) => +fmt(v)), worldMax: box.max.toArray().map((v) => +fmt(v)) } : {}),
      });
      if (n.children && n.type !== 'csg' && depth < 3) walk(n.children, path, depth + 1);
    });
  };
  if (lastResult) walk(lastResult.nodes, null, 0);
  return { ...statusInfo(), items: out };
}

function canvasToPng(maxW) {
  const src = canvas;
  const scale = Math.min(1, maxW / src.width);
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * scale);
  c.height = Math.round(src.height * scale);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/png').split(',')[1];
}

async function screenshots(p) {
  const views = (Array.isArray(p.views) && p.views.length ? p.views : [p.view || 'iso']).slice(0, 6);
  const saved = {
    cam: camera, pos: camera.position.clone(), quat: camera.quaternion.clone(), target: controls.target.clone(),
    half: orthoCam.userData.half, zoom: orthoCam.zoom, spin: modelRoot.rotation.y, shading, autoOrtho,
  };
  const helper = gizmo.getHelper();
  const hv = helper.visible;
  helper.visible = false;
  if (selectionBox) selectionBox.visible = false;
  modelRoot.rotation.y = 0;
  setShading('material');
  const out = [];
  try {
    for (const v of views) {
      if (v !== 'current') {
        setView(VIEWS[v] ? v : 'iso');
        fitView();
      }
      camera.updateMatrixWorld();
      renderer.clear();
      renderer.render(scene, camera);
      out.push({ view: v, data: canvasToPng(Math.max(200, Math.min(1600, p.size || 900))) });
    }
  } finally {
    setOrtho(saved.cam === orthoCam);
    camera.position.copy(saved.pos);
    camera.quaternion.copy(saved.quat);
    controls.target.copy(saved.target);
    orthoCam.userData.half = saved.half;
    orthoCam.zoom = saved.zoom;
    autoOrtho = saved.autoOrtho;
    updateOrtho();
    helper.visible = hv;
    if (selectionBox) selectionBox.visible = true;
    modelRoot.rotation.y = saved.spin;
    setShading(saved.shading);
    document.querySelectorAll('#view-seg button').forEach((b) => b.classList.remove('on'));
  }
  return out;
}

function claudeActivity(msg) {
  $('btn-claude').classList.add('connected');
  flash('✦ Claude: ' + msg);
}

async function mcpCall(method, p = {}) {
  switch (method) {
    case 'get_code':
      return { ...statusInfo(), code: codeEl.value };
    case 'set_code': {
      if (typeof p.code !== 'string') throw new Error('"code" fehlt.');
      if (p.title) { $('title').value = String(p.title); localStorage.setItem(TITLE_KEY, $('title').value); }
      selPath = null;
      applyEdit(0, codeEl.value.length, p.code);
      if (!lastError) fitView();
      claudeActivity('hat den Code neu geschrieben');
      return statusInfo();
    }
    case 'edit_code': {
      const v = codeEl.value;
      const i = v.indexOf(p.old_text);
      if (!p.old_text || i < 0) throw new Error('old_text wurde im Code nicht gefunden. Lies den Code mit get_code nochmal.');
      if (v.indexOf(p.old_text, i + 1) >= 0) throw new Error('old_text kommt mehrmals vor. Nimm mehr Text dazu, damit es eindeutig ist.');
      applyEdit(i, i + p.old_text.length, String(p.new_text ?? ''));
      claudeActivity('hat den Code geändert');
      return statusInfo();
    }
    case 'screenshot':
      return { ...statusInfo(), images: await screenshots(p) };
    case 'scene':
      return sceneInfo();
    case 'export': {
      const kind = String(p.format || 'glb').toLowerCase();
      const data = await exportBytes(kind);
      claudeActivity(`exportiert ${kind.toUpperCase()}`);
      return { ext: kind, data, title: fileBase() };
    }
    case 'examples':
      if (p.name) {
        const key = Object.keys(CLAY_EXAMPLES).find((k) => k.toLowerCase() === String(p.name).toLowerCase());
        if (!key) throw new Error('Dieses Beispiel gibt es nicht. Es gibt: ' + Object.keys(CLAY_EXAMPLES).join(', '));
        return { name: key, code: CLAY_EXAMPLES[key] };
      }
      return { names: Object.keys(CLAY_EXAMPLES) };
  }
  throw new Error('Unbekannte Anfrage: ' + method);
}

async function openClaude() {
  const dlg = $('claude-dialog');
  const body = $('claude-body');
  dlg.hidden = false;
  if (!desktop) {
    body.innerHTML = '<p>Die Verbindung zu Claude gibt es nur im <b>ClayStudio-Programm</b> (.exe), nicht im Browser.</p>'
      + '<p>Lade dir das Programm bei den Releases auf GitHub herunter.</p>';
    return;
  }
  body.innerHTML = '<p>Lade …</p>';
  const info = await desktop.mcpInfo();
  const desktopJson = JSON.stringify({ mcpServers: { claystudio: info.server } }, null, 2);
  body.innerHTML = `
    <p>Mit <b>MCP</b> kann Claude ClayStudio direkt benutzen: Code schreiben, Fehler sehen, sich das Modell <b>als Bild ansehen</b> und es verbessern, und exportieren.</p>
    ${info.warning ? `<p class="warn">⚠ ${escapeHtml(info.warning)}</p>` : ''}
    <h3>Claude Desktop</h3>
    <div class="row">
      <button class="btn primary" data-install="desktop" ${info.canRun ? '' : 'disabled'}>Automatisch eintragen</button>
      <button class="btn" data-copy="desktop">JSON kopieren</button>
    </div>
    <p class="hint-small">Danach Claude Desktop ganz beenden und neu starten. Unter „Verbindungen“ (🔨) steht dann <b>claystudio</b>.</p>
    <h3>Claude Code</h3>
    <div class="row">
      <button class="btn primary" data-install="code" ${info.canRun && info.claudeCli ? '' : 'disabled'}>Automatisch eintragen</button>
      <button class="btn" data-copy="code">Befehl kopieren</button>
    </div>
    ${info.claudeCli ? '' : '<p class="hint-small">Den Befehl <code>claude</code> habe ich nicht gefunden – kopiere den Befehl und führe ihn im Terminal aus.</p>'}
    <pre>${escapeHtml(info.codeCommand)}</pre>
    <p id="claude-result"></p>
    <h3>Dann einfach fragen</h3>
    <ul>
      <li>„Bau mir in ClayStudio eine Burg mit vier Türmen und einem Tor.“</li>
      <li>„Schau dir mein Modell an und mach es schöner.“</li>
      <li>„Exportiere das Modell als STL auf meinen Desktop.“</li>
    </ul>
    <p class="hint-small">ClayStudio muss dafür offen sein – sonst startet Claude es selbst. Alles bleibt auf deinem Computer.</p>
    <details><summary>JSON zum selbst Eintragen</summary><pre>${escapeHtml(desktopJson)}</pre></details>`;
  body.onclick = async (e) => {
    const inst = e.target.closest('[data-install]');
    const copy = e.target.closest('[data-copy]');
    const out = $('claude-result');
    if (copy) {
      desktop.copy(copy.dataset.copy === 'desktop' ? desktopJson : info.codeCommand);
      out.className = 'ok';
      out.textContent = 'Kopiert ✓';
    }
    if (inst) {
      inst.disabled = true;
      const r = await desktop.mcpInstall(inst.dataset.install);
      inst.disabled = false;
      out.className = r.ok ? 'ok' : 'warn';
      out.textContent = r.message;
    }
  };
}
$('btn-claude').addEventListener('click', openClaude);
// Für Tests und Automatisierung im Browser
window.claystudioApi = { call: mcpCall };
$('claude-close').addEventListener('click', () => { $('claude-dialog').hidden = true; });
$('claude-dialog').addEventListener('pointerdown', (e) => { if (e.target === $('claude-dialog')) $('claude-dialog').hidden = true; });

// ============================================================================
// Start
// ============================================================================

(async () => {
  $('title').value = localStorage.getItem(TITLE_KEY) || 'Mein Modell';
  updateToggle();
  updateSnap();
  resize();
  const initial = desktop ? await desktop.initialFile() : null;
  if (initial) loadFile(initial.name, initial.text, initial.path);
  else setCode(localStorage.getItem(STORAGE_KEY) ?? CLAY_EXAMPLES['Start']);
  setDirty(false);
  if (desktop) {
    desktop.onMcpRequest(mcpCall);
    desktop.appReady();
  }
  const loading = $('loading');
  if (loading) { loading.classList.add('gone'); setTimeout(() => loading.remove(), 400); }
})();
