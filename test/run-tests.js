const fs = require('fs');
const path = require('path');
// Tests for the Clay language:  node test/run-tests.js
const Clay = require('../clay.js');
const EXAMPLES = require('../examples.js');

let failed = 0;
function check(name, fn) {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function expectError(src, line, part) {
  try { Clay.run(src); } catch (e) {
    assert(e instanceof Clay.ClayError, 'not a ClayError: ' + e.message);
    assert(e.line === line, `line ${e.line} instead of ${line}: ${e.message}`);
    if (part) assert(e.message.includes(part), `message "${e.message}" does not contain "${part}"`);
    return;
  }
  throw new Error('no error for: ' + src);
}
const count = (nodes) => nodes.reduce((n, x) => n + (x.children ? count(x.children) : 1), 0);

console.log('Examples:');
for (const [name, src] of Object.entries(EXAMPLES)) {
  check(name, () => {
    const r = Clay.run(src);
    assert(r.shapes > 0 && count(r.nodes) === r.shapes, 'no shapes');
  });
}

console.log('Language:');
check('cube with position', () => {
  const [n] = Clay.run('cube size 2 at 1 2 3').nodes;
  assert(n.dims.width === 2 && n.position.join() === '1,2,3', JSON.stringify(n));
});
check('color stays until the next one', () => {
  const r = Clay.run('color red\ncube\nsphere\ncolor #00ff00\ncube');
  assert(r.nodes.map((n) => n.color).join() === 'red,red,#00ff00', JSON.stringify(r.nodes.map((n) => n.color)));
});
check('repeat with variable', () => {
  const r = Clay.run('repeat 4 as i\n  cube at (i * 2) 0 0\nend');
  assert(r.nodes.map((n) => n.position[0]).join() === '0,2,4,6', 'wrong positions');
});
check('let and math', () => {
  const r = Clay.run('let a = 2 + 3 * 2\nlet a = a ^ 2\nsphere radius (a / 64)');
  assert(r.nodes[0].dims.radius === 1, 'radius ' + r.nodes[0].dims.radius);
});
check('if / else', () => {
  const r = Clay.run('repeat 4 as i\n  if i % 2 == 0\n    cube\n  else\n    sphere\n  end\nend');
  assert(r.nodes.map((n) => n.shape).join() === 'cube,sphere,cube,sphere', 'wrong');
});
check('define before and after use', () => {
  const r = Clay.run('turm 3 at 1 0 0\ndefine turm h\n  box height h\nend');
  assert(r.nodes[0].type === 'group' && r.nodes[0].children[0].dims.height === 3, 'wrong');
});
check('variable named like a property', () => {
  const r = Clay.run('let hoehe = 3\ncylinder height hoehe');
  assert(r.nodes[0].dims.height === 3, 'wrong');
});
check('rotate with one value turns around y', () => {
  assert(Clay.run('cube rotate 45').nodes[0].rotation.join() === '0,45,0', 'wrong');
});
check('randomness is the same for the same code', () => {
  const a = Clay.run('cube at (random(0, 10)) 0 0').nodes[0].position[0];
  const b = Clay.run('cube at (random(0, 10)) 0 0').nodes[0].position[0];
  assert(a === b, 'unterschiedlich');
});
check('comments and hex colors', () => {
  const r = Clay.run('# Kommentar\ncube color #abc // noch einer');
  assert(r.nodes[0].color === '#abc', r.nodes[0].color);
});

console.log('Complex tools:');
check('subtract with children', () => {
  const [n] = Clay.run('subtract\n  cube size 2\n  sphere\nend').nodes;
  assert(n.type === 'csg' && n.op === 'subtract' && n.children.length === 2 && !n.override, JSON.stringify(n));
});
check('color on a csg block paints everything', () => {
  const [n] = Clay.run('union color red material metal\n  cube\nend').nodes;
  assert(n.override && n.override.color === 'red' && n.override.material === 'metal', JSON.stringify(n.override));
});
check('mirror x z', () => {
  const [n] = Clay.run('mirror x z\n  cube at 1 0 1\nend').nodes;
  assert(n.type === 'mirror' && n.axes.join() === 'true,false,true', JSON.stringify(n.axes));
});
check('lathe with computed points', () => {
  const [n] = Clay.run('lathe\n  repeat 5 as i\n    point (1 + i) i\n  end\nend').nodes;
  assert(n.shape === 'lathe' && n.points.length === 5 && n.points[4].join() === '5,4', JSON.stringify(n.points));
});
check('points from a custom command', () => {
  const [n] = Clay.run('define dreieck s\n  point 0 0\n  point s 0\n  point 0 s\nend\nextrude depth 1\n  dreieck 2\nend').nodes;
  assert(n.points.length === 3 && n.points[1][0] === 2, JSON.stringify(n.points));
});
check('pipe with 3D points', () => {
  const [n] = Clay.run('pipe radius 0.2\n  point 0 0 0\n  point 1 1 1\nend').nodes;
  assert(n.dims.radius === 0.2 && n.points.length === 2, 'wrong');
});
check('text with variable', () => {
  const [n] = Clay.run('let name = "Max"\ntext (name + "!") size 2').nodes;
  assert(n.text === 'Max!' && n.dims.size === 2, JSON.stringify(n));
});
check('rounded edges are clamped', () => {
  const [n] = Clay.run('cube size 1 round 5').nodes;
  assert(n.dims.round < 0.5, String(n.dims.round));
});
check('German keywords', () => {
  const r = Clay.run('minus\n  würfel größe 2 rund 0.2\n  kugel\nende\nspiegle x\n  kugel bei 1 0 0\nende\ndrehform\n  punkt 0 0\n  punkt 1 1\nende');
  assert(r.nodes.map((n) => n.type).join() === 'csg,mirror,shape', 'wrong');
});

console.log('Building faster:');
check('array with rotation and counter', () => {
  const [n] = Clay.run('array 4 rotate 90 at 0 1 0 as k\n  cube at 2 0 0 color hsl(k * 90)\nend').nodes;
  assert(n.type === 'group' && n.children.length === 4, 'copies');
  const c = n.children[3];
  assert(c.rotation[1] === 270 && c.position[1] === 3, JSON.stringify(c));
  assert(c.children[0].color.startsWith('hsl(270'), c.children[0].color);
});
check('lists and wrap-around index', () => {
  const r = Clay.run('let f = ["red", "blue"]\nrepeat 3 as i\n  cube color f[i]\nend');
  assert(r.nodes.map((n) => n.color).join() === 'red,blue,red', JSON.stringify(r.nodes.map((n) => n.color)));
});
check('repeat in list', () => {
  const r = Clay.run('repeat s in [1, 2, 3]\n  cube size s\nend');
  assert(r.nodes.map((n) => n.dims.width).join() === '1,2,3', 'wrong');
});
check('repeat from to step', () => {
  const r = Clay.run('repeat x from 0 to 1 step 0.25\n  cube at x 0 0\nend');
  assert(r.nodes.map((n) => n.position[0]).join() === '0,0.25,0.5,0.75,1', r.nodes.map((n) => n.position[0]).join());
});
check('German loop', () => {
  assert(Clay.run('wiederhole i von 1 bis 3\n  würfel\nende').shapes === 3, 'wrong');
});
check('custom function with recursion', () => {
  const r = Clay.run('fn fak(n) = if(n <= 1, 1, n * fak(n - 1))\ncube size (fak(4) / 12)');
  assert(r.nodes[0].dims.width === 2, String(r.nodes[0].dims.width));
});
check('define with default values', () => {
  const r = Clay.run('define turm h=3 c="red"\n  box height h color c\nend\nturm\nturm 5\nturm 2 "blue"');
  const got = r.nodes.map((n) => n.children[0].dims.height + n.children[0].color).join();
  assert(got === '3red,5red,2blue', got);
});
check('noise, range, len, pick', () => {
  const r = Clay.run('let n = noise(1.5, 2.5)\nlet l = range(5)\ncube size (len(l)) at n 0 0 color (pick(["red"]))');
  const c = r.nodes[0];
  assert(c.dims.width === 5 && c.position[0] > 0 && c.position[0] < 1 && c.color === 'red', JSON.stringify(c));
});

console.log('Figures and details:');
const near = (a, b, eps = 1e-3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < eps);
check('vectors: math and as property values', () => {
  const [n] = Clay.run('let s = vec(1, 2, 3)\ncube at (s + vec(0, 1, 0) * 2) scale (s / 2)').nodes;
  assert(near(n.position, [1, 4, 3]) && near(n.scale, [0.5, 1, 1.5]), JSON.stringify(n));
});
check('vector functions', () => {
  const r = Clay.run('let a = cross(vec(1, 0, 0), vec(0, 1, 0))\nlet b = normalize(vec(3, 0, 4))\nsphere radius (length(vec(3, 4, 0)) + dot(a, b))');
  assert(Math.abs(r.nodes[0].dims.radius - 5.8) < 1e-9, r.nodes[0].dims.radius);
});
check('name and on: placed on the surface', () => {
  const r = Clay.run('sphere radius 1 at 0 2 0 name head\ncube size 0.1 on head at 0 2 5 offset 0.1');
  assert(r.nodes[0].label === 'head' && near(r.nodes[1].position, [0, 2, 1.1]), JSON.stringify(r.nodes[1].position));
});
check('on works through rotated groups', () => {
  const r = Clay.run('group at 1 0 0 rotate 0 90 0\n  sphere radius 1 name "head"\nend\ncube on "head" at 1 0 5');
  assert(near(r.nodes[1].position, [1, 0, 1]), JSON.stringify(r.nodes[1].position));
});
check('aim out points the up axis away from the surface', () => {
  const r = Clay.run('sphere radius 1 name ball\ncone on ball at 5 0 0 aim out');
  const R = Clay.geom.Mat.rot3(r.nodes[1].rotation);
  const up = [R[0][1], R[1][1], R[2][1]], x = [R[0][0], R[1][0], R[2][0]];
  assert(near(r.nodes[1].position, [1, 0, 0]) && near(up, [1, 0, 0]), JSON.stringify(r.nodes[1]));
  // Fixed rule: x stays level (here it points along -z)
  assert(near(x, [0, 0, -1]), JSON.stringify(x));
});
check('surface() and surface_normal()', () => {
  const r = Clay.run('box width 2 height 2 depth 2 at 0 1 0 name b\nlet p = surface("b", vec(1, 0, 0))\nlet n = surface_normal("b", vec(0, 1, 0))\nsphere at p scale (n + 1)');
  assert(near(r.nodes[1].position, [1, 1, 0]) && near(r.nodes[1].scale, [1, 2, 1]), JSON.stringify(r.nodes[1]));
});
check('joint with pose before and after', () => {
  const a = Clay.run('joint elbow at 0 1 0\n  cube\nend\npose elbow rotate -80 0 0').nodes[0];
  const b = Clay.run('pose knee rotate 0 0 20\njoint knee at 0 1 0 rotate 0 0 10\n  cube\nend').nodes[0];
  assert(a.joint === 'elbow' && near(a.rotation, [-80, 0, 0]) && near(b.rotation, [0, 0, 30]), JSON.stringify([a.rotation, b.rotation]));
});
check('smooth, deform and loft blocks', () => {
  const r = Clay.run('smooth 0.2 detail 40\n  sphere\n  sphere at 0.6 0 0\nend\nbend 30 taper 0.5\n  box height 3\nend\nloft caps 0\n  ellipse 1 0.8\n  rect 1 1 round 0.2 at 0 1 0\nend');
  const [sm, de, lo] = r.nodes;
  assert(sm.type === 'smooth' && sm.k === 0.2 && sm.detail === 40, 'smooth');
  assert(de.type === 'deform' && de.bend === 30 && de.taper === 0.5 && de.twist === 0, 'deform');
  assert(lo.shape === 'loft' && lo.sections.length === 2 && lo.dims.caps === 0, 'loft');
});
check('pipe with radius per point and flat profile', () => {
  const [n] = Clay.run('pipe profile 0.1 0.01 facing 0 0 1\n  point 0 0 0 radius 0.1\n  point 1 1 0 0.2\n  point 2 0 0\nend').nodes;
  assert(n.points[0][3] === 0.1 && n.points[1][3] === 0.2 && n.points[2].length === 3 && n.dims.profile[1] === 0.01, JSON.stringify(n));
});
check('text align', () => assert(Clay.run('text "Hi" align right').nodes[0].dims.align === 'right', 'align'));
check('editor does not overwrite rotate with aim', () => {
  assert(!Clay.lineProp.editable('cone on head at 1 2 3 aim out', 'rotate') && !Clay.lineProp.editable('cone on head at 1 2 3', 'at'), 'editable');
});
check('unknown part name', () => expectError('cube on nose', 1, 'no part named "nose"'));
check('loft needs two sections', () => expectError('loft\n  ellipse 1 1\nend', 1, 'at least 2 sections'));
check('ellipse outside loft', () => expectError('ellipse 1 1', 1, 'only works inside "loft"'));
check('aim out without on', () => expectError('cone aim out', 1, 'together with "on"'));

console.log('Templates (Shift+A):');
for (const t of require('../templates.js')) {
  check(t.name, () => {
    const r = Clay.run(t.code.replace(/\{x\}/g, '-1.5').replace(/\{z\}/g, '2'));
    assert(r.shapes > 0, 'no shapes');
  });
}

console.log('Editing code from the mouse:');
check('replace at, comment stays', () => {
  const out = Clay.lineProp.set('  cube size 2 at 0 1 0 color red  // Haus', 'at', ['1.5', '1', '-2']);
  assert(out === '  cube size 2 at 1.5 1 -2 color red  // Haus', out);
});
check('append missing property', () => {
  const out = Clay.lineProp.set('sphere radius 1', 'rotate', ['0', '45', '0']);
  assert(out === 'sphere radius 1 rotate 0 45 0', out);
});
check('German words and text', () => {
  const out = Clay.lineProp.set('text "at 1 2 3" bei 0 0 0', 'at', ['4', '5', '6']);
  assert(out === 'text "at 1 2 3" bei 4 5 6', out);
});
check('math is not overwritten', () => {
  assert(!Clay.lineProp.editable('cube at (i * 2) 0 0', 'at'), 'at with math');
  assert(Clay.lineProp.editable('cube at (i * 2) 0 0', 'scale'), 'scale missing');
  assert(Clay.lineProp.editable('cube at -1 .5 2', 'at'), 'numbers');
});
check('replace rotate with one value', () => {
  const out = Clay.lineProp.set('box rotate 30 color blue', 'rotate', ['10', '20', '30']);
  assert(out === 'box rotate 10 20 30 color blue', out);
  assert(Clay.run(out).nodes[0].rotation.join() === '10,20,30', 'does not run');
});

console.log('Error messages:');
check('list instead of number', () => expectError('let l = [1, 2]\ncube size (round(l))', 2, 'list'));
check('unknown custom function', () => expectError('fn hoch(x) = x * x\ncube size (hohc(2))', 2, 'hoch'));
check('define without required value', () => expectError('define t h\n  cube\nend\nt', 4, 'at least 1'));
check('subtract with only one shape', () => expectError('subtract\n  cube\nend', 1, 'at least 2'));
check('shape inside lathe', () => expectError('lathe\n  point 0 0\n  cube\nend', 3, 'point'));
check('point outside', () => expectError('point 1 2', 1, 'lathe'));
check('wrong number of values for point', () => expectError('pipe\n  point 1 2\nend', 2, 'x y z'));
check('too few points', () => expectError('extrude\n  point 0 0\n  point 1 0\nend', 1, 'at least 3'));
check('mirror without axis', () => expectError('mirror\n  cube\nend', 1, 'mirror x'));
check('text without content', () => expectError('text size 2', 1, 'Which text'));
check('typo in command', () => expectError('cube\nsphre radius 1', 2, 'sphere'));
check('missing end', () => expectError('repeat 3\n  cube', 1, 'end'));
check('extra end', () => expectError('cube\nend', 2));
check('unknown variable', () => expectError('cube size x', 1, 'variable'));
check('too few values for at', () => expectError('cube at 1 2', 1, '3 values'));
check('unknown color', () => expectError('color blau\ncolor bluu', 2, 'Did you mean "blue"'));
check('wrong property', () => expectError('sphere width 2', 1, "doesn't work here"));
check('error in define shows line in define', () => expectError('define a\n  cube size 0\nend\na', 2, 'greater than 0'));
check('endless recursion', () => expectError('define a\n  a\nend\na', 2, 'too many times'));

console.log('Big scenes (1.0.4):');
const findKind = (nodes, type) => nodes.flatMap((x) => (x.type === type ? [x] : []).concat(x.children ? findKind(x.children, type) : []));
check('every ready-made part runs', () => {
  for (const name of Object.keys(Clay.LIBRARY)) {
    const r = Clay.run('use ' + name);
    assert(r.shapes > 0, name + ' has no shapes');
  }
});
check('use with values by name', () => {
  const a = Clay.run('use wheel spokes 4').shapes;
  const b = Clay.run('use wheel spokes 10').shapes;
  assert(b > a, a + ' vs ' + b);
});
check('use: unknown part', () => expectError('use wheeel', 1, 'wheel'));
check('use with own define and German', () => {
  const r = Clay.run('define box2 w=1\n  box width w\nend\nnimm box2 w 3');
  assert(r.shapes === 1 && r.nodes[0].children[0].dims.width === 3, JSON.stringify(r.nodes[0]));
});
check('scatter on a surface', () => {
  const r = Clay.run('plane size 10 name "g"\nscatter 25 on "g" top\n  cube size 0.2\nend');
  assert(r.shapes === 26, r.shapes);
  const ys = findKind(r.nodes, 'shape').filter((x) => x.shape === 'cube').length;
  assert(ys === 25, ys);
});
check('scatter area is the same every run', () => {
  const src = 'scatter 5 area 4 4 seed 3\n  sphere radius 0.1\nend';
  assert(JSON.stringify(Clay.run(src).nodes) === JSON.stringify(Clay.run(src).nodes), 'random');
});
check('along a curve', () => {
  const r = Clay.run('let p = [vec(0, 0, 0), vec(5, 0, 0)]\nalong p 6 as i\n  cube size 0.1\nend');
  assert(r.shapes === 6, r.shapes);
});
check('curve gives evenly spaced points', () => {
  const r = Clay.run('let p = [vec(0, 0, 0), vec(2, 0, 0), vec(4, 0, 0)]\nlet c = curve(p, 5)\ncube size 0.1 at (c[2][0]) 0 0');
  assert(Math.abs(r.nodes[0].position[0] - 2) < 0.01, r.nodes[0].position);
});
check('pipe through curve points', () => {
  const r = Clay.run('let p = [vec(0, 0, 0), vec(1, 1, 0), vec(2, 0, 1)]\npipe radius 0.1\n  point curve(p, 20)\nend');
  assert(r.nodes[0].points.length === 20, r.nodes[0].points.length);
});
check('param with slider and override', () => {
  const r = Clay.run('param h 2 from 1 to 5\ncube size h');
  assert(r.params.length === 1 && r.params[0].min === 1 && r.params[0].max === 5, JSON.stringify(r.params));
  assert(Clay.run('param h 2 from 1 to 5\ncube size h', { params: { h: 4 } }).nodes[0].dims.width === 4, 'override');
});
check('bevel, shell and subdivide blocks', () => {
  assert(Clay.run('bevel 0.1\n  cube\nend').nodes[0].type === 'smooth', 'bevel');
  assert(Clay.run('shell 0.1\n  sphere\nend').nodes[0].shell === 0.1, 'shell');
  assert(Clay.run('subdivide 2\n  cube\nend').nodes[0].type === 'subdivide', 'subdivide');
});
check('bevel rounds the corner', () => {
  const n = Clay.run('bevel 0.2\n  cube size 2\nend').nodes[0];
  assert(Clay.geom.smoothField(n, [1, 1, 1]) > 0.02, 'corner still sharp');
  assert(Math.abs(Clay.geom.smoothField(n, [1, 0, 0])) < 0.05, 'face moved');
});
check('shell is hollow', () => {
  const n = Clay.run('shell 0.1\n  sphere radius 1\nend').nodes[0];
  assert(Clay.geom.smoothField(n, [0, 0, 0]) > 0, 'center is solid');
  assert(Clay.geom.smoothField(n, [0.95, 0, 0]) < 0, 'wall missing');
});
check('subdivide level too high', () => expectError('subdivide 9\n  cube\nend', 1));
check('autoClose adds missing ends', () => {
  const out = Clay.autoClose('group\n  repeat 3\n    cube');
  assert(Clay.run(out).shapes === 3, out);
});

console.log('Surfaces and placing (1.0.5):');
const flatLoft = (() => {
  let src = 'loft name "body"\n';
  for (let z = -8; z <= 8; z += 2) src += `  rect 2 0.4 round 0.1 at 0 0 ${z} rotate 90 0 0\n`;
  return src + 'end\n';
})();
const placed = (src) => { const r = Clay.run(src); return { pos: r.nodes[r.nodes.length - 1].position, rot: r.nodes[r.nodes.length - 1].rotation, warnings: r.warnings }; };
check('on a flat loft: top', () => { const p = placed(flatLoft + 'sphere on "body" at 0 5 0').pos; assert(near(p, [0, 0.2, 0], 0.01), p); });
check('on a flat loft: side', () => { const p = placed(flatLoft + 'sphere on "body" at 5 0 0').pos; assert(near(p, [1, 0, 0], 0.01), p); });
check('on a flat loft: ends', () => {
  const a = placed(flatLoft + 'sphere on "body" at 0 0 -12').pos;
  const b = placed(flatLoft + 'sphere on "body" at 0 0 12').pos;
  assert(near(a, [0, 0, -8], 0.01) && near(b, [0, 0, 8], 0.01), JSON.stringify([a, b]));
});
check('on finds the surface without a warning', () => { assert(!placed(flatLoft + 'sphere on "body" at 0.9 0.5 7.9').warnings.length, 'warning'); });
check('on warns when there is no surface', () => {
  const w = placed('subtract name "gone"\n  sphere radius 1\n  sphere radius 2\nend\ncube size 0.1 on "gone" at 3 0 0').warnings;
  assert(w.length === 1 && w[0].line === 5 && /could not find the surface/.test(w[0].message), JSON.stringify(w));
});
check('loft caps round keeps the length and rounds the edge', () => {
  const r = Clay.run('loft name "b" caps round 0.1\n  rect 2 0.4 at 0 0 -2 rotate 90 0 0\n  rect 2 0.4 at 0 0 2 rotate 90 0 0\nend');
  const f = Clay.geom.loftField(r.nodes[0]);
  assert(Math.abs(f([0, 0, -2])) < 0.01, 'end moved: ' + f([0, 0, -2]));
  assert(f([1, 0.2, -2]) > 0.02, 'corner still sharp: ' + f([1, 0.2, -2]));
});
check('section crease makes a sharp edge', () => {
  const src = (c) => `loft\n  ellipse 1 1 at 0 0 0\n  ellipse 2 2 at 0 1 0 ${c}\n  ellipse 1 1 at 0 2 0\nend`;
  const a = Clay.geom.loftRings(Clay.run(src('')).nodes[0]), b = Clay.geom.loftRings(Clay.run(src('crease')).nodes[0]);
  // Just below the middle the creased loft is still narrower (straight line instead of a bulge)
  assert(b[5][0][0] < a[5][0][0] - 0.01, a[5][0][0] + ' / ' + b[5][0][0]);
});
check('gem and flat pipe are measured by their real shape', () => {
  const g = placed('gem radius 1 name "g"\nsphere radius 0.01 on "g" at 0 5 0').pos;
  assert(g[1] < 0.95 && g[1] > 0.7, 'gem ' + g);
  const p = placed('pipe profile 1 0.1 facing 0 1 0 name "strap"\n  point 0 0 -2\n  point 0 0 2\nend\nsphere radius 0.01 on "strap" at 0 3 0').pos;
  assert(Math.abs(p[1] - 0.05) < 0.01, 'strap ' + p);
});
check('aim out along sets the x axis', () => {
  const r = placed('sphere radius 1 name "s"\nbox on "s" at 5 0 0 aim out along 0 0 1');
  const R = Clay.geom.Mat.rot3(r.rot);
  assert(near([R[0][1], R[1][1], R[2][1]], [1, 0, 0]) && near([R[0][0], R[1][0], R[2][0]], [0, 0, 1]), JSON.stringify(r.rot));
});
check('text facing lies flat', () => {
  const R = Clay.geom.Mat.rot3(Clay.run('text "7" facing 0 1 0').nodes[0].rotation);
  assert(near([R[0][2], R[1][2], R[2][2]], [0, 1, 0]) && near([R[0][0], R[1][0], R[2][0]], [1, 0, 0]), JSON.stringify(R));
});
check('hex colors as values', () => {
  const r = Clay.run('let paint = #e8740c\nlet list = [#ff0000, "blue"]\ncube color paint\nsphere color (list[0])');
  assert(r.nodes[0].color === '#e8740c' && r.nodes[1].color === '#ff0000', JSON.stringify(r.nodes.map((n) => n.color)));
});
check('variable with a color name gives a warning', () => {
  const w = Clay.run('let orange = 2\ncube size orange').warnings;
  assert(w.length === 1 && /color name/.test(w[0].message), JSON.stringify(w));
});
check('define inside another block: clear message', () => expectError('repeat 2\n  spring\nend\nrepeat 1\n  define spring\n    cube\n  end\nend', 2, 'inside another block'));
check('wheel with tread, style and brake', () => {
  const plain = Clay.run('use wheel').shapes;
  assert(Clay.run('use wheel style "y" tread 30 brake 1').shapes > plain + 30, 'not more parts');
  assert(Clay.run('use wheel style "disc"').shapes > 0, 'disc');
});

console.log('Textures (1.0.6):');
check('texture on a shape', () => {
  const n = Clay.run('cube texture brick 0.5').nodes[0];
  assert(n.texture.name === 'brick' && n.texture.size === 0.5 && n.texture.color2, JSON.stringify(n.texture));
});
check('texture alone applies to the following shapes, none ends it', () => {
  const r = Clay.run('texture holz\ncube\nsphere\ntexture none\ncylinder');
  assert(r.nodes[0].texture.name === 'wood' && r.nodes[1].texture.name === 'wood' && r.nodes[2].texture === null, JSON.stringify(r.nodes.map((n) => n.texture)));
});
check('texture with second color', () => {
  const t = Clay.run('let bg = #ffffff\ncube texture checker 1 bg').nodes[0].texture;
  assert(t.color2 === '#ffffff' && t.size === 1, JSON.stringify(t));
});
check('texture default size per pattern', () => assert(Clay.run('cube texture carbon').nodes[0].texture.size === 0.5));
check('picture texture', () => {
  const t = Clay.run('cube texture "C:/tex/wood.jpg" 2').nodes[0].texture;
  assert(t.image === 'C:/tex/wood.jpg' && t.size === 2, JSON.stringify(t));
});
check('texture on smooth and subtract', () => {
  const r = Clay.run('smooth 0.1 texture stone\n  sphere\nend\nsubtract\n  cube texture brick\n  sphere\nend');
  assert(r.nodes[0].texture.name === 'stone' && r.nodes[1].children[0].texture.name === 'brick', 'missing');
});
check('unknown texture', () => expectError('cube texture woood', 1, 'Did you mean "wood"'));
check('tile size must be positive', () => expectError('cube texture brick 0', 1, 'greater than 0'));
check('texture can be changed in a line', () => {
  assert(Clay.lineProp.editable('cube texture brick 0.5', 'texture'), 'not editable');
  assert(Clay.lineProp.set('cube texture brick 0.5', 'texture', ['wood']) === 'cube texture wood', 'set');
});

console.log('Sculpting (1.0.7):');
const sculptField = (strokes) => {
  const n = Clay.run('sculpt\n  sphere radius 1\n' + strokes + 'end').nodes[0];
  return (p) => Clay.geom.smoothField(n, p);
};
check('sculpt block melts its parts and keeps strokes', () => {
  const n = Clay.run('sculpt\n  sphere radius 1\n  stroke draw 0.3 0.1 at 0 1 0\nend').nodes[0];
  assert(n.type === 'smooth' && n.sculpt && n.strokes.length === 1 && n.detail === 100, JSON.stringify(n.strokes));
});
check('draw builds up, carve digs in', () => {
  const up = sculptField('  stroke draw 0.3 0.1 at 0 1 0\n'), down = sculptField('  stroke carve 0.3 0.1 at 0 1 0\n');
  assert(up([0, 1.08, 0]) < 0, 'draw: ' + up([0, 1.08, 0]));
  assert(down([0, 0.92, 0]) > 0, 'carve: ' + down([0, 0.92, 0]));
});
check('draw along a path makes a ridge', () => {
  const f = sculptField('  stroke draw 0.2 0.1 at 0 1 0  0.5 0.866 0\n');
  const mid = [0.25 * 1.06, 0.968 * 1.06, 0];
  assert(f(mid) < 0, 'middle of the path not raised: ' + f(mid));
});
check('grab pulls without tearing', () => {
  const f = sculptField('  stroke grab 0.5 by 0 0.6 0 at 0 1 0\n');
  for (const y of [1.1, 1.3, 1.5]) assert(f([0, y, 0]) < 0, 'gap at y ' + y + ': ' + f([0, y, 0]));
  assert(f([0, 1.75, 0]) > 0, 'pulled too far');
});
check('flatten makes a flat side', () => {
  const f = sculptField('  stroke flatten 0.8 1 normal 0 -1 0 at 0 -0.8 0\n');
  assert(Math.abs(f([0, -0.8, 0])) < 0.02 && f([0, -0.9, 0]) > 0, f([0, -0.8, 0]) + ' / ' + f([0, -0.9, 0]));
});
check('smooth evens out a dent', () => {
  const dent = sculptField('  stroke carve 0.2 0.1 at 0 1 0\n');
  const fixed = sculptField('  stroke carve 0.2 0.1 at 0 1 0\n  stroke smooth 0.4 1 at 0 1 0\n');
  assert(fixed([0, 0.95, 0]) < dent([0, 0.95, 0]), dent([0, 0.95, 0]) + ' -> ' + fixed([0, 0.95, 0]));
});
check('stroke outside sculpt', () => expectError('stroke draw 0.2 at 0 0 0', 1, 'inside a  sculpt'));
check('unknown brush', () => expectError('sculpt\n  sphere\n  stroke paint 0.2 at 0 0 0\nend', 3, 'Brushes: draw'));
check('grab needs by', () => expectError('sculpt\n  sphere\n  stroke grab 0.2 at 0 0 0\nend', 3, 'how far to pull'));
check('German words', () => {
  const n = Clay.run('formen\n  kugel\n  strich graben 0.2 at 0 1 0\nend').nodes[0];
  assert(n.sculpt && n.strokes[0].type === 'carve', 'not parsed');
});

console.log('Photo textures (1.0.9):');
check('photo textures resolve with their default size', () => {
  Clay.setPhotoTextures([['oak_floor', 1.7], ['red_brick', 1]]);
  const a = Clay.run('cube texture oak_floor').nodes[0].texture;
  const b = Clay.run('texture red_brick 0.5\ncube').nodes[0].texture;
  assert(a.photo === 'oak_floor' && a.size === 1.7 && b.photo === 'red_brick' && b.size === 0.5, JSON.stringify([a, b]));
});
check('photo textures take no second color', () => expectError('cube texture red_brick 1 red', 1, 'own colors'));
check('unknown texture suggests photos', () => expectError('cube texture oak_flor', 1, 'oak_floor'));
check('pack catalog matches the app pin', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'texture-pack.js'), 'utf8');
  const pin = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'electron', 'texture-pack.json'), 'utf8'));
  assert(src.includes(pin.sha256) && src.includes(pin.url) && src.includes(String(pin.bytes)), 'renderer and main process pins differ');
  const names = [...src.matchAll(/\['([a-z_]+)', '/g)].map((m) => m[1]);
  assert(names.length >= 30 && new Set(names).size === names.length, 'names: ' + names.length);
  for (const n of names) assert(/^[a-z]+(_[a-z]+)*$/.test(n), 'bad name ' + n);
});
Clay.setPhotoTextures([]);

console.log('Sculta addon block (1.1.0):');
check('sculta block keeps its code as text', () => {
  const n = Clay.run('let w = 3\nsculta "case" at 0 1 0 color red\n  # note\n  body = box({w}, 2, 0.4) | bevel(vertical, 0.2)\n  x = 7 // 2\nend\ncube').nodes[0];
  assert(n.type === 'sculta' && n.label === 'case' && n.color === 'red' && n.position[1] === 1, JSON.stringify(n));
  assert(n.code.includes('box(3, 2, 0.4)') && n.code.includes('7 // 2') && n.code.includes('# note'), n.code);
});
check('sculta vector values become tuples', () => {
  const n = Clay.run('let p = [1, 2, 3]\nsculta\n  a = box(1,1,1) | move{p}\nend').nodes[0];
  assert(n.code.includes('move(1, 2, 3)'), n.code);
});
check('sculta end stands alone', () => expectError('sculta\n  a = box(1,1,1)\nend at 1 0 0', 3, 'after "end"'));
check('sculta needs end', () => expectError('sculta\n  a = box(1,1,1)', 1, 'needs an "end"'));
check('sculta block may not be empty', () => expectError('sculta\nend', 1, 'empty'));
check('sculta not inside smooth', () => expectError('smooth\n  sculta\n    a = box(1,1,1)\n  end\nend', 1, "can't be inside"));
check('sculta inside subtract', () => {
  const n = Clay.run('subtract\n  cube size 2\n  sculta\n    a = cyl(0.3, 3)\n  end\nend').nodes[0];
  assert(n.children[1].type === 'sculta', 'missing');
});
check('autoClose skips sculta lines', () => {
  const out = Clay.autoClose('group\n  sculta\n    a = box(1,1,1) | mirror(x)');
  const r = Clay.run(out);
  assert(r.nodes[0].children[0].type === 'sculta', out);
});

console.log('Shorter code and animals (1.1.3):');
const firstShape = (code) => { const out = []; const walk = (l) => l.forEach((n) => { if (n.type === 'shape') out.push(n); if (n.children) walk(n.children); }); walk(Clay.run(code).nodes); return out[0]; };
check('short sizes', () => {
  assert(JSON.stringify(firstShape('cube 2').dims) === '{"width":2,"height":2,"depth":2}', 'cube');
  assert(JSON.stringify(firstShape('box 2 1 3').dims) === '{"width":2,"height":1,"depth":3}', 'box');
  assert(firstShape('sphere 0.5').dims.radius === 0.5, 'sphere');
  const c = firstShape('cylinder 0.3 2 at 1 0 0').dims;
  assert(c.radius === 0.3 && c.height === 2, 'cylinder');
  assert(firstShape('let r = 2\nsphere r').dims.radius === 2, 'variable');
  assert(firstShape('box width 2 height 1').dims.width === 2, 'long form still works');
});
check('short sizes: wrong count', () => expectError('cube 2 3', 1, 'cube 2 1 3'));
check('short sizes: typo still gets a hint', () => expectError('sphere raduis 2', 1, 'radius'));
check('ground puts shapes on the floor', () => {
  assert(firstShape('cube 2 ground').position[1] === 1, 'cube');
  assert(firstShape('sphere 0.5 ground at 0 2 0').position[1] === 2.5, 'sphere on 2');
  assert(Math.abs(firstShape('box 2 1 3 rotate 0 0 90 ground').position[1] - 1) < 1e-9, 'turned box');
  assert(firstShape('würfel 2 boden').position[1] === 1, 'German');
});
check('ground and on do not mix', () => expectError('sphere 1 on "x" ground', 1, "don't go together"));
check('own commands take values by name', () => {
  const r = Clay.run('define tower h=3 c="gray"\n  cylinder radius 0.5 height h color c\nend\ntower c red h 4\ntower 2 "blue"\ntower c #ff8800');
  const shapes = r.nodes.map((g) => g.children[0]);
  assert(shapes[0].dims.height === 4 && shapes[0].color === 'red', JSON.stringify(shapes[0]));
  assert(shapes[1].dims.height === 2 && shapes[1].color === 'blue', 'in order');
  assert(shapes[2].color === '#ff8800', 'hex without quotes');
});
check('too many values for an own command', () => expectError('define t h\n  cube h\nend\nt 1 2', 4, 'got more'));
check('ready-made parts work without use', () => {
  assert(Clay.run('tree height 3').shapes === Clay.run('use tree height 3').shapes, 'same');
  expectError('dragno', 1, 'Did you mean "dragon"');
});
check('animals in one line', () => {
  for (const a of ['dragon', 'dog', 'cat', 'horse', 'animal', 'person', 'bird', 'fish', 'snake', 'spider', 'car', 'airplane', 'boat', 'flower', 'cactus']) {
    const r = Clay.run(a);
    assert(r.shapes >= 4, a + ' has ' + r.shapes + ' shapes');
  }
  const r = Clay.run('dragon size 0.5 skin red wings 80 at 3 0 0');
  assert(r.nodes[0].position[0] === 3, 'at');
  expectError('dog sice 2', 1, 'Did you mean "size"');
});
check('ellipsoid', () => {
  const n = firstShape('ellipsoid 0.3 0.4 0.6 at 0 1 0');
  assert(n.shape === 'sphere' && n.scale.join() === '0.3,0.4,0.6', JSON.stringify(n.scale));
  assert(firstShape('ellipsoid 0.5 ground').position[1] === 0.5, 'ground');
  expectError('ellipsoid 1 2', 1, 'ellipsoid 0.3 0.4 0.6');
});
check('values by name after at', () => {
  const r = Clay.run('flower at 1 0 0 height 0.3 petals white');
  assert(r.nodes[0].position[0] === 1, 'at');
  expectError('flower at 1 0 0 hight 2', 1, 'Did you mean');
});
check('membrane, displace and wide limbs', () => {
  const [m] = Clay.run('membrane sag 0.1 scallop 0.2\n  point 0 0 0\n  point 1 0 0\n  point 1 1 0 0\n  point 0 1 0\nend').nodes;
  assert(m.shape === 'membrane' && m.points.length === 4 && m.dims.sag === 0.1, JSON.stringify(m.dims));
  const mesh = Clay.geom.membraneMesh(m);
  assert(mesh.idx.length > 300 && mesh.idx.every((i) => i < mesh.pos.length / 3), 'mesh');
  assert(Math.abs(Clay.geom.sdfNode(m, [0.5, 0.5, 0.1])) < 0.02, 'the middle bulges by sag');
  expectError('membrane\n  point 0 0 0\n  point 1 0 0\nend', 1, 'at least 3');
  expectError('smooth\n  membrane\n    point 0 0 0\n    point 1 0 0\n    point 0 1 0\n  end\nend', 1, "can't be inside");
  const [s] = Clay.run('smooth 0.05 displace 0.01 0.1 scales\n  sphere 1\nend').nodes;
  assert(s.displace && s.displace.pattern === 'scales', 'displace');
  expectError('smooth 0.05 displace 0.01 0.1 schupen\n  sphere 1\nend', 1, 'schuppen');
  const [l] = Clay.run('limb from 0 0 0 to 1 0 0 radius 0.2 wide 2').nodes;
  assert(l.wide && l.wide[0] === 2, 'wide');
  assert(Math.abs(Clay.geom.sdfNode(l, [0.5, 0, 0.4])) < 1e-6 && Math.abs(Clay.geom.sdfNode(l, [0.5, 0.2, 0])) < 1e-6, 'oval cross-section');
  assert(Clay.geom.sdfNode(l, [1.5, 0, 0]) > 0.2, 'ends are closed');
  assert(Clay.run('sweep from 0 0 0 to 1 0 0 radius 0.1').nodes[0].limb, 'sweep = limb');
});
check('mesh, onto, material values and light', () => {
  const cube = 'mesh\n' + [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]].map((p) => '  vertex ' + p.join(' ')).join('\n') +
    '\n  face 1 2 3 4\n  face 5 8 7 6\n  face 1 5 6 2\n  face 2 6 7 3\n  face 3 7 8 4\n  face 4 8 5 1\nend';
  const [m] = Clay.run(cube).nodes;
  assert(m.shape === 'mesh' && m.points.length === 8 && m.faces.length === 12 && m.closed, 'closed cube with 12 triangles');
  // turned outwards: the signed volume is +1, also when all faces were written the wrong way round
  const volume = (n) => n.faces.reduce((s, [a, b, c]) => { const [p, q, r] = [n.points[a], n.points[b], n.points[c]]; return s + (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6; }, 0);
  assert(Math.abs(volume(m) - 1) < 1e-9, 'faces point outwards, volume ' + volume(m));
  assert(Clay.geom.sdfNode(m, [0.5, 0.5, 0.5]) < 0 && Clay.geom.sdfNode(m, [2, 0.5, 0.5]) > 0.9, 'inside / outside');
  const flipped = cube.replace(/face (\d+) (\d+) (\d+) (\d+)/g, 'face $4 $3 $2 $1');
  assert(Math.abs(volume(Clay.run(flipped).nodes[0]) - 1) < 1e-9, 'inside-out mesh is turned around');
  expectError('mesh\n  vertex 0 0 0\n  vertex 1 0 0\n  vertex 0 1 0\n  face 1 2 4\nend', 5, 'counted from 1');
  expectError('face 1 2 3', 1, 'only works inside');
  assert(Clay.run('netzform\n  eckpunkt 0 0 0\n  eckpunkt 1 0 0\n  eckpunkt 0 1 0\n  facette 1 2 3\nende').nodes[0].shape === 'mesh', 'German');
  assert(firstShape('fläche 2 2').shape === 'plane', 'fläche is still a plane');

  assert(firstShape('sphere 1 roughness 0.3 metalness 1').material === 'normal|m=1|r=0.3', firstShape('sphere 1 roughness 0.3 metalness 1').material);
  assert(firstShape('box 1 1 1 material shiny gloss 1').material.startsWith('shiny|') , 'gloss on a ready material');
  expectError('sphere 1 roughness 2', 1, '0');

  const nodes = Clay.run('sphere 1 name "ball"\npipe radius 0.02 onto "ball" offset 0.01\n  point 1.2 0 0\n  point 0 1.3 0\n  point -1.1 0.2 0\nend').nodes;
  const pipe = nodes.find((n) => n.shape === 'pipe');
  assert(pipe.points.length > 20, 'the line follows the surface between the points');
  for (const p of pipe.points) assert(Math.abs(Math.hypot(p[0], p[1], p[2]) - 1.01) < 0.003, 'on the surface: ' + Math.hypot(p[0], p[1], p[2]));
  expectError('pipe radius 0.02 onto "nix"\n  point 0 0 0\n  point 1 0 0\nend', 1, 'nix');

  const lights = Clay.run('light at 0 3 0 color orange power 3 reach 6 shadow\nmirror x\n  light at 1 1 0\nend').nodes;
  const l = lights[0];
  assert(l.type === 'light' && l.position[1] === 3 && l.power === 3 && l.reach === 6 && l.shadow, JSON.stringify(l));
  expectError('repeat 17 as i\n  light at i 1 0\nend', 2, '16');
  assert(Clay.run('use lamp at 0 0 0').nodes.length > 0, 'the part lamp still works');
  assert(Clay.run('define light h\n  cube h\nend\nlight 2').nodes[0].children[0].shape === 'cube', 'an own "light" wins');
});
check('limb from point to point', () => {
  const n = firstShape('limb from 0 1 0 to 0 0.5 0.1 to 0 0 0.2 radius 0.12 0.06 color red');
  assert(n.shape === 'pipe' && n.points.length === 3 && n.points[0][3] === 0.12 && n.points[2][3] === 0.06, JSON.stringify(n.points));
  assert(Math.abs(n.points[1][3] - 0.09) < 0.01, 'radius in between');
  assert(firstShape('glied von 0 0 0 bis 1 1 1 radius 0.1').points.length === 2, 'German');
  expectError('limb from 0 0 0 radius 1', 1, 'limb from');
  expectError('limb from 0 0 0 to 1 1 radius 1', 1, '3 numbers');
});

check('a light can not carry parts', () => {
  expectError('light at 0 2 0 name "lampe"\nsphere 0.2 on "lampe"', 2, 'no surface');
});
check('cut shapes are watertight', () => {
  const r = require('child_process').spawnSync(process.execPath, [require('path').join(__dirname, 'repair-test.mjs')], { encoding: 'utf8' });
  assert(r.status === 0, r.stderr.slice(-600));
});

console.log(failed ? `\n${failed} test(s) failed` : '\nAll tests passed');
process.exit(failed ? 1 : 0);
