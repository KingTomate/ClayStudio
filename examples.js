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
