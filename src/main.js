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
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clayVersion as CLAY_VERSION } from '../package.json';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import fontData from './fonts/droid_sans_bold.typeface.json';
import { DOCS, FUNC_DOCS } from './docs.js';
import { patternImages } from './textures.js';
import { TEXTURE_PACK } from './texture-pack.js';
import { fixTJunctions, splitNonManifold } from './repair.js';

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
  if (spinning) { modelRoot.rotation.y += 0.004; worldFresh = false; }
  if (viewHelper.animating) viewHelper.update(dt);
  if (selectionBox) selectionBox.update();
  controls.update();
  renderer.clear();
  renderFast(scene, camera);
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
    case 'mesh': {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(n.points.flat(), 3));
      g.setIndex(n.faces.flat());
      // flat faces (crystals, facets) unless "soft"
      const out = n.dims.soft ? g : g.toNonIndexed();
      out.computeVertexNormals();
      return out;
    }
    case 'membrane': {
      const m = Clay.geom.membraneMesh(n);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
      g.setIndex(m.idx);
      g.computeVertexNormals();
      return g;
    }
  }
  throw new Error('Unknown shape ' + n.shape);
}

const materialCache = new Map();

// --- Textures: patterns laid onto any shape from three sides (no UVs needed) -----

const textureCache = new Map();

// Photo textures (texture pack): known by name always, pictures only after the download
Clay.setPhotoTextures(TEXTURE_PACK.textures.map((t) => [t[0], t[3]]));
const photo = { base: null, ready: false };
const PHOTO_BUMP = { wood: 0.7, stone: 1.6, roof: 1.6, ground: 1.3, concrete: 0.8, metal: 0.8, fabric: 0.8 };
const photoInfo = (name) => TEXTURE_PACK.textures.find((t) => t[0] === name);

const photoUsable = () => photo.ready;

// A warning for the status bar when the code uses photos that are not downloaded
function photoWarning(nodes) {
  if (photo.ready) return null;
  let line = null;
  const walk = (list) => { for (const n of list) { if (line) return; if (n.texture && n.texture.photo) line = n.line; if (n.children) walk(n.children); } };
  walk(nodes);
  if (!line) return null;
  return { line, message: desktop
    ? 'Photo textures are not downloaded yet: click 🧩 Addons (top bar) → "Download textures". Until then these shapes have no texture.'
    : 'Photo textures need the ClayStudio app with the texture pack (download it there: 🧩 Addons).' };
}

// Was the pack downloaded earlier? Then load it and rebuild if the model uses photos.
async function initPhotoTextures() {
  try {
    if (desktop && desktop.texturesInfo) {
      const i = await desktop.texturesInfo();
      photo.ready = !!i.installed;
      photo.base = i.base;
    } else {
      // In a browser: a folder "texture-pack" next to index.html (for testing)
      const res = await fetch('texture-pack/LICENSE.txt', { method: 'HEAD' });
      photo.ready = res.ok;
      photo.base = 'texture-pack/';
    }
  } catch { photo.ready = false; }
  if (photo.ready) photosChanged();
}

// After the download: forget the textureless materials and build again
function photosChanged() {
  for (const k of [...textureCache.keys()]) if (k.startsWith('photo:')) textureCache.delete(k);
  materialCache.clear();
  rebuildNow();
}

