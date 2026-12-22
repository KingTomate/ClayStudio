# ClayStudio

**Build 3D models by writing simple code – even complex ones.**

ClayStudio is a 3D app for Windows (and the browser). On the left you write code in the **Clay** language, and in the middle your 3D model appears instantly. Just like in **Blender**, you can also move, rotate and scale objects with the mouse, and the code updates with it. Export finished models as STL (3D printing), OBJ or GLB (Blender, Roblox, web).

**Figures and organic models:** `smooth` (parts melt together), `joint` + `pose` (bendable limbs), `name` + `on` + `aim out` (place details on surfaces), vectors, `loft` (clothing), flat pipes with changing thickness, `bend`/`twist`/`taper`, and zoomed screenshots for Claude.

**Like Blender:** a Blender-style interface (scene tree, properties, G/R/S, Shift+A …), **Claude can build models directly via MCP**, `array`, lists, custom functions, `noise`, and a loading screen.

**Coding help:** autocomplete while typing (type `le`, press **Tab** → `let`) and a built-in **AI Assistant**: paste your own OpenRouter key (or Anthropic key), pick any model (Claude, GPT, Gemini …), describe what you want, and the AI writes the Clay code straight into the editor (with Undo and "Fix the error").

```clay
// A die: rounded cube minus spheres
subtract
  cube size 2 round 0.3 color ivory
  sphere radius 0.2 at 0 0 1 color black
  sphere radius 0.2 at 1 0.5 0.5 color black
end
```

## Install

Under **[Releases](../../releases)** there are two files:

| File | What |
|---|---|
| `ClayStudio-Setup-1.1.4.exe` | **Installer** – adds ClayStudio to the Start menu and desktop. `.clay` files then open with a double-click. |
| `ClayStudio-1.1.4-portable.exe` | No installation – just run it, e.g. from a USB stick. It unpacks briefly on startup (with a splash image). |

On first launch Windows may show "Windows protected your PC" because the app isn't signed. Click **More info → Run anyway**.

**No install, in the browser:** download the folder and double-click `index.html`.

## What ClayStudio can do

**Shapes:** cube (also with rounded edges), box, sphere, cylinder, cone, pyramid, torus, capsule, gem, plane, **3D text**

**Tools for complex models:**
- **Boolean:** `union` (merge), `subtract` (cut holes), `intersect` (overlap only)
- **Mirror:** `mirror x` – build one side, the other appears automatically
- **Lathe:** `lathe` – vases, bottles, chess pieces from an outline
- **Extrude:** `extrude` – stars, wings, logos from points with thickness
- **Pipes:** `pipe` – tubes and cables along a curve
- **Copies:** `array 12 rotate 30` – circles, rows, staircases in one line
- **Programming:** variables, math, loops (`repeat x from 1 to 10`, `repeat c in [...]`), lists, if/else, groups, custom commands with default values, custom functions (`fn`), randomness and `noise` for landscapes. Points for shapes can be computed too.

**Big scenes fast (1.0.4):**
- **Ready-made parts:** `use wheel`, `use tree`, `use window` … 14 parts with their own values, plus your own parts (⚙ Parts)
- **Scatter:** `scatter 300 on "ground" top` – forests, rocks, crowds on any surface
- **Curves:** `along path 20 follow`, `curve(path, 40)` – copies and pipes along smooth curves
- **Sliders:** `param height 3 from 1 to 8` – drag to try sizes live
- **Modifiers:** `bevel` (round edges, also after cuts), `shell` (hollow), `subdivide` (smooth like Blender)
- **Fast:** identical shapes are drawn as instances – 10,000 trees stay smooth

**Watertight cuts (1.1.4):**
- `subtract`, `union` and `intersect` now give closed, printable shapes
- Lamps inside `smooth`, `subtract` or `bevel` keep shining; clear error for `on` / `onto` a lamp

