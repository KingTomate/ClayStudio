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
const count = (nodes) => nodes.reduce((n, x) => n + (x.children ? count(x.children) : 1), 0);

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

console.log('Komplexe Werkzeuge:');
check('subtract mit Kindern', () => {
  const [n] = Clay.run('subtract\n  cube size 2\n  sphere\nend').nodes;
  assert(n.type === 'csg' && n.op === 'subtract' && n.children.length === 2 && !n.override, JSON.stringify(n));
});
check('Farbe am csg-Block färbt alles', () => {
  const [n] = Clay.run('union color red material metal\n  cube\nend').nodes;
  assert(n.override && n.override.color === 'red' && n.override.material === 'metal', JSON.stringify(n.override));
});
check('mirror x z', () => {
  const [n] = Clay.run('mirror x z\n  cube at 1 0 1\nend').nodes;
  assert(n.type === 'mirror' && n.axes.join() === 'true,false,true', JSON.stringify(n.axes));
});
check('lathe mit berechneten Punkten', () => {
  const [n] = Clay.run('lathe\n  repeat 5 as i\n    point (1 + i) i\n  end\nend').nodes;
  assert(n.shape === 'lathe' && n.points.length === 5 && n.points[4].join() === '5,4', JSON.stringify(n.points));
});
check('Punkte aus eigenem Befehl', () => {
  const [n] = Clay.run('define dreieck s\n  point 0 0\n  point s 0\n  point 0 s\nend\nextrude depth 1\n  dreieck 2\nend').nodes;
  assert(n.points.length === 3 && n.points[1][0] === 2, JSON.stringify(n.points));
});
check('pipe mit 3D-Punkten', () => {
  const [n] = Clay.run('pipe radius 0.2\n  point 0 0 0\n  point 1 1 1\nend').nodes;
  assert(n.dims.radius === 0.2 && n.points.length === 2, 'falsch');
});
check('text mit Variable', () => {
  const [n] = Clay.run('let name = "Max"\ntext (name + "!") size 2').nodes;
  assert(n.text === 'Max!' && n.dims.size === 2, JSON.stringify(n));
});
check('runde Kanten werden begrenzt', () => {
  const [n] = Clay.run('cube size 1 round 5').nodes;
  assert(n.dims.round < 0.5, String(n.dims.round));
});
check('deutsche Wörter', () => {
  const r = Clay.run('minus\n  würfel größe 2 rund 0.2\n  kugel\nende\nspiegle x\n  kugel bei 1 0 0\nende\ndrehform\n  punkt 0 0\n  punkt 1 1\nende');
  assert(r.nodes.map((n) => n.type).join() === 'csg,mirror,shape', 'falsch');
});

console.log('Schneller bauen (3.0):');
check('array mit Drehung und Zähler', () => {
  const [n] = Clay.run('array 4 rotate 90 at 0 1 0 as k\n  cube at 2 0 0 color hsl(k * 90)\nend').nodes;
  assert(n.type === 'group' && n.children.length === 4, 'Kopien');
  const c = n.children[3];
  assert(c.rotation[1] === 270 && c.position[1] === 3, JSON.stringify(c));
  assert(c.children[0].color.startsWith('hsl(270'), c.children[0].color);
});
check('Listen und Index mit Umlauf', () => {
  const r = Clay.run('let f = ["red", "blue"]\nrepeat 3 as i\n  cube color f[i]\nend');
  assert(r.nodes.map((n) => n.color).join() === 'red,blue,red', JSON.stringify(r.nodes.map((n) => n.color)));
});
check('repeat in Liste', () => {
  const r = Clay.run('repeat s in [1, 2, 3]\n  cube size s\nend');
  assert(r.nodes.map((n) => n.dims.width).join() === '1,2,3', 'falsch');
});
check('repeat from to step', () => {
  const r = Clay.run('repeat x from 0 to 1 step 0.25\n  cube at x 0 0\nend');
  assert(r.nodes.map((n) => n.position[0]).join() === '0,0.25,0.5,0.75,1', r.nodes.map((n) => n.position[0]).join());
});
check('deutsche Schleife', () => {
  assert(Clay.run('wiederhole i von 1 bis 3\n  würfel\nende').shapes === 3, 'falsch');
});
check('eigene Funktion mit Rekursion', () => {
  const r = Clay.run('fn fak(n) = if(n <= 1, 1, n * fak(n - 1))\ncube size (fak(4) / 12)');
  assert(r.nodes[0].dims.width === 2, String(r.nodes[0].dims.width));
});
check('define mit Standardwerten', () => {
  const r = Clay.run('define turm h=3 c="red"\n  box height h color c\nend\nturm\nturm 5\nturm 2 "blue"');
  const got = r.nodes.map((n) => n.children[0].dims.height + n.children[0].color).join();
  assert(got === '3red,5red,2blue', got);
});
check('noise, range, len, pick', () => {
  const r = Clay.run('let n = noise(1.5, 2.5)\nlet l = range(5)\ncube size (len(l)) at n 0 0 color (pick(["red"]))');
  const c = r.nodes[0];
  assert(c.dims.width === 5 && c.position[0] > 0 && c.position[0] < 1 && c.color === 'red', JSON.stringify(c));
});