const FLAT_DETAIL = (() => {
  const t = new THREE.DataTexture(new Uint8Array([128, 0, 0, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
})();

function repeatTexture(t) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function imageUrl(path) {
  if (/^(https?|data|file|blob):/i.test(path)) return path;
  return 'file:///' + path.replace(/\\/g, '/').replace(/^\/+/, '');
}

function textureMaps(t) {
  const key = t.image ? 'img:' + t.image : t.photo ? 'photo:' + t.photo : t.name;
  if (textureCache.has(key)) return textureCache.get(key);
  let maps;
  if (t.photo) {
    if (!photoUsable()) return null;
    const file = photo.base + t.photo.replace(/_/g, '-');
    const color = new THREE.TextureLoader().load(file + '.color.jpg', undefined, undefined, () => {
      showWarningOnce(`The photo texture "${t.photo}" could not be loaded – download the textures again.`);
    });
    color.colorSpace = THREE.SRGBColorSpace;
    color.userData.mimeType = 'image/jpeg'; // smaller GLB files
    const height = new THREE.TextureLoader().load(file + '.height.jpg');
    const info = photoInfo(t.photo);
    maps = { shade: repeatTexture(color), detail: repeatTexture(height), mean: 1, image: true, bump: PHOTO_BUMP[info ? info[1] : ''] ?? 1 };
  } else if (t.image) {
    const tex = new THREE.TextureLoader().load(imageUrl(t.image), undefined, undefined, () => {
      showWarningOnce(`The picture "${t.image}" for "texture" could not be loaded.`);
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    maps = { shade: repeatTexture(tex), detail: FLAT_DETAIL, mean: 1, image: true };
  } else {
    const p = patternImages(t.name);
    if (!p) return null;
    maps = { shade: repeatTexture(new THREE.CanvasTexture(p.shade)), detail: repeatTexture(new THREE.CanvasTexture(p.detail)), mean: p.mean, image: false };
  }
  textureCache.set(key, maps);
  return maps;
}

let warnedOnce = new Set();
function showWarningOnce(msg) {
  if (warnedOnce.has(msg)) return;
  warnedOnce.add(msg);
  console.warn(msg);
  lastWarnings = [...lastWarnings, { message: msg, line: null }];
}

const TRI_VERTEX_PARS = `
varying vec3 vClayTriPos;
varying vec3 vClayTriNormal;
`;
const TRI_VERTEX = `
{
  vec4 clayW = vec4( transformed, 1.0 );
  vec3 clayN = objectNormal;
  #ifdef USE_INSTANCING
    clayW = instanceMatrix * clayW;
    clayN = mat3( instanceMatrix ) * clayN;
  #endif
  vClayTriPos = ( modelMatrix * clayW ).xyz;
  vClayTriNormal = normalize( mat3( modelMatrix ) * clayN );
}
`;
const TRI_FRAGMENT_PARS = `
varying vec3 vClayTriPos;
varying vec3 vClayTriNormal;
uniform sampler2D uClayShade;
uniform sampler2D uClayDetail;
uniform float uClayScale;
uniform float uClayShadeMul;
uniform float uClayImage;
uniform vec3 uClayColor2;
uniform float uClayUseColor2;
uniform float uClayBump;
vec4 clayTri( sampler2D t ) {
  vec3 w = pow( abs( normalize( vClayTriNormal ) ), vec3( 4.0 ) );
  w /= ( w.x + w.y + w.z );
  vec3 p = vClayTriPos * uClayScale;
  return texture2D( t, vec2( p.z, -p.y ) ) * w.x + texture2D( t, p.xz ) * w.y + texture2D( t, vec2( p.x, -p.y ) ) * w.z;
}
vec3 clayPerturb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir ) {
  vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
  vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
  vec3 R1 = cross( vSigmaY, surf_norm );
  vec3 R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDir;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surf_norm - vGrad );
}
`;
const TRI_MAP = `
vec4 clayS = clayTri( uClayShade );
vec4 clayD = clayTri( uClayDetail );
if ( uClayImage > 0.5 ) {
  diffuseColor.rgb = clayS.rgb;
} else {
  vec3 clayC2 = uClayUseColor2 > 0.5 ? uClayColor2 : diffuseColor.rgb;
  diffuseColor.rgb = mix( diffuseColor.rgb, clayC2, clayD.g ) * clayS.r * uClayShadeMul;
}
float clayHeight = clayD.r;
`;
const TRI_NORMAL = `
if ( uClayBump > 0.0 ) {
  vec2 clayDH = vec2( dFdx( clayHeight ), dFdy( clayHeight ) ) * uClayBump;
  normal = clayPerturb( - vViewPosition, normal, clayDH, faceDirection );
}
`;

// How strong the bumps are per pattern
const TEXTURE_BUMP = { wood: 0.6, planks: 1.2, bark: 2.5, marble: 0.2, stone: 2, brick: 2, tiles: 1.2, roof: 2, checker: 0, stripes: 0, dots: 0.3,
  grid: 0.4, hex: 1.2, scales: 1.5, noise: 0.5, concrete: 1, sand: 0.8, grass: 1, brushed: 0.25, rust: 1.2, carbon: 0.6, fabric: 0.8,
  leather: 1.2, camo: 0 };

const textureUniforms = new WeakMap();

function addTexture(m, t) {
  const maps = textureMaps(t);
  if (!maps) return;
  const c2 = new THREE.Color(t.color2 || '#ffffff');
  const uniforms = {
    uClayShade: { value: maps.shade },
    uClayDetail: { value: maps.detail },
    uClayScale: { value: 1 / (t.size || 1) },
    uClayShadeMul: { value: maps.image ? 1 : 2 / Math.max(0.3, Math.min(1.6, maps.mean)) },
    uClayImage: { value: maps.image ? 1 : 0 },
    uClayColor2: { value: c2 },
    uClayUseColor2: { value: t.color2 ? 1 : 0 },
    uClayBump: { value: maps.bump ? maps.bump * 0.02 / (t.size || 1) : maps.image ? 0 : (TEXTURE_BUMP[t.name] ?? 0.5) * 0.02 / (t.size || 1) },
  };
  m.userData.texture = t;
  textureUniforms.set(m, uniforms);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>' + TRI_VERTEX_PARS)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>' + TRI_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>' + TRI_FRAGMENT_PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>' + TRI_MAP)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + TRI_NORMAL);
  };
  m.customProgramCacheKey = () => 'clay-texture';
}

function makeMaterial(color, kindFull, opacity, doubleSide, texture = null) {
  const key = [color, kindFull, opacity, doubleSide, texture ? JSON.stringify(texture) : ''].join('|');
  if (materialCache.has(key)) return materialCache.get(key);
  // "metal|m=1|r=0.4": own roughness (r), metalness (m) and gloss (g, a clear coat)
  const [kind, ...finishParts] = String(kindFull || 'normal').split('|');
  const finish = Object.fromEntries(finishParts.map((x) => [x[0], Number(x.slice(2))]));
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
  if (finish.g != null && !m.isMeshPhysicalMaterial) {
    const pm = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(pm, m);
    m = pm;
  }
  if (finish.r != null) m.roughness = finish.r;
  if (finish.m != null) m.metalness = finish.m;
  if (finish.g != null) { m.clearcoat = finish.g; m.clearcoatRoughness = 0.06 + (1 - finish.g) * 0.3; }
  if (opacity < 1) { m.transparent = true; m.opacity = opacity; m.depthWrite = false; }
  if (doubleSide) m.side = THREE.DoubleSide;
  m.name = `${kind}-${c.getHexString()}`;
  if (texture) { addTexture(m, texture); m.name += '-' + (texture.name || texture.photo || 'picture'); }
  // Shapes that only differ in color can be drawn together (one color per copy)
  else if (kind !== 'glow') m.userData.instKey = [kindFull, opacity, doubleSide].join('|');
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
    const mat = m.clone().multiply(mesh.matrixWorld);
    if (mesh.name === 'text') {
      // Text stays readable on the mirrored side: flip it once more around its own middle
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const cx = (mesh.geometry.boundingBox.min.x + mesh.geometry.boundingBox.max.x) / 2;
      mat.multiply(new THREE.Matrix4().makeTranslation(cx, 0, 0))
        .multiply(new THREE.Matrix4().makeScale(-1, 1, 1))
        .multiply(new THREE.Matrix4().makeTranslation(-cx, 0, 0));
    }
    const g = bakedGeometry(mesh, mat);
    const c = setupMesh(new THREE.Mesh(g, mesh.material), mesh.castShadow);
    c.userData.line = mesh.userData.line;
    // Clicking the mirrored copy selects the original
    let a = mesh;
    while (a && a.userData.path == null) a = a.parent;
    c.userData.pickAs = a ? a.userData.path : null;
    c.name = mesh.name;
    copy.add(c);
  }
  // Lights are mirrored too
  inner.updateMatrixWorld(true);
  inner.traverse((o) => {
    if (!o.isPointLight) return;
    const L = o.clone();
    L.position.setFromMatrixPosition(o.matrixWorld).multiply(new THREE.Vector3(sx, sy, sz));
    copy.add(L);
  });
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
    let material = mesh.material;
    if (material.vertexColors && g.attributes.color) {
      // Boolean results have no vertex colors: use the average color of the soft shape
      const c = g.attributes.color.array;
      let r = 0, gr = 0, b = 0;
      for (let i = 0; i < c.length; i += 3) { r += c[i]; gr += c[i + 1]; b += c[i + 2]; }
      const n = Math.max(1, c.length / 3);
      material = makeMaterial('#' + new THREE.Color(r / n, gr / n, b / n).getHexString(), material.userData.kind || 'normal', material.userData.opacity ?? 1, false, material.userData.texture || null);
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const b = new Brush(g, material);
    b.updateMatrixWorld();
    result = result ? evaluator.evaluate(result, b, ADDITION) : b;
  }
  return result;
}

// --- Many holes at once ---------------------------------------------------------
// Cutting 100 holes one by one cuts the big faces of the base again and again (slow).
// Instead: holes that don't touch each other are cut out in one go, and the big
// faces of the base are split into smaller ones first, so every face only meets
// the few holes near it. About 20x faster with 100 holes, same result.

const asTriangles = (g) => (g.index ? g.toNonIndexed() : g);

function mergeBrushes(list) {
  if (list.length === 1) return list[0];
  const geoms = [], mats = [];
  for (const b of list) {
    const g = asTriangles(b.geometry);
    const ms = Array.isArray(b.material) ? b.material : [b.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    // one piece per material, so every hole keeps its own color
    for (const gr of groups) {
      const piece = new THREE.BufferGeometry();
      for (const name of ['position', 'normal']) {
        const a = g.attributes[name];
        piece.setAttribute(name, new THREE.BufferAttribute(a.array.slice(gr.start * 3, (gr.start + gr.count) * 3), 3));
      }
      geoms.push(piece);
      mats.push(ms[gr.materialIndex ?? 0] || ms[0]);
    }
  }
  const merged = mergeGeometries(geoms, true);
  if (!merged) return null;
  const b = new Brush(merged, mats);
  b.updateMatrixWorld();
  return b;
}

// Splits every edge longer than maxEdge in the middle (the same way on both
// faces next to it, so no cracks appear), until all edges are short enough.
function splitBigFaces(brush, maxEdge, maxTris) {
  const g = asTriangles(brush.geometry);
  let pos = Array.from(g.attributes.position.array);
  let nrm = Array.from(g.attributes.normal.array);
  let groups = g.groups.length ? g.groups.map((x) => ({ ...x })) : [{ start: 0, count: pos.length / 3, materialIndex: 0 }];
  const max2 = maxEdge * maxEdge;
  for (let pass = 0; pass < 10; pass++) {
    const tris = pos.length / 9;
    const key = (i) => `${Math.round(pos[i * 3] * 1e5)},${Math.round(pos[i * 3 + 1] * 1e5)},${Math.round(pos[i * 3 + 2] * 1e5)}`;
    const edgeKey = (a, b) => { const ka = key(a), kb = key(b); return ka < kb ? ka + '|' + kb : kb + '|' + ka; };
    const len2 = (a, b) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
    const split = new Set();
    for (let t = 0; t < tris; t++) {
      for (let e = 0; e < 3; e++) {
        const a = t * 3 + e, b = t * 3 + ((e + 1) % 3);
        if (len2(a, b) > max2) split.add(edgeKey(a, b));
      }
    }
    if (!split.size) break;
    const np = [], nn = [], ng = [];
    const vert = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
    const mid = (a, b) => {
      const v = a.map((x, i) => (x + b[i]) / 2);
      const l = Math.hypot(v[3], v[4], v[5]) || 1;
      v[3] /= l; v[4] /= l; v[5] /= l;
      return v;
    };
    const put = (...vs) => { for (const v of vs) { np.push(v[0], v[1], v[2]); nn.push(v[3], v[4], v[5]); } };
    for (const gr of groups) {
      const start = np.length / 9;
      for (let t = gr.start / 3; t < (gr.start + gr.count) / 3; t++) {
        const ids = [t * 3, t * 3 + 1, t * 3 + 2];
        const cut = [0, 1, 2].map((e) => split.has(edgeKey(ids[e], ids[(e + 1) % 3])));
        const n = cut.filter(Boolean).length;
        // turn the corners (keeps the winding) so the pattern always starts the same way
        let r = 0;
        if (n === 1) r = cut.indexOf(true);
        else if (n === 2) r = (cut.indexOf(false) + 1) % 3;
        const [a, b, c] = [0, 1, 2].map((k) => vert(ids[(k + r) % 3]));
        if (n === 0) put(a, b, c);
        else if (n === 1) { const m = mid(a, b); put(a, m, c, m, b, c); }
        else if (n === 2) { const m = mid(a, b), o = mid(b, c); put(a, m, o, m, b, o, a, o, c); }
        else { const m = mid(a, b), o = mid(b, c), q = mid(c, a); put(a, m, q, m, b, o, q, o, c, m, o, q); }
      }
      ng.push({ start: start * 3, count: np.length / 3 - start * 3, materialIndex: gr.materialIndex });
    }
    if (np.length / 9 > maxTris) break; // would be too many faces: keep the last step
    pos = np; nrm = nn; groups = ng;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  for (const gr of groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  const b = new Brush(out, brush.material);
  b.updateMatrixWorld();
  return b;
}

function subtractMany(base, cutters) {
  const boxes = cutters.map((c) => { c.geometry.computeBoundingBox(); return c.geometry.boundingBox.clone().applyMatrix4(c.matrixWorld).expandByScalar(1e-4); });
  // Sort the holes into sets whose members don't touch
  const sets = [];
  cutters.forEach((c, i) => {
    let set = sets.find((s) => s.boxes.every((b) => !b.intersectsBox(boxes[i])));
    if (!set) { set = { list: [], boxes: [] }; sets.push(set); }
    set.list.push(c); set.boxes.push(boxes[i]);
  });
  if (sets.length === cutters.length) {
    // all holes overlap: the normal way
    let r = base;
    for (const c of cutters) r = evaluator.evaluate(r, c, SUBTRACTION);
    return r;
  }
  const sizes = boxes.map((b) => { const s = b.getSize(new THREE.Vector3()); return Math.max(s.x, s.y, s.z); }).sort((a, b) => a - b);
  const typical = sizes[Math.floor(sizes.length / 2)];
  let result = splitBigFaces(base, Math.max(typical * 1.5, 1e-3), 150000);
  for (const s of sets) {
    const merged = mergeBrushes(s.list);
    if (merged) result = evaluator.evaluate(result, merged, SUBTRACTION);
    else for (const c of s.list) result = evaluator.evaluate(result, c, SUBTRACTION);
  }
  return result;
}

function buildCsg(n) {
  const key = cacheKey(n);
  let cached = csgCache.get(key) || csgCacheNext.get(key);
  if (!cached) {
    const brushes = n.children.map((c) => toBrush(buildNode(c, null))).filter(Boolean);
    let result = brushes[0];
    if (n.op === 'subtract' && brushes.length >= 4) result = subtractMany(brushes[0], brushes.slice(1));
    else for (let i = 1; i < brushes.length; i++) result = evaluator.evaluate(result, brushes[i], CSG_OPS[n.op]);
    const mats = Array.isArray(result.material) ? result.material : [result.material];
    // Close the cracks the cut leaves (T-junctions), so the result is watertight
    let geometry = result.geometry;
    try { geometry = fixTJunctions(geometry); } catch (e) { console.warn('repair failed', e); }
    cached = { geometry, materials: mats };
  }
  csgCacheNext.set(key, cached);
  let material = cached.materials.length === 1 ? cached.materials[0] : cached.materials;
  if (n.override) {
    const o = n.override;
    material = makeMaterial(o.color, o.material, o.opacity, false, o.texture || null);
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
  // Oval limbs: "wide" times as wide sideways as high
  const wideAt = (t) => {
    if (!n.wide) return 1;
    const f = t * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f));
    return n.wide[i] + (n.wide[i + 1] - n.wide[i]) * (f - i);
  };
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
    const sx = flat ? s : s * 2 * wideAt(t), sy = flat ? flat[1] * (s / base) : s * 2;
    centers.push([P.clone(), N.clone(), B.clone(), T.clone()]);
    axes.push([sx, sy]);
    const ex = flat ? 1 : sy, ey = flat ? 1 : sx;
    for (const [x, y, nx, ny] of ring) {
      pos.push(P.x + B.x * x * sx + N.x * y * sy, P.y + B.y * x * sx + N.y * y * sy, P.z + B.z * x * sx + N.z * y * sy);
      const vx = B.x * nx * ex + N.x * ny * ey, vy = B.y * nx * ex + N.y * ny * ey, vz = B.z * nx * ex + N.z * ny * ey;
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

function loftGeometry(n) {
  // The same triangles that clay.js uses to measure the surface (for "on", bevel …)
  const { pos, idx } = Clay.geom.loftTriangles(n);
  const p = pos.slice();
  const ix = idx.slice();
  if (n.dims.caps) {
    // The caps get their own corner points, so the edge between cap and side stays sharp
    const count = Clay.geom.loftRings(n)[0].length;
    const copies = new Map();
    for (let t = ix.length - 6 * count; t < ix.length; t++) {
      const v = ix[t];
      if (!copies.has(v)) { copies.set(v, p.length / 3); p.push(p[3 * v], p[3 * v + 1], p[3 * v + 2]); }
      ix[t] = copies.get(v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

// --- Smooth: shapes blended softly (distance field + surface nets) --------------

function smoothGeometry(n) {
  const G = Clay.geom;
  const kids = n.children;
  // smooth, bevel and shell: the same field as in clay.js
  let band = 0;
  const field = (p) => { const d = G.smoothField(n, p, band); return [d, G.color()]; };
  // Bounds: build the parts once and measure them
  const tmp = new THREE.Group();
  kids.forEach((c) => tmp.add(buildNode(c, null)));
  const box = new THREE.Box3().setFromObject(tmp);
  disposeTree(tmp);
  if (box.isEmpty()) return null;
  // Brush strokes can build up or pull the surface beyond the parts
  for (const st of n.strokes || []) {
    box.expandByPoint(new THREE.Vector3(st.box[0], st.box[1], st.box[2]));
    box.expandByPoint(new THREE.Vector3(st.box[3], st.box[4], st.box[5]));
  }
  box.expandByScalar(n.k + (n.displace ? n.displace.amount : 0) + box.getSize(new THREE.Vector3()).length() * 0.02);
  const size = box.getSize(new THREE.Vector3());
  const cell = Math.max(size.x, size.y, size.z) / n.detail;
  band = cell * 3;
  const nx = Math.min(220, Math.ceil(size.x / cell)), ny = Math.min(220, Math.ceil(size.y / cell)), nz = Math.min(220, Math.ceil(size.z / cell));
  const o = box.min;
  const vals = new Float32Array((nx + 1) * (ny + 1) * (nz + 1));
  const vi = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k);
  // Blocks far away from the surface are filled with one value (much faster)
  const B = 4;
  // Strokes bend the distance field, so stay a bit more careful there
  const safety = n.strokes && n.strokes.length ? 1.8 : 1;
  for (let bk = 0; bk <= nz; bk += B) {
    for (let bj = 0; bj <= ny; bj += B) {
      for (let bi = 0; bi <= nx; bi += B) {
        const ie = Math.min(nx, bi + B - 1), je = Math.min(ny, bj + B - 1), ke = Math.min(nz, bk + B - 1);
        const dc = field([o.x + (bi + ie) / 2 * cell, o.y + (bj + je) / 2 * cell, o.z + (bk + ke) / 2 * cell])[0];
        const far = Math.abs(dc) > cell * (Math.hypot(ie - bi, je - bj, ke - bk) / 2 + 2) * safety;
        for (let k = bk; k <= ke; k++) {
          for (let j = bj; j <= je; j++) {
            for (let i = bi; i <= ie; i++) vals[vi(i, j, k)] = far ? dc : field([o.x + i * cell, o.y + j * cell, o.z + k * cell])[0];
          }
        }
      }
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
    if (n.blur) { nor[v + 1] = 1; } else {
    const gx = field([x + e, y, z])[0] - field([x - e, y, z])[0];
    const gy = field([x, y + e, z])[0] - field([x, y - e, z])[0];
    const gz = field([x, y, z + e])[0] - field([x, y, z - e])[0];
    const l = Math.hypot(gx, gy, gz) || 1;
    nor[v] = gx / l; nor[v + 1] = gy / l; nor[v + 2] = gz / l;
    }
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
  // Rounded edges: normals from the mesh itself (the field would be slow here)
  if (n.blur) geo.computeVertexNormals();
  // Where two parts just touch, give each sheet its own vertices (clean for 3D printing)
  return splitNonManifold(geo);
}

const smoothCache = { now: new Map(), next: new Map() };

function buildSmooth(n) {
  const key = cacheKey(n);
  let geo = smoothCache.now.get(key) || smoothCache.next.get(key);
  if (!geo) geo = smoothGeometry(n) || new THREE.BufferGeometry();
  smoothCache.next.set(key, geo);
  let material;
  if (n.override) material = makeMaterial(n.override.color, n.override.material, n.override.opacity, false, n.override.texture || null);
  else material = makeVertexColorMaterial(n.material, n.opacity, n.texture || firstTexture(n));
  const mesh = setupMesh(new THREE.Mesh(geo, material));
  mesh.userData.cached = true;
  mesh.name = 'smooth';
  return mesh;
}

// A soft shape without its own texture takes the first texture of its parts
function firstTexture(n) {
  for (const c of n.children || []) {
    if (c.texture) return c.texture;
    const t = firstTexture(c);
    if (t) return t;
  }
  return null;
}

function makeVertexColorMaterial(kindFull, opacity, texture = null) {
  const key = ['vc', kindFull, opacity, texture ? JSON.stringify(texture) : ''].join('|');
  if (materialCache.has(key)) return materialCache.get(key);
  const kind = String(kindFull || 'normal').split('|')[0];
  const m = makeMaterial('#ffffff', kindFull, opacity, false).clone();
  m.vertexColors = true;
  m.userData = { kind, opacity };
  if (texture) addTexture(m, texture);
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

// --- Subdivide: Loop subdivision, like Blender's "Subdivision Surface" -------

function loopSubdivide(geo, levels) {
  let g = geo.index ? geo : geo.clone();
  for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a);
  g = mergeVertices(g, 1e-5);
  let P = Array.from(g.attributes.position.array);
  let T = Array.from(g.index.array);
  for (let lv = 0; lv < levels && T.length / 3 < 400000; lv++) {
    const nv = P.length / 3;
    const edges = new Map();
    const ek = (a, b) => (a < b ? a * nv + b : b * nv + a);
    const nbr = Array.from({ length: nv }, () => new Set());
    for (let t = 0; t < T.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = T[t + e], b = T[t + (e + 1) % 3], c = T[t + (e + 2) % 3];
        const k = ek(a, b);
        const rec = edges.get(k);
        if (rec) rec.opp.push(c); else edges.set(k, { a, b, opp: [c], idx: -1 });
        nbr[a].add(b); nbr[b].add(a);
      }
    }
    const boundary = new Uint8Array(nv);
    for (const r of edges.values()) if (r.opp.length !== 2) { boundary[r.a] = 1; boundary[r.b] = 1; }
    const NP = new Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      const n = nbr[v].size;
      if (boundary[v] || n < 3) { NP[v * 3] = P[v * 3]; NP[v * 3 + 1] = P[v * 3 + 1]; NP[v * 3 + 2] = P[v * 3 + 2]; continue; }
      const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
      let sx = 0, sy = 0, sz = 0;
      for (const u of nbr[v]) { sx += P[u * 3]; sy += P[u * 3 + 1]; sz += P[u * 3 + 2]; }
      NP[v * 3] = P[v * 3] * (1 - n * beta) + sx * beta;
      NP[v * 3 + 1] = P[v * 3 + 1] * (1 - n * beta) + sy * beta;
      NP[v * 3 + 2] = P[v * 3 + 2] * (1 - n * beta) + sz * beta;
    }
    let next = nv;
    for (const r of edges.values()) {
      r.idx = next++;
      for (let k = 0; k < 3; k++) {
        NP.push(r.opp.length === 2
          ? (P[r.a * 3 + k] + P[r.b * 3 + k]) * 0.375 + (P[r.opp[0] * 3 + k] + P[r.opp[1] * 3 + k]) * 0.125
          : (P[r.a * 3 + k] + P[r.b * 3 + k]) * 0.5);
      }
    }
    const NT = [];
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t], b = T[t + 1], c = T[t + 2];
      const ab = edges.get(ek(a, b)).idx, bc = edges.get(ek(b, c)).idx, ca = edges.get(ek(c, a)).idx;
      NT.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    P = NP; T = NT;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setIndex(T);
  out.computeVertexNormals();
  return out;
}

function buildSubdivide(n) {
  const key = cacheKey(n);
  let cached = smoothCache.now.get(key) || smoothCache.next.get(key);
  if (!cached) {
    const inner = new THREE.Group();
    n.children.forEach((c) => inner.add(buildNode(c, null)));
    inner.updateMatrixWorld(true);
    cached = meshesOf(inner).map((mesh) => ({ geo: loopSubdivide(bakedGeometry(mesh, mesh.matrixWorld), n.levels), material: mesh.material }));
    disposeTree(inner);
  }
  smoothCache.next.set(key, cached);
  const group = new THREE.Group();
  for (const { geo, material } of cached) {
    const o = n.override;
    const mesh = setupMesh(new THREE.Mesh(geo, o ? makeMaterial(o.color, o.material, o.opacity, false, o.texture || null) : material));
    mesh.userData.cached = true;
    group.add(mesh);
  }
  group.name = 'subdivide';
  return group;
}

// Identical shapes share one geometry (and can then be drawn as instances)
let geoCache = new Map();
let geoCacheNext = new Map();
function sharedGeometry(n) {
  const key = JSON.stringify([n.shape, n.dims, n.text, n.points, n.sections]);
  let g = geoCache.get(key) || geoCacheNext.get(key);
  if (!g) {
    const u = unitShape(n);
    // A stretched copy of the unit shape is the same as building it again, just faster
    g = u ? unitGeometry(u.key).clone().scale(...u.scale) : makeGeometry(n);
    if (u) unitOf.set(g, u);
  }
  geoCacheNext.set(key, g);
  return g;
}

// Simple shapes are a stretched "unit" shape: a box 2 × 1 × 3 is a 1 × 1 × 1 box made
// bigger. Shapes that only differ in size can then be drawn together as instances.
const unitOf = new WeakMap(); // geometry -> { key, scale }
const unitGeometries = new Map();
const R4 = (v) => Math.round(v * 1e4) / 1e4;
function unitShape(n) {
  const d = n.dims || {};
  const seg = d.segments;
  const pos = (v) => typeof v === 'number' && v > 0;
  switch (n.shape) {
    case 'cube':
    case 'box':
      if (d.round > 0 || !pos(d.width) || !pos(d.height) || !pos(d.depth)) return null;
      return { key: 'box', scale: [d.width, d.height, d.depth] };
    case 'sphere':
      return pos(d.radius) ? { key: 'sphere|' + (seg || 40), scale: [d.radius, d.radius, d.radius] } : null;
    case 'gem':
      return pos(d.radius) ? { key: 'gem', scale: [d.radius, d.radius, d.radius] } : null;
    case 'cylinder': {
      const top = d.top ?? d.radius;
      if (!pos(d.radius) || !pos(d.height) || !(top >= 0)) return null;
      return { key: `cyl|${seg || 40}|${R4(top / d.radius)}`, scale: [d.radius, d.height, d.radius] };
    }
    case 'cone':
      return pos(d.radius) && pos(d.height) ? { key: 'cone|' + (seg || 40), scale: [d.radius, d.height, d.radius] } : null;
    case 'pyramid':
      return pos(d.width) && pos(d.height) ? { key: 'pyramid', scale: [d.width, d.height, d.width] } : null;
    case 'torus':
      return pos(d.radius) && pos(d.tube) ? { key: `torus|${seg || 48}|${R4(d.tube / d.radius)}`, scale: [d.radius, d.radius, d.radius] } : null;
    case 'plane':
      return pos(d.width) && pos(d.depth) ? { key: 'plane', scale: [d.width, 1, d.depth] } : null;
  }
  return null;
}

function unitGeometry(key) {
  if (unitGeometries.has(key)) return unitGeometries.get(key);
  const [kind, a, b] = key.split('|');
  const seg = Number(a) || 40;
  let g;
  switch (kind) {
    case 'box': g = new THREE.BoxGeometry(1, 1, 1); break;
    case 'sphere': g = new THREE.SphereGeometry(1, seg, Math.max(2, Math.round(seg / 2))); break;
    case 'gem': g = new THREE.IcosahedronGeometry(1, 0); break;
    case 'cyl': g = new THREE.CylinderGeometry(Number(b), 1, 1, seg); break;
    case 'cone': g = new THREE.ConeGeometry(1, 1, seg); break;
    case 'pyramid': g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4); break;
    case 'torus': g = new THREE.TorusGeometry(1, Number(b), 20, Number(a) || 48).rotateX(Math.PI / 2); break;
    case 'plane': g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); break;
  }
  unitGeometries.set(key, g);
  return g;
}

// --- Instancing: many copies of the same thing are drawn in one go ----------
// The single objects stay in the scene (on layer 1) for clicking and selecting,
// but only one InstancedMesh per geometry + material is drawn.
const INSTANCE_MIN = 12;
const instanced = [];
const instMatrix = new THREE.Matrix4();
const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

// One white copy of a material per kind, tinted per copy with instance colors
const whiteMaterials = new Map();
function whiteMaterial(m) {
  const k = m.userData.instKey;
  if (!whiteMaterials.has(k)) {
    const w = m.clone();
    w.color.set('#ffffff');
    w.userData = {};
    w.name = m.name.replace(/-[0-9a-f]{6}$/, '-colors');
    whiteMaterials.set(k, w);
  }
  return whiteMaterials.get(k);
}

function makeInstances(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.pickAs != null || !o.userData.cached || Array.isArray(o.material)) return;
    const ik = o.material.userData.instKey;
    const unit = unitOf.get(o.geometry);
    const key = (unit ? 'u:' + unit.key : o.geometry.uuid) + '|' + (ik ? 'c:' + ik : o.material.uuid);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  const out = [];
  for (const list of groups.values()) {
    if (list.length < INSTANCE_MIN) continue;
    const oneColor = list.every((m) => m.material === list[0].material);
    const unit = unitOf.get(list[0].geometry);
    const oneShape = list.every((m) => m.geometry === list[0].geometry);
    const geo = unit && !oneShape ? unitGeometry(unit.key) : list[0].geometry;
    const inst = new THREE.InstancedMesh(geo, oneColor ? list[0].material : whiteMaterial(list[0].material), list.length);
    // Different sizes: every copy is the unit shape, stretched to its size
    if (geo !== list[0].geometry) inst.userData.unitScales = list.map((m) => new THREE.Matrix4().makeScale(...unitOf.get(m.geometry).scale));
    if (!oneColor) list.forEach((m, i) => inst.setColorAt(i, m.material.color));
    inst.castShadow = list[0].castShadow;
    inst.receiveShadow = true;
    inst.userData.cached = true;
    inst.userData.proxies = list;
    inst.raycast = () => {};
    inst.name = 'instances';
    list.forEach((m) => { m.layers.set(1); m.userData.proxy = true; });
    out.push(inst);
  }
  markProxyOnly(root);
  return out;
}

// --- Drawing many shapes fast ------------------------------------------------
// The single objects behind instances (proxies) are needed for clicking, but
// walking through thousands of them every frame is slow. While drawing, groups
// see only the children that are really drawn. Afterwards everything is back.
let proxyParents = [];
function markProxyOnly(root) {
  proxyParents = [];
  const visit = (o) => {
    let any = false;
    for (const c of o.children) if (visit(c)) any = true;
    o.userData.proxyOnly = !!o.userData.proxy || (o.children.length > 0 && o.children.every((c) => c.userData.proxyOnly) && !o.isMesh);
    if (any) proxyParents.push(o);
    return o.userData.proxyOnly;
  };
  visit(root);
}

function renderFast(sceneToDraw, cam) {
  const saved = [];
  for (const p of proxyParents) {
    const c = p.children;
    let d = p.userData.drawn;
    if (!d || d.from !== c || d.length !== c.length) {
      d = { from: c, length: c.length, list: c.filter((x) => !x.userData.proxyOnly) };
      p.userData.drawn = d;
    }
    saved.push(c);
    p.children = d.list;
  }
  try {
    renderer.render(sceneToDraw, cam);
  } finally {
    proxyParents.forEach((p, i) => { p.children = saved[i]; });
  }
}

// Proxies skip the per-frame matrix update, so bring them up to date before clicking on them
let worldFresh = true;
function freshWorld() {
  if (worldFresh) return;
  modelRoot.updateMatrixWorld(true);
  worldFresh = true;
}

// Copies the place of every single object into its instance (also hides hidden ones)
function syncInstances() {
  if (!instanced.length) return;
  modelRoot.updateMatrixWorld(true);
  worldFresh = true;
  const inv = modelRoot.matrixWorld.clone().invert();
  for (const inst of instanced) {
    inst.userData.proxies.forEach((m, i) => {
      let visible = true;
      for (let a = m; a && a !== modelRoot; a = a.parent) if (!a.visible) { visible = false; break; }
      if (visible) {
        instMatrix.multiplyMatrices(inv, m.matrixWorld);
        if (inst.userData.unitScales) instMatrix.multiply(inst.userData.unitScales[i]);
      }
      inst.setMatrixAt(i, visible ? instMatrix : ZERO_MATRIX);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.computeBoundingBox();
  }
}

// --- Sculta addon: exact, hard parts from a separate engine -------------------
// A  sculta … end  block holds Sculta-Pipe code. The app's main process runs the
// Sculta addon on it and sends back a GLB; the parts are cached by their code.
// While a part is still being made, the build waits (the old model stays on screen).

class ScultaPending extends Error {}
const scultaCache = new Map(); // code -> { pending } | { parts, info } | { error }
const gltfLoader = new GLTFLoader();
let scultaRebuildTimer = 0;

function scultaLoad(code) {
  const have = scultaCache.get(code);
  if (have) return have;
  const pending = (async () => {
    if (!desktop || !desktop.scultaEval) return { error: 'Sculta parts only work in the ClayStudio app, with the Sculta addon.' };
    const r = await desktop.scultaEval(code);
    if (!r.ok) return { error: r.error, missing: !!r.missing };
    const bytes = r.glb;
    const gltf = await gltfLoader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    gltf.scene.updateMatrixWorld(true);
    const parts = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      let name = o.name || '';
      for (let a = o.parent; !name && a; a = a.parent) name = a.name || '';
      parts.push({
        geometry: g,
        name: name || 'part',
        color: '#' + (m && m.color ? m.color.getHexString() : 'b8b8b8'),
        kind: m && m.metalness > 0.5 ? 'metal' : 'normal',
        opacity: m && m.transparent ? m.opacity : 1,
      });
    });
    return { parts, info: r.parts || {} };
  })().catch((err) => ({ error: String((err && err.message) || err) }));
  const entry = { pending };
  scultaCache.set(code, entry);
  pending.then((res) => {
    if (scultaCache.get(code) === entry) scultaCache.set(code, res);
    if (scultaCache.size > 300) {
      for (const [k, v] of scultaCache) { if (scultaCache.size <= 250) break; if (!v.pending && k !== code) scultaCache.delete(k); }
    }
    clearTimeout(scultaRebuildTimer);
    scultaRebuildTimer = setTimeout(() => {
      const again = scultaWaiting;
      scultaWaiting = null;
      if (again) rebuild(again.preview);
    }, 0);
  });
  return entry;
}
let scultaWaiting = null; // { preview } of the build that waits for Sculta

// All sculta blocks in a node tree are made (for builds that can't wait, e.g. other tabs)
function scultaCodes(nodes, out = new Set()) {
  for (const n of nodes || []) {
    if (n.type === 'sculta') out.add(n.code);
    if (n.children) scultaCodes(n.children, out);
  }
  return out;
}
async function scultaPrepare(nodes) {
  await Promise.all([...scultaCodes(nodes)].map((c) => scultaLoad(c).pending).filter(Boolean));
}

function buildSculta(n) {
  const e = scultaLoad(n.code);
  if (e.pending) throw new ScultaPending();
  if (e.error) {
    // "line 2: …" from Sculta counts inside the block: point at that line in the editor
    const m = /^line (\d+):\s*/.exec(e.error);
    throw new Clay.ClayError('Sculta: ' + (m ? e.error.slice(m[0].length) : e.error), m ? n.line + Number(m[1]) : n.line);
  }
  const obj = new THREE.Group();
  obj.name = n.label || 'sculta';
  for (const p of e.parts) {
    const own = n.color == null;
    const mat = makeMaterial(own ? p.color : n.color, own && n.material === 'normal' ? p.kind : n.material,
      Math.min(p.opacity, n.opacity), false, n.texture || null);
    const mesh = setupMesh(new THREE.Mesh(p.geometry, mat), !String(n.material).startsWith('glow'));
    mesh.userData.cached = true;
    mesh.name = p.name;
    obj.add(mesh);
  }
  return obj;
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
  } else if (n.type === 'light') {
    obj = new THREE.Group();
    obj.name = 'Light';
    const L = new THREE.PointLight(new THREE.Color(n.color), n.power * 8, n.reach || 0, 2);
    L.userData.clayLight = true;
    if (n.shadow) {
      L.castShadow = true;
      L.shadow.mapSize.set(1024, 1024);
      L.shadow.bias = -0.002;
      L.shadow.radius = 4;
    }
    obj.add(L);
  } else if (n.type === 'sculta') {
    obj = buildSculta(n);
  } else if (n.type === 'smooth') {
    obj = buildSmooth(n);
  } else if (n.type === 'deform') {
    obj = buildDeform(n);
  } else if (n.type === 'subdivide') {
    obj = buildSubdivide(n);
  } else if (n.type === 'csg') {
    try {
      obj = buildCsg(n);
    } catch (e) {
      if (e instanceof ScultaPending || e instanceof Clay.ClayError) throw e;
      throw new Clay.ClayError(`"${n.op}" didn't work: ${e.message}`, n.line);
    }
  } else {
    const open = OPEN_SHAPES.has(n.shape) || (n.shape === 'loft' && !n.dims.caps);
    obj = new THREE.Mesh(sharedGeometry(n), makeMaterial(n.color, n.material, n.opacity, open, n.texture || null));
    obj.userData.cached = true;
    obj.name = n.shape;
    setupMesh(obj, !String(n.material).startsWith('glow') && n.opacity > 0.3);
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
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    else if (o.isMesh && !o.userData.cached) o.geometry.dispose();
  });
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
  front34: [1, 0.45, 1.6], rear34: [-1, 0.45, -1.6],
};
const PERSPECTIVE_VIEWS = ['iso', 'front34', 'rear34'];

function setView(name, opposite = false) {
  const dir = new THREE.Vector3(...VIEWS[name]).normalize();
  if (opposite) dir.negate();
  const dist = camera.position.distanceTo(controls.target) || 10;
  camera.position.copy(controls.target).addScaledVector(dir, dist);
  camera.lookAt(controls.target);
  // Like Blender: front/right/top automatically without perspective
  setOrtho(!PERSPECTIVE_VIEWS.includes(name));
  autoOrtho = !PERSPECTIVE_VIEWS.includes(name);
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
    // Copies with their own colors: colors only in the material view
    if (o.isInstancedMesh && (o.instanceColor || o.userData.instColor)) {
      if (o.instanceColor) o.userData.instColor = o.instanceColor;
      o.instanceColor = shading === 'material' ? o.userData.instColor : null;
    }
  });
  shadowCatcher.visible = shading === 'material' || shading === 'solid';
  document.querySelectorAll('#shade-seg button').forEach((b) => b.classList.toggle('on', b.dataset.shade === shading));
}
function setShading(s) { shading = s; applyShading(); }

// ============================================================================
// Running the code
// ============================================================================

// Slider values while dragging (written into the code when the slider is let go)
let paramOverrides = {};
// Own parts saved with "Save as part":  { name: "define name ... end" }
const LIBRARY_KEY = 'claystudio.library';
let userLibrary = (() => { try { return JSON.parse(localStorage.getItem(LIBRARY_KEY)) || {}; } catch { return {}; } })();

let errorLine = null;
let selectedLine = null;
let agentMarks = null; // lines an agent just changed: { from, to }
let lastError = null;
let lastResult = null;
// Every finished build of the open scene gets a number; agents can wait for one
let buildNo = 0;
let buildWanted = 0;
let buildMs = 0;
let builtAt = 0;
let buildWaiters = [];
let lastWarnings = [];
function finishBuild(ms) {
  buildNo++;
  buildMs = Math.round(ms);
  builtAt = Date.now();
  const ready = buildWaiters.filter((w) => w.target <= buildNo);
  buildWaiters = buildWaiters.filter((w) => w.target > buildNo);
  ready.forEach((w) => w.resolve());
}
let lineUses = new Map();
let builtSrc = null; // the code the shown model was built from (null: preview or slider values)

function showError(e) {
  errorLine = e.line || null;
  lastError = { line: e.line || null, message: e.message, build: buildNo + 1 };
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

function saveCode(src) {
  if (!activeScene) return;
  activeScene.code = src;
  persistScenesSoon();
}

// preview: code that is not in the editor yet (half-written by an AI or agent).
// Errors in a preview are ignored and the last good model stays.
function rebuild(preview = null) {
  const src = preview ?? codeEl.value;
  if (preview == null) saveCode(src);
  let result;
  const t0 = performance.now();
  try {
    result = Clay.run(src, { params: paramOverrides, library: userLibrary });
  } catch (e) {
    if (preview == null) { showError(e); finishBuild(performance.now() - t0); }
    return false;
  }
  const newRoot = new THREE.Group();
  geoCacheNext = new Map();
  csgCacheNext = new Map();
  smoothCache.next = new Map();
  buildingMap = new Map();
  try {
    result.nodes.forEach((n, i) => newRoot.add(buildNode(n, String(i))));
  } catch (e) {
    disposeTree(newRoot);
    for (const [k, g] of geoCacheNext) if (!geoCache.has(k)) g.dispose();
    geoCacheNext = geoCache;
    if (e instanceof ScultaPending) {
      // Sculta is still making a part: build again when it is ready
      scultaWaiting = { preview };
      if (preview == null) {
        statusEl.className = 'ok';
        statusEl.textContent = '⚙ Sculta is making the parts …';
      }
      return false;
    }
    if (preview == null) { showError(e.line ? e : { message: 'Error while building: ' + e.message }); finishBuild(performance.now() - t0); }
    return false;
  }
  for (const [k, g] of geoCache) if (!geoCacheNext.has(k)) g.dispose();
  geoCache = geoCacheNext;
  const newInstances = makeInstances(newRoot);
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
  builtSrc = preview == null && !Object.keys(paramOverrides).length ? src : null;
  lineUses = countLines(result.nodes);
  gizmo.detach();
  disposeTree(modelRoot);
  modelRoot.clear();
  for (const c of [...newRoot.children]) modelRoot.add(c);
  instanced.length = 0;
  for (const inst of newInstances) { modelRoot.add(inst); instanced.push(inst); }
  worldFresh = false;
  objByPath = buildingMap;
  applyShading();
  applyHidden();
  updateLightForModel();
  const ms = Math.round(performance.now() - t0);
  if (preview == null) {
    lastWarnings = result.warnings || [];
    const pw = photoWarning(result.nodes);
    if (pw) lastWarnings = [...lastWarnings, pw];
    statusEl.className = lastWarnings.length ? 'warn' : 'ok';
    statusEl.textContent = lastWarnings.length
      ? `⚠ ${lastWarnings[0].line ? 'Line ' + lastWarnings[0].line + ': ' : ''}${lastWarnings[0].message}${lastWarnings.length > 1 ? ` (+${lastWarnings.length - 1} more)` : ''}`
      : 'All good';
    statusEl.title = lastWarnings.map((w) => (w.line ? `Line ${w.line}: ` : '') + w.message).join('\n');
    finishBuild(ms);
  }
  const instCount = instanced.reduce((t, i) => t + i.count, 0);
  statsEl.textContent = `${result.shapes} ${result.shapes === 1 ? 'shape' : 'shapes'}${instCount ? ` (${instCount} as instances)` : ''} · ${ms} ms`;
  renderParams(result.params);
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

statusEl.addEventListener('click', () => {
  const line = errorLine || (lastWarnings[0] && lastWarnings[0].line);
  if (line) goToLine(line);
});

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
    const cls = n === errorLine ? 'err' : n === selectedLine ? 'sel'
      : agentMarks && n >= agentMarks.from && n <= agentMarks.to ? 'agent' : '';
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
codeEl.addEventListener('input', (e) => { rememberCode(e); selectedLine = null; setDirty(true); renderHighlight(); scheduleRun(); });

function insertText(text) {
  // Undo is our own (one list per scene), so the text can go in directly.
  // (The browser's execCommand('insertText') takes minutes for long code.)
  codeEl.setRangeText(text, codeEl.selectionStart, codeEl.selectionEnd, 'end');
  codeEl.dispatchEvent(new InputEvent('input', { inputType: 'insertReplacementText' }));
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
  historyStep(redo);
}

// --- Undo and redo, separately for every scene ------------------------------------
// The browser's own undo is shared by all tabs: after switching tabs, Ctrl+Z could
// bring back the (maybe empty) code of another moment. So every scene keeps its
// own list of earlier versions.
const UNDO_MAX = 200;
let restoringHistory = false;
function historyOf(sc) {
  if (!sc.hist) sc.hist = { stack: [], redo: [], last: null, time: 0, typing: false };
  return sc.hist;
}
const codeSnap = () => ({ value: codeEl.value, a: codeEl.selectionStart, b: codeEl.selectionEnd });
function rememberCode(e) {
  if (!activeScene || restoringHistory) return;
  const h = historyOf(activeScene);
  const now = Date.now();
  const typing = !!(e && e.inputType === 'insertText' && e.data && e.data.length === 1 && e.data !== ' ');
  const merge = typing && h.typing && now - h.time < 1000;
  if (!merge && h.last && h.last.value !== codeEl.value) {
    h.stack.push(h.last);
    if (h.stack.length > UNDO_MAX) h.stack.shift();
  }
  if (!merge) h.redo.length = 0;
  h.last = codeSnap();
  h.time = now;
  h.typing = typing;
}
// Code put in without typing (scene switch, file): becomes one undo step
function rememberSetCode() {
  if (!activeScene) return;
  const h = historyOf(activeScene);
  if (h.last && h.last.value !== codeEl.value) { h.stack.push(h.last); h.redo.length = 0; }
  h.last = codeSnap();
  h.typing = false;
}
function historyStep(redo) {
  if (!activeScene) return false;
  const h = historyOf(activeScene);
  const cur = codeSnap();
  let target;
  if (!redo) {
    target = h.last && h.last.value !== cur.value ? h.last : h.stack.pop();
    if (!target) { flash('Nothing to undo in this scene'); return false; }
    h.redo.push(cur);
  } else {
    target = h.redo.pop();
    if (!target) return false;
    h.stack.push(cur);
  }
  restoringHistory = true;
  codeEl.value = target.value;
  codeEl.setSelectionRange(target.a, target.b);
  restoringHistory = false;
  h.last = codeSnap();
  h.typing = false;
  setDirty(true);
  renderHighlight();
  rebuildNow();
  return true;
}
codeEl.addEventListener('beforeinput', (e) => {
  if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
    e.preventDefault();
    historyStep(e.inputType === 'historyRedo');
  }
});
codeEl.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
    e.preventDefault();
    e.stopPropagation();
    historyStep(k === 'y' || e.shiftKey);
  }
}, true);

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
  if (n.type === 'sculta') return ['⚙', 'Sculta'];
  if (n.type === 'smooth') return n.op === 'bevel' ? ['◰', 'Bevel'] : n.op === 'shell' ? ['◌', 'Shell'] : n.sculpt ? ['✋', 'Sculpt'] : ['◍', 'Smooth'];
  if (n.type === 'subdivide') return ['◎', 'Subdivide ' + n.levels];
  if (n.type === 'deform') return ['⌒', 'Deform'];
  if (n.type === 'group') {
    if (n.name === 'array') return ['⁂', 'Copies (array)'];
    if (n.name === 'scatter') return ['⁘', 'Scatter'];
    if (n.name === 'along') return ['⤳', 'Along a curve'];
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
  worldFresh = false;
  if (selectionBox) selectionBox.update();
  syncInstances();
  updatePropsLive();
});

