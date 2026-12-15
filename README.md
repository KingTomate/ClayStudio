# ClayStudio

**3D-Modelle bauen, indem du einfachen Code schreibst.**

ClayStudio ist ein 3D-Programm, das im Browser läuft. Links schreibst du Code in der Sprache **Clay**, rechts entsteht sofort dein 3D-Modell. Das Modell kannst du als STL (für 3D-Drucker), OBJ oder GLB (für Blender, Roblox, Web) exportieren.

```clay
// Ein Schneemann in 6 Zeilen
color white
sphere radius 1.2 at 0 1.2 0
sphere radius 0.85 at 0 2.9 0
sphere radius 0.6 at 0 4.1 0
cone radius 0.1 height 0.6 at 0 4.1 0.85 rotate 90 0 0 color orange
```

## Starten

1. Den Ordner herunterladen (grüner Knopf **Code → Download ZIP**) und entpacken.
2. **`index.html` doppelklicken.** Fertig.

Es muss nichts installiert werden. Du brauchst nur Internet, weil die 3D-Grafik (three.js) beim Start geladen wird.

## Was ClayStudio kann

- **Sofort sehen:** Das Modell wird beim Tippen neu gebaut.
- **Verständliche Fehler:** z.B. `Zeile 2: Den Befehl "kugle" kenne ich nicht. Meintest du "kugel"?`
- **Klick auf ein Objekt** im 3D-Bild springt zu seiner Code-Zeile.
- **10 Formen:** Würfel, Quader, Kugel, Zylinder, Kegel, Pyramide, Ring, Kapsel, Edelstein, Fläche
- **6 Materialien:** normal, matt, glänzend, Metall, Glas, leuchtend
- **Programmieren:** Variablen, Rechnen, Schleifen, if/else, Gruppen, eigene Befehle, Zufall
- **Deutsch oder Englisch:** `würfel größe 2 bei 0 1 0` geht genauso wie `cube size 2 at 0 1 0`
- **Export** als STL, OBJ, GLB und PNG
- **Speichern und Öffnen** von `.clay`-Dateien (auch per Drag & Drop). Dein Code wird außerdem automatisch im Browser gespeichert.
- **8 Beispiele:** Haus, Wald, Burg, Roboter, Schneemann, Regenbogen-Spirale …

## Die Sprache Clay

Die komplette Anleitung steht in **[SPRACHE.md](SPRACHE.md)**. In ClayStudio gibt's außerdem den Knopf **Hilfe** mit einem Spickzettel.

Kurz gesagt: Jede Zeile ist ein Befehl. Erst kommt die **Form**, dann ihre **Eigenschaften**:

```clay
cube size 2 at 0 1 0 color red rotate 45
```

| Was | So geht's |
|---|---|
| Formen | `cube box sphere cylinder cone pyramid torus capsule gem plane` |
| Eigenschaften | `at size rotate scale color material opacity width height depth radius` |
| Variable | `let h = 3` |
| Schleife | `repeat 10 as i` … `end` |
| Bedingung | `if i > 5` … `else` … `end` |
| Gruppe | `group at 5 0 0` … `end` |
| Eigener Befehl | `define baum h` … `end`, dann `baum 2 at 1 0 0` |

## Tastatur

| Taste | Was passiert |
|---|---|
| `Tab` / `Shift+Tab` | Einrücken / Ausrücken |
| `Strg + S` | Als `.clay` speichern |
| `Strg + Enter` | Ganzes Modell zeigen |
| `Strg + /` | Zeile aus-/einkommentieren |

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Das Programm (Editor + 3D-Ansicht) |
| `clay.js` | Die Sprache Clay: liest den Code und baut daraus die Liste der Formen |
| `examples.js` | Die Beispiele |
| `style.css` | Das Aussehen |
| `test/run-tests.js` | Tests für die Sprache (`node test/run-tests.js`) |

`clay.js` braucht kein three.js und funktioniert auch in Node.js:

```js
const Clay = require('./clay.js');
const { nodes, shapes } = Clay.run('cube size 2 at 0 1 0');
```

## Gebaut mit

[three.js](https://threejs.org) für die 3D-Grafik. Alles andere ist selbst geschrieben, ohne weitere Bibliotheken.
