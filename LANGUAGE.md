# The Clay Language

Clay is a simple language for describing 3D models. Files use the `.clay` extension.

## 1. Basic rules

- **One line = one command.**
- Words are separated by **spaces**.
- **Comments** start with `//` or `#` and are ignored.
- **Indentation** doesn't matter, but it makes code easier to read.
- Commands are case-insensitive (`Cube` = `cube`).
- Coordinate system: **x** = right, **y** = up, **z** = towards you. The ground is at `y = 0`.

```clay
// This is a comment
cube size 2 at 0 1 0     # so is this
```

## 2. Shapes

A line with a shape creates an object. Without properties it has its default size and sits at the origin.

| Shape | German | Dimensions | Default |
|---|---|---|---|
| `cube` | `würfel` | `size` (or `width height depth`) | 1 × 1 × 1 |
| `box` | `quader` | `width height depth` | 1 × 1 × 1 |
| `sphere` | `kugel` | `radius`, `segments` | radius 0.5 |
| `cylinder` | `zylinder` | `radius height`, `top` (top radius), `segments` | 0.5 / 1 |
| `cone` | `kegel` | `radius height`, `segments` | 0.5 / 1 |
| `pyramid` | `pyramide` | `width height` | 1 / 1 |
| `torus` | `ring`, `donut` | `radius tube` (thickness), `segments` | 0.5 / 0.15 |
| `capsule` | `kapsel` | `radius height` | 0.3 / 1 |
| `gem` | `edelstein`, `kristall` | `radius` | 0.5 |
| `ellipsoid rx ry rz` | `ellipsoide` | three radii (x y z) – a stretched sphere | – |
| `plane` | `ebene`, `fläche` | `width depth` | 4 × 4 |
| `text "…"` | `schrift` | `size` (letter height), `depth` (thickness), `round` | 1 / 0.25 |

Cubes and boxes can have **rounded edges**: `cube size 2 round 0.2`.

**Short form:** the first numbers after a shape are its size, so you don't have to write the property names:

| Short | Same as |
|---|---|
| `cube 2` | `cube size 2` |
| `box 2 1 3` | `box width 2 height 1 depth 3` |
| `sphere 0.5` | `sphere radius 0.5` |
| `cylinder 0.3 2` · `cone 0.3 2` · `capsule 0.3 2` | `radius 0.3 height 2` |
| `torus 1 0.2` | `torus radius 1 tube 0.2` |
| `pyramid 1 2` | `pyramid width 1 height 2` |
| `plane 4` · `plane 4 6` | `plane size 4` · `plane width 4 depth 6` |
| `text "Hi" 0.5` | `text "Hi" size 0.5` |

**`ground`** (German `boden`) puts a shape **on the floor**: its lowest point goes to y = 0, so you don't have to work out the height. With `at`, the lowest point goes to the y of `at` (e.g. on top of a table). It also works when the shape is turned.

```clay
cube 2 ground                  // stands on the floor (its middle is at y = 1)
cylinder 0.3 2 ground at 3 0 0
sphere 0.5 ground at 0 2 0     // lies on something that is 2 high
box 2 1 3 rotate 0 0 90 ground // turned: now 2 high, still on the floor
```

For text, the content comes right after `text`. Variables work too: `text (title + "!") size 1`. Text is **centered** on `at` (horizontally and vertically). `align left` makes the text start at `at`, `align right` makes it end there.

Text stands upright and is read from the front (+z). `facing x y z` turns its front that way: `text "7" facing 0 1 0` lies flat and is read from above (e.g. a number on a roof), `facing 1 0 0` is read from the right. Inside `mirror`, text stays **readable** on the mirrored side.

For a `capsule`, `height` is the **total** height including the round ends (so it is at least 2 × `radius`). For `cylinder` and `cone`, `at` is the middle of the height, not the bottom.

`size` works for every shape: for spheres it is the diameter, for cylinders the diameter and height.

```clay
cylinder radius 1 top 0.3 height 2       // cylinder, narrower at the top
cylinder radius 1 height 0.5 segments 6  // hexagonal plate
```

## 3. Properties

Properties come after the shape, in any order.

| Property | German | Values | Example |
|---|---|---|---|
| `at` | `bei`, `position` | x y z | `at 0 1 0` |
| `size` | `größe` | 1 or 3 numbers | `size 2`, `size 1 2 3` |
| `rotate` | `drehe` | degrees: only y, or x y z | `rotate 45`, `rotate 90 0 0` |
| `scale` | `skaliere` | 1 or 3 numbers | `scale 2`, `scale 1 3 1` |
| `color` | `farbe` | color | `color red` |
| `material` | – | material | `material metal` |
| `opacity` | `deckkraft` | 0 to 1 | `opacity 0.5` |
| `width height depth` | `breite höhe tiefe` | number | `width 3` |
| `radius tube top segments` | `dicke spitze segmente` | number | `radius 2` |

`at` is the **center** of the shape. That's why a cube with `size 2` sits exactly on the ground with `at 0 1 0`.

### Colors

```clay
color red               // English names (all 148 CSS colors: tomato, gold, skyblue …)
color rot               // German names: rot blau grün gelb schwarz weiß grau lila rosa braun …
color #ff8800           // hex code (also as a value: let paint = #ff8800)
color 255 136 0         // red green blue (0–255)
color rgb(255, 136, 0)  // the same
color hsl(30)           // color wheel in degrees: 0 red, 120 green, 240 blue
color hsl(30, 80, 40)   // hue, saturation %, lightness %
```

### Materials

| Material | German | Looks like |
|---|---|---|
| `normal` | `plastik` | Clay or plastic (default) |
| `matte` | `matt` | Dull, no shine |
| `shiny` | `glänzend` | Lacquered, with reflections |
| `metal` | `metall` | Metal |
| `glass` | `glas` | Transparent glass |
| `glow` | `leuchtend` | Glows by itself |

### Textures

`texture` puts a pattern on the surface – wood, bricks, marble, tiles, rust … It works on **every** shape (also `smooth`, `subtract`, `loft` and text) without any setup: the pattern is laid on from three sides and tinted with the shape's `color`.

```clay
box width 4 height 2.6 depth 3 at 0 1.3 0 color #b0482c texture brick 0.5   // brick wall: the pattern repeats every 0.5 units
pyramid size 4.6 1.4 3.6 at 0 3.4 0 color #6a2a20 texture roof 0.6
cylinder radius 0.4 height 0.9 at 3 0.45 0 color #8a5a30 texture wood
plane size 20 color #4a8a30 texture grass
cube at 0 0.5 4 color black texture checker 0.5 white                         // 3rd value = second color
box size 1.2 0.6 0.6 color #707880 material metal texture rust
```