// Finds the range of a block (line with "group" up to its matching "end")
function firstWordOf(text) {
  const ci = Clay.commentIndex(text);
  const t = (ci < 0 ? text : text.slice(0, ci)).trim();
  return t ? Clay.kw(t.split(/\s+/)[0]) : '';
}
function blockRange(lineNo, lines = codeEl.value.split('\n')) {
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
  syncInstances();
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
  raycaster.layers.enableAll();
  freshWorld();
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
// Sculpting: brush strokes on the model, saved as "stroke" lines in a sculpt block
// ============================================================================

let sculptOn = false;
const brush = { type: 'draw', size: 35, strength: 50, mirror: false };
let sculptStroke = null;
let modelScale = 1;
const brushRing = new THREE.Mesh(
  new THREE.RingGeometry(0.93, 1, 48),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide }),
);
brushRing.renderOrder = 999;
brushRing.visible = false;
scene.add(brushRing);

// Brush radius in world units: the slider is relative to the model's size
const brushRadius = () => modelScale * 0.01 * Math.pow(40, brush.size / 100);
const round3 = (v) => String(Math.round(v * 1000) / 1000);
const worldScale = (o) => { const s = new THREE.Vector3(); o.getWorldScale(s); return Math.max(1e-6, (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3); };

function measureModel() {
  const box = new THREE.Box3().setFromObject(modelRoot);
  modelScale = box.isEmpty() ? 2 : Math.max(0.2, box.getSize(new THREE.Vector3()).length());
}

function setSculpt(on) {
  sculptOn = on;
  $('btn-sculpt').classList.toggle('on', on);
  $('sculpt-panel').hidden = !on;
  brushRing.visible = false;
  canvas.classList.toggle('sculpting', on);
  if (on) {
    if (tool !== 'select') setTool('select');
    select(null);
    measureModel();
    updateBrushLabels();
  }
}

function updateBrushLabels() {
  $('brush-size-val').textContent = round3(brushRadius());
  $('brush-strength-val').textContent = brush.strength + '%';
  document.querySelectorAll('#brush-seg button').forEach((b) => b.classList.toggle('on', b.dataset.brush === brush.type));
}

// What the brush touches: the hit point, its normal and the part (with its line in the code)
function sculptHit(x, y, only = null) {
  const rect = canvas.getBoundingClientRect();
  pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  freshWorld();
  const hits = raycaster.intersectObjects(only ? [only] : modelRoot.children, true);
  for (const hit of hits) {
    let visible = true;
    for (let a = hit.object; a; a = a.parent) if (!a.visible) visible = false;
    if (!visible || !hit.face) continue;
    let obj = hit.object;
    if (obj.userData.pickAs != null && objByPath.get(obj.userData.pickAs)) obj = objByPath.get(obj.userData.pickAs);
    while (obj && !obj.userData.node) obj = obj.parent;
    if (!obj) continue;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    if (normal.dot(raycaster.ray.direction) > 0) normal.negate();
    return { point: hit.point.clone(), normal, obj, node: obj.userData.node };
  }
  return null;
}

function placeRing(hit) {
  if (!hit) { brushRing.visible = false; return; }
  brushRing.visible = true;
  brushRing.position.copy(hit.point).addScaledVector(hit.normal, modelScale * 0.002);
  brushRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.normal);
  brushRing.scale.setScalar(brushRadius());
  brushRing.material.color.set(brush.type === 'carve' ? 0x7fb6ff : brush.type === 'grab' ? 0xffcf6b : 0xffffff);
}