**Shorter code, animals in one line (1.1.3):**
- Realistic things in one line: `dragon`, `horse`, `dog`, `cat`, `bird`, `fish`, `snake`, `spider`, `person`, `car`, `airplane`, `boat`, `flower`, `cactus` (`dragon skin red wings 80 at 3 0 0`), `animal` for any other four-legged animal
- `ellipsoid 0.3 0.4 0.6` and a recipe in the language reference for building anything realistic (also for AI agents)
- `membrane` for curved skins between points (wings, sails, fins, leaves), `displace` for real scales, bumps and wrinkles in the surface, `wide` for oval limbs
- `mesh` with your own `vertex` and `face` lines (gems, crystals, low-poly), `onto` to lay pipes exactly on a surface, `roughness` / `metalness` / `gloss` on every shape, `light` for lamps with shadows, and the MCP tool `check_model` that tells whether a model can be 3D-printed (cut and smooth parts are repaired to be watertight)
- `limb from … to … radius 0.12 0.06` – rounded limbs that get thinner, for legs, necks, tails and horns
- Short forms: `cube 2`, `box 2 1 3`, `sphere 0.5`, `cylinder 0.3 2`; `ground` puts a shape on the floor
- Values by name for your own commands (`tower h 3 c red`), ready-made parts work without `use`
- `subtract` with many holes is much faster (100 holes: 0.8 s instead of 5.8 s)

**Discord status (1.1.2):**
- While ClayStudio is open, Discord shows it with its logo ("Building a 3D model")
- Help → Discord status: switch it off, or also show the model name (off by default)
- Talks only to the Discord app on your PC; without Discord nothing happens

**Addons window (1.1.1):**
- New **🧩 Addons** button in the top bar: the texture pack and Sculta in one place, with a short Sculta guide and a ▶ Try an example button
- Once Sculta is installed, Claude (MCP) uses it by itself for exact parts

