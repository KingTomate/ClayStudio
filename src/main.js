// ClayStudio – editor, Blender-style 3D view and connection to Claude.
// Built with esbuild into app.bundle.js:  npm run build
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
import { clayVersion as CLAY_VERSION } from '../package.json';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import fontData from './fonts/droid_sans_bold.typeface.json';

const Clay = window.Clay;
const CLAY_EXAMPLES = window.CLAY_EXAMPLES;
const CLAY_TEMPLATES = window.CLAY_TEMPLATES || [];
// In the desktop app (Electron) there are real file dialogs and the Claude connection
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

// Nice numbers for the code: 1.50000001 -> 1.5,  -0 -> 0
const fmt = (v) => {
  const r = Math.round(v * 1000) / 1000;
  return String(Object.is(r, -0) ? 0 : r);
};

// ============================================================================
// 3D scene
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

// Two cameras like in Blender: perspective and orthographic (key 5)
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

// Ground grid with red X and green Z axis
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
modelRoot.name = 'Model';
scene.add(modelRoot);

// Gizmo for move / rotate / scale
const gizmo = new TransformControls(camera, canvas);
gizmo.setSize(0.9);
scene.add(gizmo.getHelper());

// Axis gizmo top right (clickable)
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
// Building shapes
// ============================================================================

const OPEN_SHAPES = new Set(['plane', 'lathe']);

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
      if (d.align === 'left' || d.align === 'right') {
        g.computeBoundingBox();
        const w = g.boundingBox.max.x - g.boundingBox.min.x;
        g.translate(d.align === 'left' ? w / 2 : -w / 2, 0, 0);
      }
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
    case 'pipe': return pipeGeometry(n);
    case 'loft': return loftGeometry(n);
  }
  throw new Error('Unknown shape ' + n.shape);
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

// Bakes a mesh's shape with its transform into new points.
// For mirrors the triangle winding order is flipped
// so the outside stays outside.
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

// --- Mirror -----------------------------------------------------------------

function mirroredCopy(inner, sx, sy, sz) {
  const copy = new THREE.Group();
  const m = new THREE.Matrix4().makeScale(sx, sy, sz);
  for (const mesh of meshesOf(inner)) {
    const g = bakedGeometry(mesh, m.clone().multiply(mesh.matrixWorld));
    const c = setupMesh(new THREE.Mesh(g, mesh.material), mesh.castShadow);
    c.userData.line = mesh.userData.line;
    // Clicking the mirrored copy selects the original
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

// CSG results are cached so typing stays smooth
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

// --- Pipe: round or flat, with a radius per point ------------------------------

function pipeGeometry(n) {
  const d = n.dims;
  const pts = n.points;
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const steps = Math.min(3000, Math.max(64, pts.length * 10));
  const frames = curve.computeFrenetFrames(steps, false);
  const flat = d.profile;
  // Size at each point: radius (round) or width (flat); points without a 4th value use the default
  const base = flat ? flat[0] : d.radius;
  const sizes = pts.map((p) => (p.length > 3 ? p[3] : base));
  const sizeAt = (t) => {
    const f = t * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f));
    return sizes[i] + (sizes[i + 1] - sizes[i]) * (f - i);
  };
  const facing = d.facing ? new THREE.Vector3(...d.facing).normalize() : null;
  // Cross-section: list of [x, y] around the center, plus normals
  let ring;
  if (flat) {
    ring = [];
    const side = (ax, ay, bx, by, nx, ny) => { ring.push([ax, ay, nx, ny], [bx, by, nx, ny]); };
    side(0.5, -0.5, 0.5, 0.5, 1, 0);
    side(0.5, 0.5, -0.5, 0.5, 0, 1);
    side(-0.5, 0.5, -0.5, -0.5, -1, 0);
    side(-0.5, -0.5, 0.5, -0.5, 0, -1);
  } else {
    const seg = d.segments || 16;
    ring = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.5, Math.sin(a) * 0.5, Math.cos(a), Math.sin(a)]);
    }
  }
  const pos = [], nor = [], idx = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3();
  const centers = [], axes = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPoint(t, P);
    T.copy(frames.tangents[i]);
    if (facing) {
      N.copy(facing).addScaledVector(T, -facing.dot(T));
      if (N.lengthSq() < 1e-8) N.copy(frames.normals[i]); else N.normalize();
    } else N.copy(frames.normals[i]);
    B.crossVectors(T, N).normalize();
    const s = sizeAt(t);
    // flat: width along B, thickness along N (the side that faces "facing")
    const sx = flat ? s : s * 2, sy = flat ? flat[1] * (s / base) : s * 2;
    centers.push([P.clone(), N.clone(), B.clone(), T.clone()]);
    axes.push([sx, sy]);
    for (const [x, y, nx, ny] of ring) {
      pos.push(P.x + B.x * x * sx + N.x * y * sy, P.y + B.y * x * sx + N.y * y * sy, P.z + B.z * x * sx + N.z * y * sy);
      const vx = B.x * nx + N.x * ny, vy = B.y * nx + N.y * ny, vz = B.z * nx + N.z * ny;
      const l = Math.hypot(vx, vy, vz) || 1;
      nor.push(vx / l, vy / l, vz / l);
    }
  }
  const R = ring.length;
  const step = flat ? 2 : 1;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < R - 1; j += step) {
      const a = i * R + j, b = a + 1, c = a + R, e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
  }
  // Caps at both ends
  for (const end of [0, steps]) {
    const [C, , , Tn] = centers[end];
    const dir = end === 0 ? -1 : 1;
    const start = pos.length / 3;
    pos.push(C.x, C.y, C.z);
    nor.push(Tn.x * dir, Tn.y * dir, Tn.z * dir);
    for (let j = 0; j < R; j++) {
      const k = (end * R + j) * 3;
      pos.push(pos[k], pos[k + 1], pos[k + 2]);
      nor.push(Tn.x * dir, Tn.y * dir, Tn.z * dir);
    }
    for (let j = 0; j < R - 1; j++) {
      if (dir > 0) idx.push(start, start + 1 + j, start + 2 + j);
      else idx.push(start, start + 2 + j, start + 1 + j);
    }
    if (flat) {
      if (dir > 0) idx.push(start, start + R, start + 1); else idx.push(start, start + 1, start + R);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// --- Loft: a skin over several cross-sections -----------------------------------

function resampleLoop(points, count) {
  // Counter-clockwise when seen from above, starting at the point most in +x
  let pts = points.map((p) => [p[0], p[1]]);
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
    area += x1 * z2 - x2 * z1;
  }
  if (area > 0) pts.reverse();
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let best = 0, bestA = Infinity;
  pts.forEach((p, i) => { const a = Math.abs(Math.atan2(p[1] - cz, p[0] - cx)); if (a < bestA) { bestA = a; best = i; } });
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

function loftGeometry(n) {
  const count = n.dims.segments || 48;
  const rings = n.sections.map((s) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...s.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(s.rotation[0] * DEG, s.rotation[1] * DEG, s.rotation[2] * DEG)),
      new THREE.Vector3(...s.scale));
    return resampleLoop(s.points, count).map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(m));
  });
  // Smooth in-between rings (Catmull-Rom through the sections)
  const sub = rings.length > 2 ? 6 : 1;
  const all = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      const p0 = rings[Math.max(0, r - 1)], p1 = rings[r], p2 = rings[r + 1], p3 = rings[Math.min(rings.length - 1, r + 2)];
      all.push(p1.map((_, i) => {
        const v = new THREE.Vector3();
        for (const ax of ['x', 'y', 'z']) {
          const a = p0[i][ax], b = p1[i][ax], c = p2[i][ax], d = p3[i][ax];
          v[ax] = 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
        }
        return v;
      }));
    }
  }
  all.push(rings[rings.length - 1]);
  const pos = [], idx = [];
  for (const ring of all) for (const v of ring) pos.push(v.x, v.y, v.z);
  for (let r = 0; r < all.length - 1; r++) {
    for (let i = 0; i < count; i++) {
      const a = r * count + i, b = r * count + ((i + 1) % count), c = a + count, d = b + count;
      idx.push(a, c, b, b, c, d);
    }
  }
  if (n.dims.caps) {
    for (const [ri, flip] of [[0, true], [all.length - 1, false]]) {
      const ring = all[ri];
      const c = ring.reduce((acc, v) => acc.add(v), new THREE.Vector3()).divideScalar(ring.length);
      const ci = pos.length / 3;
      pos.push(c.x, c.y, c.z);
      for (let i = 0; i < count; i++) {
        const a = ri * count + i, b = ri * count + ((i + 1) % count);
        if (flip) idx.push(ci, b, a); else idx.push(ci, a, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // Faces should point outwards: check the signed volume
  let vol = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1])
      - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c])
      + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) {
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    g.setIndex(idx);
  }
  g.computeVertexNormals();
  return g;
}

