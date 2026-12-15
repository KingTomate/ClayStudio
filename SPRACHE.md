# Die Sprache Clay

Clay ist eine einfache Sprache, um 3D-Modelle zu beschreiben. Dateien haben die Endung `.clay`.

## 1. Grundregeln

- **Eine Zeile = ein Befehl.**
- Wörter werden durch **Leerzeichen** getrennt.
- **Kommentare** beginnen mit `//` oder `#`. Sie werden ignoriert.
- **Einrückung** ist egal, macht den Code aber lesbarer.
- Groß- und Kleinschreibung ist bei Befehlen egal (`Cube` = `cube`).
- Das Koordinatensystem: **x** = rechts, **y** = oben, **z** = nach vorne. Der Boden ist bei `y = 0`.

```clay
// Das ist ein Kommentar
cube size 2 at 0 1 0     # das auch
```

## 2. Formen

Eine Zeile mit einer Form baut ein Objekt. Ohne Eigenschaften hat es die Standardgröße und steht im Mittelpunkt.

| Form | Deutsch | Maße | Standard |
|---|---|---|---|
| `cube` | `würfel` | `size` (oder `width height depth`) | 1 × 1 × 1 |
| `box` | `quader` | `width height depth` | 1 × 1 × 1 |
| `sphere` | `kugel` | `radius`, `segments` | radius 0.5 |
| `cylinder` | `zylinder` | `radius height`, `top` (Radius oben), `segments` | 0.5 / 1 |
| `cone` | `kegel` | `radius height`, `segments` | 0.5 / 1 |
| `pyramid` | `pyramide` | `width height` | 1 / 1 |
| `torus` | `ring`, `donut` | `radius tube` (Dicke), `segments` | 0.5 / 0.15 |
| `capsule` | `kapsel` | `radius height` | 0.3 / 1 |
| `gem` | `edelstein`, `kristall` | `radius` | 0.5 |
| `plane` | `ebene`, `fläche` | `width depth` | 4 × 4 |

`size` funktioniert bei allen Formen: Bei Kugeln ist es der Durchmesser, bei Zylindern Durchmesser und Höhe.

```clay
cylinder radius 1 top 0.3 height 2       // Zylinder, oben schmaler
cylinder radius 1 height 0.5 segments 6  // Sechseck-Platte
```

## 3. Eigenschaften

Eigenschaften stehen hinter der Form, in beliebiger Reihenfolge.

| Eigenschaft | Deutsch | Werte | Beispiel |
|---|---|---|---|
| `at` | `bei`, `position` | x y z | `at 0 1 0` |
| `size` | `größe` | 1 oder 3 Zahlen | `size 2`, `size 1 2 3` |
| `rotate` | `drehe` | Grad: nur y oder x y z | `rotate 45`, `rotate 90 0 0` |
| `scale` | `skaliere` | 1 oder 3 Zahlen | `scale 2`, `scale 1 3 1` |
| `color` | `farbe` | Farbe | `color red` |
| `material` | – | Material | `material metal` |
| `opacity` | `deckkraft` | 0 bis 1 | `opacity 0.5` |
| `width height depth` | `breite höhe tiefe` | Zahl | `width 3` |
| `radius tube top segments` | `dicke spitze segmente` | Zahl | `radius 2` |

`at` gibt die **Mitte** der Form an. Ein Würfel mit `size 2` steht deshalb mit `at 0 1 0` genau auf dem Boden.

### Farben

```clay
color red               // englische Namen (alle CSS-Farben: tomato, gold, skyblue …)
color rot               // deutsche Namen: rot blau grün gelb schwarz weiß grau lila rosa braun …
color #ff8800           // Hex-Code
color 255 136 0         // Rot Grün Blau (0–255)
color rgb(255, 136, 0)  // das gleiche
color hsl(30)           // Farbkreis in Grad: 0 rot, 120 grün, 240 blau
color hsl(30, 80, 40)   // Farbton, Sättigung %, Helligkeit %
```

### Materialien

| Material | Deutsch | Aussehen |
|---|---|---|
| `normal` | `plastik` | Wie Knete oder Plastik (Standard) |
| `matte` | `matt` | Stumpf, kein Glanz |
| `shiny` | `glänzend` | Lackiert, mit Spiegelung |
| `metal` | `metall` | Metall |
| `glass` | `glas` | Durchsichtiges Glas |
| `glow` | `leuchtend` | Leuchtet selbst |

### Für alle folgenden Formen

Stehen `color`, `material` oder `opacity` **allein** in einer Zeile, gelten sie für alle Formen danach:

```clay
color blue
material shiny
cube at 0 0 0
cube at 2 0 0          // auch blau und glänzend
cube at 4 0 0 color red  // nur dieser ist rot
```

## 4. Variablen und Rechnen

