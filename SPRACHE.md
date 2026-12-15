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
| `text "…"` | `schrift` | `size` (Buchstabenhöhe), `depth` (Dicke), `round` | 1 / 0.25 |

Würfel und Quader können **runde Kanten** haben: `cube size 2 round 0.2`.

Beim Text kommt der Inhalt direkt nach `text`. Mit Variablen geht das auch: `text (name + "!") size 1`.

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
| `if(bedingung, a, b)` / `wenn(…)` | a wenn die Bedingung stimmt, sonst b |
| `lerp(a, b, t)` | Zwischenwert: t=0 → a, t=1 → b |
| `clamp(x, a, b)` | x, aber nicht kleiner als a und nicht größer als b |
| `noise(x, y, z)` / `rauschen(…)` | Weiches Rauschen von 0 bis 1 (für Hügel, Steine, Wellen) |
| `atan2(y, x) asin(x) acos(x)` | Winkel in Grad zurückrechnen |
| `len(liste)`, `pick(liste)`, `range(n)` | Siehe Abschnitt 12 (Listen) |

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

## 9. Formen verrechnen: `union`, `subtract`, `intersect`

Damit baust du Formen, die man aus einfachen Teilen nicht zusammenstecken kann: Löcher, Aushöhlungen, abgeschnittene Teile.

| Befehl | Deutsch | Was passiert |
|---|---|---|
| `union` | `vereine`, `plus` | Alle Formen werden zu einer verschmolzen |
| `subtract` | `minus`, `abziehen` | Die **erste** Form minus alle anderen (Löcher) |
| `intersect` | `schneide`, `schnitt` | Nur was **in allen** Formen gleichzeitig ist, bleibt |

```clay
// Eine Tasse
subtract
  union
    cylinder radius 1 height 2 at 0 1 0
    torus radius 0.55 tube 0.13 at 1.05 1.1 0 rotate 90 0 0
  end
  cylinder radius 0.86 height 2 at 0 1.15 0
end
```

- Die Blöcke dürfen ineinander stehen und auch `repeat`, `if`, `group` und eigene Befehle enthalten.
- Jede Form behält ihre Farbe. Ein Loch bekommt die Farbe der Form, die abgezogen wurde. So kann man z.B. die Augen eines Spielwürfels schwarz machen.
- Eine Farbe am Block färbt das ganze Ergebnis einheitlich: `subtract color red`.
- Hinter dem Blockwort gehen `at rotate scale color material opacity`.
- Tipp: Die abgezogene Form ruhig etwas größer machen als nötig, sonst bleiben hauchdünne Reste.

## 10. Spiegeln: `mirror`

Viele Dinge sind symmetrisch (Gesichter, Autos, Flugzeuge). Baue nur eine Seite, `mirror` macht die andere:

```clay
sphere radius 1 at 0 1 0
mirror x
  sphere radius 0.15 at 0.35 1.3 0.9 color black    // ein Auge -> zwei Augen
end
```

- `mirror x` spiegelt links/rechts, `mirror z` vorne/hinten, `mirror y` oben/unten.
- `mirror x z` macht **vier** Kopien (z.B. vier Tischbeine aus einem).
- Deutsch: `spiegle x` … `ende`

## 11. Formen aus Punkten: `lathe`, `extrude`, `pipe`

Diese drei Formen bekommen einen Block mit `point`-Zeilen (Deutsch: `punkt`).

### `lathe` – Drehform

Du beschreibst den **halben Umriss**, ClayStudio dreht ihn einmal rundherum. Perfekt für Vasen, Flaschen, Gläser, Schachfiguren, Lampen.
Jeder Punkt ist `point abstand höhe` (Abstand zur Mitte, Höhe).

```clay
lathe segments 64
  point 0 0
  point 1 0
  point 0.8 1
  point 0.4 2
  point 0.5 2.5
end
```

Fängt der Umriss bei Abstand 0 an und hört bei Abstand 0 auf, ist die Form oben und unten geschlossen.

### `extrude` – Umriss mit Dicke

Du zeichnest einen flachen Umriss (`point x y`), der dann Dicke bekommt (`depth`). Für Sterne, Herzen, Flügel, Buchstaben, Zahnräder.

```clay
extrude depth 0.4 round 0.05
  point 0 0
  point 2 0
  point 2 1
  point 1 2
  point 0 1
end
```

Der Umriss liegt in der x-y-Ebene, die Dicke geht nach vorne und hinten. Mit `rotate 90 0 0` liegt er flach.

### `pipe` – Rohr entlang einer Kurve

Ein Rohr mit `radius`, das weich durch alle Punkte (`point x y z`) läuft. Für Kabel, Schläuche, Achterbahnen, Henkel.

```clay
pipe radius 0.1
  point 0 0 0
  point 1 2 0
  point 3 2 1
  point 4 0 1
end
```

### Punkte berechnen

Das Beste: Punkte kann man mit `repeat`, `let` und `if` ausrechnen.

```clay
// Ein Stern mit 5 Zacken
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

Auch eigene Befehle dürfen Punkte liefern:

```clay
define kreis r n
  repeat n as i
    point (cos(i * 360 / n) * r) (sin(i * 360 / n) * r)
  end
end

extrude depth 0.2
  kreis 2 6     // Sechseck
end
```

## 12. Schneller und komplexer bauen

### `array` – viele Kopien auf einmal

`array` macht aus dem Inhalt mehrere Kopien. Jede Kopie wird um `at` weiter verschoben, um `rotate` weiter gedreht und mit `scale` malgenommen.

```clay
// 12 Säulen im Kreis
array 12 rotate 30
  cylinder radius 0.2 height 3 at 4 1.5 0