// --- Smooth: shapes blended softly (distance field + surface nets) --------------

function smoothGeometry(n) {
  const G = Clay.geom;
  const kids = n.children;
  const field = (p) => {
    let best = Infinity, color = null;
    for (const c of kids) {
      const d = G.sdfNode(c, p);
      if (best === Infinity) { best = d; color = G.color(); continue; }
      if (d < best) color = G.color();
      best = G.sminK(best, d, n.k);
    }
    return [best, color];
  };
  // Bounds: build the parts once and measure them
  const tmp = new THREE.Group();
  kids.forEach((c) => tmp.add(buildNode(c, null)));
  const box = new THREE.Box3().setFromObject(tmp);
  disposeTree(tmp);
  if (box.isEmpty()) return null;
  box.expandByScalar(n.k + box.getSize(new THREE.Vector3()).length() * 0.02);
  const size = box.getSize(new THREE.Vector3());
  const cell = Math.max(size.x, size.y, size.z) / n.detail;
  const nx = Math.min(220, Math.ceil(size.x / cell)), ny = Math.min(220, Math.ceil(size.y / cell)), nz = Math.min(220, Math.ceil(size.z / cell));
  const o = box.min;
  const vals = new Float32Array((nx + 1) * (ny + 1) * (nz + 1));
  const vi = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k);
  for (let k = 0; k <= nz; k++) {
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) vals[vi(i, j, k)] = field([o.x + i * cell, o.y + j * cell, o.z + k * cell])[0];
    }
  }
  // One vertex per cell that the surface passes through
  const cellIndex = new Int32Array(nx * ny * nz).fill(-1);
  const ci = (i, j, k) => i + nx * (j + ny * k);
  const pos = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const corner = new Float32Array(8);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          corner[c] = vals[vi(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
          if (corner[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const [a, b] of EDGES) {
          const va = corner[a], vb = corner[b];
          if ((va < 0) === (vb < 0)) continue;
          const t = va / (va - vb);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          cnt++;
        }
        cellIndex[ci(i, j, k)] = pos.length / 3;
        pos.push(o.x + (i + sx / cnt) * cell, o.y + (j + sy / cnt) * cell, o.z + (k + sz / cnt) * cell);
      }
    }
  }
  // Faces: one quad for each grid edge where the inside/outside changes
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, d, c, a, c, b); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 0; k <= nz; k++) {
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const v0 = vals[vi(i, j, k)] < 0;
        if (i < nx && j > 0 && k > 0 && j < ny && k < nz && v0 !== (vals[vi(i + 1, j, k)] < 0)) {
          quad(cellIndex[ci(i, j - 1, k - 1)], cellIndex[ci(i, j, k - 1)], cellIndex[ci(i, j, k)], cellIndex[ci(i, j - 1, k)], !v0);
        }
        if (j < ny && i > 0 && k > 0 && i < nx && k < nz && v0 !== (vals[vi(i, j + 1, k)] < 0)) {
          quad(cellIndex[ci(i - 1, j, k - 1)], cellIndex[ci(i - 1, j, k)], cellIndex[ci(i, j, k)], cellIndex[ci(i, j, k - 1)], !v0);
        }
        if (k < nz && i > 0 && j > 0 && i < nx && j < ny && v0 !== (vals[vi(i, j, k + 1)] < 0)) {
          quad(cellIndex[ci(i - 1, j - 1, k)], cellIndex[ci(i, j - 1, k)], cellIndex[ci(i, j, k)], cellIndex[ci(i - 1, j, k)], !v0);
        }
      }
    }
  }
  // Smooth normals from the field, colors from the closest part
  const nor = new Float32Array(pos.length), col = new Float32Array(pos.length);
  const e = cell * 0.5;
  const tmpC = new THREE.Color();
  for (let v = 0; v < pos.length; v += 3) {
    const [x, y, z] = [pos[v], pos[v + 1], pos[v + 2]];
    const gx = field([x + e, y, z])[0] - field([x - e, y, z])[0];
    const gy = field([x, y + e, z])[0] - field([x, y - e, z])[0];
    const gz = field([x, y, z + e])[0] - field([x, y, z - e])[0];
    const l = Math.hypot(gx, gy, gz) || 1;
    nor[v] = gx / l; nor[v + 1] = gy / l; nor[v + 2] = gz / l;
    // Blend the colors of parts that are about equally close
    let r = 0, g = 0, b = 0, wsum = 0;
    for (const c of kids) {
      const d = G.sdfNode(c, [x, y, z]);
      const w = Math.exp(-Math.max(0, d) / Math.max(1e-4, n.k * 0.35 + cell));
      try { tmpC.set(G.color()); } catch { tmpC.set('#cccccc'); }
      r += tmpC.r * w; g += tmpC.g * w; b += tmpC.b * w; wsum += w;
    }
    col[v] = r / wsum; col[v + 1] = g / wsum; col[v + 2] = b / wsum;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

const smoothCache = { now: new Map(), next: new Map() };

function buildSmooth(n) {
  const key = cacheKey(n);
  let geo = smoothCache.now.get(key) || smoothCache.next.get(key);
  if (!geo) geo = smoothGeometry(n) || new THREE.BufferGeometry();
  smoothCache.next.set(key, geo);
  let material;
  if (n.override) material = makeMaterial(n.override.color, n.override.material, n.override.opacity, false);
  else material = makeVertexColorMaterial(n.material, n.opacity);
  const mesh = setupMesh(new THREE.Mesh(geo, material));
  mesh.userData.cached = true;
  mesh.name = 'smooth';
  return mesh;
}

function makeVertexColorMaterial(kind, opacity) {
  const key = ['vc', kind, opacity].join('|');
  if (materialCache.has(key)) return materialCache.get(key);
  const m = makeMaterial('#ffffff', kind, opacity, false).clone();
  m.vertexColors = true;
  if (kind === 'glow') m.emissive = new THREE.Color('#000000');
  m.name = `${kind}-smooth`;
  materialCache.set(key, m);
  return m;
}

// --- Deform: bend, twist and taper along the y axis -----------------------------

function subdivide(geo, maxLen, budget) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(g.attributes).filter((a) => a === 'position' || a === 'normal');
  for (const a of Object.keys(g.attributes)) if (!names.includes(a)) g.deleteAttribute(a);
  let data = names.map((a) => Array.from(g.attributes[a].array));
  for (let round = 0; round < 8; round++) {
    const P = data[0];
    if (P.length / 9 > budget) break;
    const out = names.map(() => []);
    let split = false;
    for (let t = 0; t < P.length; t += 9) {
      const v = [0, 1, 2].map((i) => [P[t + i * 3], P[t + i * 3 + 1], P[t + i * 3 + 2]]);
      const L = [0, 1, 2].map((i) => { const a = v[i], b = v[(i + 1) % 3]; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); });
      const e = L.indexOf(Math.max(...L));
      if (L[e] <= maxLen || P.length / 9 + out[0].length / 9 > budget) {
        names.forEach((_, ai) => out[ai].push(...data[ai].slice(t, t + 9)));
        continue;
      }
      split = true;
      const i0 = e, i1 = (e + 1) % 3, i2 = (e + 2) % 3;
      names.forEach((_, ai) => {
        const A = data[ai];
        const get = (i) => [A[t + i * 3], A[t + i * 3 + 1], A[t + i * 3 + 2]];
        const a = get(i0), b = get(i1), c = get(i2);
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        out[ai].push(...a, ...m, ...c, ...m, ...b, ...c);
      });
    }
    data = out;
    if (!split) break;
  }
  const r = new THREE.BufferGeometry();
  names.forEach((a, ai) => r.setAttribute(a, new THREE.Float32BufferAttribute(data[ai], 3)));
  return r;
}