console.log('Vorlagen (Umschalt+A):');
for (const t of require('../templates.js')) {
  check(t.name, () => {
    const r = Clay.run(t.code.replace(/\{x\}/g, '-1.5').replace(/\{z\}/g, '2'));
    assert(r.shapes > 0, 'keine Formen');
  });
}

console.log('Code aus der Maus ändern:');
check('at ersetzen, Kommentar bleibt', () => {
  const out = Clay.lineProp.set('  cube size 2 at 0 1 0 color red  // Haus', 'at', ['1.5', '1', '-2']);
  assert(out === '  cube size 2 at 1.5 1 -2 color red  // Haus', out);
});
check('fehlende Eigenschaft anhängen', () => {
  const out = Clay.lineProp.set('sphere radius 1', 'rotate', ['0', '45', '0']);
  assert(out === 'sphere radius 1 rotate 0 45 0', out);
});
check('deutsche Wörter und Text', () => {
  const out = Clay.lineProp.set('text "at 1 2 3" bei 0 0 0', 'at', ['4', '5', '6']);
  assert(out === 'text "at 1 2 3" bei 4 5 6', out);
});
check('Rechnungen werden nicht überschrieben', () => {
  assert(!Clay.lineProp.editable('cube at (i * 2) 0 0', 'at'), 'at mit Rechnung');
  assert(Clay.lineProp.editable('cube at (i * 2) 0 0', 'scale'), 'scale fehlt');
  assert(Clay.lineProp.editable('cube at -1 .5 2', 'at'), 'Zahlen');
});
check('rotate mit einem Wert ersetzen', () => {
  const out = Clay.lineProp.set('box rotate 30 color blue', 'rotate', ['10', '20', '30']);
  assert(out === 'box rotate 10 20 30 color blue', out);
  assert(Clay.run(out).nodes[0].rotation.join() === '10,20,30', 'läuft nicht');
});

console.log('Fehlermeldungen:');
check('Liste statt Zahl', () => expectError('let l = [1, 2]\ncube size l', 2, 'Liste'));
check('unbekannte eigene Funktion', () => expectError('fn hoch(x) = x * x\ncube size (hohc(2))', 2, 'hoch'));
check('define ohne Pflichtwert', () => expectError('define t h\n  cube\nend\nt', 4, 'mindestens 1'));
check('subtract mit nur einer Form', () => expectError('subtract\n  cube\nend', 1, 'mindestens 2'));
check('Form innerhalb von lathe', () => expectError('lathe\n  point 0 0\n  cube\nend', 3, 'point'));
check('point außerhalb', () => expectError('point 1 2', 1, 'lathe'));
check('falsche Anzahl Werte bei point', () => expectError('pipe\n  point 1 2\nend', 2, 'x y z'));
check('zu wenige Punkte', () => expectError('extrude\n  point 0 0\n  point 1 0\nend', 1, 'mindestens 3'));
check('mirror ohne Achse', () => expectError('mirror\n  cube\nend', 1, 'mirror x'));
check('text ohne Inhalt', () => expectError('text size 2', 1, 'Welcher Text'));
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