```clay
let breite_haus = 4
let h = 2.5
box width breite_haus height h at 0 (h / 2) 0
```

- `let name = wert` legt eine Variable an oder ändert sie. `let` darf man auch weglassen: `h = 3`.
- **Wichtig:** Eine Rechnung mit Leerzeichen muss in **Klammern**: `at (i * 2) 0 0`. Ohne Leerzeichen geht's auch so: `at i*2 0 0`.
- Rechenzeichen: `+ - * / % ^` (`%` = Rest, `^` = hoch)
- Texte stehen in Anführungszeichen: `let farbe1 = "gold"`

### Funktionen

| Funktion | Bedeutung |
|---|---|
| `sin(w) cos(w) tan(w)` | Winkel in **Grad** |
| `sqrt(x)` / `wurzel(x)` | Wurzel |
| `abs(x) floor(x) ceil(x) round(x)` | Betrag, abrunden, aufrunden, runden |
| `min(a, b, …) max(a, b, …)` | Kleinste / größte Zahl |
| `pow(a, b)` | a hoch b |
| `random()` | Zufallszahl von 0 bis 1 |
| `random(a, b)` / `zufall(a, b)` | Zufallszahl von a bis b |
| `randint(a, b)` / `zufallszahl(a, b)` | Ganze Zufallszahl von a bis b |
| `rgb(r, g, b)`, `hsl(h, s, l)` | Farben berechnen |
| `pi` | 3.14159… |

### Zufall

Zufallszahlen sind bei gleichem Code **immer gleich**, damit sich dein Modell beim Tippen nicht ständig ändert. Mit `seed` bekommst du andere Zufallszahlen:

```clay
seed 42
```

## 5. Wiederholen: `repeat`

```clay
repeat 10 as i
  cube at (i * 1.5) 0.5 0 color hsl(i * 36)
end
```

- `i` zählt von **0** bis **9**.
- `as i` kann man weglassen, wenn man den Zähler nicht braucht.
- Deutsch: `wiederhole 10 als i` … `ende` (auch `wiederhole 10 mal`)
- Schleifen dürfen ineinander stehen:

```clay
repeat 5 as x
  repeat 5 as z
    cube at (x * 1.2) 0.5 (z * 1.2)
  end
end
```

## 6. Bedingungen: `if` / `else`

```clay
repeat 8 as i
  if i % 2 == 0
    cube at i 0.5 0 color white
  else
    sphere at i 0.5 0 color black
  end
end
```

Vergleiche: `==` (gleich, auch `=`), `!=` (ungleich), `<`, `>`, `<=`, `>=`
Verbinden: `and`/`und`, `or`/`oder`, `not`/`nicht`

## 7. Gruppen: `group`

Alles in einer Gruppe wird zusammen verschoben, gedreht und skaliert. Farbe und Material der Gruppe gelten für alles darin.

```clay
group at 5 0 0 rotate 45 color gold
  cube at 0 0.5 0
  sphere at 0 1.5 0
end
```

## 8. Eigene Befehle: `define`

Mit `define` erfindest du einen neuen Befehl. Dahinter stehen die Namen der Werte, die er bekommt.

```clay
define baum h
  cylinder radius 0.2 height h at 0 (h / 2) 0 color sienna
  cone radius 1 height 2 at 0 (h + 1) 0 color forestgreen
end

baum 2
baum 3 at 4 0 0
baum 1.5 at -4 0 0 scale 0.7 rotate 20
```

- Hinter den Werten gehen `at rotate scale color material opacity`.
- Ein Befehl kann überall in der Datei stehen, auch unter der Stelle, wo er benutzt wird.
- Befehle dürfen sich selbst aufrufen (bis zu 40 Mal tief), z.B. für Fraktale.

## 9. Deutsche Wörter

| Englisch | Deutsch |
|---|---|
| `let` | `setze` |
| `repeat … as … end` | `wiederhole … als … ende` |
| `if … else … end` | `wenn … sonst … ende` |
| `group` | `gruppe` |
| `define` | `definiere` |
| `color at size rotate scale` | `farbe bei größe drehe skaliere` |
| `width height depth` | `breite höhe tiefe` |

## 10. Grenzen

- Höchstens 20 000 Formen pro Modell
- `repeat` höchstens 100 000 Mal
- Variablen dürfen nicht wie Befehle heißen (`cube`, `repeat`, `ring` …)

## 11. Fehlermeldungen

Clay sagt dir, in welcher Zeile etwas nicht stimmt, und macht Vorschläge:

```
Zeile 2: Den Befehl "kugle" kenne ich nicht. Meintest du "kugel"?
Zeile 5: Nach "at" müssen 3 Werte stehen.
Zeile 1: Zum "repeat" in Zeile 1 fehlt das "end".
```

Solange ein Fehler im Code ist, zeigt ClayStudio das letzte funktionierende Modell an.
