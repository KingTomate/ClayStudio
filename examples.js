/* Example models for ClayStudio */
(function (root) {
  'use strict';

  const EXAMPLES = {
    'Start': `// Welcome to ClayStudio!
// Write code on the left, your 3D model appears on the right.
// Click an object in the 3D view to find its line.

color tomato
cube size 2 at 0 1 0

color gold
sphere radius 0.8 at 0 2.8 0 material shiny

color skyblue
cylinder radius 0.3 height 3 at 2.5 1.5 0

// Try it: change "tomato" to "green" or "size 2" to "size 3"
`,

    'House': `// A small house
color beige
box width 4 height 2.5 depth 3 at 0 1.25 0          // walls

color firebrick
pyramid height 1.8 at 0 3.4 0 scale 5 1 4           // roof

color saddlebrown
box width 0.9 height 1.6 depth 0.1 at 0 0.8 1.52    // door
sphere radius 0.06 at 0.3 0.8 1.6 color gold material metal

// Two windows
color lightskyblue
repeat 2 as i
  box width 0.8 height 0.8 depth 0.1 at (-1.3 + i * 2.6) 1.6 1.52 material shiny
end

color dimgray
box width 0.5 height 1.2 depth 0.5 at 1.2 3.8 -0.6  // chimney

color yellowgreen
plane size 12 at 0 -0.02 0                          // lawn
`,

    'Forest': `// A forest of random trees
seed 7     // different number = different forest

define tree h
  color sienna
  cylinder radius 0.15 height h at 0 (h / 2) 0
  color forestgreen
  cone radius 0.8 height 1.6 at 0 (h + 0.5) 0
  cone radius 0.6 height 1.2 at 0 (h + 1.2) 0
end

repeat 40
  tree (random(1, 2.5)) at (random(-10, 10)) 0 (random(-10, 10)) rotate (random(0, 360))
end

color darkolivegreen
plane size 24 at 0 -0.02 0
`,

    'Rainbow Spiral': `// A spiral in rainbow colors
repeat 120 as i
  let angle = i * 12
  let r = 2 + i * 0.03
  color hsl(i * 3, 85, 60)
  sphere radius 0.3 at (cos(angle) * r) (i * 0.06) (sin(angle) * r) material shiny
end
`,

    'Snowman': `// A snowman
color white
material matte
sphere radius 1.2 at 0 1.2 0
sphere radius 0.85 at 0 2.9 0
sphere radius 0.6 at 0 4.1 0

// Eyes and buttons
color black
sphere radius 0.08 at -0.2 4.25 0.55
sphere radius 0.08 at 0.2 4.25 0.55
repeat 3 as i
  sphere radius 0.09 at 0 (2.5 + i * 0.35) 0.8
end

// Nose
cone radius 0.1 height 0.6 at 0 4.1 0.85 rotate 90 0 0 color orange

// Arms
color sienna
cylinder radius 0.05 height 1.6 at 1.3 3.1 0 rotate 0 0 60
cylinder radius 0.05 height 1.6 at -1.3 3.1 0 rotate 0 0 -60

// Hat
color #222222
material shiny
cylinder radius 0.7 height 0.08 at 0 4.66 0
cylinder radius 0.45 height 0.6 at 0 5 0
`,

    'Robots': `// A custom command "robot" – then 5 of them
define robot
  color silver
  material metal
  box width 1.4 height 1.6 depth 0.8 at 0 2 0      // body
  box size 0.9 at 0 3.3 0                          // head
  cylinder radius 0.2 height 1.2 at -0.4 0.6 0     // legs
  cylinder radius 0.2 height 1.2 at 0.4 0.6 0
  cylinder radius 0.15 height 1.3 at -0.95 2.1 0 rotate 0 0 -15   // arms
  cylinder radius 0.15 height 1.3 at 0.95 2.1 0 rotate 0 0 15
  cylinder radius 0.03 height 0.3 at 0 3.85 0      // antenna

  color red
  material glow
  sphere radius 0.1 at -0.2 3.4 0.46               // eyes
  sphere radius 0.1 at 0.2 3.4 0.46
  sphere radius 0.08 at 0 4.02 0
end

repeat 5 as i
  robot at ((i - 2) * 2.5) 0 0 rotate ((i - 2) * -15) scale (0.6 + i * 0.15)
end
`,

    'Castle': `// A castle with towers, battlements and a flag
let side = 8
color lightgray
material matte

// Walls
box width side height 2 depth 0.6 at 0 1 (side / 2)
box width side height 2 depth 0.6 at 0 1 (-side / 2)
box width 0.6 height 2 depth side at (side / 2) 1 0
box width 0.6 height 2 depth side at (-side / 2) 1 0

// Towers in the corners
repeat 4 as i
  let x = (i % 2) * side - side / 2
  let z = floor(i / 2) * side - side / 2
  cylinder radius 1 height 4 at x 2 z
  cone radius 1.3 height 2 at x 5 z color firebrick
  if i == 3
    cylinder radius 0.04 height 1.4 at x 6.6 z color dimgray
    box width 0.8 height 0.5 depth 0.05 at (x + 0.4) 7 z color royalblue
  end
end

// Battlements: only every second stone
repeat 9 as i
  if i % 2 == 0
    box size 0.5 at (i - 4) 2.25 (side / 2)
    box size 0.5 at (i - 4) 2.25 (-side / 2)
  end
end

box width 1.6 height 1.6 depth 0.7 at 0 0.8 (side / 2) color #3a2a1a   // gate
plane size 20 at 0 -0.02 0 color olivedrab
`,

    'Dice': `// A die: rounded cube MINUS spheres (subtract)
// The holes get the color of the spheres.
color ivory
material shiny
subtract
  cube size 2 round 0.3 at 0 1 0

  color #222222
  sphere radius 0.17 at 0 1 1                       // 1 front
  sphere radius 0.17 at -0.5 2 -0.5                 // 2 top
  sphere radius 0.17 at 0.5 2 0.5
  sphere radius 0.17 at 1 1.5 -0.5                  // 3 right
  sphere radius 0.17 at 1 1 0
  sphere radius 0.17 at 1 0.5 0.5
  repeat 4 as i                                     // 4 left
    sphere radius 0.17 at -1 (0.5 + floor(i / 2)) (i % 2 - 0.5)
  end
  repeat 4 as i                                     // 5 bottom
    sphere radius 0.17 at (floor(i / 2) - 0.5) 0 (i % 2 - 0.5)
  end
  sphere radius 0.17 at 0 0 0
  repeat 6 as i                                     // 6 back
    sphere radius 0.17 at (i % 2 - 0.5) (0.5 + floor(i / 2) * 0.5) -1
  end
end
`,

    'Mug': `// A mug: merge cylinder + handle, then hollow out the inside
color white
material shiny
subtract
  union
    cylinder radius 1 height 2 at 0 1 0
    torus radius 0.55 tube 0.13 at 1.05 1.1 0 rotate 90 0 0    // handle
  end
  cylinder radius 0.86 height 2 at 0 1.15 0                     // inside
end

// Coffee
cylinder radius 0.86 height 0.05 at 0 1.6 0 color #4a2c1a material shiny
`,

    'Vase': `// A vase as a lathe shape: the points describe the outline
// first value = distance from the center, second value = height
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

    'Chess Pieces': `// Chess pieces made with lathe
define rook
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
    repeat 4 as i                    // cut out the battlements
      box width 1.8 height 0.35 depth 0.25 at 0 2.3 0 rotate (i * 45)
    end
  end
end

define pawn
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
rook at -2 0 0
pawn at 0 0 0
color #2b2b2b
rook at 2 0 0
pawn at 4 0 0

// Chess board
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

    'Spaceship': `// Spaceship: build one side – "mirror x" makes the other side
color silver
material metal
capsule radius 0.6 height 5 at 0 1.5 0 rotate 90 0 0                // hull
sphere radius 0.45 at 0 1.85 1.2 color deepskyblue material glass   // cockpit

mirror x
  // Wing: an outline (extrude) with thickness
  extrude depth 0.12 round 0.03 at 0.4 1.4 0 rotate 90 0 0 color steelblue
    point 0 -1.5
    point 2.6 -0.6
    point 2.6 0.2
    point 0 1.2
  end
  cylinder radius 0.25 height 1.4 at 1.3 1.4 -1.6 rotate 90 0 0                         // engine
  cylinder radius 0.18 height 0.2 at 1.3 1.4 -2.35 rotate 90 0 0 color orange material glow
  cylinder radius 0.04 height 1 at 2.6 1.4 0 rotate 90 0 0 color red material glow       // light
end
`,

    'Star': `// A star: the points of the outline are computed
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

    'Pipe Spiral': `// A pipe along a curve computed with repeat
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

    'Lettering': `// 3D text with text
color tomato
material shiny
text "ClayStudio" size 1 depth 0.35 round 0.04 at 0 1.4 0

color #333333
cube width 8.5 height 0.4 depth 1.2 round 0.1 at 0 0.2 0
text "3D with code" size 0.35 depth 0.05 at 0 0.2 0.62 color gold
`,

    'Ferris Wheel': `// Ferris wheel – with array (copies in a circle), lists and define with default values
let colors = ["tomato", "gold", "mediumseagreen", "dodgerblue", "orchid", "orange"]

define leg x
  box width 0.25 height 7 depth 0.25 at x 3.2 0 rotate 0 0 (if(x > 0, 12, -12)) color slategray material metal
end

define cabin c="red"
  box width 0.8 height 0.6 depth 0.7 round 0.08 color c material shiny
  box width 0.9 height 0.08 depth 0.8 at 0 0.36 0 color white
end

// Stand at the front and back
repeat z in [-0.9, 0.9]
  group at 0 0 z
    leg -0.75
    leg 0.75
  end
end

// The wheel
group at 0 6.5 0
  torus radius 4 tube 0.08 rotate 90 0 0 at 0 0 -0.6 color white material metal
  torus radius 4 tube 0.08 rotate 90 0 0 at 0 0 0.6 color white material metal
  cylinder radius 0.35 height 2 rotate 90 0 0 color slategray material metal
  array 12 rotate 0 0 30 as k
    box width 0.08 height 4 depth 0.08 at 0 2 0 color white
    group at 0 4 0 rotate 0 0 (-k * 30)
      cabin colors[k]
    end
  end
end

plane size 16 color yellowgreen material matte
`,

    'Island': `// Island made of cubes – noise() makes smooth hills, fn a custom function
seed 7
fn elevation(x, z) = noise(x * 0.3, z * 0.3) * 8 - dist(x, z) * 0.5
fn dist(x, z) = sqrt(x * x + z * z)

let n = 10
repeat x from -n to n
  repeat z from -n to n
    let h = round(elevation(x, z) * 2) / 2
    if h > 0
      let c = if(h < 0.6, "khaki", if(h < 2.5, "forestgreen", if(h < 3.8, "olivedrab", "white")))
      box width 1 depth 1 height h at x (h / 2) z color c material matte
    end
  end
end

// Water
plane width 26 depth 26 at 0 0.15 0 color deepskyblue opacity 0.7 material shiny
`,

    'Figure': `// A figure: smooth blends the body, joints + pose bend the limbs,
// "on" puts eyes, mouth and hair onto the head, loft makes the skirt
seed 3
smooth 0.12
  sphere radius 0.42 at 0 2.05 0 color peachpuff name head
  capsule radius 0.13 height 0.4 at 0 1.62 0 color peachpuff               // neck
  capsule radius 0.3 height 0.9 at 0 1.15 0 scale 1.15 1 0.8 color teal   // body
  repeat side in [-1, 1]
    joint (if(side < 0, "left", "right") + "_shoulder") at (side * 0.33) 1.42 0
      capsule radius 0.09 height 0.5 at 0 -0.22 0 color teal
      joint (if(side < 0, "left", "right") + "_elbow") at 0 -0.45 0
        capsule radius 0.08 height 0.5 at 0 -0.22 0 color peachpuff
      end
    end
    joint (if(side < 0, "left", "right") + "_hip") at (side * 0.15) 0.8 0
      capsule radius 0.11 height 0.85 at 0 -0.38 0 color peachpuff
    end
  end
end

pose left_shoulder rotate 0 0 -25
pose right_shoulder rotate 0 0 140
pose right_elbow rotate 0 0 25
pose left_hip rotate 8 0 -4
pose right_hip rotate -8 0 4

// Face
repeat side in [-1, 1]
  sphere radius 0.05 on head at (side * 0.14) 2.15 1 color #222 material shiny
  sphere radius 0.045 on head at (side * 0.25) 1.98 1 scale 1 0.6 0.4 color lightpink   // cheeks
end
torus radius 0.055 tube 0.014 on head at 0 1.88 1 aim out scale 1.4 1 0.5 color crimson   // mouth
sphere radius 0.04 on head at 0 2.03 1 offset 0.01 color salmon                          // nose

// Hair: cones on the top and back of the head, pointing outwards
repeat 70 as i
  let a = random(0, 360)
  let e = random(10, 85)
  if not (sin(a) > 0.1 and e < 60)
    cone radius 0.06 height (random(0.15, 0.25)) on head at (cos(a) * cos(e)) (2.05 + sin(e)) (sin(a) * cos(e)) aim out color saddlebrown
  end
end

// Skirt with folds, open at the bottom
loft caps 0 color gold material matte
  ellipse 0.62 0.48 at 0 0.95 0
  section at 0 0.45 0
    repeat 40 as i
      let r = 0.42 + sin(i * 72) * 0.025
      point (cos(i * 9) * r) (sin(i * 9) * r * 0.85)
    end
  end
end

// Belt: a flat strap around the waist
pipe profile 0.07 0.02 color #333
  repeat 33 as i
    point (cos(i * 11.25) * 0.33) 0.98 (sin(i * 11.25) * 0.26)
  end
end

plane size 4 color lightgray material matte
`,

    'German': `// Clay also understands German keywords!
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