// A live preview while dragging (the real result comes from the code after letting go)
function startPreview(obj) {
  const meshes = [];
  obj.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !m.geometry.attributes.position) return;
    m.geometry = m.geometry.clone();
    m.userData.cached = false;
    if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals();
    meshes.push({
      mesh: m,
      base: m.geometry.attributes.position.array.slice(),
      nor: m.geometry.attributes.normal.array.slice(),
      weight: new Float32Array(m.geometry.attributes.position.count),
      scale: worldScale(m),
    });
  });
  return meshes;
}

function previewDab(st, point) {
  const sign = st.type === 'carve' ? -1 : 1;
  for (const pm of st.preview) {
    const c = pm.mesh.worldToLocal(point.clone());
    const r = st.r / pm.scale;
    const amount = st.s / pm.scale;
    const pos = pm.mesh.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      const dx = pm.base[i] - c.x, dy = pm.base[i + 1] - c.y, dz = pm.base[i + 2] - c.z;
      if (Math.abs(dx) > r || Math.abs(dy) > r || Math.abs(dz) > r) continue;
      const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
      if (t >= 1) continue;
      const w = (1 - t * t) * (1 - t * t);
      const v = i / 3;
      if (w <= pm.weight[v]) continue;
      const add = (w - pm.weight[v]) * amount * sign;
      pm.weight[v] = w;
      pos[i] += pm.nor[i] * add; pos[i + 1] += pm.nor[i + 1] * add; pos[i + 2] += pm.nor[i + 2] * add;
    }
    pm.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

function previewGrab(st, delta) {
  for (const pm of st.preview) {
    const c = pm.mesh.worldToLocal(st.start.clone());
    const d = pm.mesh.worldToLocal(st.start.clone().add(delta)).sub(c);
    const r = st.r / pm.scale;
    const pos = pm.mesh.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      const dx = pm.base[i] - c.x, dy = pm.base[i + 1] - c.y, dz = pm.base[i + 2] - c.z;
      const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
      const w = t >= 1 ? 0 : (1 - t * t) * (1 - t * t);
      pos[i] = pm.base[i] + d.x * w; pos[i + 1] = pm.base[i + 1] + d.y * w; pos[i + 2] = pm.base[i + 2] + d.z * w;
    }
    pm.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

function beginStroke(e, hit) {
  const n = hit.node;
  if (lastError) { flash('Fix the error in the code first.'); return false; }
  if ((lineUses.get(n.line) || 0) > 1) {
    flash('This part is made several times from one line (repeat, array, define). Sculpting works on parts written once.');
    return false;
  }
  const isSculpt = n.type === 'smooth' && n.sculpt;
  // Strokes are saved in the coordinates of the sculpt block
  const frame = isSculpt ? hit.obj : (hit.obj.parent || modelRoot);
  let type = brush.type;
  if (e.shiftKey && type === 'draw') type = 'carve';
  else if (e.shiftKey && type === 'carve') type = 'draw';
  const r = brushRadius();
  const st = {
    type, r, node: n, isSculpt, frame, obj: hit.obj,
    s: (type === 'draw' || type === 'carve') ? r * 0.6 * (brush.strength / 100) : brush.strength / 100,
    points: [hit.point.clone()], normal: hit.normal.clone(), start: hit.point.clone(), delta: new THREE.Vector3(),
    preview: startPreview(hit.obj),
  };
  st.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), hit.point);
  if (type === 'draw' || type === 'carve') previewDab(st, hit.point);
  sculptStroke = st;
  return true;
}

function moveStroke(x, y) {
  const st = sculptStroke;
  if (st.type === 'grab') {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const p = raycaster.ray.intersectPlane(st.plane, new THREE.Vector3());
    if (!p) return;
    st.delta.copy(p).sub(st.start);
    previewGrab(st, st.delta);
    brushRing.position.copy(p);
    return;
  }
  const hit = sculptHit(x, y, st.obj);
  placeRing(hit);
  if (!hit) return;
  if (hit.point.distanceTo(st.points[st.points.length - 1]) < st.r * 0.35) return;
  st.points.push(hit.point.clone());
  if (st.type === 'draw' || st.type === 'carve') previewDab(st, hit.point);
}

// The stroke as Clay lines (twice with mirror)
function strokeLines(st, mirror = brush.mirror) {
  const inv = new THREE.Matrix4().copy(st.frame.matrixWorld).invert();
  const fs = worldScale(st.frame);
  const r = st.r / fs;
  const local = st.points.map((p) => p.clone().applyMatrix4(inv));
  const make = (flip) => {
    const fx = (v) => (flip ? -v : v);
    const pts = local.map((p) => `${round3(fx(p.x))} ${round3(p.y)} ${round3(p.z)}`).join('  ');
    if (st.type === 'grab') {
      const d = st.start.clone().add(st.delta).applyMatrix4(inv).sub(local[0]);
      return `stroke grab ${round3(r)} by ${round3(fx(d.x))} ${round3(d.y)} ${round3(d.z)} at ${pts.split('  ')[0]}`;
    }
    if (st.type === 'flatten') {
      const nl = st.normal.clone().transformDirection(inv).normalize();
      return `stroke flatten ${round3(r)} ${round3(st.s)} normal ${round3(fx(nl.x))} ${round3(nl.y)} ${round3(nl.z)} at ${pts}`;
    }
    const s = st.type === 'draw' || st.type === 'carve' ? st.s / fs : st.s;
    return `stroke ${st.type} ${round3(r)} ${round3(s)} at ${pts}`;
  };
  const out = [make(false)];
  const onAxis = local.every((p) => Math.abs(p.x) < r * 0.3);
  if (mirror && !onAxis) out.push(make(true));
  return out;
}

// The code with the stroke lines added: into the sculpt block, or a new sculpt block around the part
function codeWithStroke(code, node, isSculpt, lines) {
  const all = code.split('\n');
  const [from, to] = blockRange(node.line, all);
  const indent = (all[from - 1].match(/^\s*/) || [''])[0];
  let repl;
  if (isSculpt) {
    repl = [...lines.map((l) => indent + '  ' + l), all[to - 1]];
    all.splice(to - 1, 1, ...repl);
  } else {
    const body = all.slice(from - 1, to).map((l) => (l.trim() ? '  ' + l : l));
    const name = node.label ? ` name "${node.label}"` : '';
    if (name) body[0] = body[0].replace(/\s+name\s+("[^"]*"|\S+)/, '');
    repl = [indent + 'sculpt' + name, ...body, ...lines.map((l) => indent + '  ' + l), indent + 'end'];
    all.splice(from - 1, to - from + 1, ...repl);
  }
  return all.join('\n');
}

function endStroke() {
  const st = sculptStroke;
  sculptStroke = null;
  if (st.type === 'grab' && st.delta.length() < st.r * 0.02) { rebuildNow(); return; }
  const old = codeEl.value;
  const next = codeWithStroke(old, st.node, st.isSculpt, strokeLines(st));
  const [a, b, mid] = diffRange(old, next);
  applyEdit(a, b, mid);
  hideComplete();
  canvas.focus({ preventScroll: true });
  flash(`${st.type[0].toUpperCase() + st.type.slice(1)} stroke saved in the code`);
}

canvas.addEventListener('pointerdown', (e) => {
  if (!sculptOn || e.button !== 0 || e.altKey) return;
  const hit = sculptHit(e.clientX, e.clientY);
  if (!hit) return; // empty space: orbit as usual
  canvas.focus({ preventScroll: true });
  if (!beginStroke(e, hit)) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
}, { capture: true });

canvas.addEventListener('pointermove', (e) => {
  if (!sculptOn) return;
  if (sculptStroke) { moveStroke(e.clientX, e.clientY); return; }
  if (e.buttons) { brushRing.visible = false; return; }
  placeRing(sculptHit(e.clientX, e.clientY));
});

canvas.addEventListener('pointerup', (e) => {
  if (!sculptStroke) return;
  e.stopImmediatePropagation();
  try { canvas.releasePointerCapture(e.pointerId); } catch {}
  endStroke();
  placeRing(sculptHit(e.clientX, e.clientY));
}, { capture: true });
canvas.addEventListener('pointerleave', () => { if (!sculptStroke) brushRing.visible = false; });

$('btn-sculpt').addEventListener('click', () => setSculpt(!sculptOn));
$('sculpt-close').addEventListener('click', () => setSculpt(false));
document.querySelectorAll('#brush-seg button').forEach((b) => b.addEventListener('click', () => { brush.type = b.dataset.brush; updateBrushLabels(); }));
$('brush-size').addEventListener('input', (e) => { brush.size = Number(e.target.value); updateBrushLabels(); });
$('brush-strength').addEventListener('input', (e) => { brush.strength = Number(e.target.value); updateBrushLabels(); });
$('brush-mirror').addEventListener('change', (e) => { brush.mirror = e.target.checked; });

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
  if (activeScene && activeScene.dirty !== v) { activeScene.dirty = v; renderTabs(); persistScenesSoon(); }
  document.title = `${dirty ? '• ' : ''}${$('title').value || 'Model'} – ClayStudio`;
  // Closing the window asks if any tab has unsaved changes
  if (desktop) desktop.setDirty(scenes.some((sc) => sc.dirty));
}

// ============================================================================
// Scenes: several models open at once, as tabs
// ============================================================================

const SCENES_KEY = 'claystudio.scenes';
const ACTIVE_SCENE_KEY = 'claystudio.activeScene';
let scenes = [];
let activeScene = null;
let persistTimer = 0;
const newSceneId = () => Math.random().toString(36).slice(2, 10);

function loadScenes() {
  try { scenes = JSON.parse(localStorage.getItem(SCENES_KEY)) || []; } catch { scenes = []; }
  scenes = scenes.filter((sc) => sc && typeof sc.code === 'string')
    .map((sc) => ({ id: sc.id || newSceneId(), title: sc.title || 'Model', code: sc.code, path: sc.path || null, dirty: !!sc.dirty }));
  if (!scenes.length) {
    // First start with tabs: take the model from before
    scenes.push({ id: newSceneId(), title: localStorage.getItem(TITLE_KEY) || 'My Model', code: localStorage.getItem(STORAGE_KEY) ?? CLAY_EXAMPLES['Start'], path: null, dirty: false });
  }
  activeScene = scenes.find((sc) => sc.id === localStorage.getItem(ACTIVE_SCENE_KEY)) || scenes[0];
}

function persistScenes() {
  clearTimeout(persistTimer);
  persistTimer = 0;
  localStorage.setItem(SCENES_KEY, JSON.stringify(scenes.map(({ id, title, code, path, dirty: d }) => ({ id, title, code, path, dirty: d }))));
  if (activeScene) localStorage.setItem(ACTIVE_SCENE_KEY, activeScene.id);
}
function persistScenesSoon() {
  if (!persistTimer) persistTimer = setTimeout(persistScenes, 400);
}
window.addEventListener('beforeunload', persistScenes);

function setTitle(t, updateInput = true) {
  if (updateInput) $('title').value = t;
  if (activeScene) activeScene.title = t;
  localStorage.setItem(TITLE_KEY, t);
  renderTabs();
  persistScenesSoon();
}

function renderTabs() {
  const el = $('tabs');
  if (!el) return;
  el.innerHTML = scenes.map((sc) => `<div class="tab${sc === activeScene ? ' on' : ''}${sc.agent ? ' agent' : ''}" data-id="${sc.id}" title="${escapeHtml(sc.path || sc.title)}">
      <span class="tab-title">${escapeHtml(sc.title || 'Model')}</span>${sc.dirty ? '<span class="tab-dot">●</span>' : ''}
      <button class="tab-x" data-close="${sc.id}" title="Close">×</button></div>`).join('')
    + '<button class="tab-add" id="tab-add" title="New scene (Ctrl+T)">＋</button>';
}

// Remembers code, file, title and camera of the open tab
function captureScene() {
  if (!activeScene) return;
  activeScene.code = codeEl.value;
  activeScene.title = $('title').value;
  activeScene.path = currentPath;
  activeScene.dirty = dirty;
  activeScene.view = camera === perspCam ? { pos: camera.position.toArray(), target: controls.target.toArray() } : null;
}

// --- Tabs stay built: switching back to a tab shows its model at once --------
// The model of a tab you leave is kept (with its caches) instead of being thrown
// away and built again. Only the last few tabs are kept, to save memory.
const PARK_MAX = 4;
let parkedOrder = [];

function parkModel(sc) {
  if (!sc || !lastResult || !builtSrc || builtSrc !== codeEl.value) return false;
  gizmo.detach();
  sc.built = {
    src: builtSrc, children: [...modelRoot.children], instanced: [...instanced], objByPath, lastResult, lineUses,
    warnings: lastWarnings, geoCache, csgCache, smooth: smoothCache.now, proxyParents,
    stats: statsEl.textContent, status: [statusEl.className, statusEl.textContent, statusEl.title],
  };
  modelRoot.clear();
  instanced.length = 0;
  geoCache = new Map();
  csgCache = new Map();
  smoothCache.now = new Map();
  proxyParents = [];
  lastResult = null;
  builtSrc = null;
  parkedOrder = parkedOrder.filter((x) => x !== sc);
  parkedOrder.push(sc);
  while (parkedOrder.length > PARK_MAX) dropParked(parkedOrder[0]);
  return true;
}

// Frees a kept model (a little later, so closing a tab does not stutter)
function dropParked(sc) {
  parkedOrder = parkedOrder.filter((x) => x !== sc);
  const b = sc && sc.built;
  if (!b) return;
  sc.built = null;
  setTimeout(() => {
    const holder = new THREE.Group();
    holder.children = b.children;
    disposeTree(holder);
    for (const g of b.geoCache.values()) g.dispose();
    for (const v of b.csgCache.values()) v.geometry.dispose();
    for (const v of b.smooth.values()) { if (Array.isArray(v)) v.forEach((p) => p.geo.dispose()); else v.dispose(); }
  }, 50);
}

// Puts a kept model back. Returns true if it fits the tab's code (no rebuild needed).
function unparkModel(sc) {
  const b = sc.built;
  if (!b) return false;
  sc.built = null;
  parkedOrder = parkedOrder.filter((x) => x !== sc);
  // The model that is shown now is thrown away as usual
  for (const [k, g] of geoCache) if (!b.geoCache.has(k)) g.dispose();
  for (const [k, v] of csgCache) if (!b.csgCache.has(k)) v.geometry.dispose();
  for (const [k, v] of smoothCache.now) if (!b.smooth.has(k)) { if (Array.isArray(v)) v.forEach((p) => p.geo.dispose()); else v.dispose(); }
  gizmo.detach();
  disposeTree(modelRoot);
  modelRoot.clear();
  for (const c of b.children) modelRoot.add(c);
  instanced.length = 0;
  instanced.push(...b.instanced);
  geoCache = b.geoCache;
  csgCache = b.csgCache;
  smoothCache.now = b.smooth;
  proxyParents = b.proxyParents;
  objByPath = b.objByPath;
  worldFresh = false;
  if (b.src !== sc.code) return false; // changed meanwhile (e.g. by an agent): rebuild, with warm caches
  lastResult = b.lastResult;
  lineUses = b.lineUses;
  lastWarnings = b.warnings;
  builtSrc = b.src;
  errorLine = null;
  lastError = null;
  [statusEl.className, statusEl.textContent, statusEl.title] = b.status;
  statsEl.textContent = b.stats;
  applyShading();
  updateLightForModel();
  return true;
}

function activateScene(sc) {
  if (!sc || sc === activeScene) return;
  captureScene();
  parkModel(activeScene);
  activeScene = sc;
  paramOverrides = {};
  currentPath = sc.path;
  $('title').value = sc.title;
  if (unparkModel(sc)) showParked(sc, !sc.view);
  else setCode(sc.code, !sc.view);
  if (sc.view) {
    if (camera !== perspCam) setOrtho(false);
    camera.position.fromArray(sc.view.pos);
    controls.target.fromArray(sc.view.target);
    controls.update();
  }
  setDirty(sc.dirty);
  renderTabs();
  persistScenes();
}

function newScene(title = 'My Model', code = '') {
  captureScene();
  const sc = { id: newSceneId(), title, code, path: null, dirty: false };
  const i = scenes.indexOf(activeScene);
  scenes.splice(i + 1, 0, sc);
  activateScene(sc);
  return sc;
}

function closeScene(sc, quiet = false) {
  if (!quiet && sc.dirty && !confirm(`"${sc.title}" is not saved to a file. Close it anyway?`)) return;
  const i = scenes.indexOf(sc);
  if (scenes.length === 1) newScene('My Model', '// My Model\n\ncube size 1 at 0 0.5 0\n');
  scenes.splice(scenes.indexOf(sc), 1);
  if (sc === activeScene) {
    // Keep its model for a moment so the switch is quick, then free it
    parkModel(sc);
    activeScene = null;
    activateScene(scenes[Math.min(i, scenes.length - 1)]);
  }
  dropParked(sc);
  renderTabs();
  persistScenes();
  setDirty(dirty);
}

$('tabs').addEventListener('click', (e) => {
  const close = e.target.closest('[data-close]');
  if (close) { closeScene(scenes.find((sc) => sc.id === close.dataset.close)); return; }
  if (e.target.closest('#tab-add')) { newModel(); return; }
  const tab = e.target.closest('.tab');
  if (tab) activateScene(scenes.find((sc) => sc.id === tab.dataset.id));
});
$('tabs').addEventListener('auxclick', (e) => {
  const tab = e.target.closest('.tab');
  if (tab && e.button === 1) closeScene(scenes.find((sc) => sc.id === tab.dataset.id));
});
$('tabs').addEventListener('dblclick', (e) => {
  if (e.target.closest('.tab')) { $('title').focus(); $('title').select(); }
});