**Sculta addon (1.1.0):**
- Exact, hard parts in your Clay code: `sculta "case" at 0 0 0 … end` holds [Sculta](https://github.com/wrong-nebula/sculta) code – clean holes, beveled edges, gears, threads, 3D text
- Sculta is a separate open-source program (by wrong-nebula, GPL-3.0). It is **not** part of ClayStudio: download it once in the app – click **🧩 Addons** (top bar) → **⬇ Download Sculta** (4 MB, the official release, checked after the download)
- Sculta parts work with `at`, `rotate`, `color`, `subtract`/`union`, sliders (`{w}` puts in a Clay value) and every export; Sculta errors point at the right line
- For AI agents: `sculta_reference` returns the Sculta language and tells whether the addon is installed

**Quick tabs and better examples (1.0.11):**
- Switching back to a tab shows its model at once – it is kept built instead of being made again (the last 4 tabs)
- Closing a tab and opening a new one no longer stutters; the outliner stays fast with thousands of shapes
- New example models: the start scene, house, spaceship, robots, vase and the German lighthouse show textures, ready-made parts, scatter and sliders

**Faster with many shapes (1.0.10):**
- Thousands of shapes stay smooth: copies with different colors or sizes (boxes, spheres, cylinders, cones, pyramids, gems, planes) are drawn together in one go
- The 3D view no longer walks through every single copy each frame – up to 10–30× faster with big repeat/scatter scenes

**Texture pack (1.0.9):**
- 38 real photo textures (wood floors, bricks, stone walls, roofs, forest ground, sand, snow, asphalt, rusty metal, denim, leather …), free from [Poly Haven](https://polyhaven.com) (CC0)
- Download them once inside the app: click **🧩 Addons** (top bar) → **⬇ Download textures** (33 MB, checked after the download)
- Use them like the patterns: `texture red_brick 1`, `texture oak_floor` – also for AI agents (`list_textures`, `set_texture`)

**Sculpting (1.0.7):**
- **✋ Sculpt (B):** shape the model like clay with brushes – draw, carve, smooth, flatten, grab – with size, strength and left/right mirror
- Every stroke is saved as a `stroke` line in a `sculpt` block: Ctrl+Z works, and the model stays code
- For AI agents: the `sculpt` tool (brush strokes on named parts in world coordinates, snapped onto the surface) – since 1.0.8 also in scenes (tabs) that are not open

**Textures (1.0.6):**
- `texture brick 0.5` – 24 ready-made patterns: wood, planks, bark, marble, stone, brick, tiles, roof, checker, stripes, dots, grid, hex, scales, noise, concrete, sand, grass, brushed, rust, carbon, fabric, leather, camo
- Works on every shape (also smooth, cut and loft shapes) with no UV setup; tinted by the color, with optional tile size and second color
- Picture files work too: `texture "C:/textures/wood.jpg" 2`
- Textures are kept when exporting GLB
- For AI agents: `list_textures` and `set_texture` (give named parts a texture in one call)

**Precise and safe (1.0.5):**
- **`on` measures the real surface** of lofts, gems, text and flat straps – lights land exactly on a car body. If a part can't be placed exactly, the status bar shows a warning with the line and the distance
- **`aim out along 1 0 0`** chooses which way a part's x axis points; without it there is one fixed rule
- **Lofts:** `caps round 0.05` rounds the ends, `crease` on a section makes a sharp body line
- **Text:** `facing 0 1 0` lays it flat; inside `mirror` it stays readable
- **Colors as values:** `let paint = #e8740c`; a warning when a variable has a color's name
- **`use wheel`** with `style "y"`/`"disc"`, `tread`, `brake` (disc + caliper)
- **Undo per scene:** Ctrl+Z only ever touches the scene you are in
- **Backups:** before Claude replaces or closes a scene, the old code is saved (last 20 per scene)

**App:**
- The model rebuilds instantly as you type
- Error messages with tips (`Did you mean "sphere"?`)
- **Like Blender:** scene tree, properties panel, move/rotate/scale gizmos, Shift+A to add, views 1/3/7, ortho (5), wireframe/X-ray (Z), axis gizmo – everything writes straight into the code
- Clicking an object in the 3D view jumps to its line of code
- **Several scenes as tabs** (Ctrl+T); each tab remembers its code and camera
- **Watch Claude work live:** when an agent builds via MCP, the lines it writes light up and the model grows step by step
- **Editor:** snippets (`rep` + Tab fills in a whole `repeat` block), hover help for every word
- **AI Assistant:** watch the model appear while the AI writes, let it check its own result with pictures, or get 3 variants to pick from
- 6 materials: normal, matte, shiny, metal, glass, glow
- Menu with Save, Save As, Open, Export
- 19 examples: figure, Ferris wheel, island, die, mug, vase, chess pieces, spaceship, star, castle, robot …
- English or German: `cube size 2 at 0 1 0` = `würfel größe 2 bei 0 1 0`

## Connect Claude (MCP)

Claude can use ClayStudio directly: write code, read errors, **look at the model as an image** and improve it, and export it.

1. Open ClayStudio → click **✦ Claude** at the top (or menu *Claude → Connect Claude*)
2. Click **Add automatically** for Claude Desktop or Claude Code
3. **Start a new Claude session** (restart Claude Desktop, or open a new chat in Claude Code) – an already running session doesn't see the new tools. Then ask something like: *"Build me a castle with four towers in ClayStudio."*

The button runs `claude mcp add` for you and checks the result with `claude mcp get claystudio`.

Tools for Claude: `language_reference`, `get_code`, `set_code`, `edit_code` (also several edits at once), `wait_build`, `screenshot` (views like `front34`/`rear34`, `hide`, `focus`, close-ups), `get_scene` (filter by name, line or area), `get_example`, `export_model`, `open_scene`, `close_scene`, `rename_scene`, `restore_backup`, `list_textures`, `set_texture`, `sculpt`.

**Working side by side:** every Claude connection remembers its scene. Claude can change a scene in the background while you work in another tab – your tab is never switched. Every answer names the scene, the build number and how long the build took. Big models no longer time out: the code is saved at once and Claude can wait for the build with `wait_build`. Backups of replaced code are in `%APPDATA%\ClayStudio\backups`. In the Claude dialog you can turn off the "grow step by step" animation.
Everything stays on your computer (connection via 127.0.0.1 with a secret key). If ClayStudio is closed, Claude starts it.

Manual setup (installed version):

```json
{
  "mcpServers": {
    "claystudio": {
      "command": "C:\\Users\\YOU\\AppData\\Local\\Programs\\ClayStudio\\ClayStudio.exe",
      "args": ["C:\\Users\\YOU\\AppData\\Roaming\\ClayStudio\\mcp-server.js"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

## The Clay language

The full guide is in **[LANGUAGE.md](LANGUAGE.md)**. Inside the app there's also a cheat sheet (**F1**).

| What | How |
|---|---|
| Shape | `cube size 2 at 0 1 0 color red rotate 45` |
| Variable | `let h = 3` |
| Loop | `repeat 10 as i` … `end` |
| Condition | `if i > 5` … `else` … `end` |
| Group | `group at 5 0 0` … `end` |
| Custom command | `define tree h` … `end`, then `tree 2 at 1 0 0` |
| Holes | `subtract` … `end` |
| Mirror | `mirror x` … `end` |
| Lathe | `lathe` with `point x y` … `end` |
| Text | `text "Hello" size 1 depth 0.3` |
| Copies | `array 8 rotate 45` … `end` |
| List | `let c = ["red", "gold"]`, then `color c[i]` |
| Function | `fn wave(x) = sin(x * 30) + 1` |
| Soft blend | `smooth 0.1` … `end` |
| Joint | `joint elbow at 0 1 0` … `end`, then `pose elbow rotate -80 0 0` |
| On a surface | `sphere name head`, then `cone on head at 0 2 1 aim out` |
| Clothing | `loft` with `ellipse 0.6 0.4 at 0 1 0` … `end` |

## Keyboard

| Key | What happens |
|---|---|
| `Ctrl + S` / `Ctrl + Shift + S` | Save / Save as |
| `Ctrl + O` | Open |
| `Ctrl + E` | Export as STL |
| `Ctrl + Enter` | Show the whole model |
| `Ctrl + /` | Comment / uncomment line |
| `Tab` / `Shift + Tab` | Indent / outdent |
| `F1` | Cheat sheet |
| `G` / `R` / `S` | Move / rotate / scale (in the 3D view) |
| `Shift + A` / `Shift + D` | Add / duplicate |
| `X` / `H` / `Alt + H` | Delete / hide / show all |
| `1` `3` `7` `0` `5` | Front / right / top / angled / ortho |
| `Z` | Switch shading |
| `Ctrl + Z` | Undo – also for changes made with the mouse |

## Build it yourself (for developers)

You need [Node.js](https://nodejs.org).

```bash
npm install        # once
npm start          # start the app
npm test           # tests for the language and the MCP server
npm run build      # only rebuild app.bundle.js (for the browser version)
npm run dist       # build installer and portable .exe -> release/ folder
```

| File | Contents |
|---|---|
| `clay.js` | The Clay language: reads code and turns it into a list of shapes |
| `src/main.js` | Editor and 3D view (three.js) |
| `app.bundle.js` | Pre-built `src/main.js` (so `index.html` works without building) |
| `electron/` | The desktop app: window, menu, file dialogs, loading screen, bridge for Claude |
| `electron/mcp-server.js` | The MCP server for Claude (no extra packages) |
| `examples.js` | The examples |
| `templates.js` | Templates for Shift+A |
| `test/` | Tests (`run-tests.js` for the language, `mcp-test.js` for the MCP server) |

`clay.js` doesn't need three.js and also runs in Node.js:

```js
const Clay = require('./clay.js');
const { nodes, shapes } = Clay.run('cube size 2 at 0 1 0');
```

## Built with

[three.js](https://threejs.org) (3D graphics), [three-bvh-csg](https://github.com/gkjohnson/three-bvh-csg) (boolean operations), [Electron](https://www.electronjs.org) (desktop app), font "Droid Sans" (Apache 2.0). Optional addon, downloaded separately and not included: [Sculta](https://github.com/wrong-nebula/sculta) (GPL-3.0).

## License

MIT
