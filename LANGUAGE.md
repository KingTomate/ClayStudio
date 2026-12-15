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
| `plane` | `ebene`, `fläche` | `width depth` | 4 × 4 |
| `text "…"` | `schrift` | `size` (letter height), `depth` (thickness), `round` | 1 / 0.25 |

Cubes and boxes can have **rounded edges**: `cube size 2 round 0.2`.

For text, the content comes right after `text`. Variables work too: `text (name + "!") size 1`.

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
color #ff8800           // hex code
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

### For all following shapes

If `color`, `material` or `opacity` stand **alone** on a line, they apply to every shape after it:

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

A tube with a `radius` that runs smoothly through all points (`point x y z`). For cables, hoses, roller coasters, handles.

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

## 13. German keywords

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
| `and or not` | `und oder nicht` |

## 14. Limits

- At most 20,000 shapes per model
- `repeat` at most 100,000 times
- Variables can't have the same name as a command (`cube`, `repeat`, `ring`, nor German ones like `farbe` or `höhe` …)

## 15. Error messages

Clay tells you which line is wrong and makes suggestions:

```
Zeile 2: Den Befehl "kugle" kenne ich nicht. Meintest du "kugel"?
Zeile 5: Nach "at" müssen 3 Werte stehen.
Zeile 1: Zum "repeat" in Zeile 1 fehlt das "end".
```

While there is an error in the code, ClayStudio keeps showing the last working model.

## 16. Building with the mouse (like Blender)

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