function buildDeform(n) {
  const key = cacheKey(n);
  let cached = smoothCache.now.get(key) || smoothCache.next.get(key);
  if (!cached) {
    const inner = new THREE.Group();
    n.children.forEach((c) => inner.add(buildNode(c, null)));
    inner.updateMatrixWorld(true);
    const parts = meshesOf(inner).map((mesh) => ({ geo: bakedGeometry(mesh, mesh.matrixWorld), material: mesh.material }));
    disposeTree(inner);
    const box = new THREE.Box3();
    parts.forEach((p) => { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); });
    // Bend and twist around the middle of the parts (x/z), from the bottom (y) up
    const y0 = box.min.y, h = Math.max(1e-6, box.max.y - box.min.y);
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    const bendA = n.bend * DEG, twistA = n.twist * DEG;
    const f = (x0, y, z0) => {
      let x = x0 - cx, z = z0 - cz;
      const t = Math.max(0, Math.min(1, (y - y0) / h));
      const s = 1 + (n.taper - 1) * t;
      x *= s; z *= s;
      if (twistA) { const a = twistA * t, c = Math.cos(a), sn = Math.sin(a); [x, z] = [x * c - z * sn, x * sn + z * c]; }
      if (bendA) {
        const R = h / bendA, th = t * bendA;
        return [cx + R - (R - x) * Math.cos(th), y0 + (R - x) * Math.sin(th), cz + z];
      }
      return [cx + x, y, cz + z];
    };
    const maxLen = Math.max(box.getSize(new THREE.Vector3()).length() / 40, 1e-3);
    cached = parts.map(({ geo, material }) => {
      const g = subdivide(geo, maxLen, 120000);
      const P = g.attributes.position.array, N = g.attributes.normal ? g.attributes.normal.array : null;
      const e = h * 1e-4;
      for (let i = 0; i < P.length; i += 3) {
        const [x, y, z] = [P[i], P[i + 1], P[i + 2]];
        const q = f(x, y, z);
        if (N) {
          const jx = f(x + e, y, z).map((v, k) => (v - q[k]) / e);
          const jy = f(x, y + e, z).map((v, k) => (v - q[k]) / e);
          const jz = f(x, y, z + e).map((v, k) => (v - q[k]) / e);
          const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
          const c1 = cr(jy, jz), c2 = cr(jz, jx), c3 = cr(jx, jy);
          const nx = N[i], ny = N[i + 1], nz = N[i + 2];
          const v = [c1[0] * nx + c2[0] * ny + c3[0] * nz, c1[1] * nx + c2[1] * ny + c3[1] * nz, c1[2] * nx + c2[2] * ny + c3[2] * nz];
          const l = Math.hypot(...v) || 1;
          N[i] = v[0] / l; N[i + 1] = v[1] / l; N[i + 2] = v[2] / l;
        }
        P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2];
      }
      if (!N) g.computeVertexNormals();
      return { geo: g, material };
    });
  }
  smoothCache.next.set(key, cached);
  const group = new THREE.Group();
  for (const { geo, material } of cached) {
    const mesh = setupMesh(new THREE.Mesh(geo, material));
    mesh.userData.cached = true;
    group.add(mesh);
  }
  group.name = 'deform';
  return group;
}

// --- Putting it together -----------------------------------------------------

// Every object gets a "path" (e.g. "2/0/3") so it can be found again
// after a rebuild.
let buildingMap = new Map();
let objByPath = new Map();