// For agents: open a scene by name (and create it if asked)
function sceneByName(name, create, code) {
  const key = String(name).trim().toLowerCase();
  let sc = scenes.find((x) => x.title.toLowerCase() === key);
  if (!sc) {
    if (!create) throw new Error(`There is no scene "${name}". Open scenes: ${scenes.map((x) => x.title).join(', ')}`);
    sc = newScene(String(name).trim(), code ?? '');
  } else activateScene(sc);
  return sc;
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

// Opens code in a new tab (or in this tab if it is still empty / an unchanged example)
function loadFile(name, text, path = null) {
  const title = name.replace(/\.(clay|txt)$/i, '');
  const open = path && scenes.find((sc) => sc.path === path);
  if (open) { activateScene(open); return; }
  if (dirty || !isUnchanged()) newScene(title, text);
  else { $('title').value = title; setCode(text); }
  currentPath = path;
  setTitle(title);
  setDirty(false);
}

async function saveClay(saveAs = false) {
  const text = codeEl.value;
  if (desktop) {
    const path = await desktop.saveClay({ path: saveAs ? null : currentPath, name: fileBase() + '.clay', text });
    if (!path) return;
    currentPath = path;
    activeScene.path = path;
    setTitle(path.split(/[\\/]/).pop().replace(/\.clay$/i, ''));
    flash('Saved: ' + path);
  } else {
    download(text, fileBase() + '.clay', 'text/plain');
    flash('Saved as ' + fileBase() + '.clay');
  }
  setDirty(false);
}

async function openClay() {
  if (desktop) {
    const f = await desktop.openClay();
    if (f) loadFile(f.name, f.text, f.path);
  } else {
    $('file-input').click();
  }
}

const EXPORT_MIME = { stl: 'model/stl', obj: 'text/plain', glb: 'model/gltf-binary', png: 'image/png' };

// Turns the model into the bytes of a file
// --- Export: textures become real pictures with UVs (GLB) ---------------------------

const bakedMaps = new Map();

// One picture with the pattern already in the shape's colors (sRGB)
function bakedMap(t, color, vertexColors) {
  const key = JSON.stringify([t, color, vertexColors]);
  if (bakedMaps.has(key)) return bakedMaps.get(key);
  let tex;
  if (t.image || t.photo) {
    tex = textureMaps(t).shade;
  } else {
    const p = patternImages(t.name);
    const size = p.shade.width;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const shade = p.shade.getContext('2d').getImageData(0, 0, size, size).data;
    const detail = p.detail.getContext('2d').getImageData(0, 0, size, size).data;
    const out = ctx.createImageData(size, size);
    const base = vertexColors ? new THREE.Color(1, 1, 1) : color.clone();
    const second = t.color2 ? new THREE.Color(t.color2) : base;
    const mul = 2 / Math.max(0.3, Math.min(1.6, p.mean));
    const c = new THREE.Color();
    for (let i = 0; i < out.data.length; i += 4) {
      const m = vertexColors ? 0 : detail[i + 1] / 255;
      const sh = (shade[i] / 255) * mul;
      c.copy(base).lerp(second, m).multiplyScalar(sh);
      const rgb = c.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
      out.data[i] = Math.min(255, rgb.r * 255);
      out.data[i + 1] = Math.min(255, rgb.g * 255);
      out.data[i + 2] = Math.min(255, rgb.b * 255);
      out.data[i + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }
  bakedMaps.set(key, tex);
  return tex;
}

function exportMaterial(m) {
  const t = m.userData.texture;
  if (!t || !textureUniforms.has(m)) return m;
  const out = m.clone();
  out.userData = {};
  out.map = bakedMap(t, m.color, m.vertexColors);
  if (!m.vertexColors || t.image || t.photo) out.color = new THREE.Color(1, 1, 1);
  return out;
}

// Copies the tree and lays the patterns flat from three sides, like the 3D view does
function withBakedTextures(root) {
  const copy = root.clone();
  copy.updateMatrixWorld(true);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  copy.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.some((m) => m.userData.texture && textureUniforms.has(m))) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const pos = g.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    const scaleOf = (vertex) => {
      let mi = 0;
      for (const gr of g.groups) if (vertex >= gr.start && vertex < gr.start + gr.count) { mi = gr.materialIndex; break; }
      const t = (mats[mi] || mats[0]).userData.texture;
      return t ? 1 / (t.size || 1) : 1;
    };
    for (let i = 0; i + 2 < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(pos, i + 1).applyMatrix4(o.matrixWorld);
      c.fromBufferAttribute(pos, i + 2).applyMatrix4(o.matrixWorld);
      n.subVectors(c, b).cross(a.clone().sub(b));
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      const k = scaleOf(i);
      [a, b, c].forEach((p, j) => {
        let u, v;
        if (ax >= ay && ax >= az) { u = p.z; v = -p.y; } else if (ay >= az) { u = p.x; v = p.z; } else { u = p.x; v = -p.y; }
        uv[(i + j) * 2] = u * k;
        uv[(i + j) * 2 + 1] = 1 - v * k;
      });
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    o.geometry = g;
    o.material = Array.isArray(o.material) ? mats.map(exportMaterial) : exportMaterial(o.material);
  });
  return copy;
}

async function exportBytes(kind) {
  finishReveal();
  if (!EXPORT_MIME[kind]) throw new Error('Unknown format: ' + kind);
  if (!modelRoot.children.length && kind !== 'png') throw new Error('The model is empty.');
  const spin = modelRoot.rotation.y;
  const shade = shading;
  modelRoot.rotation.y = 0;
  setShading('material');
  if (kind !== 'png') instanced.forEach((i) => modelRoot.remove(i));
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
    if (kind === 'glb') return new Uint8Array(await new GLTFExporter().parseAsync(withBakedTextures(modelRoot), { binary: true }));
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
    instanced.forEach((i) => { if (!i.parent) modelRoot.add(i); });
    modelRoot.rotation.y = spin;
    setShading(shade);
  }
}

