// Mesh repair for 3D printing and clean surfaces.
// fixTJunctions: cut results (subtract …) often have "T-junctions": a corner of one
//   triangle lies in the middle of the edge of its neighbour, so the surface is not
//   closed. Those edges are split at the corner, then every edge has two faces again.
// splitNonManifold: where two parts of a smooth surface just touch, an edge can belong
//   to four faces. The touching vertices get one copy per sheet.
import * as THREE from 'three';

function diagonal(arr) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { const v = arr[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
}

// Points closer than q → same id (true distance, so no split at grid borders)
function weld(P, q) {
  const n = P.length / 3;
  const ids = new Int32Array(n);
  const cells = new Map();
  const rep = [];
  const q2 = q * q;
  let next = 0;
  for (let i = 0; i < n; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    const cx = Math.floor(x / q), cy = Math.floor(y / q), cz = Math.floor(z / q);
    let found = -1;
    for (let dx = -1; dx <= 1 && found < 0; dx++) for (let dy = -1; dy <= 1 && found < 0; dy++) for (let dz = -1; dz <= 1 && found < 0; dz++) {
      const list = cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
      if (!list) continue;
      for (const id of list) { const r = rep[id]; if ((r[0] - x) ** 2 + (r[1] - y) ** 2 + (r[2] - z) ** 2 <= q2) { found = id; break; } }
    }
    if (found < 0) {
      found = next++;
      rep.push([x, y, z]);
      const k = `${cx},${cy},${cz}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(found);
    }
    ids[i] = found;
  }
  return ids;
}

const weldStep = (diag) => Math.max(diag * 2e-6, Math.min(1e-4, diag * 2e-5));

const edgeKey = (a, b) => (a < b ? a * 67108864 + b : b * 67108864 + a);

export function fixTJunctions(geo, maxPass = 8) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(g.attributes);
  let changed = false;
  for (let pass = 0; pass < maxPass; pass++) {
    const P = g.attributes.position.array;
    const n = P.length / 3;
    const diag = diagonal(P);
    // weld like the check does (0.1 mm, less for tiny parts): two rows of points a
    // hundredth of a millimetre apart count as one
    const ids = weld(P, diag * 2e-6);
    const count = new Map();
    for (let t = 0; t < n; t += 3) {
      const a = ids[t], b = ids[t + 1], c = ids[t + 2];
      if (a === b || b === c || a === c) continue;
      for (const k of [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)]) count.set(k, (count.get(k) || 0) + 1);
    }
    // corners on open edges, sorted into a grid
    const cell = diag / 200;
    const grid = new Map();
    const where = new Map();
    let openEdges = 0;
    const cellKey = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    for (let t = 0; t < n; t += 3) {
      for (let e = 0; e < 3; e++) {
        const i = t + e, j = t + ((e + 1) % 3);
        if (count.get(edgeKey(ids[i], ids[j])) !== 1) continue;
        openEdges++;
        for (const v of [i, j]) {
          if (where.has(ids[v])) continue;
          where.set(ids[v], v);
          const k = cellKey(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(ids[v]);
        }
      }
    }
    if (!openEdges) break;
    const tol2 = (diag * 3e-7) ** 2;
    const splits = new Map();
    for (let t = 0; t < n; t += 3) {
      for (let e = 0; e < 3; e++) {
        const i = t + e, j = t + ((e + 1) % 3);
        const a = ids[i], b = ids[j];
        if (a === b || count.get(edgeKey(a, b)) !== 1) continue;
        const ax = P[3 * i], ay = P[3 * i + 1], az = P[3 * i + 2];
        const dx = P[3 * j] - ax, dy = P[3 * j + 1] - ay, dz = P[3 * j + 2] - az;
        const len2 = dx * dx + dy * dy + dz * dz;
        if (!(len2 > 0)) continue;
        const x0 = Math.floor(Math.min(ax, ax + dx) / cell), x1 = Math.floor(Math.max(ax, ax + dx) / cell);
        const y0 = Math.floor(Math.min(ay, ay + dy) / cell), y1 = Math.floor(Math.max(ay, ay + dy) / cell);
        const z0 = Math.floor(Math.min(az, az + dz) / cell), z1 = Math.floor(Math.max(az, az + dz) / cell);
        if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 20000) continue;
        const ts = [];
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
          const list = grid.get(`${x},${y},${z}`);
          if (!list) continue;
          for (const id of list) {
            if (id === a || id === b) continue;
            const v = where.get(id);
            const wx = P[3 * v] - ax, wy = P[3 * v + 1] - ay, wz = P[3 * v + 2] - az;
            const s = (wx * dx + wy * dy + wz * dz) / len2;
            if (s <= 1e-7 || s >= 1 - 1e-7) continue;
            const ex = wx - dx * s, ey = wy - dy * s, ez = wz - dz * s;
            if (ex * ex + ey * ey + ez * ez < tol2) ts.push(s);
          }
        }
        if (ts.length) {
          ts.sort((p, q) => p - q);
          const uniq = ts.filter((s, k) => k === 0 || s - ts[k - 1] > 1e-7);
          splits.set(t, { e, ts: uniq });
          break;
        }
      }
    }
    if (!splits.size) break;
    // Rebuild: split triangles get a fan from the opposite corner, all values interpolated
    const out = names.map(() => []);
    const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
    const newGroups = [];
    const copyVertex = (i) => names.forEach((nm, k) => { const at = g.attributes[nm], s = at.itemSize; for (let c = 0; c < s; c++) out[k].push(at.array[i * s + c]); });
    const lerpVertex = (i, j, s) => names.forEach((nm, k) => {
      const at = g.attributes[nm], sz = at.itemSize;
      const vals = [];
      for (let c = 0; c < sz; c++) vals.push(at.array[i * sz + c] + (at.array[j * sz + c] - at.array[i * sz + c]) * s);
      if (nm === 'normal') { const l = Math.hypot(...vals) || 1; for (let c = 0; c < sz; c++) vals[c] /= l; }
      out[k].push(...vals);
    });
    let written = 0;
    for (const gr of groups) {
      const start = written;
      const end = Math.min(n, gr.start + gr.count);
      for (let t = gr.start; t < end; t += 3) {
        const sp = splits.get(t);
        if (!sp) { copyVertex(t); copyVertex(t + 1); copyVertex(t + 2); written += 3; continue; }
        const i0 = t + sp.e, i1 = t + ((sp.e + 1) % 3), i2 = t + ((sp.e + 2) % 3);
        const stops = [0, ...sp.ts, 1];
        for (let k = 0; k + 1 < stops.length; k++) {
          lerpVertex(i0, i1, stops[k]);
          lerpVertex(i0, i1, stops[k + 1]);
          copyVertex(i2);
          written += 3;
        }
      }
      newGroups.push({ start, count: written - start, materialIndex: gr.materialIndex });
    }
    const ng = new THREE.BufferGeometry();
    names.forEach((nm, k) => ng.setAttribute(nm, new THREE.Float32BufferAttribute(out[k], g.attributes[nm].itemSize)));
    if (g.groups.length) newGroups.forEach((gr) => ng.addGroup(gr.start, gr.count, gr.materialIndex));
    g = ng;
    changed = true;
  }
  const shortFixed = collapseShortEdges(g);
  if (shortFixed) { g = shortFixed; changed = true; }
  const clean = removeDoubleFaces(g);
  if (clean) { g = clean; changed = true; }
  const fins = removeFins(g);
  if (fins) { g = fins; changed = true; }
  const filled = fillSmallHoles(g);
  if (filled) { g = filled; changed = true; }
  return changed ? g : geo;
}

// Edges shorter than a few tenths of a millimetre: both ends become one point, the
// slivers in between disappear
function collapseShortEdges(g) {
  const P = g.attributes.position.array;
  const n = P.length / 3;
  const diag = diagonal(P);
  const eps2 = Math.max(3e-4, diag * 2e-5) ** 2;
  const ids = weld(P, diag * 2e-6);
  let top = 0;
  for (const x of ids) if (x > top) top = x;
  const parent = new Int32Array(top + 1).map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  let joined = 0;
  for (let t = 0; t < n; t += 3) for (let e = 0; e < 3; e++) {
    const i = t + e, j = t + ((e + 1) % 3);
    const d2 = (P[3 * i] - P[3 * j]) ** 2 + (P[3 * i + 1] - P[3 * j + 1]) ** 2 + (P[3 * i + 2] - P[3 * j + 2]) ** 2;
    if (d2 > 0 && d2 < eps2) { const a = find(ids[i]), b = find(ids[j]); if (a !== b) { parent[a] = b; joined++; } }
  }
  if (!joined) return null;
  const first = new Map();
  for (let i = 0; i < n; i++) { const r = find(ids[i]); if (!first.has(r)) first.set(r, i); }
  const names = Object.keys(g.attributes);
  const out = names.map(() => []);
  const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
  const newGroups = [];
  let written = 0;
  for (const gr of groups) {
    const start = written;
    for (let t = gr.start; t < Math.min(n, gr.start + gr.count); t += 3) {
      const r = [t, t + 1, t + 2].map((i) => find(ids[i]));
      if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) continue;
      for (let v = 0; v < 3; v++) {
        const i = t + v, src = first.get(r[v]);
        names.forEach((nm, k) => {
          const at = g.attributes[nm], s = at.itemSize, from = nm === 'position' ? src : i;
          for (let c = 0; c < s; c++) out[k].push(at.array[from * s + c]);
        });
      }
      written += 3;
    }
    newGroups.push({ start, count: written - start, materialIndex: gr.materialIndex });
  }
  const ng = new THREE.BufferGeometry();
  names.forEach((nm, k) => ng.setAttribute(nm, new THREE.Float32BufferAttribute(out[k], g.attributes[nm].itemSize)));
  if (g.groups.length) newGroups.forEach((gr) => ng.addGroup(gr.start, gr.count, gr.materialIndex));
  return ng;
}

// The same triangle twice (same corners): keep one; facing each other (an inner wall): drop both
function removeDoubleFaces(g) {
  const P = g.attributes.position.array;
  const n = P.length / 3;
  const ids = weld(P, weldStep(diagonal(P)));
  const seen = new Map();
  const drop = new Uint8Array(n / 3);
  for (let t = 0; t < n; t += 3) {
    const a = ids[t], b = ids[t + 1], c = ids[t + 2];
    if (a === b || b === c || a === c) continue;
    const s = [a, b, c].sort((x, y) => x - y);
    const key = s.join(',');
    // orientation: is (a b c) an even turn of the sorted order?
    const even = (a === s[0] && b === s[1]) || (b === s[0] && c === s[1]) || (c === s[0] && a === s[1]);
    const list = seen.get(key);
    if (!list) { seen.set(key, [[t / 3, even]]); continue; }
    const opp = list.findIndex((x) => x[1] !== even);
    if (opp >= 0) { drop[list[opp][0]] = 1; drop[t / 3] = 1; list.splice(opp, 1); } else drop[t / 3] = 1;
  }
  if (!drop.some((x) => x)) return null;
  const names = Object.keys(g.attributes);
  const out = names.map(() => []);
  const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
  const newGroups = [];
  let written = 0;
  for (const gr of groups) {
    const start = written;
    for (let t = gr.start; t < Math.min(n, gr.start + gr.count); t += 3) {
      if (drop[t / 3]) continue;
      for (let i = t; i < t + 3; i++) names.forEach((nm, k) => { const at = g.attributes[nm], s = at.itemSize; for (let c = 0; c < s; c++) out[k].push(at.array[i * s + c]); });
      written += 3;
    }
    newGroups.push({ start, count: written - start, materialIndex: gr.materialIndex });
  }
  const ng = new THREE.BufferGeometry();
  names.forEach((nm, k) => ng.setAttribute(nm, new THREE.Float32BufferAttribute(out[k], g.attributes[nm].itemSize)));
  if (g.groups.length) newGroups.forEach((gr) => ng.addGroup(gr.start, gr.count, gr.materialIndex));
  return ng;
}

// A fin: a face with one edge used by three faces and another used by no other face.
// It sticks out of the surface; without it the edges match again.
function removeFins(g) {
  const P = g.attributes.position.array;
  const n = P.length / 3;
  const ids = weld(P, weldStep(diagonal(P)));
  const cnt = new Map();
  const real = (t) => ids[t] !== ids[t + 1] && ids[t + 1] !== ids[t + 2] && ids[t] !== ids[t + 2];
  const keys = (t) => [edgeKey(ids[t], ids[t + 1]), edgeKey(ids[t + 1], ids[t + 2]), edgeKey(ids[t + 2], ids[t])];
  for (let t = 0; t < n; t += 3) if (real(t)) for (const k of keys(t)) cnt.set(k, (cnt.get(k) || 0) + 1);
  const drop = new Uint8Array(n / 3);
  let found = false;
  for (let t = 0; t < n; t += 3) {
    if (!real(t)) continue;
    const k = keys(t);
    if (!k.some((x) => cnt.get(x) > 2) || !k.some((x) => cnt.get(x) === 1)) continue;
    drop[t / 3] = 1; found = true;
    for (const x of k) cnt.set(x, cnt.get(x) - 1);
  }
  if (!found) return null;
  const names = Object.keys(g.attributes);
  const out = names.map(() => []);
  const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
  const ng = new THREE.BufferGeometry();
  let written = 0;
  for (const gr of groups) {
    const start = written;
    for (let t = gr.start; t < Math.min(n, gr.start + gr.count); t += 3) {
      if (drop[t / 3]) continue;
      for (let i = t; i < t + 3; i++) names.forEach((nm, k) => { const at = g.attributes[nm], s = at.itemSize; for (let c = 0; c < s; c++) out[k].push(at.array[i * s + c]); });
      written += 3;
    }
    if (g.groups.length) ng.addGroup(start, written - start, gr.materialIndex);
  }
  names.forEach((nm, k) => ng.setAttribute(nm, new THREE.Float32BufferAttribute(out[k], g.attributes[nm].itemSize)));
  return ng;
}

// Tiny holes that are left (slivers, rounding): fill each loop of open edges with triangles
function fillSmallHoles(g, maxLoop = 400) {
  const P = g.attributes.position.array;
  const n = P.length / 3;
  // the same welding as the check (0.1 mm), so only holes that really stay open are filled
  const ids = weld(P, weldStep(diagonal(P)));
  const cnt = new Map();
  for (let t = 0; t < n; t += 3) for (let e = 0; e < 3; e++) {
    const a = ids[t + e], b = ids[t + ((e + 1) % 3)];
    if (a !== b && ids[t] !== ids[t + 1] && ids[t + 1] !== ids[t + 2] && ids[t] !== ids[t + 2]) cnt.set(edgeKey(a, b), (cnt.get(edgeKey(a, b)) || 0) + 1);
  }
  // open edge a→b (only one face); a hole is walked the other way round (b→a)
  const next = new Map(), rep = new Map(), groupOf = new Map(), bad = new Set();
  const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
  const grAt = (i) => groups.findIndex((gr) => i >= gr.start && i < gr.start + gr.count);
  for (let t = 0; t < n; t += 3) for (let e = 0; e < 3; e++) {
    const i = t + e, j = t + ((e + 1) % 3), a = ids[i], b = ids[j];
    if (a === b || cnt.get(edgeKey(a, b)) !== 1) continue;
    if (next.has(b)) bad.add(b);
    next.set(b, a);
    rep.set(a, i); rep.set(b, j);
    if (!groupOf.has(b)) groupOf.set(b, grAt(t));
  }
  if (!next.size) return null;
  const used = new Set(), tris = [];
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = [start];
    let v = next.get(start), ok = false;
    while (v !== undefined && loop.length <= maxLoop) {
      if (v === start) { ok = true; break; }
      if (loop.includes(v)) break;
      loop.push(v);
      v = next.get(v);
    }
    loop.forEach((x) => used.add(x));
    if (!ok || loop.length < 3 || loop.some((x) => bad.has(x))) continue;
    // the fan's inner edges must not exist yet, or they would get a third face
    let clash = false;
    for (let k = 2; k + 1 < loop.length; k++) if (cnt.has(edgeKey(loop[0], loop[k]))) clash = true;
    if (clash) continue;
    for (let k = 1; k + 1 < loop.length; k++) tris.push({ vs: [loop[0], loop[k], loop[k + 1]], gr: groupOf.get(loop[0]) });
  }
  if (!tris.length) return null;
  // Append the new triangles at the end of their material group
  const names = Object.keys(g.attributes);
  const out = names.map(() => []);
  const newGroups = [];
  let written = 0;
  const copy = (i) => names.forEach((nm, k) => { const at = g.attributes[nm], s = at.itemSize; for (let c = 0; c < s; c++) out[k].push(at.array[i * s + c]); });
  groups.forEach((gr, gi) => {
    const start = written;
    for (let i = gr.start; i < Math.min(n, gr.start + gr.count); i++) { copy(i); written++; }
    for (const tr of tris) if ((tr.gr < 0 ? 0 : tr.gr) === gi) for (const v of tr.vs) { copy(rep.get(v)); written++; }
    newGroups.push({ start, count: written - start, materialIndex: gr.materialIndex });
  });
  const ng = new THREE.BufferGeometry();
  names.forEach((nm, k) => ng.setAttribute(nm, new THREE.Float32BufferAttribute(out[k], g.attributes[nm].itemSize)));
  if (g.groups.length) newGroups.forEach((gr) => ng.addGroup(gr.start, gr.count, gr.materialIndex));
  return ng;
}

export function splitNonManifold(geo) {
  if (!geo.index) return geo;
  const idx = Array.from(geo.index.array);
  const outIdx = idx.slice();
  const T = idx.length / 3;
  const faces = new Map();
  for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
    const k = edgeKey(idx[3 * t + e], idx[3 * t + (e + 1) % 3]);
    if (!faces.has(k)) faces.set(k, []);
    faces.get(k).push(t);
  }
  let bad = false;
  for (const f of faces.values()) if (f.length > 2) { bad = true; break; }
  if (!bad) return fillSmallHoles(geo.toNonIndexed()) || geo;
  // faces around every vertex
  const around = new Map();
  for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
    const v = idx[3 * t + e];
    if (!around.has(v)) around.set(v, []);
    around.get(v).push(t);
  }
  const names = Object.keys(geo.attributes);
  const extra = names.map(() => []);
  const moves = [];
  let next = geo.attributes.position.count;
  for (const [v, list] of around) {
    if (list.length < 2) continue;
    // join faces that share a good edge (v, w)
    const parent = new Map(list.map((t) => [t, t]));
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    for (const t of list) for (let e = 0; e < 3; e++) {
      const a = idx[3 * t + e], b = idx[3 * t + (e + 1) % 3];
      if (a !== v && b !== v) continue;
      const f = faces.get(edgeKey(a, b));
      if (f.length !== 2) continue;
      const [p, q] = f;
      if (parent.has(p) && parent.has(q)) parent.set(find(p), find(q));
    }
    const roots = [...new Set(list.map(find))];
    if (roots.length < 2) continue;
    // every sheet gets its own copy, moved a tiny bit into its own sheet so they really part
    const P = geo.attributes.position.array;
    const toward = (r) => {
      let cx = 0, cy = 0, cz = 0, m = 0;
      for (const t of list) if (find(t) === r) for (let e = 0; e < 3; e++) { const w = idx[3 * t + e]; if (w === v) continue; cx += P[3 * w]; cy += P[3 * w + 1]; cz += P[3 * w + 2]; m++; }
      return m ? [cx / m - P[3 * v], cy / m - P[3 * v + 1], cz / m - P[3 * v + 2]] : [0, 0, 0];
    };
    roots.forEach((r, ri) => {
      const d = toward(r);
      let id = v;
      if (ri > 0) {
        id = next++;
        names.forEach((nm, k) => { const at = geo.attributes[nm]; for (let c = 0; c < at.itemSize; c++) extra[k].push(at.array[v * at.itemSize + c]); });
        for (const t of list) if (find(t) === r) for (let e = 0; e < 3; e++) if (idx[3 * t + e] === v) outIdx[3 * t + e] = id;
      }
      moves.push([id, d]);
    });
  }
  const ng = new THREE.BufferGeometry();
  names.forEach((nm, k) => {
    const at = geo.attributes[nm];
    const arr = new Float32Array(at.array.length + extra[k].length);
    arr.set(at.array);
    arr.set(extra[k], at.array.length);
    ng.setAttribute(nm, new THREE.BufferAttribute(arr, at.itemSize));
  });
  const NP = ng.attributes.position.array;
  for (const [id, d] of moves) for (let c = 0; c < 3; c++) NP[3 * id + c] += d[c] * 0.12;
  ng.setIndex(outIdx);
  geo.groups.forEach((gr) => ng.addGroup(gr.start, gr.count, gr.materialIndex));
  // Where two sheets crossed, parting them can leave a tiny hole: close it
  return fillSmallHoles(ng.toNonIndexed()) || ng;
}

// Open and broken edges of one geometry (positions welded)
export function edgeReport(geo, matrix = null) {
  const pos = geo.attributes.position;
  const P = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); if (matrix) v.applyMatrix4(matrix); P[3 * i] = v.x; P[3 * i + 1] = v.y; P[3 * i + 2] = v.z; }
  const ids = weld(P, 1e-4);
  const index = geo.index;
  const n = index ? index.count : pos.count;
  const count = new Map();
  let tris = 0;
  for (let t = 0; t + 2 < n; t += 3) {
    const a = ids[index ? index.getX(t) : t], b = ids[index ? index.getX(t + 1) : t + 1], c = ids[index ? index.getX(t + 2) : t + 2];
    if (a === b || b === c || a === c) continue;
    tris++;
    for (const k of [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)]) count.set(k, (count.get(k) || 0) + 1);
  }
  let open = 0, many = 0;
  for (const c of count.values()) { if (c === 1) open++; else if (c > 2) many++; }
  return { tris, open, many, P };
}