function buildNode(n, path) {
  const sub = (i) => (path == null ? null : `${path}/${i}`);
  let obj;
  if (n.type === 'group') {
    obj = new THREE.Group();
    obj.name = n.name || 'Group';
    n.children.forEach((c, i) => obj.add(buildNode(c, sub(i))));
  } else if (n.type === 'mirror') {
    obj = new THREE.Group();
    obj.name = 'Mirror';
    const inner = new THREE.Group();
    n.children.forEach((c, i) => inner.add(buildNode(c, sub(i))));
    obj.add(inner);
    // All axis combinations: for "mirror x z" that is x, z and xz
    const axes = [0, 1, 2].filter((i) => n.axes[i]);
    for (let mask = 1; mask < 1 << axes.length; mask++) {
      const s = [1, 1, 1];
      axes.forEach((ax, bit) => { if (mask & (1 << bit)) s[ax] = -1; });
      obj.add(mirroredCopy(inner, ...s));
    }
  } else if (n.type === 'smooth') {
    obj = buildSmooth(n);
  } else if (n.type === 'deform') {
    obj = buildDeform(n);
  } else if (n.type === 'csg') {
    try {
      obj = buildCsg(n);
    } catch (e) {
      throw new Clay.ClayError(`"${n.op}" didn't work: ${e.message}`, n.line);
    }
  } else {
    const open = OPEN_SHAPES.has(n.shape) || (n.shape === 'loft' && !n.dims.caps);
    obj = new THREE.Mesh(makeGeometry(n), makeMaterial(n.color, n.material, n.opacity, open));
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
// Camera: framing, views, perspective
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
  fitBox(visibleBox(target));
}

function fitBox(box) {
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
  // Like Blender: front/right/top automatically without perspective
  setOrtho(name !== 'iso');
  autoOrtho = name !== 'iso';
  controls.update();
  document.querySelectorAll('#view-seg button').forEach((b) => b.classList.toggle('on', b.dataset.view === name && !opposite));
}

// ============================================================================
// Shading: material, solid, wireframe, X-ray (key Z)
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
// Running the code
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
  statusEl.textContent = (e.line ? `Line ${e.line}: ` : '') + e.message;
  statusEl.title = e.line ? 'Click to jump to the line' : '';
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
  smoothCache.next = new Map();
  buildingMap = new Map();
  try {
    result.nodes.forEach((n, i) => newRoot.add(buildNode(n, String(i))));
  } catch (e) {
    disposeTree(newRoot);
    showError(e.line ? e : { message: 'Error while building: ' + e.message });
    return false;
  }
  // Free CSG results that are no longer needed
  for (const [k, v] of csgCache) if (!csgCacheNext.has(k)) v.geometry.dispose();
  csgCache = csgCacheNext;
  for (const [k, v] of smoothCache.now) {
    if (smoothCache.next.has(k)) continue;
    if (Array.isArray(v)) v.forEach((p) => p.geo.dispose()); else v.dispose();
  }
  smoothCache.now = smoothCache.next;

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
  statusEl.textContent = 'All good';
  statusEl.title = '';
  const ms = Math.round(performance.now() - t0);
  statsEl.textContent = `${result.shapes} ${result.shapes === 1 ? 'shape' : 'shapes'} · ${ms} ms`;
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
// Editor with syntax colors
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
  // execCommand keeps undo working (Ctrl+Z)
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

// Changes the code so Ctrl+Z works, and rebuilds right away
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
// Selecting, moving, editing
// ============================================================================

const SHAPE_NAMES = {
  cube: 'Cube', box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', pyramid: 'Pyramid',
  torus: 'Torus', capsule: 'Capsule', plane: 'Plane', gem: 'Gem', text: 'Text', lathe: 'Lathe',
  extrude: 'Extrude', pipe: 'Pipe', loft: 'Loft',
};
const SHAPE_ICONS = {
  cube: '■', box: '▬', sphere: '●', cylinder: '▮', cone: '▲', pyramid: '◭', torus: '◎', capsule: '⬭',
  plane: '▭', gem: '◆', text: 'T', lathe: '⚱', extrude: '★', pipe: '〰', loft: '⌇',
};
const PROP_NAMES = {
  width: 'Width', height: 'Height', depth: 'Depth', radius: 'Radius', tube: 'Tube', top: 'Top radius',
  segments: 'Segments', round: 'Rounding',
};
const MATERIAL_NAMES = { normal: 'Normal', matte: 'Matte', shiny: 'Shiny', metal: 'Metal', glass: 'Glass', glow: 'Glow' };

function nodeLabel(n) {
  const [icon, text] = baseLabel(n);
  if (n.joint) return ['⊙', 'Joint ' + n.joint];
  return [icon, n.label ? `${n.label} (${text})` : text];
}

function baseLabel(n) {
  if (n.type === 'smooth') return ['◍', 'Smooth'];
  if (n.type === 'deform') return ['⌒', 'Deform'];
  if (n.type === 'group') {
    if (n.name === 'array') return ['⁂', 'Copies (array)'];
    if (/^Copy \d+$/.test(n.name || '')) return ['▫', n.name];
    return ['▣', n.name || 'Group'];
  }
  if (n.type === 'csg') return [{ union: '⊕', subtract: '⊖', intersect: '⊗' }[n.op], { union: 'Union', subtract: 'Subtract', intersect: 'Intersect' }[n.op]];
  if (n.type === 'mirror') return ['⇋', 'Mirror ' + ['x', 'y', 'z'].filter((_, i) => n.axes[i]).join(' ')];
  const name = SHAPE_NAMES[n.shape] || n.shape;
  return [SHAPE_ICONS[n.shape] || '■', n.shape === 'text' ? `${name} "${n.text}"` : name];
}

let selPath = null;
let pendingSelectLine = null;
let tool = 'select';
let snapOn = false;
let ctrlDown = false;
const hiddenPaths = new Set();

const selObj = () => (selPath == null ? null : objByPath.get(selPath) || null);
const selNode = () => selObj()?.userData.node || null;

// Why can't this object be edited directly? (null = it can)
function editReason(n) {
  if (!n) return 'Nothing selected.';
  if (n.type === 'csg' || n.type === 'mirror' || n.type === 'smooth' || n.type === 'deform' || n.name === 'array' || /^Copy \d+$/.test(n.name || '')) {
    return 'This block is edited in the code. Tip: put it in a group, then you can move the group.';
  }
  if ((lineUses.get(n.line) || 0) > 1) {
    return 'This object is created several times from the same line (repeat, array or define). Change it in the code – or Alt+click to select the whole group.';
  }
  return null;
}

const canEditProp = (n, prop) => !editReason(n) && !(prop === 'rotate' && n.posed) && Clay.lineProp.editable(codeLine(n.line), prop);

function setProps(lineNo, changes) {
  let text = codeLine(lineNo);
  for (const [prop, vals] of Object.entries(changes)) {
    if (!Clay.lineProp.editable(text, prop)) {
      flash(`"${prop}" is computed in line ${lineNo} – change it there in the code.`);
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
    // Expand parents in the outliner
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
    if (!quiet) flash(editReason(n) || `"${prop}" is computed in line ${n.line} – change it in the code.`);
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

// After dragging the gizmo: write the new values into the code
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

// Finds the range of a block (line with "group" up to its matching "end")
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
  if (!n) return flash('Click an object first.');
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
  flash('Duplicated – press G to move it.');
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
  if (end < v.length) end += 1; // include the line break
  else if (start > 0) start -= 1;
  selPath = null;
  applyEdit(start, end, '');
  flash('Deleted – Ctrl+Z brings it back.');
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
  // the line after the comment gets selected
  pendingSelectLine = (v + prefix).split('\n').length + 1;
  applyEdit(v.length, v.length, prefix + `// ${t.name}\n` + code + '\n');
}

// --- Clicking in the 3D view -------------------------------------------------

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
  // Like Blender: orbiting the view switches back to perspective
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
// Outliner (scene) and properties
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
          + `<span class="eye${hiddenPaths.has(path) ? ' off' : ''}" data-eye title="Hide / show (H)">${hiddenPaths.has(path) ? '○' : '◉'}</span>`
          + '</div>');
        if (kids && open) walk(n.children, path, depth + 1);
      } else if (n.children && n.type !== 'csg') {
        walk(n.children, path, depth + 1);
      }
    });
  };
  if (lastResult) walk(lastResult.nodes, null, 0);
  if (rows.length >= MAX_ROWS) rows.push(`<div class="tree-more">… and more</div>`);
  $('tree').innerHTML = rows.join('') || '<p class="tree-more">Nothing built yet.</p>';
  $('outliner-count').textContent = lastResult ? `· ${lastResult.shapes} shapes` : '';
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
    body.innerHTML = '<p class="empty">Click an object to edit it.<br><br>'
      + '<b>Shift+A</b> adds something.<br><b>G / R / S</b> moves, rotates, scales.<br><b>Alt+click</b> selects the whole group.</p>';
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
  let html = `<div class="prop-title"><span>${icon}</span><b>${escapeHtml(name)}</b><a data-goto title="Show in code">Line ${n.line} ↗</a></div>`;
  html += '<div class="prop-group">Transform</div>';
  html += vec('Location', 'at', n.position, 0.1);
  html += vec('Rotation °', 'rotate', n.rotation, 5);
  html += vec('Scale', 'scale', n.scale, 0.1);
  if (n.shape) {
    const props = (Clay.SHAPE_PROPS[n.shape] || []).filter((p) => p !== 'segments' || n.dims.segments != null);
    if (props.length) html += '<div class="prop-group">Shape</div>';
    for (const p of props) {
      const v = n.dims[p] ?? (p === 'top' ? n.dims.radius : p === 'round' ? 0 : '');
      html += `<div class="prop-row"><label>${PROP_NAMES[p] || p}</label><input type="number" step="${p === 'segments' ? 1 : 0.1}" min="0" data-dim="${p}" value="${v === '' ? '' : fmt(v)}" ${dis(p)}></div>`;
    }
    html += '<div class="prop-group">Appearance</div>';
    html += `<div class="prop-row"><label>Color</label><input type="color" data-color value="${cssHex(n.color)}" ${dis('color')}></div>`;
    html += `<div class="prop-row"><label>Material</label><select data-material ${dis('material')}>`
      + Clay.MATERIALS.map((m) => `<option value="${m}"${m === n.material ? ' selected' : ''}>${MATERIAL_NAMES[m] || m}</option>`).join('')
      + '</select></div>';
    html += `<div class="prop-row"><label>Opacity</label><input type="number" min="0" max="1" step="0.1" data-dim="opacity" value="${fmt(n.opacity)}" ${dis('opacity')}></div>`;
  }
  if (reason) html += `<p class="prop-note">${escapeHtml(reason)}</p>`;
  else html += '<p class="prop-note">Changes here are written straight into your code (Ctrl+Z undoes them).</p>';
  html += '<div class="prop-buttons">'
    + `<button class="btn" data-act="focus" title="Frame object (.)">Frame</button>`
    + `<button class="btn" data-act="dup" title="Shift+D" ${reason ? 'disabled' : ''}>Duplicate</button>`
    + `<button class="btn" data-act="del" title="X / Del" ${reason ? 'disabled' : ''}>Delete</button>`
    + '</div>';
  body.innerHTML = html;
  $('selinfo').textContent = `Selected: ${name} · line ${n.line}`;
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

// --- "Add" menu --------------------------------------------------------------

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
// Files
// ============================================================================

let currentPath = null;
let dirty = false;