// --- Checking the model: closed surfaces, holes, edges (like a 3D-print check) ---
function checkModel() {
  finishReveal();
  modelRoot.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const parts = [];
  let triangles = 0;
  const v = new THREE.Vector3();
  modelRoot.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position, index = o.geometry.index;
    const ids = new Int32Array(pos.count), keyOf = new Map();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      box.expandByPoint(v);
      const k = `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
      let id = keyOf.get(k);
      if (id == null) { id = keyOf.size; keyOf.set(k, id); }
      ids[i] = id;
    }
    const count = index ? index.count : pos.count;
    const edges = new Map();
    let tris = 0, flat = 0;
    for (let t = 0; t + 2 < count; t += 3) {
      const a = ids[index ? index.getX(t) : t], b = ids[index ? index.getX(t + 1) : t + 1], c = ids[index ? index.getX(t + 2) : t + 2];
      if (a === b || b === c || a === c) { flat++; continue; }
      tris++;
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = x < y ? x * 4194304 + y : y * 4194304 + x; edges.set(k, (edges.get(k) || 0) + 1); }
    }
    let open = 0, many = 0;
    for (const n of edges.values()) { if (n === 1) open++; else if (n > 2) many++; }
    triangles += tris;
    let a = o;
    while (a && a.userData.node == null && a.parent) a = a.parent;
    const node = a && a.userData.node;
    parts.push({ line: o.userData.line ?? null, kind: node ? (node.shape || node.type) : o.name, name: node && node.label ? node.label : undefined,
      triangles: tris, openEdges: open, badEdges: many, closed: open === 0 && many === 0 });
  });
  const size = box.isEmpty() ? [0, 0, 0] : box.getSize(new THREE.Vector3()).toArray().map((x) => Math.round(x * 1000) / 1000);
  const openParts = parts.filter((p) => !p.closed).sort((x, y) => y.openEdges + y.badEdges - (x.openEdges + x.badEdges));
  return {
    parts: parts.length, triangles, size,
    closedParts: parts.length - openParts.length,
    printable: parts.length > 0 && openParts.length === 0,
    openParts: openParts.slice(0, 20),
    moreOpenParts: Math.max(0, openParts.length - 20),
  };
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

// Like setCode, but the model is already there (a tab that was kept built)
function showParked(sc, fit) {
  codeEl.value = sc.code;
  rememberSetCode();
  codeEl.scrollTop = 0;
  selectedLine = null;
  selPath = null;
  hiddenPaths.clear();
  expanded.clear();
  applyHidden();
  renderParams(lastResult.params);
  restoreSelection();
  renderTree();
  renderHighlight();
  finishBuild(0);
  if (fit) fitView();
}

function setCode(src, fit = true) {
  codeEl.value = src;
  rememberSetCode();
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
  newScene('My Model', '// My Model\n\ncube size 1 at 0 0.5 0\n');
  codeEl.focus();
}

const exSelect = $('examples');
for (const name of Object.keys(CLAY_EXAMPLES)) exSelect.add(new Option(name, name));
exSelect.addEventListener('change', () => {
  const name = exSelect.value;
  exSelect.value = '';
  if (!name) return;
  loadFile(name, CLAY_EXAMPLES[name]);
});

$('btn-new').addEventListener('click', newModel);
$('btn-open').addEventListener('click', openClay);
$('btn-save').addEventListener('click', () => saveClay(false));
$('file-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) loadFile(f.name, await f.text());
});
$('title').addEventListener('input', () => { setTitle($('title').value, false); setDirty(dirty); });

// Dropping a file on the window opens it
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f) loadFile(f.name, await f.text(), desktop ? desktop.pathOf(f) : null);
});

// ============================================================================
// Sliders:  param height 2 from 0.5 to 5
// ============================================================================

let paramKey = '';
function renderParams(list) {
  const box = $('params');
  if (!list || !list.length) { box.hidden = true; paramKey = ''; return; }
  box.hidden = false;
  const key = list.map((p) => [p.name, p.min, p.max, p.step, p.line].join(':')).join('|');
  if (key !== paramKey) {
    paramKey = key;
    $('params-list').innerHTML = list.map((p) => `
      <label class="param" data-name="${escapeHtml(p.name)}" data-line="${p.line}">
        <span class="param-name" title="Line ${p.line}">${escapeHtml(p.name)}</span>
        <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.value}">
        <span class="param-val">${fmt(p.value)}</span>
      </label>`).join('');
  }
  for (const p of list) {
    const row = $('params-list').querySelector(`.param[data-name="${CSS.escape(p.name)}"]`);
    if (!row) continue;
    const input = row.querySelector('input');
    if (document.activeElement !== input) input.value = p.value;
    row.querySelector('.param-val').textContent = fmt(p.value);
  }
}

let paramTimer = 0;
$('params-list').addEventListener('input', (e) => {
  const row = e.target.closest('.param');
  if (!row) return;
  paramOverrides[row.dataset.name] = Number(e.target.value);
  row.querySelector('.param-val').textContent = fmt(Number(e.target.value));
  if (!paramTimer) paramTimer = setTimeout(() => { paramTimer = 0; rebuild(); }, 30);
});
// Letting go writes the value into the code (so it is saved and Ctrl+Z works)
$('params-list').addEventListener('change', (e) => {
  const row = e.target.closest('.param');
  if (!row) return;
  const name = row.dataset.name;
  const lineNo = Number(row.dataset.line);
  const line = codeLine(lineNo);
  const m = /^(\s*\S+\s+\S+\s+)([-+]?(?:\d+\.?\d*|\.\d+))(?=\s|$)/.exec(line);
  delete paramOverrides[name];
  if (m) {
    const [start] = lineOffset(lineNo);
    applyEdit(start + m[1].length, start + m[1].length + m[2].length, fmt(Number(e.target.value)));
  } else {
    paramOverrides[name] = Number(e.target.value); // value is math: keep it as a slider value only
    rebuild();
  }
});
$('params-head').addEventListener('click', () => $('params').classList.toggle('closed'));

// ============================================================================
// Parts library:  use wheel radius 0.5
// ============================================================================

function partUseLine(name, params) {
  return `use ${name}${params.map((p) => ` ${p.name} ${p.def ?? 1}`).join('')}`;
}
function partParams(src) {
  try {
    const d = Clay.parse(src).find((st) => st.k === 'define');
    return d ? d.params : [];
  } catch { return []; }
}
function insertLine(text) {
  const v = codeEl.value;
  const at = codeEl.selectionEnd;
  const lineEnd = v.indexOf('\n', at) < 0 ? v.length : v.indexOf('\n', at);
  const lineStart = v.lastIndexOf('\n', at - 1) + 1;
  const indent = /^\s*/.exec(v.slice(lineStart, lineEnd))[0];
  applyEdit(lineEnd, lineEnd, (v.length ? '\n' : '') + indent + text);
  const pos = lineEnd + (v.length ? 1 : 0) + indent.length + text.length;
  codeEl.setSelectionRange(pos, pos);
}

function openParts() {
  const own = Object.entries(userLibrary);
  const card = (name, doc, src, mine) => {
    const params = partParams(src);
    return `<div class="part">
      <div><b>${escapeHtml(name)}</b> <span class="hint-small">${escapeHtml(doc)}</span></div>
      <code>${escapeHtml(partUseLine(name, params))}</code>
      <div class="row">
        <button class="btn small" data-insert="${escapeHtml(name)}">Insert</button>
        <button class="btn small" data-copy="${escapeHtml(name)}" data-mine="${mine ? 1 : ''}">Copy code to edit</button>
        ${mine ? `<button class="btn small" data-remove="${escapeHtml(name)}">Remove</button>` : ''}
      </div></div>`;
  };
  $('parts-body').innerHTML = `
    <p>Write <code>use name</code> and the part appears. Change its values after the name, e.g. <code>use wheel radius 1 spokes 8 at 2 0.5 0</code>.</p>
    <div class="row"><button class="btn" id="part-save">＋ Save the "define" at the cursor as my part</button></div>
    <p class="hint-small" id="part-status"></p>
    ${own.length ? '<h3>My parts</h3>' + own.map(([n, src]) => card(n, 'own part', src, true)).join('') : ''}
    <h3>Built-in parts</h3>
    ${Object.entries(Clay.LIBRARY).map(([n, p]) => card(n, p.doc, p.src, false)).join('')}`;
  $('parts-dialog').hidden = false;
}

function saveDefineAsPart() {
  const st = $('part-status');
  const lines = codeEl.value.split('\n');
  const lineNo = codeEl.value.slice(0, codeEl.selectionStart).split('\n').length;
  // Walk up to the "define" that contains the cursor
  for (let i = lineNo; i >= 1; i--) {
    if (/^\s*(define|definiere)\s/i.test(lines[i - 1])) {
      const [from, to] = blockRange(i);
      if (to >= lineNo) return storePart(lines.slice(from - 1, to).join('\n'));
    }
  }
  st.className = 'hint-small warn';
  st.textContent = 'Put the cursor inside a "define … end" block first.';
  return null;

  function storePart(src) {
    const name = /^\s*\S+\s+([A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*)/.exec(src)[1];
    const indent = /^\s*/.exec(src)[0];
    const clean = src.split('\n').map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n');
    try { Clay.run(clean + '\nuse ' + name); } catch (e) {
      st.className = 'hint-small warn';
      st.textContent = 'This part has an error: ' + e.message;
      return null;
    }
    userLibrary[name] = clean;
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(userLibrary));
    openParts();
    $('part-status').className = 'hint-small ok';
    $('part-status').textContent = `✓ Saved "${name}". Use it in any model with:  use ${name}`;
    rebuild();
    return name;
  }
}

$('parts-body').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'part-save') { saveDefineAsPart(); return; }
  const name = b.dataset.insert || b.dataset.copy || b.dataset.remove;
  const src = userLibrary[name] || (Clay.LIBRARY[name] && Clay.LIBRARY[name].src.trim());
  if (b.dataset.insert) { $('parts-dialog').hidden = true; insertLine(partUseLine(name, partParams(src))); }
  if (b.dataset.copy) { $('parts-dialog').hidden = true; insertLine(src); }
  if (b.dataset.remove) {
    delete userLibrary[name];
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(userLibrary));
    openParts();
    rebuild();
  }
});
$('btn-parts').addEventListener('click', openParts);
$('parts-close').addEventListener('click', () => { $('parts-dialog').hidden = true; });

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
  // Tabs: Ctrl+T = new scene, Ctrl+Tab = next scene
  if (mod && e.key.toLowerCase() === 't' && !e.shiftKey) { e.preventDefault(); newModel(); return; }
  if (e.ctrlKey && e.key === 'Tab' && scenes.length > 1) {
    e.preventDefault();
    const i = scenes.indexOf(activeScene);
    activateScene(scenes[(i + (e.shiftKey ? -1 : 1) + scenes.length) % scenes.length]);
    return;
  }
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
  if (e.key === 'Escape' && !$('parts-dialog').hidden) { $('parts-dialog').hidden = true; return; }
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
  else if (k === 'b') setSculpt(!sculptOn);
  else if (sculptOn && (k === '[' || k === ']')) {
    brush.size = Math.max(0, Math.min(100, brush.size + (k === ']' ? 6 : -6)));
    $('brush-size').value = brush.size;
    updateBrushLabels();
    placeRing(sculptHit(lastMouse.x, lastMouse.y));
  }
  else if (sculptOn && k === 'escape') setSculpt(false);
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
      case 'addons': return openAddons();
    }
  });
  desktop.onOpenFile((f) => loadFile(f.name, f.text, f.path));
  if (desktop.onMcpOutdated) {
    desktop.onMcpOutdated(({ server, app }) => {
      statusEl.className = 'warn';
      statusEl.textContent = `⚠ Claude still uses the ClayStudio ${server} connection (the app is ${app}). Restart Claude (or start a new Claude Code session) to get the new tools.`;
      statusEl.title = '';
    });
  }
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
  const pending = buildWanted > buildNo;
  return {
    ok: !lastError,
    // An error from an older build than the one being made now is marked as old
    error: lastError ? { ...lastError, stale: pending || lastError.build < buildNo } : null,
    warnings: lastWarnings,
    shapes: lastResult ? lastResult.shapes : 0,
    objects: lastResult ? lastResult.nodes.length : 0,
    size,
    title: $('title').value,
    scene: activeScene ? activeScene.title : null,
    lines: codeEl.value.split('\n').length,
    build: buildNo,
    build_ms: buildMs,
    built_at: builtAt ? new Date(builtAt).toISOString() : null,
    pending,
  };
}

// Status of a scene in the background (not open): checked by running the code,
// without building the 3D model
function backgroundStatus(sc) {
  const base = { scene: sc.title, title: sc.title, background: true, lines: sc.code.split('\n').length, build: null, size: null, pending: false };
  try {
    const r = Clay.run(sc.code, { library: userLibrary });
    return { ...base, ok: true, error: null, warnings: r.warnings || [], shapes: r.shapes, objects: r.nodes.length };
  } catch (e) {
    return { ...base, ok: false, error: { line: e.line || null, message: e.message }, warnings: [], shapes: 0, objects: 0 };
  }
}

function sceneInfo(p = {}, sc = activeScene) {
  const out = [];
  const live = sc === activeScene;
  const want = p.name != null ? String(p.name).toLowerCase() : null;
  const wantLine = p.line != null ? Number(p.line) : null;
  const withBox = p.bbox !== false;
  let result = lastResult;
  if (!live) { try { result = Clay.run(sc.code, { library: userLibrary }); } catch { result = null; } }
  const walk = (nodes, prefix, depth) => {
    nodes.forEach((n, i) => {
      const path = prefix == null ? String(i) : `${prefix}/${i}`;
      if (out.length >= 400) return;
      const hit = (want == null || String(n.label || '').toLowerCase() === want) && (wantLine == null || n.line === wantLine);
      if (!hit) { if (n.children && n.type !== 'csg') walk(n.children, path, depth); return; }
      const o = live ? objByPath.get(path) : null;
      const box = o && withBox ? visibleBox(o) : null;
      out.push({
        path, line: n.line, kind: nodeLabel(n)[1], ...(n.label ? { name: n.label } : {}),
        position: n.position, rotation: n.rotation, scale: n.scale,
        ...(n.color ? { color: n.color, material: n.material } : {}),
        ...(box && !box.isEmpty() ? { worldMin: box.min.toArray().map((v) => +fmt(v)), worldMax: box.max.toArray().map((v) => +fmt(v)) } : {}),
      });
      if (n.children && n.type !== 'csg' && depth < (p.depth != null ? Number(p.depth) : 3)) walk(n.children, path, depth + 1);
    });
  };
  if (result) walk(result.nodes, null, 0);
  if ((want != null || wantLine != null) && !out.length) {
    throw new Error(`Nothing ${want != null ? `named "${p.name}"` : ''}${want != null && wantLine != null ? ' and ' : ''}${wantLine != null ? 'in line ' + wantLine : ''} in scene "${sc.title}".`);
  }
  return { ...(live ? statusInfo() : backgroundStatus(sc)), items: out };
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

// A close-up should never put the camera inside the model (you would look through
// its walls). Move the camera back out of the model and zoom in instead.
function keepCameraOutside(focusBox) {
  const all = visibleBox(modelRoot);
  if (all.isEmpty()) return;
  const center = focusBox.getCenter(new THREE.Vector3());
  const dir = camera.position.clone().sub(center).normalize();
  const want = camera.position.distanceTo(center);
  // Where does the ray from the focus point towards the camera leave the model's box?
  let tExit = Infinity;
  for (const ax of ['x', 'y', 'z']) {
    if (Math.abs(dir[ax]) < 1e-9) continue;
    const t = ((dir[ax] > 0 ? all.max[ax] : all.min[ax]) - center[ax]) / dir[ax];
    if (t > 0) tExit = Math.min(tExit, t);
  }
  if (!isFinite(tExit)) return;
  const size = focusBox.getSize(new THREE.Vector3()).length();
  const dist = tExit + size * 0.3;
  if (dist <= want) return;
  camera.position.copy(center).addScaledVector(dir, dist);
  perspCam.fov = Math.max(2, Math.min(perspCam.fov, 2 * Math.atan((size / 2) * 1.15 / dist) / DEG));
  perspCam.near = Math.max(0.01, (dist - size) * 0.5);
  perspCam.far = dist + all.getSize(new THREE.Vector3()).length() * 4;
  perspCam.updateProjectionMatrix();
}

async function screenshots(p) {
  finishReveal();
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
  // hide: ["stage", "floor"] – leave parts out of the picture
  if (p.hide) {
    const names = (Array.isArray(p.hide) ? p.hide : [p.hide]).map((x) => String(x).toLowerCase());
    const missing = new Set(names);
    const walk = (list, prefix) => list.forEach((n, i) => {
      const path = prefix == null ? String(i) : `${prefix}/${i}`;
      const key = String(n.label || '').toLowerCase();
      if (names.includes(key)) {
        missing.delete(key);
        const o = objByPath.get(path);
        if (o) o.traverse((m) => { if (m.isMesh && m.visible) { m.visible = false; hidden.push(m); } });
      } else if (n.children) walk(n.children, path);
    });
    if (lastResult) walk(lastResult.nodes, null);
    if (missing.size) throw new Error(`hide: no part named "${[...missing].join('", "')}".`);
    syncInstances();
  }
  const savedFov = perspCam.fov;
  try {
    for (const v of views) {
      if (v !== 'current') {
        setView(VIEWS[v] ? v : 'iso');
        if (focusBox) fitBox(focusBox); else fitView();
        if (p.distance != null && Number(p.distance) > 0) {
          // Fixed distance from the middle of the picture
          const dir = camera.position.clone().sub(controls.target).normalize();
          camera.position.copy(controls.target).addScaledVector(dir, Number(p.distance));
          if (camera === perspCam) { perspCam.near = Math.max(0.005, Number(p.distance) / 400); perspCam.updateProjectionMatrix(); }
        }
        if (focusBox && camera === perspCam && !p.isolate && p.distance == null) keepCameraOutside(focusBox);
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
    if (p.hide) syncInstances();
    perspCam.fov = savedFov;
    perspCam.updateProjectionMatrix();
    temps.forEach((t) => { modelRoot.remove(t); disposeTree(t); });
    setShading(saved.shading);
    document.querySelectorAll('#view-seg button').forEach((b) => b.classList.remove('on'));
  }
  return out;
}

// Picture of other code (for AI variants), without touching the current model
async function thumbnailOf(src, size = 320) {
  let result;
  try { result = Clay.run(src, { library: userLibrary }); } catch { return null; }
  await scultaPrepare(result.nodes);
  const temp = new THREE.Group();
  try { result.nodes.forEach((n) => temp.add(buildNode(n, null))); } catch { disposeTree(temp); return null; }
  const saved = [...modelRoot.children];
  saved.forEach((c) => modelRoot.remove(c));
  modelRoot.add(temp);
  try {
    const [img] = await screenshots({ view: 'iso', size });
    return img.data;
  } finally {
    modelRoot.remove(temp);
    disposeTree(temp);
    saved.forEach((c) => modelRoot.add(c));
  }
}

// --- Live view: see what an agent (Claude via MCP) is doing -----------------------

let agentIdleTimer = 0;
function claudeActivity(msg, icon = '✦') {
  $('btn-claude').classList.add('connected');
  const feed = $('agent-feed');
  const row = document.createElement('div');
  row.textContent = `${icon} ${msg}`;
  $('agent-list').prepend(row);
  while ($('agent-list').children.length > 6) $('agent-list').lastChild.remove();
  feed.hidden = false;
  feed.classList.remove('fade');
  viewport.classList.add('live');
  if (activeScene && !activeScene.agent) { activeScene.agent = true; renderTabs(); }
  clearTimeout(agentIdleTimer);
  agentIdleTimer = setTimeout(() => {
    viewport.classList.remove('live');
    feed.classList.add('fade');
    scenes.forEach((sc) => { sc.agent = false; });
    renderTabs();
  }, 5000);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AGENT_ANIMATE_KEY = 'claystudio.agentAnimate';
let agentAnimate = localStorage.getItem(AGENT_ANIMATE_KEY) !== '0';

// Writes an agent's change into the open scene's editor (Ctrl+Z works) and answers
// at once. The model is built right after the answer went out; then the new parts
// appear one after another while the new lines light up.
function agentWrite(start, end, text) {
  const before = codeEl.value;
  const back = document.activeElement;
  const top = codeEl.scrollTop;
  codeEl.focus({ preventScroll: true });
  codeEl.setSelectionRange(start, end);
  insertText(text);
  clearTimeout(runTimer);
  hideComplete();
  codeEl.scrollTop = top;
  if (back && back !== codeEl && back !== document.body && back.focus) back.focus({ preventScroll: true });
  const a = before.split('\n');
  const b = codeEl.value.split('\n');
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const from = p + 1;
  const to = Math.max(from, b.length - q);
  agentMarks = { from, to };
  renderHighlight();
  scrollToLine(from);
  const target = buildNo + 1;
  buildWanted = Math.max(buildWanted, target);
  clearTimeout(agentWrite.build);
  agentWrite.build = setTimeout(() => {
    const t0 = performance.now();
    rebuildNow();
    const changed = to - from + 1;
    if (agentAnimate && changed >= 4 && changed <= 150 && performance.now() - t0 < 150) revealLines(from, to);
    clearTimeout(agentWrite.timer);
    agentWrite.timer = setTimeout(() => { agentMarks = null; renderHighlight(); }, 2500);
    if (lastError) claudeActivity(`got an error in line ${lastError.line || '?'}`, '⚠');
  }, 0);
  return { from, to, build: target };
}

// Shows everything at once (before pictures and exports)
let finishReveal = () => {};
// The parts of lines from..to show up one after another (no rebuilding needed)
function revealLines(from, to) {
  const list = [];
  modelRoot.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible) return;
    const line = o.userData.line;
    if (line >= from && line <= to) list.push(o);
  });
  if (list.length < 2) return;
  list.sort((x, y) => x.userData.line - y.userData.line);
  list.forEach((o) => { o.visible = false; });
  syncInstances();
  finishReveal = () => { list.forEach((o) => { o.visible = true; }); syncInstances(); finishReveal = () => {}; };
  const build = buildNo;
  const steps = Math.min(20, list.length);
  let i = 0;
  const next = () => {
    if (buildNo !== build) return;
    const upto = Math.ceil(((i + 1) / steps) * list.length);
    for (let k = Math.ceil((i / steps) * list.length); k < upto; k++) list[k].visible = true;
    syncInstances();
    if (++i < steps) setTimeout(next, 60); else finishReveal = () => {};
  };
  setTimeout(next, 60);
}

// Waits until the open scene has been built with build number "target"
function waitForBuild(target, ms) {
  if (buildNo >= target) return Promise.resolve(true);
  return new Promise((resolve) => {
    const w = { target, resolve: () => { clearTimeout(timer); resolve(true); } };
    const timer = setTimeout(() => { buildWaiters = buildWaiters.filter((x) => x !== w); resolve(false); }, ms);
    buildWaiters.push(w);
  });
}

// Which scene a request is for: "scene" by name, else the open one. Never switches tabs.
function sceneFor(p, create = false) {
  if (p.scene == null || !String(p.scene).trim()) return activeScene;
  const key = String(p.scene).trim().toLowerCase();
  const sc = scenes.find((x) => x.title.toLowerCase() === key);
  if (sc) return sc;
  if (!create) throw new Error(`There is no scene "${p.scene}". Open scenes: ${scenes.map((x) => x.title).join(', ')}`);
  return null;
}
const codeOf = (sc) => (sc === activeScene ? codeEl.value : sc.code);
const where = (sc) => (sc === activeScene ? '' : ` in "${sc.title}"`);

// Changes the code of a scene; in the open scene live, in another tab quietly
function agentChange(sc, start, end, text) {
  if (sc === activeScene) return agentWrite(start, end, text);
  const before = sc.code;
  const h = historyOf(sc);
  if (!h.last || h.last.value !== before) h.last = { value: before, a: 0, b: 0 };
  h.stack.push(h.last);
  if (h.stack.length > UNDO_MAX) h.stack.shift();
  h.redo.length = 0;
  sc.code = before.slice(0, start) + text + before.slice(end);
  h.last = { value: sc.code, a: start + text.length, b: start + text.length };
  sc.dirty = true;
  sc.view = null;
  if (!sc.agent) sc.agent = true;
  renderTabs();
  persistScenesSoon();
  if (desktop) desktop.setDirty(true);
  const firstLine = before.slice(0, start).split('\n').length;
  return { from: firstLine, to: firstLine + text.split('\n').length - 1, build: null };
}

function changeResult(sc, change) {
  if (sc !== activeScene) return { ...backgroundStatus(sc), applied: true };
  return { ...statusInfo(), applied: true, build: change.build, pending: buildNo < change.build };
}

// All replacements of edit_code in one go: checked first, then one change and one build
function applyEdits(code, edits, sc) {
  let out = code;
  edits.forEach((e, n) => {
    const oldText = String(e.old_text ?? '');
    const label = edits.length > 1 ? `Edit ${n + 1}: ` : '';
    if (!oldText) throw new Error(`${label}old_text is empty.`);
    const i = out.indexOf(oldText);
    if (i < 0) throw new Error(`${label}old_text was not found in scene "${sc.title}". Read the code again with get_code.`);
    if (out.indexOf(oldText, i + 1) >= 0) throw new Error(`${label}old_text appears more than once in scene "${sc.title}". Include more text so it is unique.`);
    out = out.slice(0, i) + String(e.new_text ?? '') + out.slice(i + oldText.length);
  });
  return out;
}

// The smallest part that changed between two texts: [start, endOld, middleNew]
function diffRange(a, b) {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  return [p, a.length - q, b.slice(p, b.length - q)];
}

// sculpt (MCP): one brush stroke on a named part, in world coordinates.
// Works from the code alone, so it also works in scenes (tabs) that are not open.
function agentSculpt(sc, p) {
  const type = { draw: 'draw', carve: 'carve', smooth: 'smooth', flatten: 'flatten', grab: 'grab' }[String(p.brush || 'draw').toLowerCase()];
  if (!type) throw new Error('brush can be draw, carve, smooth, flatten or grab.');
  const want = String(p.part || '').toLowerCase();
  if (!want) throw new Error('"part" is missing: the name of the part to sculpt (give it one with  name "…" ).');
  const old = codeOf(sc);
  let result;
  try { result = Clay.run(old, { params: sc === activeScene ? paramOverrides : undefined, library: userLibrary }); }
  catch (e) { throw new Error(`Scene "${sc.title}" has an error${e.line ? ' in line ' + e.line : ''}: ${e.message} Fix it first.`); }
  // Find the part and the matrix of what it sits in
  const M = Clay.geom.Mat;
  let found = null;
  const names = new Set();
  const walk = (list, parent) => {
    for (const n of list) {
      if (found) return;
      if (n.label) {
        names.add(n.label);
        if (String(n.label).toLowerCase() === want) { found = { node: n, parent }; return; }
      }
      if (n.children) walk(n.children, M.mul(parent, M.compose(n.position, n.rotation, n.scale)));
    }
  };
  walk(result.nodes, M.identity());
  if (!found) throw new Error(`Nothing named "${p.part}" in scene "${sc.title}". ${names.size ? 'Names: ' + [...names].slice(0, 40).join(', ') : 'Give the part a name first.'}`);
  const node = found.node;
  if ((countLines(result.nodes).get(node.line) || 0) > 1) throw new Error(`"${p.part}" is made several times from line ${node.line} (repeat, array, define). Sculpting works on parts written once.`);
  const parentM = new THREE.Matrix4().fromArray(found.parent);
  const parentInv = parentM.clone().invert();
  const isSculpt = node.type === 'smooth' && node.sculpt;
  const frameM = isSculpt ? parentM.clone().multiply(new THREE.Matrix4().fromArray(M.compose(node.position, node.rotation, node.scale))) : parentM;
  const frame = new THREE.Object3D();
  frameM.decompose(frame.position, frame.quaternion, frame.scale);
  frame.updateMatrixWorld(true);

  // The distance field of the part, in world coordinates
  const parentScale = Math.max(1e-6, new THREE.Vector3().setFromMatrixScale(parentM).toArray().reduce((x, y) => x + Math.abs(y), 0) / 3);
  const toLocal = (w) => w.clone().applyMatrix4(parentInv).toArray();
  const field = (w) => Clay.geom.sdfNode(node, toLocal(w)) * parentScale;
  const gradient = (w) => {
    const e = 1e-3, d = field(w);
    return new THREE.Vector3(
      field(w.clone().setX(w.x + e)) - d, field(w.clone().setY(w.y + e)) - d, field(w.clone().setZ(w.z + e)) - d,
    ).normalize();
  };
  const raw = Array.isArray(p.points) ? p.points : [];
  const pts = (Array.isArray(raw[0]) ? raw : [raw]).filter((q) => Array.isArray(q) && q.length === 3).map((q) => new THREE.Vector3(...q.map(Number)));
  if (!pts.length) throw new Error('"points" is missing: one or more world points [x, y, z] on the surface, e.g. [[0, 1.8, 0.9], [0.3, 1.8, 0.9]].');
  // Points snap onto the surface (so rough positions are fine)
  if (p.snap !== false) {
    for (const w of pts) {
      for (let i = 0; i < 12; i++) {
        const d = field(w);
        if (Math.abs(d) < 1e-4) break;
        w.addScaledVector(gradient(w), -d);
      }
    }
  }
  const nrm = gradient(pts[0]);
  // How thick the part is under the first point (for the default brush size)
  let thick = 0;
  for (let i = 0, q = pts[0].clone(); i < 200; i++) {
    const d = field(q);
    if (i > 0 && d > 0) break;
    const step = Math.max(-d, 0.005);
    q.addScaledVector(nrm, -step);
    thick += step;
    if (thick > 1e4) break;
  }
  const radius = Number(p.radius) > 0 ? Number(p.radius) : Math.max(0.01, thick * 0.14);
  const strength = p.strength != null ? Number(p.strength) : null;
  const st = {
    type, r: radius, node, isSculpt, frame,
    s: type === 'draw' || type === 'carve' ? (strength ?? radius * 0.3) : Math.max(0, Math.min(1, strength ?? 0.5)),
    points: pts, start: pts[0].clone(), delta: new THREE.Vector3(...(Array.isArray(p.by) ? p.by.map(Number) : [0, 0, 0])),
    normal: Array.isArray(p.normal) ? new THREE.Vector3(...p.normal.map(Number)).normalize() : nrm.clone(),
  };
  if (type === 'grab' && st.delta.length() === 0) throw new Error('A grab needs "by": how far to pull, e.g. [0, 0.3, 0].');
  const next = codeWithStroke(old, node, isSculpt, strokeLines(st, !!p.mirror));
  const [a, b, mid] = diffRange(old, next);
  claudeActivity(`sculpts "${node.label}" (${type})`, '✋');
  return { ...changeResult(sc, agentChange(sc, a, b, mid)), brush: type, radius: Number(radius.toFixed(3)) };
}

// set_texture: writes "texture …" into the lines of named parts (or given lines)
function textureEdit(sc, p) {
  const old = codeOf(sc);
  let result;
  try { result = Clay.run(old, { library: userLibrary }); } catch (e) {
    throw new Error(`Scene "${sc.title}" has an error${e.line ? ' in line ' + e.line : ''}: ${e.message} Fix it first.`);
  }
  const lines = new Set([].concat(p.lines ?? p.line ?? []).map(Number).filter((n) => n > 0));
  const names = [].concat(p.parts ?? p.part ?? []).map((x) => String(x).toLowerCase());
  const all = [];
  const walk = (list) => list.forEach((n) => { if (n.label) all.push(n); if (n.children) walk(n.children); });
  walk(result.nodes);
  for (const want of names) {
    const hits = all.filter((n) => String(n.label).toLowerCase() === want);
    if (!hits.length) {
      const known = [...new Set(all.map((n) => n.label))];
      throw new Error(`Nothing named "${want}" in scene "${sc.title}". ${known.length ? 'Names: ' + known.slice(0, 40).join(', ') : 'No part has a name yet – give one with  name "…"  or use "lines".'}`);
    }
    hits.forEach((n) => lines.add(n.line));
  }
  if (!lines.size) throw new Error('Say which parts get the texture: "parts" (names) or "lines" (line numbers).');
  let tex = String(p.texture ?? '').trim();
  if (!tex) throw new Error('"texture" is missing, e.g. "brick". Call list_textures to see them all.');
  let vals;
  if (['none', 'off'].includes(tex.toLowerCase())) vals = null;
  else {
    const picture = /[./\\:]/.test(tex) && !/\s/.test(tex.replace(/^"|"$/g, '')) ? [`"${tex.replace(/^"|"$/g, '')}"`] : null;
    vals = picture || tex.split(/\s+/);
    if (p.size != null) vals = [vals[0], String(Number(p.size)), ...vals.slice(2)];
    if (p.color2 != null) vals = [vals[0], vals[1] || String(Clay.TEXTURE_LIST.find((t) => t[0] === vals[0])?.[2] ?? 1), String(p.color2)];
  }
  const rows = old.split('\n');
  for (const l of [...lines].sort((a, b) => a - b)) {
    const text = rows[l - 1];
    if (text == null) throw new Error(`Scene "${sc.title}" has no line ${l}.`);
    if (!Clay.lineProp.editable(text, 'texture')) throw new Error(`The texture in line ${l} is computed – change it there with edit_code.`);
    const next = Clay.lineProp.set(text, 'texture', vals);
    if (next == null) throw new Error(`Line ${l} has no command that can take a texture.`);
    rows[l - 1] = next;
  }
  const code = rows.join('\n');
  try { Clay.run(code, { library: userLibrary }); } catch (e) {
    throw new Error(`That doesn't work${e.line ? ' in line ' + e.line : ''}: ${e.message}`);
  }
  return { code, lines: [...lines].sort((a, b) => a - b) };
}

