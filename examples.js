/* Example models for ClayStudio */
(function (root) {
  'use strict';

  const EXAMPLES = {
    'Start': `// Welcome to ClayStudio!
// Write code on the left – your 3D model appears on the right.
// Click something in the 3D view to jump to its line.

// The island: flat cylinders with textures
cylinder radius 6 height 0.6 at 0 -0.28 0 color #5a9a3a texture grass name "island"
cylinder radius 6.3 height 0.3 at 0 -0.48 0 color #d8c48a texture sand

// A little house
box width 3 height 2 depth 2.4 at 0 1 0 color #c8643c texture brick 0.4
pyramid size 3.6 1.4 3 at 0 2.7 0 color #7a3328 texture roof 0.5
use door at 0 0 1.21
use window width 0.7 height 0.7 at -0.9 1.2 1.21
use window width 0.7 height 0.7 at 0.9 1.2 1.21
box size 0.4 0.9 0.4 at 0.8 3.1 -0.5 color dimgray texture brick 0.25   // chimney

// A path of stepping stones to the door
repeat 5 as i
  cylinder radius 0.28 height 0.06 at (sin(i * 50) * 0.3) 0.01 (1.8 + i * 0.75) color #a9a29a texture stone 0.4
end

// Trees, rocks, a fence and a lamp – ready-made parts with "use"
use tree height 2.6 at -3.4 0 -1.2
use tree height 2 at 3.2 0 -2
use pine height 3.4 at -1.6 0 -3.6
use pine height 2.6 at 1.4 0 -3.9
use rock size 0.7 at 3.6 0 1.6
use rock size 0.5 variant 2 at -4.2 0 1.8
use fence length 3 posts 5 at -2.6 0 2.6
use lamp height 1.8 at 1.2 0 2.2

// Flowers: scatter puts copies at random places
seed 4
scatter 40 area 9 9 upright
  sphere radius 0.09 at 0 0.12 0 color hsl(random(0, 360), 80, 65)
end

// Try it: change "brick" to "wood", "40" to "200", or "seed 4" to "seed 5"
`,

    'House': `// A house with two floors, a porch and a garden
// Textures (brick, roof, planks …) make the surfaces look real.

param floors 2 from 1 to 4        // drag the slider in the 3D view!
let w = 6
let d = 4.5
let fh = 2.4                       // height of one floor
let h = floors * fh

// Walls and roof
box width w height h depth d at 0 (h / 2) 0 color #d9c7a8 texture concrete 1.5
box width (w + 0.2) height 0.3 depth (d + 0.2) at 0 0.15 0 color #8a8078 texture stone 0.6   // base
pyramid size (w + 0.8) 2 (d + 0.8) at 0 (h + 1) 0 color #5a3a32 texture roof 0.5
box size 0.6 1.6 0.6 at 1.8 (h + 1.3) -0.8 color #9a4a3a texture brick 0.3                     // chimney

// Windows on every floor (front and back)
repeat floors as f
  let y = f * fh + 1.3
  repeat x in [-2, 2]
    use window width 1 height 1.2 at x y (d / 2 + 0.01)
    use window width 1 height 1.2 at x y (-d / 2 - 0.01) rotate 0 180 0
    box width 1.3 height 0.08 depth 0.25 at x (y - 0.68) (d / 2 + 0.1) color white    // window sill
  end
end

// Door and porch
use door width 1.1 at 0 0.3 (d / 2 + 0.01) color #3a5a7a
box width 2.4 height 0.12 depth 1.6 at 0 0.36 (d / 2 + 0.8) color #9a6a40 texture planks 0.8
box width 2.6 height 0.1 depth 1.8 at 0 2.6 (d / 2 + 0.9) color #5a3a32 texture roof 0.4
repeat x in [-1.1, 1.1]
  cylinder radius 0.07 height 2.2 at x 1.5 (d / 2 + 1.5) color white
end
use stairs steps 3 width 1.2 at 0 0 (d / 2 + 1.9)

// Garden
plane size 18 at 0 0.01 0 color #6a9a40 texture grass name "lawn"
box width 1 height 0.04 depth 5 at 0 0.03 (d / 2 + 4.8) color #b8aa96 texture stone 0.5   // path
use fence length 7 posts 9 at -5 0 6
use fence length 7 posts 9 at 5 0 6
use tree height 3.5 at -6 0 -1
use tree height 2.8 at 6.5 0 1
use pine height 5 at 5 0 -5
seed 2
group at 0 0 -7
  scatter 12 area 16 4
    use rock size (random(0.3, 0.7)) variant (floor(random(1, 4)))
  end
end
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

    'Robots': `// A custom command "robot" – then 5 of them in a row
// "round" rounds the edges, "glow" makes the eyes light up.

define robot c="silver"
  color c
  material metal
  box width 1.4 height 1.6 depth 0.9 round 0.08 at 0 2 0           // body
  box width 1 height 0.8 depth 0.8 round 0.08 at 0 3.25 0           // head
  box width 0.5 height 1.2 depth 0.5 round 0.06 at -0.4 0.6 0       // legs
  box width 0.5 height 1.2 depth 0.5 round 0.06 at 0.4 0.6 0
  repeat side in [-1, 1]
    cylinder radius 0.14 height 1.3 at (side * 0.95) 2.1 0 rotate 0 0 (side * 12) color #555 material metal   // arms
    sphere radius 0.2 at (side * 1.08) 1.45 0 color c material metal                                          // hands
    sphere radius 0.11 at (side * 0.22) 3.3 0.41 color #3af material glow                                    // eyes
  end
  box width 0.9 height 0.5 depth 0.05 at 0 2.15 0.46 color #222 material shiny          // screen
  repeat 3 as i
    sphere radius 0.05 at (i * 0.2 - 0.2) 2.15 0.5 color hsl(i * 110, 90, 55) material glow
  end
  box width 0.5 height 0.08 depth 0.05 at 0 3.05 0.41 color #222                       // mouth
  cylinder radius 0.03 height 0.4 at 0 3.85 0 color #555
  sphere radius 0.08 at 0 4.08 0 color red material glow                               // antenna
end

let colors = ["silver", "#e0a040", "#5a9ad0", "#d05a5a", "#7ac070"]
repeat 5 as i
  robot colors[i] at ((i - 2) * 2.4) 0 (abs(i - 2) * -0.9) rotate ((i - 2) * -15) scale (0.7 + i * 0.1)
end

plane size 14 color #3a3f46 texture tiles 1.2 #2a2e33 material shiny
`,

    'Castle': `// A castle with towers, battlements and a flag
let side = 8
color #c8c2b8
material matte
texture stone 0.8          // all following shapes get stone blocks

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
  cone radius 1.3 height 2 at x 5 z color firebrick texture roof 0.4
  if i == 3
    cylinder radius 0.04 height 1.4 at x 6.6 z color dimgray texture none
    box width 0.8 height 0.5 depth 0.05 at (x + 0.4) 7 z color royalblue texture none
  end
end

// Battlements: only every second stone
repeat 9 as i
  if i % 2 == 0
    box size 0.5 at (i - 4) 2.25 (side / 2)
    box size 0.5 at (i - 4) 2.25 (-side / 2)
  end
end

box width 1.6 height 1.6 depth 0.7 at 0 0.8 (side / 2) color #6a4a2a texture planks 0.6   // gate
plane size 20 at 0 0.005 0 color olivedrab texture grass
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
// (first value = distance from the center, second value = height)
group at 0 0.15 0          // stands on the table
color hsl(200, 60, 50)
material shiny
lathe segments 64 texture stripes 0.7 #e8f0f4
  point 0 0
  repeat 25 as i
    let y = i * 0.14
    point (0.75 + sin(i * 15) * 0.4 - i * 0.008) y
  end
end

// Flowers: a stem (pipe) and a blossom for each
seed 3
repeat 7 as i
  let a = i * 51
  let tip = vec(cos(a) * random(0.5, 1.1), random(4.6, 5.6), sin(a) * random(0.5, 1.1))
  pipe radius 0.03 color #4a8a3a
    point 0 3 0
    point (tip[0] * 0.4) 4 (tip[2] * 0.4)
    point tip
  end
  group at tip
    array 6 rotate 0 60 0
      sphere radius 0.16 at 0.17 0 0 scale 1 0.35 0.7 color hsl(i * 50, 80, 65)
    end
    sphere radius 0.1 color gold
  end
end

end

// Table
cylinder radius 2.5 height 0.15 at 0 0.075 0 color #8a5a3a texture wood 1.5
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

    'Spaceship': `// Spaceship: a lathe shape makes the hull, "mirror x" builds
// the other side by itself, "glow" lights up the engines.

group at 0 1.6 0
  // Hull: an outline spun around (lathe), then laid down along z
  lathe segments 48 rotate 90 0 0 color #dfe3e8 material metal name "hull"
    point 0 -2.6
    point 0.5 -2.6
    point 0.62 -1.6
    point 0.66 0
    point 0.55 1.4
    point 0.32 2.4
    point 0.08 3
    point 0 3.05
  end
  // Cockpit glass
  sphere radius 0.42 at 0 0.5 0.9 scale 0.8 0.6 1.6 color #38b8ff material glass
  // Stripe
  torus radius 0.65 tube 0.04 at 0 0 -0.6 rotate 90 0 0 color #e04030 material shiny

  mirror x
    // Wings: an outline with thickness (extrude)
    extrude depth 0.1 round 0.03 at 0.45 -0.1 -0.8 rotate 90 0 0 color #2f5d9a material shiny
      point 0 -1.5
      point 2.9 -0.4
      point 2.9 0.1
      point 0 1.4
    end
    box width 0.08 height 0.7 depth 0.7 round 0.03 at 3.3 0.25 -0.35 rotate -25 0 0 color #2f5d9a material shiny   // fins
    sphere radius 0.07 at 3.3 0.6 -0.55 color red material glow                                    // lights

    // Engines with glowing exhaust
    cylinder radius 0.28 top 0.22 height 1.8 at 1.25 -0.1 -1.4 rotate 90 0 0 color #9aa2ac material metal
    cylinder radius 0.2 height 0.06 at 1.25 -0.1 -2.32 rotate 90 0 0 color #ff8a2a material glow
    cone radius 0.2 height 0.9 at 1.25 -0.1 -2.78 rotate -90 0 0 color #ffb060 material glow opacity 0.4
  end
end

// Landing pad
cylinder radius 4.5 height 0.1 at 0 0.05 0 color #7a828c material metal texture grid 0.75 #a0a8b2
torus radius 3.9 tube 0.05 at 0 0.1 0 color gold material glow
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

    'Dragons and Animals': `// Whole animals in one line each – ready-made parts with values by name
dragon wings 60
dragon size 0.7 skin #8a1c1c belly #e0b070 wing #2b2b2b wings 85 at 4 0 -2 rotate 0 -35 0

// Bend a leg: the dragon's legs are joints
pose front_r rotate 35 0 0

dog at -2.4 0 1.6 rotate 0 25 0
cat skin gray at -1.1 0 2.6
horse skin #5a3a22 at -4.2 0 -2.2 rotate 0 40 0

// Any other four-legged animal: a cow
animal length 1.2 body 0.42 legs 0.6 leg 0.09 neck 0.2 tilt 20 head 0.24 snout 0.2 ear 1 tail 0.6 curl 0 hoof 1 skin white dark black at 1.5 0 3.2 rotate 0 -60 0

// Short forms: the first numbers are the size, ground puts it on the floor
box 1.2 0.6 0.8 ground at -3 0 3.5 color saddlebrown texture wood   // a crate
sphere 0.25 ground at -2.2 0 3.6 color red                          // a ball
plane 14 color #6a8a4a texture grass
`,

    'German': `// Clay versteht auch deutsche Wörter!
// Ein Leuchtturm auf einer Insel – alles auf Deutsch geschrieben.

// Insel und Meer
zylinder radius 4 höhe 0.6 bei 0 0.1 0 farbe sandybrown textur sand
zylinder radius 9 höhe 0.1 bei 0 0.02 0 farbe #2a7ab8 material glänzend deckkraft 0.85

// Turm mit roten und weißen Streifen
wiederhole 6 als i
  setze r = 1.2 - i * 0.1
  setze f = wenn(i % 2 == 0, "rot", "weiß")      // wenn(Bedingung, ja, nein)
  zylinder radius (r - 0.05) spitze (r - 0.1) höhe 1 bei 0 (0.9 + i) 0 farbe f
ende

// Laterne oben
zylinder radius 0.75 höhe 0.1 bei 0 6.45 0 farbe #333
zylinder radius 0.5 höhe 0.7 bei 0 6.85 0 farbe gelb material leuchtend
kegel radius 0.7 höhe 0.6 bei 0 7.5 0 farbe rot material glänzend
kugel radius 0.08 bei 0 7.85 0 farbe gold material metall

// Felsen und ein Boot
nimm rock size 0.9 bei 2.4 0.4 1.2
nimm rock size 0.6 variant 2 bei -2.6 0.4 -0.8
gruppe bei 4.6 0.25 2.4 drehe 30
  würfel breite 0.8 höhe 0.35 tiefe 2 rund 0.15 farbe saddlebrown textur holz
  zylinder radius 0.04 höhe 1.6 bei 0 0.9 0 farbe #ddd
  profil tiefe 0.02 bei 0.03 1 0.1 drehe 0 90 0 farbe weiß
    punkt -0.6 -0.6
    punkt 0.5 -0.6
    punkt -0.6 0.8
  ende
ende
`,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = EXAMPLES;
  else root.CLAY_EXAMPLES = EXAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);