function fileBase() {
  return ($('title').value.trim() || 'model').replace(/[\\/:*?"<>|]+/g, '_');
}

function setDirty(v) {
  dirty = v;
  document.title = `${dirty ? '• ' : ''}${$('title').value || 'Model'} – ClayStudio`;
  if (desktop) desktop.setDirty(dirty);
}

function flash(msg) {
  statusEl.className = 'ok';
  statusEl.textContent = msg;
  setTimeout(() => {
    if (statusEl.textContent !== msg) return;
    if (errorLine) showError(lastError); else statusEl.textContent = 'All good';
  }, 3500);
}

function download(bytes, name, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Saves data: in the app with a file dialog, in the browser as a download
async function saveBytes(bytes, ext, mime) {
  const name = fileBase() + '.' + ext;
  if (desktop) {
    const path = await desktop.saveFile({ name, ext, data: bytes });
    if (path) flash('Saved: ' + path);
    return path;
  }
  download(bytes, name, mime);
  flash('Downloaded: ' + name);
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
    flash('Saved: ' + path);
  } else {
    download(text, fileBase() + '.clay', 'text/plain');
    flash('Saved as ' + fileBase() + '.clay');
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
  return !dirty || isUnchanged() || confirm('Your current code is not saved. Continue anyway?');
}

const EXPORT_MIME = { stl: 'model/stl', obj: 'text/plain', glb: 'model/gltf-binary', png: 'image/png' };

// Turns the model into the bytes of a file
async function exportBytes(kind) {
  if (!EXPORT_MIME[kind]) throw new Error('Unknown format: ' + kind);
  if (!modelRoot.children.length && kind !== 'png') throw new Error('The model is empty.');
  const spin = modelRoot.rotation.y;
  const shade = shading;
  modelRoot.rotation.y = 0;
  setShading('material');
  modelRoot.updateMatrixWorld(true);
  try {
    if (kind === 'stl') {
      // 3D printers expect "Z up"
      const wrapper = new THREE.Group();
      wrapper.rotation.x = Math.PI / 2;
      wrapper.add(modelRoot.clone());
      wrapper.updateMatrixWorld(true);
      const dv = new STLExporter().parse(wrapper, { binary: true });
      return new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    }
    if (kind === 'obj') return new TextEncoder().encode(new OBJExporter().parse(modelRoot));
    if (kind === 'glb') return new Uint8Array(await new GLTFExporter().parseAsync(modelRoot, { binary: true }));
    // PNG without selection box and gizmo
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
    flash('Export failed: ' + e.message);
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
  $('title').value = 'My Model';
  setCode('// My Model\n\ncube size 1 at 0 0.5 0\n');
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

// Dropping a file on the window opens it
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f && confirmDiscard()) loadFile(f.name, await f.text(), desktop ? desktop.pathOf(f) : null);
});

// ============================================================================
// Buttons, keyboard, menu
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
  // The browser has no app menu: handle shortcuts ourselves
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
  if (e.key === 'Escape' && !$('versions-dialog').hidden) { $('versions-dialog').hidden = true; return; }
  if (isTyping(document.activeElement)) return;

  // Views like Blender's numpad (Ctrl = from the other side)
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
      case 'versions': return openVersions();
    }
  });
  desktop.onOpenFile((f) => { if (confirmDiscard()) loadFile(f.name, f.text, f.path); });
}

// Dragging the dividers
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
// Claude (MCP): Claude can build, look at and export models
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
        path, line: n.line, kind: nodeLabel(n)[1], ...(n.label ? { name: n.label } : {}),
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

const isInside = (o, root) => { for (let a = o; a; a = a.parent) if (a === root) return true; return false; };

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
  // Zoom in on named parts (focus) or on a spot (center + radius)
  let focusBox = null;
  const hidden = [];
  const temps = [];
  if (p.focus) {
    const names = (Array.isArray(p.focus) ? p.focus : [p.focus]).map((x) => String(x).toLowerCase());
    // Find named parts in the code's tree – also inside smooth, subtract or deform,
    // where they are not separate objects in the 3D view
    const found = [];
    const known = new Set();
    const walk = (list, parentMat, prefix) => list.forEach((n, i) => {
      const path = prefix == null ? String(i) : `${prefix}/${i}`;
      const m = parentMat.clone().multiply(new THREE.Matrix4().compose(
        new THREE.Vector3(...n.position),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(n.rotation[0] * DEG, n.rotation[1] * DEG, n.rotation[2] * DEG)),
        new THREE.Vector3(...n.scale.map((v) => (v === 0 ? 1e-4 : v)))));
      if (n.label) known.add(n.label);
      if (names.includes(String(n.label || '').toLowerCase()) || names.includes(path)) found.push({ n, parentMat });
      if (n.children) walk(n.children, m, path);
    });
    if (lastResult) walk(lastResult.nodes, new THREE.Matrix4(), null);
    if (!found.length) {
      throw new Error(`No part named "${names.join('", "')}". Give it a name with  name "...". ${known.size ? 'Named parts: ' + [...known].join(', ') : 'There are no named parts yet.'}`);
    }
    focusBox = new THREE.Box3();
    for (const { n, parentMat } of found) {
      const holder = new THREE.Group();
      holder.matrixAutoUpdate = false;
      holder.matrix.copy(parentMat);
      holder.add(buildNode(n, null));
      modelRoot.add(holder);
      holder.updateMatrixWorld(true);
      focusBox.union(new THREE.Box3().setFromObject(holder));
      temps.push(holder);
    }
    if (p.isolate) {
      // Show only the named parts (as separate copies)
      modelRoot.traverse((o) => { if (o.isMesh && o.visible && !temps.some((t) => isInside(o, t))) { o.visible = false; hidden.push(o); } });
    } else {
      temps.forEach((t) => { t.visible = false; });
    }
  } else if (Array.isArray(p.center) && p.center.length === 3) {
    const r = Math.max(0.001, Number(p.radius) || 1);
    focusBox = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...p.center.map(Number)), new THREE.Vector3(r * 2, r * 2, r * 2));
  }
  if (focusBox && p.margin != null) focusBox.expandByScalar(Number(p.margin) || 0);
  try {
    for (const v of views) {
      if (v !== 'current') {
        setView(VIEWS[v] ? v : 'iso');
        if (focusBox) fitBox(focusBox); else fitView();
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
    hidden.forEach((o) => { o.visible = true; });
    temps.forEach((t) => { modelRoot.remove(t); disposeTree(t); });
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
      if (typeof p.code !== 'string') throw new Error('"code" is missing.');
      if (p.title) { $('title').value = String(p.title); localStorage.setItem(TITLE_KEY, $('title').value); }
      selPath = null;
      applyEdit(0, codeEl.value.length, p.code);
      if (!lastError) fitView();
      claudeActivity('rewrote the code');
      return statusInfo();
    }
    case 'edit_code': {
      const v = codeEl.value;
      const i = v.indexOf(p.old_text);
      if (!p.old_text || i < 0) throw new Error('old_text was not found in the code. Read the code again with get_code.');
      if (v.indexOf(p.old_text, i + 1) >= 0) throw new Error('old_text appears more than once. Include more text so it is unique.');
      applyEdit(i, i + p.old_text.length, String(p.new_text ?? ''));
      claudeActivity('changed the code');
      return statusInfo();
    }
    case 'screenshot':
      return { ...statusInfo(), images: await screenshots(p) };
    case 'scene':
      return sceneInfo();
    case 'export': {
      const kind = String(p.format || 'glb').toLowerCase();
      const data = await exportBytes(kind);
      claudeActivity(`exported ${kind.toUpperCase()}`);
      return { ext: kind, data, title: fileBase() };
    }
    case 'examples':
      if (p.name) {
        const key = Object.keys(CLAY_EXAMPLES).find((k) => k.toLowerCase() === String(p.name).toLowerCase());
        if (!key) throw new Error('There is no such example. Available: ' + Object.keys(CLAY_EXAMPLES).join(', '));
        return { name: key, code: CLAY_EXAMPLES[key] };
      }
      return { names: Object.keys(CLAY_EXAMPLES) };
  }
  throw new Error('Unknown request: ' + method);
}

// --- Versions and updates ------------------------------------------------------
// Only *published* releases on GitHub count. Drafts and pre-releases are never
// shown, so small or internal changes can be released without bothering users.

const RELEASES_URL = 'https://github.com/KingTomate/ClayStudio/releases';
const RELEASES_API = 'https://api.github.com/repos/KingTomate/ClayStudio/releases?per_page=50';
let releaseCache = null;

function compareVersions(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

async function loadReleases() {
  if (releaseCache && Date.now() - releaseCache.time < 10 * 60 * 1000) return releaseCache.list;
  const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`GitHub answered with status ${res.status}.`);
  const list = (await res.json())
    .filter((r) => r && !r.draft && !r.prerelease && /^v?\d+(\.\d+){2,3}$/.test(r.tag_name || ''))
    .map((r) => ({
      version: r.tag_name.replace(/^v/i, ''),
      date: r.published_at ? new Date(r.published_at) : null,
      notes: String(r.body || ''),
      url: /^https:\/\/github\.com\//.test(r.html_url || '') ? r.html_url : RELEASES_URL,
    }))
    .sort((a, b) => compareVersions(b.version, a.version));
  releaseCache = { time: Date.now(), list };
  return list;
}

const newestRelease = (list) => list.find((r) => compareVersions(r.version, CLAY_VERSION) > 0) || null;

function showUpdateButton(rel) {
  const b = $('btn-update');
  b.hidden = !rel;
  $('version-btn').classList.toggle('has-update', !!rel);
  if (rel) {
    b.textContent = `⬇ Update ${rel.version}`;
    b.title = `ClayStudio ${rel.version} is available – click for details`;
  }
}