// A picture of a scene that is not open, without switching tabs
async function backgroundShots(sc, p) {
  if (p.focus || p.hide || p.center) throw new Error(`Zooming and hiding parts only work in the open scene. Call open_scene "${sc.title}" first.`);
  let result;
  try { result = Clay.run(sc.code, { library: userLibrary }); } catch (e) { throw new Error(`Scene "${sc.title}" has an error${e.line ? ' in line ' + e.line : ''}: ${e.message}`); }
  await scultaPrepare(result.nodes);
  const temp = new THREE.Group();
  result.nodes.forEach((n) => temp.add(buildNode(n, null)));
  const saved = [...modelRoot.children];
  saved.forEach((c) => modelRoot.remove(c));
  modelRoot.add(temp);
  try {
    return await screenshots({ ...p, focus: null });
  } finally {
    modelRoot.remove(temp);
    disposeTree(temp);
    saved.forEach((c) => modelRoot.add(c));
  }
}

const sceneList = () => scenes.map((sc) => ({ name: sc.title, open: sc === activeScene, lines: (sc === activeScene ? codeEl.value : sc.code).split('\n').length, unsaved: !!sc.dirty }));

async function mcpCall(method, p = {}) {
  switch (method) {
    case 'peek_code': {
      // For backups: no activity, no errors for unknown scenes
      const sc = p.scene ? scenes.find((x) => x.title.toLowerCase() === String(p.scene).trim().toLowerCase()) : activeScene;
      return sc ? { scene: sc.title, code: codeOf(sc) } : { scene: p.scene, code: '' };
    }
    case 'get_code': {
      const sc = sceneFor(p);
      claudeActivity(`reads the code${where(sc)}`, '👀');
      return { ...(sc === activeScene ? statusInfo() : backgroundStatus(sc)), scene: sc.title, code: codeOf(sc) };
    }
    case 'set_code': {
      if (typeof p.code !== 'string') throw new Error('"code" is missing.');
      let sc = sceneFor(p, true);
      if (!sc) {
        // A new scene is opened, so the user sees it being built
        sc = newScene(String(p.scene).trim(), '');
        claudeActivity(`made the scene "${sc.title}"`, '▤');
      }
      if (p.title && sc === activeScene) setTitle(String(p.title));
      if (sc === activeScene) selPath = null;
      const lines = p.code.split('\n').length;
      claudeActivity(p.label ? p.label : `writes the code (${lines} lines)${where(sc)}`, '✎');
      const old = codeOf(sc);
      const fresh = !old.trim();
      const [a, b, mid] = diffRange(old, p.code);
      const change = agentChange(sc, a, b, mid);
      if (sc === activeScene && (fresh || p.fit !== false)) setTimeout(() => { if (!lastError) fitView(); }, 0);
      return changeResult(sc, change);
    }
    case 'edit_code': {
      const sc = sceneFor(p);
      const edits = Array.isArray(p.edits) && p.edits.length ? p.edits : [{ old_text: p.old_text, new_text: p.new_text }];
      const old = codeOf(sc);
      const next = applyEdits(old, edits, sc);
      const [a, b, mid] = diffRange(old, next);
      const line = old.slice(0, a).split('\n').length;
      claudeActivity(`changes ${edits.length > 1 ? edits.length + ' places from line ' : 'line '}${line}${where(sc)}`, '✎');
      return changeResult(sc, agentChange(sc, a, b, mid));
    }
    case 'sculpt': return agentSculpt(sceneFor(p), p);
    case 'textures':
      return {
        textures: Clay.TEXTURE_LIST.map(([name, looks, size, color2]) => ({ name, looks, size, color2 })),
        photos: TEXTURE_PACK.textures.map(([name, group, looks, size]) => ({ name, group, looks, size })),
        photos_ready: photo.ready,
      };
    case 'set_texture': {
      const sc = sceneFor(p);
      const old = codeOf(sc);
      const { code, lines } = textureEdit(sc, p);
      const [a, b, mid] = diffRange(old, code);
      claudeActivity(`gives ${lines.length > 1 ? lines.length + ' parts' : 'line ' + lines[0]} the texture "${String(p.texture).split(/\s+/)[0]}"${where(sc)}`, '▦');
      return { ...changeResult(sc, agentChange(sc, a, b, mid)), lines };
    }
    case 'wait_build': {
      const sc = sceneFor(p);
      if (sc !== activeScene) return backgroundStatus(sc);
      const target = Number(p.build) || buildWanted;
      const done = await waitForBuild(target, Math.max(1000, Math.min(50000, Number(p.timeout_ms) || 45000)));
      return { ...statusInfo(), waited_for: target, timed_out: !done };
    }
    case 'screenshot': {
      const sc = sceneFor(p);
      const views = Array.isArray(p.views) && p.views.length ? p.views : [p.view || 'iso'];
      claudeActivity(`looks at the model${where(sc)} (${views.join(', ')}${p.focus ? ', zoom on ' + [].concat(p.focus).join(', ') : ''})`, '📷');
      if (sc !== activeScene) return { ...backgroundStatus(sc), images: await backgroundShots(sc, p) };
      await waitForBuild(buildWanted, 45000);
      viewport.classList.add('flash');
      setTimeout(() => viewport.classList.remove('flash'), 250);
      return { ...statusInfo(), images: await screenshots(p) };
    }
    case 'scene': {
      const sc = sceneFor(p);
      claudeActivity(`checks the parts and sizes${where(sc)}`, '📐');
      if (sc === activeScene) await waitForBuild(buildWanted, 45000);
      return sceneInfo(p, sc);
    }
    case 'check': {
      if (p.scene) { const sc = sceneFor(p); if (sc !== activeScene) activateScene(sc); }
      claudeActivity('checks the model for holes', '🔍');
      await waitForBuild(buildWanted, 45000);
      return checkModel();
    }
    case 'scenes':
      return { scenes: sceneList() };
    case 'open_scene': {
      if (!p.name || !String(p.name).trim()) throw new Error('"name" is missing.');
      const existed = scenes.some((sc) => sc.title.toLowerCase() === String(p.name).trim().toLowerCase());
      const sc = sceneByName(p.name, p.create !== false);
      claudeActivity(`${existed ? 'opened' : 'made'} the scene "${sc.title}"`, '▤');
      return { ...statusInfo(), scene: sc.title, created: !existed, code: codeEl.value, scenes: sceneList() };
    }
    case 'close_scene': {
      const sc = sceneFor({ scene: p.name });
      const title = sc.title;
      closeScene(sc, true);
      claudeActivity(`closed the scene "${title}"`, '▤');
      return { closed: title, scenes: sceneList() };
    }
    case 'rename_scene': {
      const sc = sceneFor({ scene: p.name });
      const to = String(p.new_name || '').trim();
      if (!to) throw new Error('"new_name" is missing.');
      if (scenes.some((x) => x !== sc && x.title.toLowerCase() === to.toLowerCase())) throw new Error(`There is already a scene "${to}".`);
      const from = sc.title;
      sc.title = to;
      if (sc === activeScene) setTitle(to); else { renderTabs(); persistScenesSoon(); }
      claudeActivity(`renamed "${from}" to "${to}"`, '▤');
      return { renamed: from, scene: to, scenes: sceneList() };
    }
    case 'export': {
      if (p.scene) { const sc = sceneFor(p); if (sc !== activeScene) activateScene(sc); }
      await waitForBuild(buildWanted, 45000);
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

// --- Texture pack: download button in the versions dialog ----------------------
const texDl = { status: 'idle', pct: 0, error: '' };
const packMB = () => Math.round(TEXTURE_PACK.bytes / 1048576);

function texAreaHtml() {
  const n = TEXTURE_PACK.textures.length;
  const head = `<b>🖼 Texture pack</b> <span class="hint-small">${n} photo textures (wood, stone, roofs, ground, metal, fabric) · ${packMB()} MB · free (CC0, Poly Haven)</span>`;
  if (!desktop || !desktop.texturesDownload) return head + '<p class="hint-small">Download it in the ClayStudio app.</p>';
  if (texDl.status === 'downloading') {
    return head + `<div class="upd-bar"><i style="width:${texDl.pct}%"></i></div><p class="hint-small">Downloading textures … ${texDl.pct}%</p>`;
  }
  if (photo.ready) {
    return head + `<p class="ok">✓ Installed – use them like  <code>texture oak_floor</code>  ·  <code>texture red_brick 0.8</code></p>
      <div class="row"><button class="btn small" data-tex-list="1">Show all names</button> <button class="btn small" data-tex-remove="1">Remove (frees ${packMB()} MB)</button></div>`;
  }
  return head + `<div class="row"><button class="btn update" data-tex-download="1">⬇ Download textures (${packMB()} MB)</button></div>
    ${texDl.status === 'error' ? `<p class="warn">${escapeHtml(texDl.error)}</p>` : ''}
    <p class="hint-small">Real photo textures for your models. They are checked after the download and stay on this computer (also for later versions).</p>`;
}

function refreshTexArea() {
  const a = $('tex-area');
  if (a) a.innerHTML = texAreaHtml();
}

async function downloadTextures() {
  Object.assign(texDl, { status: 'downloading', pct: 0, error: '' });
  refreshTexArea();
  const r = await desktop.texturesDownload();
  if (r.ok) {
    Object.assign(texDl, { status: 'idle', pct: 100 });
    photo.ready = true;
    photo.base = r.base;
    photosChanged();
    flash(`${TEXTURE_PACK.textures.length} photo textures installed`);
  } else Object.assign(texDl, { status: 'error', error: r.error });
  refreshTexArea();
}

if (desktop && desktop.onTexturesProgress) {
  desktop.onTexturesProgress(({ received, total }) => {
    const pct = total ? Math.min(99, Math.floor((received / total) * 100)) : 0;
    if (pct === texDl.pct) return;
    texDl.pct = pct;
    const bar = document.querySelector('#tex-area .upd-bar i');
    const txt = document.querySelector('#tex-area .upd-bar + p');
    if (bar) bar.style.width = pct + '%';
    if (txt) txt.textContent = `Downloading textures … ${pct}%`;
  });
}

// --- Sculta addon (download in the versions window) ---
const scDl = { status: 'idle', pct: 0, error: '', info: null };

function scultaAreaHtml() {
  const i = scDl.info;
  const mb = i ? (i.bytes / 1048576).toFixed(1) : '4';
  const head = `<b>⚙ Sculta addon</b> <span class="hint-small">exact, hard parts (holes, bevels, gears, threads) · ${mb} MB · by wrong-nebula, ${i ? escapeHtml(i.license) : 'GPL-3.0'}</span>`;
  if (!desktop || !desktop.scultaDownload) return head + '<p class="hint-small">Download it in the ClayStudio app.</p>';
  if (!i) return head;
  if (scDl.status === 'downloading') {
    return head + `<div class="upd-bar"><i style="width:${scDl.pct}%"></i></div><p class="hint-small">Downloading Sculta … ${scDl.pct}%</p>`;
  }
  const page = `<button class="btn small" data-open="${escapeHtml(i.home)}">Sculta on GitHub</button>`;
  if (i.installed) {
    return head + `<p class="ok">✓ Sculta ${escapeHtml(i.version)} installed – write parts as  <code>sculta "name" … end</code>  (cheat sheet: F1)</p>
      <div class="row"><button class="btn small" data-sculta-try="1">▶ Try an example</button></div>
      <div class="row">${page} <button class="btn small" data-sculta-remove="1">Remove</button></div>`;
  }
  if (i.platform !== 'win32') return head + '<p class="hint-small">The addon is only set up for Windows.</p>';
  return head + `<div class="row"><button class="btn update" data-sculta-download="1">⬇ Download Sculta (${mb} MB)</button> ${page}</div>
    ${scDl.status === 'error' ? `<p class="warn">${escapeHtml(scDl.error)}</p>` : ''}
    <p class="hint-small">Sculta is a separate open-source program (not part of ClayStudio). It comes straight from its official GitHub release and is checked after the download.</p>`;
}

function refreshScultaArea() {
  const a = $('sculta-area');
  if (a) a.innerHTML = scultaAreaHtml();
}

function scultaChanged() {
  for (const [k, v] of scultaCache) if (v.error || v.missing) scultaCache.delete(k);
  rebuildNow();
}

async function downloadSculta() {
  Object.assign(scDl, { status: 'downloading', pct: 0, error: '' });
  refreshScultaArea();
  const r = await desktop.scultaDownload();
  if (r.ok) {
    Object.assign(scDl, { status: 'idle', pct: 100, info: r });
    flash('Sculta addon installed');
    scultaChanged();
  } else Object.assign(scDl, { status: 'error', error: r.error });
  refreshScultaArea();
}

if (desktop && desktop.onScultaProgress) {
  desktop.onScultaProgress(({ received, total }) => {
    const pct = total ? Math.min(99, Math.floor((received / total) * 100)) : 0;
    if (pct === scDl.pct) return;
    scDl.pct = pct;
    const bar = document.querySelector('#sculta-area .upd-bar i');
    const txt = document.querySelector('#sculta-area .upd-bar + p');
    if (bar) bar.style.width = pct + '%';
    if (txt) txt.textContent = `Downloading Sculta … ${pct}%`;
  });
}

function texNamesHtml() {
  const groups = {};
  for (const [name, group, looks] of TEXTURE_PACK.textures) (groups[group] ||= []).push(`<code title="${escapeHtml(looks)}">${name}</code>`);
  return Object.entries(groups).map(([g, list]) => `<p><b>${g}</b>: ${list.join(' ')}</p>`).join('');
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
    <p class="hint-small">Texture pack and Sculta are now in <button class="btn small" data-addons="1">🧩 Addons</button></p>
    <h3>All versions</h3>${rows || '<p class="hint-small">No versions published yet.</p>'}`;
}

// --- Addons window: texture pack and Sculta ---
const SCULTA_EXAMPLE = `// Sculta example: exact, hard parts next to normal Clay shapes
param w 4 from 2 to 8
plane size 12 color #6a8a5a

// A plate with a bevel, a big hole and 4 screw holes, plus a metal gear
sculta "plate" at 0 0.2 0
  body = box({w}, 2, 0.4) | bevel(vertical, 0.2) | color(0.8, 0.3, 0.2)
  body = body | cut(cyl(0.5, 1)) | cut(cyl(0.15, 1), at=[(-1.5,-0.6,0), (1.5,-0.6,0), (-1.5,0.6,0), (1.5,0.6,0)])
  gear1 = gear(14, m=0.1, h=0.3, bore=0.1, at=(1.2, 0, 0.35)) | mat("steel", color=(0.7,0.7,0.75), metallic=0.9)
end

// Sculta parts also work in subtract: a round hole through a Clay cube
subtract
  cube size 1.5 at -3 0.75 2 color gold
  sculta at -3 0.75 2
    hole = cyl(0.4, 3) | rot(90, 0, 0)
  end
end
`;

function addonsHtml() {
  return `<p class="hint-small">Extras you can download once. They stay on this computer, also for later versions.</p>
    <div class="update-box" id="tex-area">${texAreaHtml()}</div>
    <div class="update-box" id="sculta-area">${scultaAreaHtml()}</div>
    <h3>How to use Sculta</h3>
    <p>Write a <code>sculta … end</code> block in your code. Inside goes Sculta code; every named part (<code>body = …</code>) is shown:</p>
    <pre>sculta "plate" at 0 0.2 0 color #c04a30
  body = box(4, 2, 0.4) | bevel(vertical, 0.2) | cut(cyl(0.5, 1))
end</pre>
    <p class="hint-small">In Sculta z points up. <code>{w}</code> puts in a Clay value (sliders). Good for: holes, screws, gears, threads, 3D text, CAD-like parts. For soft figures keep using Clay (smooth, sculpt).</p>
    <p><b>With Claude:</b> once Sculta is installed, Claude (MCP) uses it by itself for exact parts – just ask, e.g. „Build a phone stand with screw holes“. Claude reads the Sculta language with the <code>sculta_reference</code> tool first.</p>`;
}

async function openAddons() {
  $('addons-dialog').hidden = false;
  $('addons-body').innerHTML = addonsHtml();
  if (desktop && desktop.scultaInfo) {
    try { scDl.info = await desktop.scultaInfo(); } catch { /* keep */ }
    refreshScultaArea();
  }
}

// Clicks on the texture pack and Sculta buttons (same in both windows)
function addonClick(e) {
  if (e.target.closest('[data-addons]')) { $('versions-dialog').hidden = true; openAddons(); return true; }
  if (e.target.closest('[data-tex-download]') && desktop) { downloadTextures(); return true; }
  if (e.target.closest('[data-tex-list]')) { const a = $('tex-area'); if (a && !a.querySelector('.tex-names')) a.insertAdjacentHTML('beforeend', `<div class="tex-names">${texNamesHtml()}</div>`); return true; }
  if (e.target.closest('[data-tex-remove]') && desktop) {
    desktop.texturesRemove().then(() => { photo.ready = false; photosChanged(); refreshTexArea(); });
    return true;
  }
  if (e.target.closest('[data-sculta-download]') && desktop) { downloadSculta(); return true; }
  if (e.target.closest('[data-sculta-remove]') && desktop) {
    desktop.scultaRemove().then((i) => { scDl.info = i; refreshScultaArea(); scultaChanged(); });
    return true;
  }
  if (e.target.closest('[data-sculta-try]')) {
    $('addons-dialog').hidden = true;
    newScene('Sculta example', SCULTA_EXAMPLE);
    return true;
  }
  const b = e.target.closest('[data-open]');
  if (b && /^https:\/\/github\.com\//.test(b.dataset.open)) { window.open(b.dataset.open, '_blank'); return true; }
  return false;
}

$('addons-body').addEventListener('click', addonClick);
$('btn-addons').addEventListener('click', openAddons);
$('addons-close').addEventListener('click', () => { $('addons-dialog').hidden = true; });
$('addons-dialog').addEventListener('pointerdown', (e) => { if (e.target === $('addons-dialog')) $('addons-dialog').hidden = true; });

$('versions-body').addEventListener('click', (e) => {
  if (addonClick(e)) return;
  if (e.target.closest('[data-tex-download]') && desktop) { downloadTextures(); return; }
  if (e.target.closest('[data-sculta-download]') && desktop) { downloadSculta(); return; }
  if (e.target.closest('[data-sculta-remove]') && desktop) {
    desktop.scultaRemove().then((i) => { scDl.info = i; refreshScultaArea(); scultaChanged(); });
    return;
  }
  if (e.target.closest('[data-tex-list]')) { const a = $('tex-area'); if (a && !a.querySelector('.tex-names')) a.insertAdjacentHTML('beforeend', `<div class="tex-names">${texNamesHtml()}</div>`); return; }
  if (e.target.closest('[data-tex-remove]') && desktop) {
    desktop.texturesRemove().then(() => { photo.ready = false; photosChanged(); refreshTexArea(); });
    return;
  }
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
initPhotoTextures();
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
    <p class="hint-small"><b>After connecting, start a new Claude session</b> (Claude Code: a new session; Claude Desktop: quit and restart). Sessions that were already running don't see the ClayStudio tools. After a ClayStudio update, do the same to get the newest tools.</p>
    <p id="claude-result"></p>
    <h3>While Claude works</h3>
    <label class="ai-opt"><input type="checkbox" id="agent-animate" ${agentAnimate ? 'checked' : ''}> Let new parts appear one after another (only for quick models)</label>
    <h3>Then just ask</h3>
    <ul>
      <li>“Build me a castle with four towers and a gate in ClayStudio.”</li>
      <li>“Look at my model and make it nicer.”</li>
      <li>“Export the model as STL to my desktop.”</li>
    </ul>
    <p class="hint-small">ClayStudio needs to be open – otherwise Claude starts it. Everything stays on your computer.</p>
    <details><summary>JSON for manual setup</summary><pre>${escapeHtml(desktopJson)}</pre></details>`;
  $('agent-animate').onchange = (e) => {
    agentAnimate = e.target.checked;
    localStorage.setItem(AGENT_ANIMATE_KEY, agentAnimate ? '1' : '0');
  };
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
  color: 'color', var: 'variable', def: 'your part', name: 'part name', word: 'word', part: 'part', value: 'part value' };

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

  if (Clay.kw(tokens[0] || '') === 'use') {
    if (tokens.length === 2) { add([...Object.keys(Clay.LIBRARY), ...Object.keys(userLibrary)], 'part'); add(defs, 'def'); return words; }
    const name = tokens[1].toLowerCase();
    const src = userLibrary[tokens[1]] || (Clay.LIBRARY[name] && Clay.LIBRARY[name].src);
    if (src) add(partParams(src).map((p) => p.name), 'value');
  }
  if (prev === 'material') { add([...Clay.MATERIALS, ...Object.keys(Clay.MATERIAL_ALIASES)], 'mat'); return words; }
  if (prev === 'texture' || prev === 'textur' || prev === 'muster') { add([...Clay.TEXTURES, ...Clay.photoTextures(), 'none'], 'mat'); return words; }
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
  ).join('') + `<p class="tip">${escapeHtml(docLine(items[index].w) || 'Tab = insert · ↑↓ = choose · Esc = close')}</p>`;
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
  const doc = DOCS[Clay.kw(it.w)];
  const lineStart = codeEl.value.lastIndexOf('\n', complete.start - 1) + 1;
  const firstOnLine = !codeEl.value.slice(lineStart, complete.start).trim();
  if (doc && doc.snip && firstOnLine && ['stmt', 'shape', 'block'].includes(it.kind) && it.w === Clay.kw(it.w)) {
    const { start, end } = complete;
    hideComplete();
    expandSnippet(doc.snip, start, end);
    return;
  }
  let text = it.w;
  if (it.kind === 'func') text += '(';
  else if (['stmt', 'shape', 'block', 'prop', 'def', 'mat', 'color', 'word', 'name', 'part', 'value'].includes(it.kind)) text += ' ';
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

// --- Snippets: Tab jumps from gap to gap -----------------------------------------

let snippet = null; // { stops: [[start, end]], index, final, len }

function docLine(word) {
  const k = Clay.kw(word);
  if (DOCS[k]) return `${DOCS[k].sig} – ${DOCS[k].doc}`;
  if (FUNC_DOCS[word.toLowerCase()]) return FUNC_DOCS[word.toLowerCase()];
  const part = Clay.LIBRARY[word.toLowerCase()];
  if (part) return `${partUseLine(word.toLowerCase(), partParams(part.src))} – ${part.doc}`;
  if (userLibrary[word]) return partUseLine(word, partParams(userLibrary[word])) + ' – your part';
  return '';
}

function expandSnippet(tpl, start, end) {
  const v = codeEl.value;
  const lineStart = v.lastIndexOf('\n', start - 1) + 1;
  const indent = /^\s*/.exec(v.slice(lineStart))[0];
  let out = '';
  const stops = [];
  let final = null;
  const re = /\$\{(\d+):([^}]*)\}|\$0/g;
  let last = 0;
  let m;
  const text = tpl.replace(/\n/g, '\n' + indent);
  while ((m = re.exec(text))) {
    out += text.slice(last, m.index);
    if (m[0] === '$0') final = out.length;
    else { stops.push({ n: Number(m[1]), s: out.length, e: out.length + m[2].length }); out += m[2]; }
    last = re.lastIndex;
  }
  out += text.slice(last);
  stops.sort((a, b) => a.n - b.n);
  codeEl.focus({ preventScroll: true });
  codeEl.setSelectionRange(start, end);
  insertText(out);
  hideComplete();
  snippet = {
    stops: stops.map((st) => [start + st.s, start + st.e]),
    final: start + (final ?? out.length),
    index: 0,
    len: codeEl.value.length,
  };
  if (snippet.stops.length) codeEl.setSelectionRange(...snippet.stops[0]);
  else { codeEl.setSelectionRange(snippet.final, snippet.final); snippet = null; }
}

function snippetNext(back) {
  const sn = snippet;
  sn.index += back ? -1 : 1;
  if (sn.index < 0) sn.index = 0;
  if (sn.index >= sn.stops.length) {
    codeEl.setSelectionRange(sn.final, sn.final);
    snippet = null;
    return;
  }
  codeEl.setSelectionRange(...sn.stops[sn.index]);
}

codeEl.addEventListener('keydown', (e) => {
  if (!snippet || complete) return;
  if (e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); snippetNext(e.shiftKey); }
  else if (e.key === 'Escape') snippet = null;
}, true);
// Typing in a gap makes it longer or shorter: move the following gaps along
codeEl.addEventListener('input', () => {
  if (!snippet) return;
  const sn = snippet;
  const delta = codeEl.value.length - sn.len;
  sn.len = codeEl.value.length;
  const cur = sn.stops[sn.index];
  const caret = codeEl.selectionStart;
  if (caret < cur[0] || caret > cur[1] + delta) { snippet = null; return; }
  cur[1] += delta;
  for (let i = sn.index + 1; i < sn.stops.length; i++) { sn.stops[i][0] += delta; sn.stops[i][1] += delta; }
  if (sn.final >= cur[0]) sn.final += delta;
});
codeEl.addEventListener('pointerdown', () => { snippet = null; });

