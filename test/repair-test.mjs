// Cut shapes must be watertight (printable): the same cutting settings as the app, then the repair
import assert from 'node:assert';
import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION, ADDITION, INTERSECTION } from 'three-bvh-csg';
import { fixTJunctions, edgeReport } from '../src/repair.js';

const evaluator = new Evaluator();
evaluator.useGroups = true;
evaluator.useCDTClipping = true;
evaluator.attributes = ['position', 'normal'];
const material = new THREE.MeshStandardMaterial();
const brush = (g) => { g.deleteAttribute('uv'); const b = new Brush(g, material); b.updateMatrixWorld(); return b; };

const cases = {
  'cube and sphere': [() => new THREE.BoxGeometry(1, 1, 1), () => new THREE.SphereGeometry(0.6, 48, 32)],
  'cube and torus': [() => new THREE.BoxGeometry(1, 1, 1), () => new THREE.TorusGeometry(0.6, 0.15, 24, 64)],
  'plate and hole': [() => new THREE.BoxGeometry(4, 0.2, 2), () => new THREE.CylinderGeometry(0.3, 0.3, 2, 40)],
};
for (const [name, [a, b]] of Object.entries(cases)) {
  for (const op of [SUBTRACTION, ADDITION, INTERSECTION]) {
    const result = evaluator.evaluate(brush(a()), brush(b()), op);
    const r = edgeReport(fixTJunctions(result.geometry));
    assert.deepStrictEqual([r.open, r.many], [0, 0], `${name} (operation ${op}): open and broken edges`);
  }
}
console.log('Repair tests passed');