end

// Wendeltreppe: jede Stufe höher und weiter gedreht, k zählt mit
array 20 at 0 0.25 0 rotate 18 as k
  box width 2 height 0.1 depth 0.6 at 1 0 0 color hsl(k * 18)
end

// Jede Kopie kleiner
array 6 at 0 1 0 scale 0.8
  sphere radius 0.5
end
```

Deutsch: `reihe` oder `kopien`.

### Mehr Schleifen

```clay
repeat x from -2 to 2 step 0.5      // von -2 bis 2 in 0.5er-Schritten
  sphere radius 0.2 at x 1 0
end

repeat c in ["red", "gold", "teal"]   // für jeden Eintrag einer Liste
  cube at 0 0.5 0 color c
end
```

Deutsch: `wiederhole x von 1 bis 10 schritt 2` und `wiederhole c in [...]`.

### Listen

```clay
let farben = ["tomato", "gold", "seagreen"]
let hoehen = [1, 3, 2, 5]

repeat 8 as i
  box height hoehen[i] at i (hoehen[i] / 2) 0 color farben[i]
end
```

- `liste[i]` holt einen Eintrag. Zählt von **0**. Ist `i` zu groß, fängt es vorne wieder an (`farben[3]` ist wieder `"tomato"`).
- `len(liste)` = Anzahl, `pick(liste)` = zufälliger Eintrag, `range(5)` = `[0, 1, 2, 3, 4]`, `range(2, 6, 2)` = `[2, 4, 6]`.
- Steht eine Liste mit Leerzeichen hinter einem Befehl, gehört sie trotzdem zusammen: `repeat c in ["a", "b"]`.

### Eigene Funktionen: `fn`

Für Rechnungen, die du oft brauchst:

```clay
fn welle(x) = sin(x * 30) * 0.5 + 1
fn abstand(x, z) = sqrt(x * x + z * z)

repeat x from 0 to 20
  cube size 0.4 at (x * 0.5) (welle(x)) 0
end
```

Funktionen dürfen sich selbst aufrufen: `fn fak(n) = if(n <= 1, 1, n * fak(n - 1))`. Deutsch: `funktion`.

### Standardwerte bei `define`

```clay
define turm h=3 c="gray"
  cylinder radius 0.5 height h at 0 (h / 2) 0 color c
end

turm              // h=3, grau
turm 5            // h=5, grau
turm 2 "red"      // h=2, rot
```

Werte ohne Standardwert müssen vorne stehen.

### Landschaften mit `noise`

`noise` gibt weiche Zufallswerte – benachbarte Stellen haben ähnliche Werte. Perfekt für Hügel:

```clay
repeat x from -8 to 8
  repeat z from -8 to 8
    let h = round(noise(x * 0.3, z * 0.3) * 4 * 2) / 2 + 0.5
    box height h at x (h / 2) z color (if(h > 2.5, "white", "forestgreen"))
  end
end
```

## 13. Deutsche Wörter

| Englisch | Deutsch |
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

## 14. Grenzen

- Höchstens 20 000 Formen pro Modell
- `repeat` höchstens 100 000 Mal
- Variablen dürfen nicht wie Befehle heißen (`cube`, `repeat`, `ring`, auch nicht deutsch wie `farbe` oder `höhe` …)

## 15. Fehlermeldungen

Clay sagt dir, in welcher Zeile etwas nicht stimmt, und macht Vorschläge:

```
Zeile 2: Den Befehl "kugle" kenne ich nicht. Meintest du "kugel"?
Zeile 5: Nach "at" müssen 3 Werte stehen.
Zeile 1: Zum "repeat" in Zeile 1 fehlt das "end".
```

Solange ein Fehler im Code ist, zeigt ClayStudio das letzte funktionierende Modell an.

## 16. Mit der Maus bauen (wie Blender)

Du musst nicht alles tippen. Im 3D-Bild:

| Taste | Was passiert |
|---|---|
| Klick | Objekt auswählen (Alt+Klick: die ganze Gruppe) |
| `G` / `R` / `S` | Pfeile zum Verschieben / Drehen / Skalieren – **der Code ändert sich mit** |
| Strg gedrückt halten | Einrasten (0,5er-Schritte, 15°) |
| `Umschalt+A` | Neues Objekt hinzufügen (Formen, Gruppe, Kopien, Loch bohren, Vase …) |
| `Umschalt+D` | Duplizieren |
| `X` / `Entf` | Löschen |
| `H` / `Alt+H` | Verstecken / alles wieder zeigen |
| `1` `3` `7` `0` | Ansicht vorne / rechts / oben / schräg (Strg = von der anderen Seite) |
| `5` | Perspektive ↔ Orthografisch |
| `Z` | Darstellung: Material, Einfarbig, Drahtgitter, Röntgen |
| `Pos1` / `.` | Alles zeigen / Auswahl zeigen |

Rechts siehst du die **Szene** (alle Objekte als Baum, mit Auge zum Verstecken) und die **Eigenschaften** des ausgewählten Objekts. Dort kannst du Ort, Drehung, Größe, Farbe und Material mit Zahlen ändern. Alles landet direkt in deinem Code, und **Strg+Z** macht es rückgängig.

Objekte, die in `repeat`, `array` oder `define` mehrmals aus derselben Zeile entstehen, und Werte mit Rechnungen (`at (i * 2) 0 0`) ändert ClayStudio nicht selbst – die bearbeitest du im Code.