// --- Hover help: rest the mouse on a word ---------------------------------------

const hoverEl = document.createElement('div');
hoverEl.className = 'hoverdoc';
hoverEl.hidden = true;
$('code-area').appendChild(hoverEl);
let hoverTimer = 0;
let hoverWord = '';

function wordAtPoint(x, y) {
  const r = codeEl.getBoundingClientRect();
  const cs = getComputedStyle(codeEl);
  const lh = parseFloat(cs.lineHeight) || 21;
  const ctx = caretXY.ctx || (caretXY.ctx = document.createElement('canvas').getContext('2d'));
  ctx.font = `${cs.fontSize} ${cs.fontFamily}`;
  const cw = ctx.measureText('M').width;
  const row = Math.floor((y - r.top - parseFloat(cs.paddingTop) + codeEl.scrollTop) / lh);
  const col = Math.floor((x - r.left - parseFloat(cs.paddingLeft) + codeEl.scrollLeft) / cw);
  const line = codeEl.value.split('\n')[row];
  if (line == null || col < 0 || col >= line.length) return null;
  const ci = Clay.commentIndex(line);
  if (ci >= 0 && col >= ci) return null;
  const re = /[A-Za-zÄÖÜäöüß_][\wÄÖÜäöüß]*/g;
  let m;
  while ((m = re.exec(line))) {
    if (col >= m.index && col < m.index + m[0].length) {
      const before = line.slice(0, m.index);
      if (before.split('"').length % 2 === 0) return null; // inside a text
      return { word: m[0], x: r.left + parseFloat(cs.paddingLeft) + m.index * cw - codeEl.scrollLeft, y: r.top + parseFloat(cs.paddingTop) + (row + 1) * lh - codeEl.scrollTop };
    }
  }
  return null;
}

codeEl.addEventListener('mousemove', (e) => {
  clearTimeout(hoverTimer);
  const hit = wordAtPoint(e.clientX, e.clientY);
  if (!hit || hit.word !== hoverWord) hoverEl.hidden = true;
  if (!hit) { hoverWord = ''; return; }
  hoverTimer = setTimeout(() => {
    const text = docLine(hit.word);
    if (!text || complete) return;
    hoverWord = hit.word;
    const [sig, ...rest] = text.split(' – ');
    hoverEl.innerHTML = `<code>${escapeHtml(sig)}</code>${rest.length ? `<div>${escapeHtml(rest.join(' – '))}</div>` : ''}`;
    const area = $('code-area').getBoundingClientRect();
    hoverEl.hidden = false;
    hoverEl.style.left = Math.max(4, Math.min(hit.x - area.left, area.width - hoverEl.offsetWidth - 6)) + 'px';
    hoverEl.style.top = (hit.y - area.top + 2) + 'px';
  }, 450);
});
for (const ev of ['mouseleave', 'keydown', 'scroll', 'pointerdown']) codeEl.addEventListener(ev, () => { clearTimeout(hoverTimer); hoverEl.hidden = true; hoverWord = ''; });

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

// All code blocks of an answer, with the title written before each (for variants)
function clayBlocks(text) {
  const out = [];
  const re = /```[ \t]*(?:clay)?[^\n]*\n([\s\S]*?)```/gi;
  let m;
  let last = 0;
  while ((m = re.exec(text))) {
    const before = text.slice(last, m.index).trim().split('\n').pop() || '';
    const t = /variant\s*\d*\s*[:.)-]?\s*(.*)/i.exec(before.replace(/^#+\s*/, '').replace(/\*\*/g, ''));
    out.push({ title: (t && t[1].trim()) || before.replace(/^#+\s*/, '').slice(0, 40) || `Variant ${out.length + 1}`, code: m[1].replace(/\s+$/, '') + '\n' });
    last = re.lastIndex;
  }
  return out;
}

let aiLiveTimer = 0;
let aiLiveShown = false;
function aiLivePreview() {
  aiLiveTimer = 0;
  const m = /```[ \t]*(?:clay)?[^\n]*\n([\s\S]*)$/i.exec(aiStreamText);
  if (!m || aiStreamText.slice(m.index + 3).includes('```')) return;
  // Drop the half-written last line and close open blocks, then show it
  const partial = m[1].slice(0, m[1].lastIndexOf('\n') + 1);
  if (partial.trim() && rebuild(Clay.autoClose(partial))) {
    aiLiveShown = true;
    viewport.classList.add('live');
  }
}

const AI_CHECK_KEY = 'claystudio.aiCheck';

async function aiAsk(text, opts = {}) {
  if (aiBusy || !text.trim()) return;
  aiMsg('user', opts.label || text);
  aiHistory.push({ role: 'user', content: text });
  aiSetBusy(true);
  aiStreamText = '';
  aiLiveShown = false;
  aiBubble = aiMsg('bot typing', '');
  const r = await desktop.aiAsk({
    history: aiHistory,
    code: codeEl.value,
    error: lastError ? (lastError.line ? `Line ${lastError.line}: ` : '') + lastError.message : null,
    images: opts.images || null,
    variants: opts.variants || 0,
  });
  clearTimeout(aiLiveTimer);
  viewport.classList.remove('live');
  const bubble = aiBubble;
  aiBubble = null;
  aiSetBusy(false);
  bubble.classList.remove('typing');
  // The live preview is replaced by the real result (or the old model if nothing is inserted)
  if (aiLiveShown) rebuild();
  if (r.ok && opts.variants) {
    aiHistory.push({ role: 'assistant', content: r.text });
    bubble.textContent = chatText(r.text).replace(/^#+\s*variant.*$/gim, '').replace(/\n{2,}/g, '\n').trim() || 'Here are some variants:';
    showVariants(bubble, clayBlocks(r.text));
    return;
  }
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
    } else {
      const check = document.createElement('button');
      check.className = 'btn small';
      check.textContent = '👁 Check & improve';
      check.title = 'The AI looks at pictures of the model and improves it';
      check.onclick = () => { check.disabled = true; aiSelfCheck(); };
      row.appendChild(check);
      const vars = document.createElement('button');
      vars.className = 'btn small';
      vars.textContent = '⧉ 3 variants';
      vars.title = 'Get 3 different versions to choose from';
      vars.onclick = () => { vars.disabled = true; aiVariants(); };
      row.appendChild(vars);
    }
    bubble.appendChild(row);
    if (!opts.isCheck && !lastError && $('ai-check').checked) {
      aiLog.scrollTop = aiLog.scrollHeight;
      await aiSelfCheck();
      return;
    }
  } else if (r.truncated) {
    const note = document.createElement('div');
    note.className = 'code-note';
    note.textContent = '⚠ The answer was too long and got cut off, so nothing was inserted. Ask for a smaller change.';
    bubble.appendChild(note);
  }
  aiLog.scrollTop = aiLog.scrollHeight;
}

// The AI looks at screenshots of its own model and improves it
async function aiSelfCheck() {
  if (aiBusy) return;
  const shots = await screenshots({ views: ['iso', 'front'], size: 768 });
  await aiAsk('These pictures show how the model looks now (angled view and front view). Compare it with what I asked for: '
    + 'proportions, parts floating in the air or sticking through each other, missing details, colors. '
    + 'Then send the improved COMPLETE code. If it already looks right, just say so and send no code.',
  { images: shots.map((x) => x.data), label: '👁 Check the model with pictures and improve it', isCheck: true });
}

async function aiVariants() {
  await aiAsk('Make 3 clearly different variants of this model (style, shape or colors).', { variants: 3, label: '⧉ Make 3 variants' });
}

async function showVariants(bubble, blocks) {
  if (!blocks.length) return;
  const grid = document.createElement('div');
  grid.className = 'ai-variants';
  bubble.appendChild(grid);
  for (const b of blocks) {
    const card = document.createElement('button');
    card.className = 'ai-variant';
    card.title = 'Use this variant';
    const img = await thumbnailOf(b.code, 240);
    card.innerHTML = (img ? `<img src="data:image/png;base64,${img}" alt="">` : '<div class="ai-noimg">⚠ error</div>') + `<span>${escapeHtml(b.title)}</span>`;
    card.onclick = () => {
      grid.querySelectorAll('.ai-variant').forEach((c) => c.classList.remove('on'));
      card.classList.add('on');
      applyEdit(0, codeEl.value.length, b.code);
      fitView();
    };
    grid.appendChild(card);
  }
  aiLog.scrollTop = aiLog.scrollHeight;
}

if (!desktop) {
  aiEl.hidden = true;
} else {
  if (localStorage.getItem(AI_OPEN_KEY) === '0') aiEl.classList.add('closed');
  aiRefreshKey(false);
  $('ai-check').checked = localStorage.getItem(AI_CHECK_KEY) === '1';
  $('ai-check').addEventListener('change', () => localStorage.setItem(AI_CHECK_KEY, $('ai-check').checked ? '1' : '0'));
  desktop.onAiChunk((t) => {
    if (!aiBubble) return;
    aiStreamText += t;
    aiBubble.textContent = chatText(aiStreamText);
    if (/```/.test(aiStreamText)) {
      aiBubble.textContent += (aiBubble.textContent ? '\n' : '') + '✎ writing code … (live in the 3D view)';
      if (!aiLiveTimer) aiLiveTimer = setTimeout(aiLivePreview, 350);
    }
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
  loadScenes();
  $('title').value = activeScene.title;
  currentPath = activeScene.path;
  updateToggle();
  updateSnap();
  resize();
  setCode(activeScene.code);
  setDirty(activeScene.dirty);
  renderTabs();
  const initial = desktop ? await desktop.initialFile() : null;
  if (initial) loadFile(initial.name, initial.text, initial.path);
  if (desktop) {
    desktop.onMcpRequest(mcpCall);
    desktop.appReady();
  }
  const loading = $('loading');
  if (loading) { loading.classList.add('gone'); setTimeout(() => loading.remove(), 400); }
})();
