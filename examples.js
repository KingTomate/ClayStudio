/* Beispiel-Modelle für ClayStudio */
(function (root) {
  'use strict';

  const EXAMPLES = {
    'Start': `// Willkommen bei ClayStudio!
// Links schreibst du Code, rechts entsteht dein 3D-Modell.
// Klick auf ein Objekt im 3D-Bild, um seine Zeile zu finden.

color tomato
cube size 2 at 0 1 0

color gold
sphere radius 0.8 at 0 2.8 0 material shiny

color skyblue
cylinder radius 0.3 height 3 at 2.5 1.5 0

// Probier mal: ändere "tomato" in "green" oder "size 2" in "size 3"
`,

    'Haus': `// Ein kleines Haus
color beige
box width 4 height 2.5 depth 3 at 0 1.25 0          // Wände

color firebrick
pyramid height 1.8 at 0 3.4 0 scale 5 1 4           // Dach

color saddlebrown
box width 0.9 height 1.6 depth 0.1 at 0 0.8 1.52    // Tür
sphere radius 0.06 at 0.3 0.8 1.6 color gold material metal

// Zwei Fenster
color lightskyblue
repeat 2 as i
  box width 0.8 height 0.8 depth 0.1 at (-1.3 + i * 2.6) 1.6 1.52 material shiny
end

color dimgray
box width 0.5 height 1.2 depth 0.5 at 1.2 3.8 -0.6  // Schornstein

color yellowgreen
plane size 12 at 0 -0.02 0                          // Wiese
`,

    'Wald': `// Ein Wald aus zufälligen Bäumen
seed 7     // andere Zahl = anderer Wald

define baum h
  color sienna
  cylinder radius 0.15 height h at 0 (h / 2) 0
  color forestgreen
  cone radius 0.8 height 1.6 at 0 (h + 0.5) 0
  cone radius 0.6 height 1.2 at 0 (h + 1.2) 0
end

repeat 40
  baum (random(1, 2.5)) at (random(-10, 10)) 0 (random(-10, 10)) rotate (random(0, 360))
end

color darkolivegreen
plane size 24 at 0 -0.02 0
`,

    'Regenbogen-Spirale': `// Eine Spirale in Regenbogenfarben
repeat 120 as i
  let winkel = i * 12
  let r = 2 + i * 0.03
  color hsl(i * 3, 85, 60)
  sphere radius 0.3 at (cos(winkel) * r) (i * 0.06) (sin(winkel) * r) material shiny
end
`,

    'Schneemann': `// Ein Schneemann
color white
material matte
sphere radius 1.2 at 0 1.2 0
sphere radius 0.85 at 0 2.9 0
sphere radius 0.6 at 0 4.1 0

// Augen und Knöpfe
color black
sphere radius 0.08 at -0.2 4.25 0.55
sphere radius 0.08 at 0.2 4.25 0.55
repeat 3 as i
  sphere radius 0.09 at 0 (2.5 + i * 0.35) 0.8
end

// Nase
cone radius 0.1 height 0.6 at 0 4.1 0.85 rotate 90 0 0 color orange

// Arme
color sienna
cylinder radius 0.05 height 1.6 at 1.3 3.1 0 rotate 0 0 60
cylinder radius 0.05 height 1.6 at -1.3 3.1 0 rotate 0 0 -60

// Hut
color #222222
material shiny
cylinder radius 0.7 height 0.08 at 0 4.66 0
cylinder radius 0.45 height 0.6 at 0 5 0
`,

    'Roboter': `// Ein eigener Befehl "roboter" – dann 5 Stück davon
define roboter
  color silver
  material metal
  box width 1.4 height 1.6 depth 0.8 at 0 2 0      // Körper
  box size 0.9 at 0 3.3 0                          // Kopf
  cylinder radius 0.2 height 1.2 at -0.4 0.6 0     // Beine
  cylinder radius 0.2 height 1.2 at 0.4 0.6 0
  cylinder radius 0.15 height 1.3 at -0.95 2.1 0 rotate 0 0 -15   // Arme
  cylinder radius 0.15 height 1.3 at 0.95 2.1 0 rotate 0 0 15
  cylinder radius 0.03 height 0.3 at 0 3.85 0      // Antenne

  color red
  material glow
  sphere radius 0.1 at -0.2 3.4 0.46               // Augen
  sphere radius 0.1 at 0.2 3.4 0.46
  sphere radius 0.08 at 0 4.02 0
end

repeat 5 as i
  roboter at ((i - 2) * 2.5) 0 0 rotate ((i - 2) * -15) scale (0.6 + i * 0.15)
end
`,

    'Burg': `// Eine Burg mit Türmen, Zinnen und Flagge
let seite = 8
color lightgray
material matte

// Mauern
box width seite height 2 depth 0.6 at 0 1 (seite / 2)
box width seite height 2 depth 0.6 at 0 1 (-seite / 2)
box width 0.6 height 2 depth seite at (seite / 2) 1 0
box width 0.6 height 2 depth seite at (-seite / 2) 1 0

// Türme in den Ecken
repeat 4 as i
  let x = (i % 2) * seite - seite / 2
  let z = floor(i / 2) * seite - seite / 2
  cylinder radius 1 height 4 at x 2 z
  cone radius 1.3 height 2 at x 5 z color firebrick
  if i == 3
    cylinder radius 0.04 height 1.4 at x 6.6 z color dimgray
    box width 0.8 height 0.5 depth 0.05 at (x + 0.4) 7 z color royalblue
  end
end

// Zinnen: nur jeder zweite Stein
repeat 9 as i
  if i % 2 == 0
    box size 0.5 at (i - 4) 2.25 (seite / 2)
    box size 0.5 at (i - 4) 2.25 (-seite / 2)
  end
end

box width 1.6 height 1.6 depth 0.7 at 0 0.8 (seite / 2) color #3a2a1a   // Tor
plane size 20 at 0 -0.02 0 color olivedrab
`,

    'Spielwürfel': `// Ein Spielwürfel: runder Würfel MINUS Kugeln (subtract)
// Die Löcher bekommen die Farbe der Kugeln.
color ivory
material shiny
subtract
  cube size 2 round 0.3 at 0 1 0

  color #222222
  sphere radius 0.17 at 0 1 1                       // 1 vorne
  sphere radius 0.17 at -0.5 2 -0.5                 // 2 oben
  sphere radius 0.17 at 0.5 2 0.5
  sphere radius 0.17 at 1 1.5 -0.5                  // 3 rechts
  sphere radius 0.17 at 1 1 0
  sphere radius 0.17 at 1 0.5 0.5
  repeat 4 as i                                     // 4 links
    sphere radius 0.17 at -1 (0.5 + floor(i / 2)) (i % 2 - 0.5)
  end
  repeat 4 as i                                     // 5 unten
    sphere radius 0.17 at (floor(i / 2) - 0.5) 0 (i % 2 - 0.5)
  end
  sphere radius 0.17 at 0 0 0
  repeat 6 as i                                     // 6 hinten
    sphere radius 0.17 at (i % 2 - 0.5) (0.5 + floor(i / 2) * 0.5) -1
  end
end
`,

    'Tasse': `// Eine Tasse: Zylinder + Henkel verschmelzen, dann innen aushöhlen
color white
material shiny
subtract
  union
    cylinder radius 1 height 2 at 0 1 0
    torus radius 0.55 tube 0.13 at 1.05 1.1 0 rotate 90 0 0    // Henkel
  end
  cylinder radius 0.86 height 2 at 0 1.15 0                     // Innenraum
end

// Kaffee
cylinder radius 0.86 height 0.05 at 0 1.6 0 color #4a2c1a material shiny
`,

    'Vase': `// Eine Vase als Drehform (lathe): die Punkte beschreiben den Umriss
// erster Wert = Abstand zur Mitte, zweiter Wert = Höhe
color hsl(200, 60, 55)
material shiny
lathe segments 64
  point 0 0
  repeat 25 as i
    let y = i * 0.14
    point (0.75 + sin(i * 15) * 0.4 - i * 0.008) y
  end
end
`,

    'Schachfiguren': `// Schachfiguren aus Drehformen
define turm
  subtract
    lathe
      point 0 0
      point 0.9 0
      point 0.9 0.25
      point 0.7 0.4
      point 0.55 1.6
      point 0.75 1.8
      point 0.75 2.4
      point 0 2.4
    end
    repeat 4 as i                    // Zinnen ausschneiden
      box width 1.8 height 0.35 depth 0.25 at 0 2.3 0 rotate (i * 45)
    end
  end
end

define bauer
  lathe
    point 0 0
    point 0.8 0
    point 0.8 0.2
    point 0.55 0.35
    point 0.3 1.2
    point 0.55 1.3
    point 0.25 1.4
    point 0 1.4
  end
  sphere radius 0.42 at 0 1.75 0
end

color ivory
material shiny
turm at -2 0 0
bauer at 0 0 0
color #2b2b2b
turm at 2 0 0
bauer at 4 0 0

// Schachbrett
repeat 64 as i
  let x = i % 8
  let z = floor(i / 8)
  if (x + z) % 2 == 0
    box width 1.5 height 0.2 depth 1.5 at (x * 1.5 - 4.25) -0.1 (z * 1.5 - 5.5) color #e8d8b8 material matte
  else
    box width 1.5 height 0.2 depth 1.5 at (x * 1.5 - 4.25) -0.1 (z * 1.5 - 5.5) color #6b4a32 material matte
  end
end
`,

    'Raumschiff': `// Raumschiff: eine Seite bauen – "mirror x" macht die andere Seite
color silver
material metal
capsule radius 0.6 height 5 at 0 1.5 0 rotate 90 0 0                // Rumpf
sphere radius 0.45 at 0 1.85 1.2 color deepskyblue material glass   // Cockpit

mirror x
  // Flügel: ein Umriss (extrude) mit Dicke
  extrude depth 0.12 round 0.03 at 0.4 1.4 0 rotate 90 0 0 color steelblue
    point 0 -1.5
    point 2.6 -0.6
    point 2.6 0.2
    point 0 1.2
  end
  cylinder radius 0.25 height 1.4 at 1.3 1.4 -1.6 rotate 90 0 0                         // Triebwerk
  cylinder radius 0.18 height 0.2 at 1.3 1.4 -2.35 rotate 90 0 0 color orange material glow
  cylinder radius 0.04 height 1 at 2.6 1.4 0 rotate 90 0 0 color red material glow       // Licht
end
`,

    'Stern': `// Ein Stern: die Punkte des Umrisses werden ausgerechnet
color gold
material metal
extrude depth 0.4 round 0.08 at 0 2.2 0
  repeat 10 as i
    let r = 2
    if i % 2 == 1
      r = 0.85
    end
    point (sin(i * 36) * r) (cos(i * 36) * r)
  end
end

cylinder radius 0.08 height 1.2 at 0 0.6 0 color dimgray
`,

    'Rohr-Spirale': `// Ein Rohr (pipe) entlang einer Kurve, die mit repeat berechnet wird
color hotpink
material shiny
pipe radius 0.15
  repeat 200 as i
    point (cos(i * 7) * (2 + sin(i * 3))) (i * 0.025 + 0.3) (sin(i * 7) * (2 + sin(i * 3)))
  end
end

color #333333
cylinder radius 0.08 height 5.5 at 0 2.75 0
`,

    'Schriftzug': `// 3D-Schrift mit text
color tomato
material shiny
text "ClayStudio" size 1 depth 0.35 round 0.04 at 0 1.4 0

color #333333
cube width 8.5 height 0.4 depth 1.2 round 0.1 at 0 0.2 0
text "3D mit Code" size 0.35 depth 0.05 at 0 0.2 0.62 color gold
`,

    'Riesenrad': `// Riesenrad – mit array (Kopien im Kreis), Listen und define mit Standardwerten
let farben = ["tomato", "gold", "mediumseagreen", "dodgerblue", "orchid", "orange"]

define stuetze x
  box width 0.25 height 7 depth 0.25 at x 3.2 0 rotate 0 0 (if(x > 0, 12, -12)) color slategray material metal
end

define gondel c="red"
  box width 0.8 height 0.6 depth 0.7 round 0.08 color c material shiny
  box width 0.9 height 0.08 depth 0.8 at 0 0.36 0 color white
end

// Ständer vorne und hinten
repeat z in [-0.9, 0.9]
  group at 0 0 z
    stuetze -0.75
    stuetze 0.75
  end
end

// Das Rad
group at 0 6.5 0
  torus radius 4 tube 0.08 rotate 90 0 0 at 0 0 -0.6 color white material metal
  torus radius 4 tube 0.08 rotate 90 0 0 at 0 0 0.6 color white material metal
  cylinder radius 0.35 height 2 rotate 90 0 0 color slategray material metal
  array 12 rotate 0 0 30 as k
    box width 0.08 height 4 depth 0.08 at 0 2 0 color white
    group at 0 4 0 rotate 0 0 (-k * 30)
      gondel farben[k]
    end
  end
end

plane size 16 color yellowgreen material matte
`,

    'Insel': `// Insel aus Würfeln – noise() macht weiche Hügel, fn eine eigene Funktion
seed 7
fn hoehe(x, z) = noise(x * 0.3, z * 0.3) * 8 - dist(x, z) * 0.5
fn dist(x, z) = sqrt(x * x + z * z)

let n = 10
repeat x from -n to n
  repeat z from -n to n
    let h = round(hoehe(x, z) * 2) / 2
    if h > 0
      let c = if(h < 0.6, "khaki", if(h < 2.5, "forestgreen", if(h < 3.8, "olivedrab", "white")))
      box width 1 depth 1 height h at x (h / 2) z color c material matte
    end
  end
end

// Wasser
plane width 26 depth 26 at 0 0.15 0 color deepskyblue opacity 0.7 material shiny
`,

    'Deutsch': `// Clay versteht auch deutsche Wörter!
farbe rot
würfel größe 2 bei 0 1 0

farbe blau
kugel radius 0.7 bei 0 2.7 0 material glänzend

wiederhole 8 als i
  farbe hsl(i * 45)
  kegel radius 0.3 höhe 1 bei (cos(i * 45) * 3) 0.5 (sin(i * 45) * 3)
ende
`,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = EXAMPLES;
  else root.CLAY_EXAMPLES = EXAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);