`texture NAME [tile size] [second color]`

- **Tile size:** how big one repeat of the pattern is, in model units. Smaller = finer pattern. Each texture has a sensible default.
- **Second color:** for mortar, grout, veins, rust spots, the other checker squares, stripes and dots. Without it, these parts are a lighter or darker shade of the color (brick, marble and rust have their own default).
- `texture none` removes a texture; `texture` **alone** on a line applies to all following shapes, like `color`.
- A picture works too: `texture "C:/textures/planks.jpg" 2` (its own colors are used; it is repeated every 2 units).
- Textures also come along when you export **GLB** (as real pictures with UVs).

#### Photo textures (texture pack)

38 real photo textures, free from [Poly Haven](https://polyhaven.com) (CC0). Download them once in the app: click the **version** (top left) → **⬇ Download textures** (about 34 MB). They stay on your computer, also after updates.

```clay
box size 4 2.4 3 at 0 1.2 0 texture red_brick 1      // a real brick wall
box size 8 0.2 8 texture grass_path 2                 // tile size 2
cube texture oak_floor                                // default tile size
```

| Group | Names |
|---|---|
| wood | `oak_floor`, `parquet`, `old_planks`, `deck`, `painted_wood`, `tree_bark` |
| stone | `red_brick`, `old_brick`, `castle_wall`, `stone_wall`, `rock_face`, `mossy_rock`, `pebbles`, `sandstone`, `marble_floor`, `granite_tiles`, `floor_tiles` |
| roof | `slate_roof`, `roof_tiles` |
| ground | `forest_floor`, `leaves`, `dry_mud`, `snow`, `beach_sand`, `gravel`, `asphalt`, `grass_path` |
| concrete | `concrete_floor`, `concrete_wall`, `plaster`, `painted_plaster` |
| metal | `rusty_metal`, `green_rust`, `metal_plate`, `corrugated`, `blue_metal` |
| fabric | `denim`, `brown_leather` |

- Photos keep their own colors (the part color is not used) and have real bumps.
- If the pack is not downloaded, the shapes just have no texture and the status bar says how to get it.
- Names use `_` (`oak_floor`), because `-` is minus in Clay.

| Texture | German | Looks like | Tile size |
|---|---|---|---|
| `wood` | `holz` | wood grain with rings | 1 |
| `planks` | `bretter` | wooden boards with gaps (floors, decks, fences) | 2 |
| `bark` | `rinde` | tree bark with deep cracks | 1 |
| `marble` | `marmor` | marble with dark veins | 2 |
| `stone` | `stein` | stone blocks / cobblestones | 1.5 |
| `brick` | `ziegel` | brick wall with mortar | 1 |
| `tiles` | `fliesen` | square tiles with dark grout (3rd value: grout color, e.g. white) | 1 |
| `roof` | `dach` | roof tiles / shingles in overlapping rows | 1 |
| `checker` | `schach` | checkerboard (second color: 3rd value) | 1 |
| `stripes` | `streifen` | straight stripes | 1 |
| `dots` | `punkte` | polka dots | 1 |
| `grid` | `gitter` | thin grid lines | 1 |
| `hex` | `waben` | hexagon tiles / honeycomb | 1 |
| `scales` | `schuppen` | fish or dragon scales | 0.5 |
| `noise` | `rauschen` | soft blotchy variation (makes anything look less plastic) | 2 |
| `concrete` | `beton` | concrete / plaster with small pits | 2 |
| `sand` | `sand` | sand with ripples | 2 |
| `grass` | `gras` | grass / moss | 1 |
| `brushed` | `gebürstet` | brushed metal | 1 |
| `rust` | `rost` | rust patches (on metal, cars, ships) | 2 |
| `carbon` | `karbon` | carbon fiber weave | 0.5 |
| `fabric` | `stoff` | woven cloth | 0.4 |
| `leather` | `leder` | leather grain | 0.5 |
| `camo` | `tarnung` | camouflage blotches | 3 |

### For all following shapes

If `color`, `material`, `opacity` or `texture` stand **alone** on a line, they apply to every shape after it:

```clay
color blue
material shiny
cube at 0 0 0
cube at 2 0 0          // also blue and shiny
cube at 4 0 0 color red  // only this one is red
```

## 4. Variables and math

```clay
let house_width = 4
let h = 2.5
box width house_width height h at 0 (h / 2) 0
```

- `let name = value` creates or changes a variable. You can leave out `let`: `h = 3`.
- **Important:** math that contains spaces must be in **parentheses**: `at (i * 2) 0 0`. Without spaces this also works: `at i*2 0 0`.
- Operators: `+ - * / % ^` (`%` = remainder, `^` = power)
- Text goes in quotes: `let c1 = "gold"`

### Functions

| Function | Meaning |
|---|---|
| `sin(a) cos(a) tan(a)` | Angles in **degrees** |
| `sqrt(x)` | Square root |
| `abs(x) floor(x) ceil(x) round(x)` | Absolute value, round down, round up, round |
| `min(a, b, …) max(a, b, …)` | Smallest / largest number |
| `pow(a, b)` | a to the power of b |
| `random()` | Random number from 0 to 1 |
| `random(a, b)` | Random number from a to b |
| `randint(a, b)` | Random whole number from a to b |
| `rgb(r, g, b)`, `hsl(h, s, l)` | Compute colors |
| `pi` | 3.14159… |
| `if(condition, a, b)` | a if the condition is true, otherwise b |
| `lerp(a, b, t)` | In-between value: t=0 → a, t=1 → b |
| `clamp(x, a, b)` | x, but not below a and not above b |
| `noise(x, y, z)` | Smooth noise from 0 to 1 (for hills, rocks, waves) |
| `atan2(y, x) asin(x) acos(x)` | Angles back in degrees |
| `len(list)`, `pick(list)`, `range(n)` | See section 12 (Lists) |

### Randomness

Random numbers are **always the same** for the same code, so your model doesn't keep changing while you type. Use `seed` to get different random numbers:

```clay
seed 42
```

## 5. Loops: `repeat`

```clay
repeat 10 as i
  cube at (i * 1.5) 0.5 0 color hsl(i * 36)
end
```

- `i` counts from **0** to **9**.
- You can leave out `as i` if you don't need the counter.
- Loops can be nested:

```clay
repeat 5 as x
  repeat 5 as z
    cube at (x * 1.2) 0.5 (z * 1.2)
  end
end
```

## 6. Conditions: `if` / `else`

```clay
repeat 8 as i
  if i % 2 == 0
    cube at i 0.5 0 color white
  else
    sphere at i 0.5 0 color black
  end
end
```

Comparisons: `==` (equal, also `=`), `!=` (not equal), `<`, `>`, `<=`, `>=`
Combine with: `and`, `or`, `not`

## 7. Groups: `group`

Everything in a group is moved, rotated and scaled together. The group's color and material apply to everything inside.

```clay
group at 5 0 0 rotate 45 color gold
  cube at 0 0.5 0
  sphere at 0 1.5 0
end
```

## 8. Your own commands: `define`

With `define` you invent a new command. After its name come the names of the values it receives.

```clay
define tree h
  cylinder radius 0.2 height h at 0 (h / 2) 0 color sienna
  cone radius 1 height 2 at 0 (h + 1) 0 color forestgreen
end

tree 2
tree 3 at 4 0 0
tree 1.5 at -4 0 0 scale 0.7 rotate 20
```

- After the values you can use `at rotate scale color material opacity`.
- Values can also be given **by name**, in any order: `tree h 3 at 4 0 0`. Values that are colors (their default is in quotes) may be written without quotes: `robot c red`, `robot c #ff8800`.
- A command can be defined anywhere in the file, even below where it is used.
- Commands may call themselves (up to 40 levels deep), e.g. for fractals.

## 9. Combining shapes: `union`, `subtract`, `intersect`

Build shapes you can't make by sticking simple parts together: holes, hollows, cut-off parts.

| Command | German | What happens |
|---|---|---|
| `union` | `vereine`, `plus` | All shapes are merged into one |
| `subtract` | `minus`, `abziehen` | The **first** shape minus all the others (holes) |
| `intersect` | `schneide`, `schnitt` | Only what is inside **all** shapes at once remains |

```clay
// A mug
subtract
  union
    cylinder radius 1 height 2 at 0 1 0
    torus radius 0.55 tube 0.13 at 1.05 1.1 0 rotate 90 0 0
  end
  cylinder radius 0.86 height 2 at 0 1.15 0
end
```

- These blocks can be nested and can contain `repeat`, `if`, `group` and your own commands.
- Every shape keeps its color. A hole gets the color of the shape that was subtracted, so you can, for example, make the pips of a die black.
- A color on the block paints the whole result in one color: `subtract color red`.
- After the block word you can use `at rotate scale color material opacity`.
- Tip: make the subtracted shape a bit bigger than needed, otherwise paper-thin leftovers may remain.

## 10. Mirroring: `mirror`

Many things are symmetrical (faces, cars, planes). Build only one side and `mirror` makes the other:

```clay
sphere radius 1 at 0 1 0
mirror x
  sphere radius 0.15 at 0.35 1.3 0.9 color black    // one eye -> two eyes
end
```

- `mirror x` mirrors left/right, `mirror z` front/back, `mirror y` top/bottom.
- `mirror x z` makes **four** copies (e.g. four table legs from one).
- Text inside `mirror` is not written backwards: the copy stays readable.

## 11. Shapes from points: `lathe`, `extrude`, `pipe`

These three shapes take a block of `point` lines.

### `lathe` – spun shape

You describe **half of the outline** and ClayStudio spins it all the way around. Perfect for vases, bottles, glasses, chess pieces, lamps.
Each point is `point distance height` (distance from the center, height).

```clay
lathe segments 64
  point 0 0
  point 1 0
  point 0.8 1
  point 0.4 2
  point 0.5 2.5
end
```

If the outline starts and ends at distance 0, the shape is closed at the top and bottom.

### `extrude` – outline with thickness

You draw a flat outline (`point x y`) which then gets thickness (`depth`). For stars, hearts, wings, letters, gears.

```clay
extrude depth 0.4 round 0.05
  point 0 0
  point 2 0
  point 2 1
  point 1 2
  point 0 1
end
```

The outline lies in the x-y plane; the thickness goes forwards and backwards. With `rotate 90 0 0` it lies flat.

### `pipe` – tube along a curve

A tube with a `radius` that runs smoothly through all points (`point x y z`). For cables, hoses, roller coasters, handles. Pipes can also get thinner and thicker or be flat – see section 13.

```clay
pipe radius 0.1
  point 0 0 0
  point 1 2 0
  point 3 2 1
  point 4 0 1
end
```

### Computing points

The best part: points can be computed with `repeat`, `let` and `if`.

```clay
// A star with 5 points
extrude depth 0.4
  repeat 10 as i
    let r = 2
    if i % 2 == 1
      r = 0.85
    end
    point (sin(i * 36) * r) (cos(i * 36) * r)
  end
end
```

Your own commands can produce points too:

```clay
define circle r n
  repeat n as i
    point (cos(i * 360 / n) * r) (sin(i * 360 / n) * r)
  end
end

extrude depth 0.2
  circle 2 6     // hexagon
end
```

## 12. Building faster and more complex

### `array` – many copies at once

`array` turns its content into several copies. Each copy is moved further by `at`, rotated further by `rotate` and multiplied by `scale`.

```clay
// 12 columns in a circle
array 12 rotate 30
  cylinder radius 0.2 height 3 at 4 1.5 0
end

// Spiral staircase: each step higher and rotated further, k counts along
array 20 at 0 0.25 0 rotate 18 as k
  box width 2 height 0.1 depth 0.6 at 1 0 0 color hsl(k * 18)
end

// Each copy smaller
array 6 at 0 1 0 scale 0.8
  sphere radius 0.5
end
```

### More loops

```clay
repeat x from -2 to 2 step 0.5      // from -2 to 2 in steps of 0.5
  sphere radius 0.2 at x 1 0
end

repeat c in ["red", "gold", "teal"]   // for each item of a list
  cube at 0 0.5 0 color c
end
```

### Lists

```clay
let colors = ["tomato", "gold", "seagreen"]
let heights = [1, 3, 2, 5]

repeat 8 as i
  box height heights[i] at i (heights[i] / 2) 0 color colors[i]
end
```

- `list[i]` gets an item. Counting starts at **0**. If `i` is too large it wraps around (`colors[3]` is `"tomato"` again).
- `len(list)` = count, `pick(list)` = random item, `range(5)` = `[0, 1, 2, 3, 4]`, `range(2, 6, 2)` = `[2, 4, 6]`.
- A list with spaces after a command still belongs together: `repeat c in ["a", "b"]`.

### Your own functions: `fn`

For calculations you need often:

```clay
fn wave(x) = sin(x * 30) * 0.5 + 1
fn distance(x, z) = sqrt(x * x + z * z)

repeat x from 0 to 20
  cube size 0.4 at (x * 0.5) (wave(x)) 0
end
```

Functions may call themselves: `fn fact(n) = if(n <= 1, 1, n * fact(n - 1))`.

### Default values for `define`

```clay
define tower h=3 c="gray"
  cylinder radius 0.5 height h at 0 (h / 2) 0 color c
end

tower              // h=3, gray
tower 5            // h=5, gray
tower 2 "red"      // h=2, red
```

Values without a default must come first.

### Landscapes with `noise`

`noise` gives smooth random values – neighboring spots have similar values. Perfect for hills:

```clay
repeat x from -8 to 8
  repeat z from -8 to 8
    let h = round(noise(x * 0.3, z * 0.3) * 4 * 2) / 2 + 0.5
    box height h at x (h / 2) z color (if(h > 2.5, "white", "forestgreen"))
  end
end
```

## 13. Figures, clothing and details

These tools help with characters, animals and other organic models.

### `name` – give parts a name

Any shape or block can get a name with `name`. Other lines can then refer to it (`on`, `surface()`), and Claude can zoom in on it with a screenshot.

```clay
sphere radius 0.5 at 0 1.6 0 name head
cylinder radius 0.1 height 0.4 at 0 1.2 0 name "neck"
```

A name can be a word, a text in quotes, or math in parentheses: `name (side + "_hand")`.

### `smooth` – blend parts softly

Everything inside `smooth` melts together like clay. The number says how soft the transition is (in model units). No more hard seams at knees, shoulders or the chin.

```clay
smooth 0.15
  sphere radius 0.5 at 0 1.6 0 color peachpuff     // head
  capsule radius 0.35 height 1.2 at 0 0.9 0 color steelblue
  capsule radius 0.12 height 0.8 at 0.45 1 0 rotate 0 0 30 color peachpuff
end
```

- The colors blend too. `smooth 0.1 color red` paints everything the same.
- `detail 120` makes the surface finer (default 72, at most 200). Higher is slower.
- Anything works inside: groups, `repeat`, `define`, joints, `subtract` …
- A `smooth` block counts as one object: you move it in the code, not with the mouse.

### `joint` and `pose` – limbs that bend

A `joint` is a group that turns around its `at` point (the pivot). Build the arm hanging down from the shoulder, then set the angle with `pose`:

```clay
joint shoulder at 0.4 1.3 0
  capsule radius 0.1 height 0.6 at 0 -0.3 0          // upper arm
  joint elbow at 0 -0.6 0
    capsule radius 0.09 height 0.6 at 0 -0.3 0       // forearm
  end
end

pose shoulder rotate 0 0 40
pose elbow rotate -70 0 0
```

- `pose` may come before or after the joint. It turns the joint on top of its own `rotate`.
- Joints can sit inside each other; the inner one moves along with the outer one.
- If several joints have the same name (e.g. from a `define` used twice), the pose applies to all of them. Use names like `(side + "_elbow")` to tell them apart.

### `on`, `offset` and `aim` – placing on surfaces

`on` moves a part onto the closest point of the surface of a named part. You only give a rough position with `at`:

```clay
sphere radius 0.5 at 0 1.6 0 name head
sphere radius 0.06 on head at 0.17 1.7 1 color black          // eyes: "somewhere in front"
sphere radius 0.06 on head at -0.17 1.7 1 color black
box width 0.04 height 0.3 depth 0.02 on head at 0 1.3 1 offset 0.01   // a bit in front of the surface
```

`aim x y z` turns a part so its **up axis** (y – the height of cylinders, cones and capsules) points in that direction. `aim out` points it away from the surface – for hair, spikes, horns or buttons:

```clay
repeat 16 as i
  cone radius 0.06 height 0.25 on head at (cos(i * 22.5)) 2.2 (sin(i * 22.5)) aim out color saddlebrown
end
```

- `on` also finds parts inside groups, joints and `smooth`, and works across rotated groups.
- The named part must come **before** the line that uses it.
- With `aim`, an extra `rotate` turns the part around itself first (e.g. `rotate 45` spins it around its own axis).
- **Where the x axis points after `aim`:** with `along x y z` you choose it – it is laid onto the surface. Without `along`, x stays as close as possible to the world x axis (when the surface itself faces along x, x points along -z or +z). So a light strip lies the same way on the front and the back of a car:
  ```clay
  box width 0.5 height 0.04 depth 0.1 on body at 0 0.7 -9 aim out along 1 0 0 color red
  ```
- `on` measures the real shape – also lofts, gems and flat straps – and works on cut shapes (`subtract`) too. If a part can't be put exactly onto the surface (more than 0.01 away), the status bar shows a **warning** with the line and the distance instead of placing it wrong without a word.

### Vectors

`vec(x, y, z)` holds three numbers at once. `+ - * /` work value by value, and a vector can be used anywhere 3 numbers are needed:

```clay
let shoulder = vec(0.4, 1.3, 0)
let down = vec(0, -0.3, 0)
sphere radius 0.12 at shoulder
sphere radius 0.1 at (shoulder + down * 2)
cylinder radius 0.05 height 1 at shoulder aim (down + vec(0.2, 0, 0))
```

| Function | Meaning |
|---|---|
| `vec(x, y, z)` | A vector (also `vec(x, y)`) |
| `v[0] v[1] v[2]` | Its x, y and z value |
| `length(v)` | Length |
| `normalize(v)` | Same direction, length 1 |
| `dot(a, b)`, `cross(a, b)` | Dot and cross product |
| `surface("head", v)` | The point on the surface of "head" in direction `v` from its center |
| `surface_normal("head", v)` | The direction straight out of the surface there |

### `loft` – a skin over cross-sections (clothing)

A `loft` stretches a smooth skin over several outlines stacked on top of each other – for shirts, trousers, skirts, sleeves, bottles and boats. The outlines lie flat (x z) and can be:

- `ellipse width depth` (an oval)
- `rect width depth round r` (a rectangle, optionally rounded)
- `section … end` with your own `point x z` lines – for folds, collars or any shape

```clay
// A skirt with folds, open at the bottom and top
loft caps 0 color crimson
  section at 0 0 0
    repeat 48 as i
      let r = 0.75 + sin(i * 90) * 0.04      // folds
      point (cos(i * 7.5) * r) (sin(i * 7.5) * r)
    end
  end
  ellipse 0.9 0.7 at 0 0.4 0
  ellipse 0.7 0.5 at 0 0.8 0
end
```

- Each outline can have its own `at`, `rotate` and `scale`. Tilted outlines make bent sleeves.
- `caps 0` leaves the ends open; by default they are closed. `caps round 0.05` (or `round 0.05` on the loft) rounds the edges of both ends – the loft keeps its length.
- `segments 64` sets how many points go around (default 48).
- With 3 or more outlines, the skin runs smoothly through them. Add `crease` to an outline (`rect 2 0.8 at 0 1 0 crease`) for a **sharp edge** there instead of a smooth curve – good for body lines of cars.

### Pipes with changing thickness and flat straps

A 4th value on a `point` sets the radius there (or write `radius`): the pipe gets thicker or thinner in between.

```clay
pipe radius 0.05 color green          // a tail that gets thin
  point 0 1 0 0.12
  point 0.5 1.3 0.2 radius 0.08
  point 1 1.2 0.5 0.02
end
```

`profile width thickness` makes the pipe flat, like a strap or a belt. `facing x y z` says where its flat side points to (e.g. away from the body). With a profile, the 4th value of a point is the width there.

```clay
pipe profile 0.08 0.015 facing 0 0 1 color sienna    // backpack strap
  point 0.15 1.4 0.3
  point 0.17 1.1 0.36
  point 0.15 0.8 0.3
end
```

### `bend`, `twist` and `taper` – deforming

These bend, twist or narrow everything inside the block along its height (y), from the bottom up.

```clay
bend 60                          // bends to the side (+x), in degrees
  box width 0.3 height 3 depth 0.3 at 0 1.5 0
end

twist 90 taper 0.3               // twists and gets narrower at the top: a horn or a drill
  box width 0.6 height 2 depth 0.6 at 0 1 0
end
```

They can be combined: `deform bend 30 twist 45 taper 0.5 … end`. Negative values bend and twist the other way.

### Zoomed screenshots for Claude

Claude's `screenshot` tool can zoom in on named parts (`focus: "head"`, also a list), hide everything else (`isolate`), or show a spot (`center` + `radius`). So small details like eyes, lips or a logo can be checked properly.

- Views: `iso`, `front34` (three-quarter from the front, +z), `rear34` (three-quarter from behind, -z), `front`, `back`, `left`, `right`, `top`, `current`.
- `hide: ["stage", "floor"]` leaves named parts out of the picture; `distance: 3` puts the camera at that distance.
- For close-ups the camera stays **outside** the model and zooms in, so you never look through a wall.

### Not possible yet

- **Textures and printed pictures** (decals): patterns and logos still have to be built from shapes (e.g. `text` or `extrude` with a small `depth`, placed with `on`).
- **Real cloth simulation**: hanging fabric has to be shaped by hand with `loft` and `section`.

## 14. Big scenes fast

### `use` – ready-made parts

Write `use` and a part name, and the part appears. Change its values by name after it; `at`, `rotate`, `scale`, `color` and `material` work like on a group. The word `use` may also be left out: `tree height 3` works the same as `use tree height 3`.

```
use wheel radius 0.5 spokes 8 at 1 0.5 1.5
use window width 1 height 1.2 at 0 1.5 2
use door at 2 0 2
use tree height 3 at -3 0 0
use pine height 4 layers 5 at -5 0 2
use chair at 0 0 -1
use table width 1.6 at 0 0 0
use stairs steps 10 width 1.2 at 4 0 0
use gear radius 1 teeth 20 at 0 0.2 4 color silver material metal
use screw length 1 at 3 0 4
use head size 1 skin "tan" at 0 2 0
use fence length 6 posts 8 at 0 0 5
use lamp height 3 at 5 0 5
use rock size 1.5 variant 3 at -4 0 -4
```

The wheel has more values: `style "star"` / `"y"` / `"disc"`, `tread 30` (grooves in the tyre), `brake 1` (brake disc and caliper, `caliper "red"`), `rim "silver"`. Its spokes face -x; for wheels on the other side add `rotate 0 180 0`.

All parts and their values are listed under **⚙ Parts** in the app. Your own `define` works with `use` too (values by name). In the app, put the cursor inside a `define` and click **⚙ Parts → Save as my part**: it can then be used in every model.

### Ready-made things in one line: animals, people, vehicles, plants

Complex, realistic things are ready-made parts. One line builds a whole dragon with scaly skin, wings, curved horns, teeth, claws, spikes and a long tail:

```clay
dragon
dragon size 0.7 skin #7a1c1c belly #d8a860 wing #2b2b2b wings 80 at 5 0 0 rotate 0 -30 0
horse skin #3a2418 at -3 0 0
dog at -1 0 2
person height 1.8 shirt #8a2020 at 1 0 2
car paint #1a4a9a at 0 0 -5
flower at 0.5 0 3 petals white height 0.4
```

| Group | Parts |
|---|---|
| Animals | `dragon`, `horse`, `dog`, `cat`, `bird`, `fish`, `snake`, `spider`, `animal` (any four-legged animal) |
| People | `person`, `head` |
| Vehicles | `car`, `airplane`, `boat`, `wheel` |
| Plants | `tree`, `pine`, `flower`, `cactus` |
| Buildings and things | `door`, `window`, `stairs`, `fence`, `lamp`, `chair`, `table`, `rock`, `gear`, `screw` |

- Sizes are real, in meters: the horse is 1.6 m at the withers, the dog 0.57 m, a person 1.75 m, the car 4.3 m long. Everything faces +z and stands on the floor. `size` (or `height`/`length`) makes it bigger or smaller.
- Values by name can come anywhere in the line, also after `at`. Colors need no quotes.
- **⚙ Parts** in the app lists every part with all its values and shows its Clay code: copy it into your model to change anything.
- **animal** builds any other four-legged animal: `length` (of the body), `height` (at the shoulder), `body` (1 = normal thickness), `neck`, `head`, `snout` (1 = normal), `ear` (0 none, 1 pointy, 2 floppy), `tail`, `curl` (tail angle; negative = hanging down), `hoof 1`. A cow: `animal length 1.6 height 1.35 body 1.15 neck 0.3 snout 1.3 ear 1 tail 1.4 curl -60 hoof 1 skin white dark black`.

### Building anything realistic (a recipe for people and AI agents)

For things that are not ready-made, this way works for almost anything – animals, monsters, people, plants, vehicles:

1. **Use real sizes in meters** and let the thing face +z, standing on y = 0. Look up the real proportions first (a horse is 1.6 m high and 2.4 m long, its head 0.6 m).
2. **Big masses with `ellipsoid`** – one for each body part: ribcage, chest, hips, belly, skull. `ellipsoid 0.15 0.16 0.24 at 0 0.45 0.1` (radius in x, y and z).
3. **Everything long with `limb`** – legs, arms, necks, tails, horns, fingers, stems, branches: from joint to joint, getting thinner. Real joints bend (a dog's hind leg goes back at the hock).
4. **Put it all in one `smooth` block** with a small value (`smooth 0.04`): the parts grow together like a real body. Add `texture noise` (fur, skin), `texture scales` (reptiles, fish) or `texture bark` – and `displace … scales` / `wrinkles` / `noise` for real bumps in the surface. Use `wide` for limbs that are flat or oval (tails, bellies).
5. **Details outside the smooth block**: eyes (`material shiny`), nose, claws, teeth, ears, hair strands (many thin limbs), spines.
6. **`mirror x`** for everything that comes in pairs; **`repeat`** with `random` for hair, spines, scales.
7. **Thin curved skins** (wings, sails, fins, leaves, ears): `membrane` with points around the outline, `sag` for the bulge, a 4th value per point for edges that curve in.
8. **Hard objects** (cars, boats, buildings): `box … round`, `cylinder`, `extrude` for flat outlines (wings, sails, fins), `subtract` for holes and cut-off shapes, ready-made `wheel`, `window`, `door`. Faceted things (gems, crystals, low-poly): `mesh` with `vertex` and `face`.
9. **Surface and light**: `roughness`/`metalness`/`gloss` for real materials, `pipe … onto "part"` for veins, seams and cables lying on the body, a `light` or two for mood.
10. **Check it**: `check_model` (MCP) says whether every part is closed and can be 3D-printed.

The ready-made parts are written exactly like this – their code in **⚙ Parts** is a good model to copy.

### `limb` – a rounded limb that gets thinner

`limb` goes from one point to the next and gets thinner (or thicker) on the way – for legs, necks, tails, horns, fingers and muscles. Inside `smooth` the limbs blend into the body.

```clay
limb from 0 1 0 to 0 0.5 0.1 radius 0.12 0.06              // two points: start and end radius
limb from 0 1 0 to 0 0.5 0.1 to 0 0 0.2 radius 0.12 0.05   // more points: the radius changes along the way
limb from 0 1 0 to 0 0.5 0.1 to 0 0 0.2 radius 0.12 0.08 0.05   // or one radius per point
```

It is much easier than working out where a `capsule` must stand and how it is turned: just say where the limb starts and ends.

**Oval limbs with `wide`:** real bodies are rarely round. `wide` says how many times wider (sideways) than high the limb is – one value, start and end, or one per point. A flat dragon tail, a snake belly, a car roof pillar, a leaf stem:

```clay
limb from 0 1.1 -1 to 0.4 0.6 -2.4 to 1 0.3 -3.5 radius 0.35 0.03 wide 1.3 1.5   // flat tail
limb from 0 0 0 to 0 0 1 radius 0.1 wide 0.7                                        // taller than wide
```

`sweep` is the same as `limb` (other 3D programs call it that).

### `membrane` – curved skin between points (wings, sails, fins, leaves)

`membrane` stretches a thin skin over an outline of points – like the skin of a bat or dragon wing, a sail in the wind, a fish fin or a leaf. Unlike a flat `extrude` it is curved:

```clay
membrane depth 0.012 sag 0.05 color #6e2424
  point 0 0.15 0
  point 0.5 0.3 0 0        // 4th value: how far the edge to the next point curves in (0 – 0.9)
  point 1.7 0.1 0 0.22
  point 1.5 -0.5 0 0.28
  point 1.15 -0.9 0 0.3
  point 0.6 -1.0 0 0.22
  point 0 -0.75 0 0
end
```

- The points go around the outline, in 3D (x y z), so the skin can follow bones that are not in one plane.
- `sag` – how far the middle bulges out (like a soap film pushed by air), in meters; negative bulges to the other side.
- `scallop` – how far all edges curve in between the points (0 = straight). A 4th value on a point sets it just for the edge from that point to the next: 0 along a bone, 0.2–0.3 between finger tips.
- `depth` – thickness (0.02). The skin is closed, so it can be 3D-printed.
- Put the bones (`limb`) along the edges, a membrane can't be inside `smooth`.

### `displace` – real bumps in the surface

`texture` only paints a pattern. `displace` changes the shape itself, so scales, bumps and wrinkles catch the light and cast shadows. It goes on a `smooth` block: `displace height size pattern`.

```clay
smooth 0.08 detail 170 displace 0.018 0.11 scales texture scales 0.15
  ellipsoid 0.44 0.5 0.75 at 0 1.2 0
  limb from 0 1.1 -0.9 to 0.8 0.3 -3 radius 0.35 0.03
end
```

| Pattern | Looks like |
|---|---|
| `noise` | soft bumps – skin, rock, clay, snow |
| `scales` | raised cells with grooves – dragons, reptiles, fish, pine cones |
| `wrinkles` | ridges – elephant skin, old faces, fabric folds |
| `bark` | long cracks – tree trunks, wood |

- The height is in meters: about a tenth of the size looks natural (`displace 0.01 0.1`).
- The bumps can't be smaller than the grid of the smooth block: raise `detail` (up to 200) for small scales, or combine with `texture` for the finest pattern.

### `mesh` – your own points and faces (crystals, gems, low-poly, scanned shapes)

When no shape fits, list the corners and the faces yourself:

```clay
mesh color #7fd3ff material glass
  vertex 0 1.2 0       // 1
  vertex 0.5 0.4 0     // 2
  vertex 0 0.4 0.5     // 3
  vertex -0.5 0.4 0    // 4
  vertex 0 0.4 -0.5    // 5
  vertex 0 0 0         // 6
  face 1 2 5
  face 1 3 2
  face 1 4 3
  face 1 5 4
  face 6 5 2
  face 6 2 3
  face 6 3 4
  face 6 4 5
end
```

- `vertex x y z` (or `point`) adds a corner. The corners are counted from **1** in the order they are written.
- `face a b c …` joins 3 or more corners to a flat face (4 corners = a quad, more = a polygon).
- The faces are turned outwards by themselves when the mesh is closed, and `check_model` tells you if it is.
- Edges are sharp (facets, like a gem). `mesh soft` makes it smooth.
- Up to 200,000 triangles. Use `repeat` and `let` to compute the points.

### `onto` – lines that lie exactly on a surface

`pipe` and `limb` with `onto "name"` put every point onto the surface of a named part – for veins, seams, cables over a body, cracks, straps, stripes on a ball:

```clay
sphere 1 at 0 1 0 name "ball" color #cc4433
pipe radius 0.02 onto "ball" offset 0.01 color gold
  repeat 13 as i
    point cos(i * 30) 1 + sin(i * 30) * 0.3 sin(i * 30)
  end
end
```

- Write the points roughly near the part; each point is pulled to the closest spot on its surface. Between the points the line follows the surface too.
- `offset` lifts the line off the surface (half the thickness keeps it from sinking in).

### `roughness`, `metalness`, `gloss` – exact material values

Besides the ready materials (`shiny`, `metal`, `glass` …) each shape (and `group`) takes exact values between 0 and 1:

```clay
sphere 0.3 color #b87333 metalness 1 roughness 0.25      // polished copper
box 1 0.1 1 color #222 roughness 0.9                      // matt rubber
cylinder 0.2 0.5 color red gloss 1                        // car paint with a clear coat
```

- `roughness` – 0 = mirror-smooth, 1 = matt.
- `metalness` – 0 = plastic, wood, skin; 1 = metal.
- `gloss` – a shiny clear layer on top (car paint, varnish, wet skin, candy).

### `light` – lamps in the scene

```clay
light at 0 2.5 0 color #ffd9a0 power 3 reach 6 shadow
light at -2 1 2 color #6688ff power 1.5
```

- A point light at `at`, with `color` and `power` (1 = soft, 5 = bright).
- `reach` – how far the light goes (meters; without it, it goes on forever but gets weaker).
- `shadow` – the light casts shadows (costs speed: use it on one or two lights).
- At most 16 lights per model. `light` inside `mirror` makes a second lamp.

### `scatter` – many copies on a surface

`scatter N on "name" … end` puts N copies of the lines inside at random places on the surface of a named part. Each copy is turned to stand on the surface and spun randomly.

```
plane size 20 name "ground" color darkolivegreen
scatter 300 on "ground" top upright
  use pine height (2 + random() * 2)
end
```

- `area 10 10` instead of `on "name"`: random places on a flat area (x z) around the block's position.
- `top` – only on surfaces that face up (terrain, tables).
- `upright` – keep the copies standing straight instead of tilting with the surface.
- `seed 5` – other random places. `as i` – counter of the copy.
- `color`, `material`, `name` work like on a group.

### Curves: `spline`, `curve` and `along`

A curve is a list of points: `let path = [vec(0, 0, 0), vec(2, 1, 0), vec(4, 0, 2)]`. Clay draws a smooth curve through all of them.

- `curve(path, 40)` – 40 evenly spaced points on the curve. In `pipe`, `lathe` and `extrude`, `point curve(path, 40)` adds them all at once.
- `spline(path, t)` – one point on the curve, `t` from 0 (start) to 1 (end). `spline_dir(path, t)` – the direction there.
- `along path 12 … end` – 12 copies evenly along the curve. `follow` turns each copy's up axis along the curve, `closed` makes a loop, `as i` counts.

```
let path = [vec(-4, 0.5, 0), vec(0, 2, -2), vec(4, 0.5, 0)]
pipe radius 0.08 color orange
  point curve(path, 50)
end
along path 15 follow
  sphere radius 0.15 color gold
end
```

### `param` – sliders

`param name value from min to max` makes a variable with a slider in the 3D view. Drag the slider to try values live; when you let go, the value is written into the code. `step 0.5` sets the step size.

```
param height 3 from 1 to 8
param floors 4 from 1 to 12
repeat floors as i
  box width 4 height (height / floors - 0.1) depth 4 at 0 (i * height / floors + height / floors / 2) 0
end
```

### `sculpt` – shaping like clay with brushes

Click **✋ Sculpt** above the 3D view (or press **B**) and drag over the model with a brush, like in Blender's sculpt mode:

| Brush | Does |
|---|---|
| **Draw** | Builds up clay along the stroke (Shift: digs in) |
| **Carve** | Digs in (Shift: builds up) – eye sockets, grooves, wrinkles |
| **Smooth** | Evens out bumps and dents |
| **Flatten** | Pushes the surface towards a flat plane |
| **Grab** | Pulls the surface – noses, ears, horns, tails |

- **Size** and **Strength** are sliders in the brush panel; **[** and **]** change the size. **Mirror left/right** makes every stroke on both sides (x).
- Dragging on empty space still turns the view. **Esc** or **B** ends sculpting.
- Every stroke is saved as a line in the code, so **Ctrl+Z** undoes it and the model can still be changed in code. The first stroke on a part puts it into a `sculpt` block by itself:

```clay
sculpt name "head" color #e0b090
  sphere radius 1 at 0 1.5 0
  stroke carve 0.15 0.045 at -0.28 1.78 0.92          // left eye
  stroke carve 0.15 0.045 at 0.28 1.78 0.92           // right eye
  stroke draw 0.12 0.1 at 0 1.58 1  0 1.42 1          // nose (a path of 2 points)
  stroke grab 0.5 by 0 0.4 0 at 0 2.5 0               // pull the top up
  stroke smooth 0.3 0.6 at 0 2.6 0
  stroke flatten 0.8 1 normal 0 -1 0 at 0 0.5 0       // flat bottom
end
```

- `sculpt` works like `smooth`: everything inside melts together (default softness 0.03), then the strokes shape it. `sculpt detail 150` gives finer details (slower).
- `stroke BRUSH SIZE STRENGTH at x y z  x y z …` – the points are the path of the stroke, in the coordinates of the sculpt block. For draw and carve the strength is the height in model units; for smooth and flatten it is 0 … 1.
- `stroke grab SIZE by dx dy dz at x y z` pulls the surface at that point by that distance. `stroke flatten … normal x y z` says which way the flat side faces.
- Brushes in German: `auftragen`, `graben`, `glätten`, `abflachen`, `ziehen`; `formen` = `sculpt`, `strich` = `stroke`.
- Parts made several times from one line (repeat, array, define) can't be sculpted by clicking – sculpt the original or write the strokes into the code.

### `sculta` – exact hard parts (Sculta addon)

[Sculta](https://github.com/wrong-nebula/sculta) is a separate, open-source 3D engine (by wrong-nebula, GPL-3.0) for exact, hard parts: clean holes, beveled edges, gears, threads, text. ClayStudio doesn't ship it – download it once in the app: click **🧩 Addons** (top bar) → **Download Sculta**. ClayStudio then runs it as its own program.

```
sculta "case" at 0 0 0 color #c04a30
  body = box(4, 2, 0.4) | bevel(vertical, 0.2)
  body = body | cut(cyl(0.5, 1)) | cut(cyl(0.2, 1), at=[(-1.5,-0.6,0), (1.5,-0.6,0), (-1.5,0.6,0), (1.5,0.6,0)])
  knob = gear(12, m=0.1, h=0.3, bore=0.1, at=(1.2, 0, 0.35))
end
```

- The lines between `sculta` and `end` are **Sculta code** (Sculta-Pipe), not Clay. Every named part (`body = …`) is shown. Sculta's own commands: `box cyl cone sphere torus pipe revolve extrude2d loft gear thread text3d` and `| cut add intersect bevel shell subsurf mirror array radial move rot scale`. Full list: `sculta spec` in a terminal, or the Sculta page.
- **In Sculta, z points up** (in Clay it is y). The finished part is turned so that it stands upright in ClayStudio.
- The `sculta` line takes the normal properties: `at`, `rotate`, `scale`, `name`, `color`, `material`, `texture`. Without `color` the part keeps Sculta's colors (`| color(0.8, 0.3, 0.2)`).
- `{expr}` inside the code puts in a Clay value, so sliders work: `param w 4 from 1 to 8` and then `box({w}, 2, 0.4)`.
- A sculta part can be used in `subtract` / `union` / `intersect` and in groups, but not inside `smooth` or `sculpt`.
- For safety Sculta runs without file access (no `load("…")`).
- Files with `sculta` blocks need the addon on every computer that opens them.

### `bevel`, `shell` and `subdivide`

- `bevel 0.05 … end` – rounds every edge of the shapes inside, also edges made with `subtract`.
- `shell 0.05 … end` – makes the shapes inside hollow with this wall thickness. Cut it open with `subtract`:
  ```
  subtract
    shell 0.08
      sphere radius 1
    end
    cube size 2 at 0 1 0
  end
  ```
- `subdivide 2 … end` – smooths the shapes like Blender's Subdivision Surface (1 to 4). A cube becomes a soft blob; boxes become rounded body shapes.

`bevel` and `shell` take `detail 120` for a finer mesh (like `smooth`).

### Speed

`subtract` with many holes is fast: holes that don't touch each other are cut out in one step (a plate with 100 holes builds in under a second).

Identical shapes (same size, color and material) are drawn as **instances**: 10,000 copies still move smoothly. Write big scenes with `scatter`, `array`, `repeat` and `use`; Clay allows 20,000 shapes.

## 15. German keywords

Clay also understands German. Both can be mixed freely.

| English | German |
|---|---|
| `let` | `setze` |
| `repeat … as … end` | `wiederhole … als … ende` |
| `if … else … end` | `wenn … sonst … ende` |
| `group` | `gruppe` |
| `define` | `definiere` |
| `color at size rotate scale` | `farbe bei größe drehe skaliere` |
| `width height depth` | `breite höhe tiefe` |
| `union subtract intersect` | `vereine minus schneide` |
| `mirror` | `spiegle` |
| `lathe extrude pipe point` | `drehform profil rohr punkt` |
| `text round` | `schrift rund` |
| `array fn from to step` | `reihe funktion von bis schritt` |
| `joint pose smooth` | `gelenk pose weich` |
| `bend twist taper section rect` | `biege verdrehe verjüngen querschnitt rechteck` |
| `on offset aim align ground limb` | `auf abstand ziel ausrichtung boden glied` |
| `scatter along bevel shell subdivide` | `verteile entlang fase hohl unterteile` |
| `membrane displace wide` | `membran (haut, flughaut) relief breit` |
| `mesh vertex face` | `netzform eckpunkt facette` |
| `onto light power reach shadow` | `drauf licht helligkeit reichweite schatten` |
| `roughness metalness gloss` | `rauheit metallisch glanz` |
| `param use` | `regler nimm` |
| `and or not` | `und oder nicht` |

## 16. Limits

- At most 20,000 shapes per model
- `repeat` at most 100,000 times
- Variables can't have the same name as a command (`cube`, `repeat`, `ring`, nor German ones like `farbe` or `höhe` …)
- A variable may have the name of a color (`let orange = 2`), but then `color orange` uses the variable – the status bar warns about that.
- `define` works for the whole block it is in, even before its line – but not inside other blocks. Put shared commands at the top level.

## 17. Error messages

Clay tells you which line is wrong and makes suggestions:

```
Line 2: I don't know the command "sphre". Did you mean "sphere"?
Line 5: "at" needs 3 values.
Line 1: The "repeat" in line 1 is missing its "end".
```

While there is an error in the code, ClayStudio keeps showing the last working model.

## 18. Building with the mouse (like Blender)

You don't have to type everything. In the 3D view:

| Key | What happens |
|---|---|
| Click | Select an object (Alt+click: the whole group) |
| `G` / `R` / `S` | Arrows to move / rotate / scale – **the code changes with it** |
| Hold Ctrl | Snapping (0.5 steps, 15°) |
| `Shift+A` | Add a new object (shapes, group, copies, drill a hole, vase …) |
| `Shift+D` | Duplicate |
| `X` / `Delete` | Delete |
| `H` / `Alt+H` | Hide / show everything again |
| `1` `3` `7` `0` | Front / right / top / angled view (Ctrl = from the other side) |
| `5` | Perspective ↔ orthographic |
| `Z` | Shading: material, solid, wireframe, X-ray |
| `Home` / `.` | Show everything / show selection |

On the right you see the **Scene** (all objects as a tree, with an eye to hide them) and the **Properties** of the selected object. There you can change position, rotation, size, color and material with numbers. Everything goes straight into your code, and **Ctrl+Z** undoes it.

Objects that are created several times from the same line in `repeat`, `array` or `define`, and values that contain math (`at (i * 2) 0 0`), are not changed by ClayStudio itself – edit those in the code.