// Short plain-text summary of the release notes
function notesSummary(md) {
  const lines = md.replace(/\r/g, '').split('\n')
    .filter((l) => !/^\s*(#+\s.*|\*\*[^*]+\*\*:?)\s*$/.test(l))   // skip headings
    .map((l) => l.replace(/\*\*|`/g, '').replace(/^#+\s*/, '').trim())
    .filter((l) => l && !/^download|windows may warn/i.test(l));
  return lines.slice(0, 8);
}

// State of an in-app update (download -> ready -> install on restart)
const upd = { version: null, status: 'idle', pct: 0, error: '' };

function updateAreaHtml(rel, canInstall) {
  if (!canInstall) {
    return `<div class="row"><button class="btn update" data-open="${escapeHtml(rel.url)}">⬇ Download ${escapeHtml(rel.version)}</button></div>
      <p class="hint-small">The download page opens in your browser (this copy can't update itself).</p>`;
  }
  if (upd.version === rel.version && upd.status === 'downloading') {
    return `<div class="upd-bar"><i style="width:${upd.pct}%"></i></div><p class="hint-small">Downloading … ${upd.pct}%</p>`;
  }
  if (upd.version === rel.version && upd.status === 'ready') {
    return `<div class="row"><button class="btn update" data-install="1">↻ Restart and update</button></div>
      <p class="hint-small">Downloaded and checked. ClayStudio closes, updates itself in a few seconds and opens again – your models and settings stay. If you don't restart now, it updates the next time you close ClayStudio.</p>`;
  }
  return `<div class="row"><button class="btn update" data-update="${escapeHtml(rel.version)}">⬇ Update to ${escapeHtml(rel.version)}</button></div>
    ${upd.status === 'error' && upd.version === rel.version ? `<p class="warn">${escapeHtml(upd.error)}</p>` : ''}
    <p class="hint-small">Downloads right here in the app and updates your installed ClayStudio – no Setup window, nothing gets deleted.</p>`;
}

function refreshUpdateArea() {
  const area = $('update-area');
  const rel = releaseCache && newestRelease(releaseCache.list);
  if (area && rel) area.innerHTML = updateAreaHtml(rel, true);
}

async function startUpdate(version) {
  Object.assign(upd, { version, status: 'downloading', pct: 0, error: '' });
  refreshUpdateArea();
  const r = await desktop.updateDownload(version);
  if (r.ok) Object.assign(upd, { status: 'ready', pct: 100 });
  else Object.assign(upd, { status: 'error', error: r.error });
  refreshUpdateArea();
  if (r.ok) $('btn-update').textContent = '↻ Restart to update';
}

if (desktop && desktop.onUpdateProgress) {
  desktop.onUpdateProgress(({ received, total }) => {
    const pct = total ? Math.min(99, Math.floor((received / total) * 100)) : 0;
    if (pct === upd.pct) return;
    upd.pct = pct;
    const bar = document.querySelector('#update-area .upd-bar i');
    const txt = document.querySelector('#update-area .upd-bar + p');
    if (bar) bar.style.width = pct + '%';
    if (txt) txt.textContent = `Downloading … ${pct}%`;
  });
}

async function openVersions() {
  const dlg = $('versions-dialog');
  const body = $('versions-body');
  dlg.hidden = false;
  body.innerHTML = `<p>You have <b>ClayStudio ${escapeHtml(CLAY_VERSION)}</b>.</p><p class="hint-small">Looking for versions …</p>`;
  let list;
  try {
    list = await loadReleases();
  } catch (err) {
    body.innerHTML = `<p>You have <b>ClayStudio ${escapeHtml(CLAY_VERSION)}</b>.</p>
      <p class="warn">Could not load the versions from GitHub (are you offline?).</p>
      <div class="row"><button class="btn" data-open="${RELEASES_URL}">Open the download page</button></div>`;
    return;
  }
  const newest = newestRelease(list);
  showUpdateButton(newest);
  const canInstall = desktop && desktop.updateInfo ? (await desktop.updateInfo()).canInstall : false;
  const head = newest
    ? `<div class="update-box"><b>ClayStudio ${escapeHtml(newest.version)} is available.</b>
        <span class="hint-small">Updating is optional – your version keeps working.</span>
        <div id="update-area">${updateAreaHtml(newest, canInstall)}</div></div>`
    : '<p class="ok">✓ You have the newest version.</p>';
  const rows = list.map((r) => {
    const cmp = compareVersions(r.version, CLAY_VERSION);
    const tag = cmp === 0 ? '<span class="ver-tag now">installed</span>' : cmp > 0 ? '<span class="ver-tag new">new</span>' : '';
    const date = r.date ? r.date.toLocaleDateString() : '';
    const notes = notesSummary(r.notes).map((l) => `<li>${escapeHtml(l.replace(/^[-*]\s*/, ''))}</li>`).join('');
    return `<div class="ver-row${cmp === 0 ? ' current' : ''}">
      <div class="ver-head"><b>${escapeHtml(r.version)}</b> ${tag}<span class="hint-small">${escapeHtml(date)}</span>
        <button class="btn small" data-open="${escapeHtml(r.url)}">Page</button></div>
      ${notes ? `<ul>${notes}</ul>` : ''}</div>`;
  }).join('');
  body.innerHTML = `<p>You have <b>ClayStudio ${escapeHtml(CLAY_VERSION)}</b>.</p>${head}
    <h3>All versions</h3>${rows || '<p class="hint-small">No versions published yet.</p>'}`;
}

$('versions-body').addEventListener('click', (e) => {
  const u = e.target.closest('[data-update]');
  if (u && desktop) { startUpdate(u.dataset.update); return; }
  if (e.target.closest('[data-install]') && desktop) { desktop.updateInstall(); return; }
  const b = e.target.closest('[data-open]');
  if (b && /^https:\/\/github\.com\//.test(b.dataset.open)) window.open(b.dataset.open, '_blank');
});
$('version-btn').textContent = 'v' + CLAY_VERSION;
$('version-btn').addEventListener('click', openVersions);
$('btn-update').addEventListener('click', openVersions);
$('versions-close').addEventListener('click', () => { $('versions-dialog').hidden = true; });
$('versions-dialog').addEventListener('pointerdown', (e) => { if (e.target === $('versions-dialog')) $('versions-dialog').hidden = true; });
// In the app: look for a new version a few seconds after start (silently)
if (desktop) setTimeout(() => loadReleases().then((l) => showUpdateButton(newestRelease(l))).catch(() => {}), 4000);

async function openClaude() {
  const dlg = $('claude-dialog');
  const body = $('claude-body');
  dlg.hidden = false;
  if (!desktop) {
    body.innerHTML = '<p>The Claude connection is only available in the <b>ClayStudio app</b> (.exe), not in the browser.</p>'
      + '<p>Download the app from the Releases page on GitHub.</p>';
    return;
  }
  body.innerHTML = '<p>Loading …</p>';
  const info = await desktop.mcpInfo();
  const desktopJson = JSON.stringify({ mcpServers: { claystudio: info.server } }, null, 2);
  body.innerHTML = `
    <p>With <b>MCP</b>, Claude can use ClayStudio directly: write code, see errors, <b>look at the model as an image</b> and improve it, and export it.</p>
    ${info.warning ? `<p class="warn">⚠ ${escapeHtml(info.warning)}</p>` : ''}
    <h3>Claude Desktop</h3>
    <div class="row">
      <button class="btn primary" data-install="desktop" ${info.canRun ? '' : 'disabled'}>Add automatically</button>
      <button class="btn" data-copy="desktop">Copy JSON</button>
    </div>
    <p class="hint-small">Then fully quit and restart Claude Desktop. <b>claystudio</b> will then appear under “Connectors” (🔨).</p>
    <h3>Claude Code</h3>
    <div class="row">
      <button class="btn primary" data-install="code" ${info.canRun && info.claudeCli ? '' : 'disabled'}>Add automatically</button>
      <button class="btn" data-copy="code">Copy command</button>
    </div>
    ${info.claudeCli ? '' : '<p class="hint-small">The <code>claude</code> command was not found – copy the command and run it in a terminal.</p>'}
    <pre>${escapeHtml(info.codeCommand)}</pre>
    <p id="claude-result"></p>
    <h3>Then just ask</h3>
    <ul>
      <li>“Build me a castle with four towers and a gate in ClayStudio.”</li>
      <li>“Look at my model and make it nicer.”</li>
      <li>“Export the model as STL to my desktop.”</li>
    </ul>
    <p class="hint-small">ClayStudio needs to be open – otherwise Claude starts it. Everything stays on your computer.</p>
    <details><summary>JSON for manual setup</summary><pre>${escapeHtml(desktopJson)}</pre></details>`;
  body.onclick = async (e) => {
    const inst = e.target.closest('[data-install]');
    const copy = e.target.closest('[data-copy]');
    const out = $('claude-result');
    if (copy) {
      desktop.copy(copy.dataset.copy === 'desktop' ? desktopJson : info.codeCommand);
      out.className = 'ok';
      out.textContent = 'Copied ✓';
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
// For tests and automation in the browser
window.claystudioApi = { call: mcpCall };
$('claude-close').addEventListener('click', () => { $('claude-dialog').hidden = true; });
$('claude-dialog').addEventListener('pointerdown', (e) => { if (e.target === $('claude-dialog')) $('claude-dialog').hidden = true; });

// ============================================================================
// Autocomplete: type "le" and press Tab -> "let"
// ============================================================================

const completeEl = $('complete');
const CSS_COLORS = ['red', 'green', 'blue', 'yellow', 'orange', 'purple', 'pink', 'white', 'black', 'gray', 'brown', 'gold',
  'silver', 'cyan', 'magenta', 'lime', 'navy', 'teal', 'maroon', 'olive', 'beige', 'violet', 'turquoise', 'skyblue',
  'lightblue', 'darkblue', 'lightgreen', 'darkgreen', 'darkred', 'lightgray', 'dimgray', 'saddlebrown', 'coral', 'salmon',
  'tomato', 'khaki', 'tan', 'chocolate', 'crimson', 'indigo', 'lavender', 'ivory', 'wheat', 'sienna', 'peru', 'plum'];
const DE_WORDS = Object.keys(Clay.ALIASES);
const KIND_LABEL = { shape: 'shape', block: 'block', stmt: 'command', prop: 'property', func: 'function', mat: 'material',
  color: 'color', var: 'variable', def: 'your part', name: 'part name', word: 'word' };

function completionWords(lineBefore, code) {
  const words = [];
  const add = (list, kind) => { for (const w of list) words.push({ w, kind }); };
  const tokens = lineBefore.trimStart().split(/\s+/);
  const prev = tokens.length > 1 ? Clay.kw(tokens[tokens.length - 2]) : null;
  const firstWord = tokens.length <= 1;

  // Names from the user's own code
  const vars = new Set();
  const defs = new Set();
  const names = new Set();
  for (const l of code.split('\n')) {
    let m = /^\s*(?:let|setze|sei)?\s*([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)\s*=/.exec(l);
    if (m) vars.add(m[1]);
    m = /\bas\s+([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)/.exec(l);
    if (m) vars.add(m[1]);
    m = /^\s*(?:define|definiere|fn|funktion|function)\s+([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)/i.exec(l);
    if (m) defs.add(m[1]);
    m = /\bname\s+"([^"]+)"/.exec(l);
    if (m) names.add(m[1]);
  }

  if (prev === 'material') { add([...Clay.MATERIALS, ...Object.keys(Clay.MATERIAL_ALIASES)], 'mat'); return words; }
  if (prev === 'color') { add(CSS_COLORS, 'color'); add(Object.keys(Clay.COLOR_ALIASES), 'color'); }
  if (prev === 'on') { add([...names].map((n) => `"${n}"`), 'name'); return words; }
  if (firstWord) {
    add(Clay.STATEMENT_WORDS, 'stmt');
    add(Clay.SHAPES, 'shape');
    add(Clay.BLOCK_WORDS.filter((w) => !Clay.SHAPES.includes(w)), 'block');
    add(defs, 'def');
    add(vars, 'var');
  } else {
    add(Object.keys(Clay.PROPS), 'prop');
    add(vars, 'var');
    add(Clay.FUNCS, 'func');
    add(Clay.HELPER_WORDS, 'stmt');
    add(defs, 'def');
  }
  add(DE_WORDS, 'word');
  return words;
}

let complete = null; // { start, end, items, index }

function caretXY(pos) {
  const v = codeEl.value;
  const lineStart = v.lastIndexOf('\n', pos - 1) + 1;
  const row = v.slice(0, pos).split('\n').length - 1;
  const cs = getComputedStyle(codeEl);
  const ctx = caretXY.ctx || (caretXY.ctx = document.createElement('canvas').getContext('2d'));
  ctx.font = `${cs.fontSize} ${cs.fontFamily}`;
  const x = ctx.measureText(v.slice(lineStart, pos)).width + parseFloat(cs.paddingLeft) - codeEl.scrollLeft;
  const lh = parseFloat(cs.lineHeight) || 21;
  const y = (row + 1) * lh + parseFloat(cs.paddingTop) - codeEl.scrollTop;
  return { x, y, lh };
}

function hideComplete() {
  complete = null;
  completeEl.hidden = true;
}

function updateComplete() {
  const pos = codeEl.selectionStart;
  if (pos !== codeEl.selectionEnd) return hideComplete();
  const v = codeEl.value;
  const lineStart = v.lastIndexOf('\n', pos - 1) + 1;
  const lineBefore = v.slice(lineStart, pos);
  if (Clay.commentIndex(lineBefore) >= 0) return hideComplete();
  const m = /("?[A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)$/.exec(lineBefore);
  if (!m || (lineBefore.split('"').length % 2 === 0 && !m[1].startsWith('"'))) return hideComplete();
  const typed = m[1];
  const after = v.slice(pos, pos + 1);
  if (/[\wÄÖÜäöüß]/.test(after)) return hideComplete();
  const low = typed.toLowerCase();
  const seen = new Set();
  const items = completionWords(lineBefore, v)
    .filter(({ w }) => w.toLowerCase().startsWith(low) && w.toLowerCase() !== low)
    .filter(({ w }) => (seen.has(w) ? false : seen.add(w)))
    .slice(0, 12);
  if (!items.length) return hideComplete();
  complete = { start: pos - typed.length, end: pos, items, index: 0, typed };
  renderComplete();
}

function renderComplete() {
  const { items, index, typed } = complete;
  completeEl.innerHTML = items.map((it, i) =>
    `<div class="${i === index ? 'on' : ''}" data-i="${i}"><b><u>${escapeHtml(it.w.slice(0, typed.length))}</u>${escapeHtml(it.w.slice(typed.length))}</b><small>${KIND_LABEL[it.kind]}</small></div>`,
  ).join('') + '<p class="tip">Tab = insert · ↑↓ = choose · Esc = close</p>';
  const { x, y } = caretXY(complete.start);
  const area = $('code-area');
  completeEl.hidden = false;
  const left = Math.max(4, Math.min(x, area.clientWidth - completeEl.offsetWidth - 4));
  let top = y + 2;
  if (top + completeEl.offsetHeight > area.clientHeight) top = Math.max(0, y - (parseFloat(getComputedStyle(codeEl).lineHeight) || 21) - completeEl.offsetHeight - 2);
  completeEl.style.left = left + 'px';
  completeEl.style.top = top + 'px';
  const on = completeEl.querySelector('.on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}

function acceptComplete(i = complete.index) {
  const it = complete.items[i];
  let text = it.w;
  if (it.kind === 'func') text += '(';
  else if (['stmt', 'shape', 'block', 'prop', 'def', 'mat', 'color', 'word', 'name'].includes(it.kind)) text += ' ';
  const { start, end } = complete;
  hideComplete();
  codeEl.focus({ preventScroll: true });
  codeEl.setSelectionRange(start, end);
  insertText(text);
}

// Runs before the normal Tab handler (capture), so Tab inserts the suggestion
codeEl.addEventListener('keydown', (e) => {
  if (!complete) return;
  const n = complete.items.length;
  if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); acceptComplete(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); complete.index = (complete.index + 1) % n; renderComplete(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); complete.index = (complete.index - 1 + n) % n; renderComplete(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); hideComplete(); }
}, true);
codeEl.addEventListener('input', (e) => {
  if (e.inputType && (e.inputType.startsWith('insert') && e.inputType !== 'insertLineBreak' || e.inputType === 'deleteContentBackward')) updateComplete();
  else hideComplete();
});
codeEl.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== codeEl) hideComplete(); }, 150));
codeEl.addEventListener('scroll', hideComplete);
codeEl.addEventListener('pointerdown', hideComplete);
completeEl.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('[data-i]');
  e.preventDefault();
  if (row) acceptComplete(Number(row.dataset.i));
});

// ============================================================================
// AI assistant: paste an Anthropic API key, then let Claude write the code
// ============================================================================

const aiEl = $('ai');
const aiLog = $('ai-log');
const aiInput = $('ai-input');
const aiSend = $('ai-send');
const AI_OPEN_KEY = 'claystudio.aiOpen';
const aiHistory = [];
let aiBusy = false;
let aiBubble = null;
let aiStreamText = '';

function extractClay(text) {
  const blocks = [...text.matchAll(/```[ \t]*(?:clay)?[^\n]*\n([\s\S]*?)```/gi)];
  return blocks.length ? blocks[blocks.length - 1][1].replace(/\s+$/, '') + '\n' : null;
}
// Text shown in the chat: the code block is replaced by a short note
const chatText = (text) => text.replace(/```[\s\S]*?(```|$)/g, '').replace(/\n{3,}/g, '\n\n').trim();

function aiMsg(cls, text) {
  const empty = aiLog.querySelector('.ai-empty');
  if (empty) empty.remove();
  const div = document.createElement('div');
  div.className = 'ai-msg ' + cls;
  div.textContent = text;
  aiLog.appendChild(div);
  aiLog.scrollTop = aiLog.scrollHeight;
  return div;
}

const shortModel = (m) => String(m || '').replace(/^[\w-]+\//, '');

async function aiRefreshKey(showForm) {
  const info = await desktop.aiKeyInfo();
  $('ai-key').hidden = !(showForm || !info.hasKey);
  $('ai-chat').hidden = !info.hasKey;
  $('ai-sub').textContent = info.hasKey ? '· ' + shortModel(info.model) : '· needs API key';
  $('ai-key-remove').hidden = !info.hasKey;
  $('ai-model-box').hidden = !info.hasKey;
  $('ai-key-status').textContent = info.hasKey ? `Saved ${info.provider === 'openrouter' ? 'OpenRouter' : 'Anthropic'} key: ${info.masked}` : '';
  $('ai-key-status').className = 'hint-small' + (info.hasKey ? ' ok' : '');
  if (info.hasKey && !$('ai-key').hidden) aiLoadModels(info);
  return info;
}

let aiModelsLoaded = null;
async function aiLoadModels(info) {
  const input = $('ai-model-input');
  input.value = info.model || '';
  if (aiModelsLoaded === info.provider) return;
  $('ai-model-status').textContent = 'Loading models …';
  const r = await desktop.aiModels();
  if (!r.ok) { $('ai-model-status').textContent = r.error; return; }
  aiModelsLoaded = info.provider;
  $('ai-model-list').innerHTML = r.models.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join('');
  $('ai-model-status').textContent = `${r.models.length} models available.`;
}

function aiSetBusy(v) {
  aiBusy = v;
  aiSend.textContent = v ? '■ Stop' : 'Send';
  aiSend.classList.toggle('stop', v);
}

async function aiAsk(text) {
  if (aiBusy || !text.trim()) return;
  aiMsg('user', text);
  aiHistory.push({ role: 'user', content: text });
  aiSetBusy(true);
  aiStreamText = '';
  aiBubble = aiMsg('bot typing', '');
  const r = await desktop.aiAsk({
    history: aiHistory,
    code: codeEl.value,
    error: lastError ? (lastError.line ? `Line ${lastError.line}: ` : '') + lastError.message : null,
  });
  const bubble = aiBubble;
  aiBubble = null;
  aiSetBusy(false);
  bubble.classList.remove('typing');
  if (!r.ok) {
    aiHistory.pop();
    if (r.stopped) { bubble.textContent = chatText(aiStreamText) || '(stopped)'; return; }
    bubble.className = 'ai-msg err';
    bubble.textContent = r.error;
    if (/key|model/i.test(r.error)) aiRefreshKey(true);
    return;
  }
  aiHistory.push({ role: 'assistant', content: r.text });
  bubble.title = r.model ? 'Answered by ' + r.model : '';
  bubble.textContent = chatText(r.text) || 'Done.';
  const code = extractClay(r.text);
  if (code && !r.truncated) {
    const before = codeEl.value;
    applyEdit(0, codeEl.value.length, code);
    const note = document.createElement('div');
    note.className = 'code-note';
    note.textContent = lastError ? `⚠ Code inserted, but line ${lastError.line || '?'} has an error.` : '✓ Code inserted into the editor.';
    bubble.appendChild(note);
    const row = document.createElement('div');
    const undo = document.createElement('button');
    undo.className = 'btn small';
    undo.textContent = '↶ Undo';
    undo.onclick = () => { applyEdit(0, codeEl.value.length, before); undo.disabled = true; };
    row.appendChild(undo);
    if (lastError) {
      const fix = document.createElement('button');
      fix.className = 'btn small claude';
      fix.textContent = '✦ Fix the error';
      fix.onclick = () => { fix.disabled = true; aiAsk('Please fix the error.'); };
      row.appendChild(fix);
    }
    bubble.appendChild(row);
  } else if (r.truncated) {
    const note = document.createElement('div');
    note.className = 'code-note';
    note.textContent = '⚠ The answer was too long and got cut off, so nothing was inserted. Ask for a smaller change.';
    bubble.appendChild(note);
  }
  aiLog.scrollTop = aiLog.scrollHeight;
}

if (!desktop) {
  aiEl.hidden = true;
} else {
  if (localStorage.getItem(AI_OPEN_KEY) === '0') aiEl.classList.add('closed');
  aiRefreshKey(false);
  desktop.onAiChunk((t) => {
    if (!aiBubble) return;
    aiStreamText += t;
    aiBubble.textContent = chatText(aiStreamText);
    if (/```/.test(aiStreamText)) aiBubble.textContent += (aiBubble.textContent ? '\n' : '') + '✎ writing code …';
    aiLog.scrollTop = aiLog.scrollHeight;
  });
  $('ai-head').addEventListener('click', (e) => {
    if (e.target.closest('#ai-settings')) return;
    aiEl.classList.toggle('closed');
    localStorage.setItem(AI_OPEN_KEY, aiEl.classList.contains('closed') ? '0' : '1');
  });
  $('ai-settings').addEventListener('click', () => {
    aiEl.classList.remove('closed');
    const form = $('ai-key');
    if (form.hidden) aiRefreshKey(true); else aiRefreshKey(false);
  });
  $('ai-key-save').addEventListener('click', async () => {
    const input = $('ai-key-input');
    const st = $('ai-key-status');
    st.className = 'hint-small';
    st.textContent = 'Checking key …';
    $('ai-key-save').disabled = true;
    const r = await desktop.aiSetKey(input.value);
    $('ai-key-save').disabled = false;
    if (!r.ok) { st.className = 'hint-small warn'; st.textContent = r.error; return; }
    input.value = '';
    aiModelsLoaded = null;
    await aiRefreshKey(true); // stays open so the model can be chosen
    $('ai-model-input').focus();
  });
  $('ai-key-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('ai-key-save').click(); });
  $('ai-key-remove').addEventListener('click', async () => { await desktop.aiClearKey(); aiRefreshKey(true); });
  document.querySelectorAll('.ai-link').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); window.open(a.href, '_blank'); }));
  $('ai-model-save').addEventListener('click', async () => {
    const r = await desktop.aiSetModel($('ai-model-input').value);
    const st = $('ai-model-status');
    st.className = 'hint-small ' + (r.ok ? 'ok' : 'warn');
    st.textContent = r.ok ? `✓ Using ${r.model}` : r.error;
    if (r.ok) { const info = await desktop.aiKeyInfo(); $('ai-sub').textContent = '· ' + shortModel(info.model); }
  });
  $('ai-model-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('ai-model-save').click(); });
  aiSend.addEventListener('click', () => {
    if (aiBusy) { desktop.aiStop(); return; }
    const t = aiInput.value;
    aiInput.value = '';
    aiAsk(t);
  });
  aiInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!aiBusy) aiSend.click(); }
  });
}

// ============================================================================
// Start
// ============================================================================

(async () => {
  $('title').value = localStorage.getItem(TITLE_KEY) || 'My Model';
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
