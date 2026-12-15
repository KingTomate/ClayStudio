// Tests für die Clay-Sprache:  node test/run-tests.js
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
    assert(e instanceof Clay.ClayError, 'kein ClayError: ' + e.message);
    assert(e.line === line, `Zeile ${e.line} statt ${line}: ${e.message}`);
    if (part) assert(e.message.includes(part), `Meldung "${e.message}" enthält nicht "${part}"`);
    return;
  }
  throw new Error('kein Fehler bei: ' + src);
}
const count = (nodes) => nodes.reduce((n, x) => n + (x.type === 'group' ? count(x.children) : 1), 0);

console.log('Beispiele:');
for (const [name, src] of Object.entries(EXAMPLES)) {
  check(name, () => {
    const r = Clay.run(src);
    assert(r.shapes > 0 && count(r.nodes) === r.shapes, 'keine Formen');
  });
}

console.log('Sprache:');
check('Würfel mit Position', () => {
  const [n] = Clay.run('cube size 2 at 1 2 3').nodes;
  assert(n.dims.width === 2 && n.position.join() === '1,2,3', JSON.stringify(n));
});
check('Farbe bleibt bis zur nächsten', () => {
  const r = Clay.run('color red\ncube\nsphere\ncolor #00ff00\ncube');
  assert(r.nodes.map((n) => n.color).join() === 'red,red,#00ff00', JSON.stringify(r.nodes.map((n) => n.color)));
});
check('repeat mit Variable', () => {
  const r = Clay.run('repeat 4 as i\n  cube at (i * 2) 0 0\nend');
  assert(r.nodes.map((n) => n.position[0]).join() === '0,2,4,6', 'falsche Positionen');
});
check('let und Rechnen', () => {
  const r = Clay.run('let a = 2 + 3 * 2\nlet a = a ^ 2\nsphere radius (a / 64)');
  assert(r.nodes[0].dims.radius === 1, 'radius ' + r.nodes[0].dims.radius);
});
check('if / else', () => {
  const r = Clay.run('repeat 4 as i\n  if i % 2 == 0\n    cube\n  else\n    sphere\n  end\nend');
  assert(r.nodes.map((n) => n.shape).join() === 'cube,sphere,cube,sphere', 'falsch');
});
check('define vor und nach Benutzung', () => {
  const r = Clay.run('turm 3 at 1 0 0\ndefine turm h\n  box height h\nend');
  assert(r.nodes[0].type === 'group' && r.nodes[0].children[0].dims.height === 3, 'falsch');
});
check('Variable mit Eigenschaftsnamen', () => {
  const r = Clay.run('let hoehe = 3\ncylinder height hoehe');
  assert(r.nodes[0].dims.height === 3, 'falsch');
});
check('rotate mit einem Wert dreht um y', () => {
  assert(Clay.run('cube rotate 45').nodes[0].rotation.join() === '0,45,0', 'falsch');
});
check('Zufall ist bei gleichem Code gleich', () => {
  const a = Clay.run('cube at (random(0, 10)) 0 0').nodes[0].position[0];
  const b = Clay.run('cube at (random(0, 10)) 0 0').nodes[0].position[0];
  assert(a === b, 'unterschiedlich');
});
check('Kommentare und Hex-Farben', () => {
  const r = Clay.run('# Kommentar\ncube color #abc // noch einer');
  assert(r.nodes[0].color === '#abc', r.nodes[0].color);
});

console.log('Fehlermeldungen:');
check('Tippfehler im Befehl', () => expectError('cube\nsphre radius 1', 2, 'sphere'));
check('fehlendes end', () => expectError('repeat 3\n  cube', 1, 'end'));
check('end zu viel', () => expectError('cube\nend', 2));
check('unbekannte Variable', () => expectError('cube size x', 1, 'Variable'));
check('zu wenige Werte bei at', () => expectError('cube at 1 2', 1, '3 Werte'));
check('unbekannte Farbe', () => expectError('color blau\ncolor bluu', 2, 'Farbe'));
check('falsche Eigenschaft', () => expectError('sphere width 2', 1, 'geht hier nicht'));
check('Fehler im define zeigt Zeile im define', () => expectError('define a\n  cube size 0\nend\na', 2, 'größer als 0'));
check('Endlos-Rekursion', () => expectError('define a\n  a\nend\na', 2, 'zu oft'));

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests bestanden');
process.exit(failed ? 1 : 0);
