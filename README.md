# ClayStudio

**3D-Modelle bauen, indem du einfachen Code schreibst – auch komplexe.**

ClayStudio ist ein 3D-Programm für Windows (und den Browser). Links schreibst du Code in der Sprache **Clay**, in der Mitte entsteht sofort dein 3D-Modell – und wie in **Blender** kannst du Objekte auch mit der Maus verschieben, drehen und skalieren (der Code ändert sich mit). Fertige Modelle exportierst du als STL (3D-Drucker), OBJ oder GLB (Blender, Roblox, Web).

**Neu in 3.0:** Oberfläche wie Blender (Szene, Eigenschaften, G/R/S, Umschalt+A …), **Claude kann über MCP direkt Modelle bauen**, `array`, Listen, eigene Funktionen, `noise` und ein Ladebildschirm.

```clay
// Ein Spielwürfel: runder Würfel minus Kugeln
subtract
  cube size 2 round 0.3 color ivory
  sphere radius 0.2 at 0 0 1 color black
  sphere radius 0.2 at 1 0.5 0.5 color black
end
```

## Installieren

Unter **[Releases](../../releases)** gibt es zwei Dateien:

| Datei | Was |
|---|---|
| `ClayStudio-Setup-3.0.0.exe` | **Installer** – legt ClayStudio ins Startmenü und auf den Desktop. `.clay`-Dateien öffnen sich danach per Doppelklick. |
| `ClayStudio-3.0.0-portable.exe` | Ohne Installation – einfach starten, z.B. vom USB-Stick. Beim Start wird es kurz entpackt (Ladebild). |

Windows zeigt beim ersten Start evtl. „Der Computer wurde durch Windows geschützt“, weil das Programm nicht signiert ist. Dann auf **Weitere Informationen → Trotzdem ausführen** klicken.

**Ohne Installation im Browser:** Den Ordner herunterladen und `index.html` doppelklicken.

## Was ClayStudio kann

**Formen:** Würfel (auch mit runden Kanten), Quader, Kugel, Zylinder, Kegel, Pyramide, Ring, Kapsel, Edelstein, Fläche, **3D-Text**

**Werkzeuge für komplexe Modelle:**
- **Boolean:** `union` (verschmelzen), `subtract` (Löcher schneiden), `intersect` (Schnittmenge)
- **Spiegeln:** `mirror x` – eine Seite bauen, die andere entsteht automatisch
- **Drehformen:** `lathe` – Vasen, Flaschen, Schachfiguren aus einem Umriss
- **Profile:** `extrude` – Sterne, Flügel, Logos aus Punkten mit Dicke
- **Rohre:** `pipe` – Rohre und Kabel entlang einer Kurve
- **Kopien:** `array 12 rotate 30` – Kreise, Reihen, Treppen in einer Zeile
- **Programmieren:** Variablen, Rechnen, Schleifen (`repeat x from 1 to 10`, `repeat c in [...]`), Listen, if/else, Gruppen, eigene Befehle mit Standardwerten, eigene Funktionen (`fn`), Zufall und `noise` für Landschaften. Auch Punkte für Formen kann man berechnen.

**Programm:**
- Das Modell wird beim Tippen sofort neu gebaut
- Fehlermeldungen auf Deutsch mit Tipps (`Meintest du "kugel"?`)
- **Wie Blender:** Szene-Baum, Eigenschaften-Feld, Verschiebe-/Dreh-/Skalier-Pfeile, Umschalt+A zum Hinzufügen, Ansichten 1/3/7, Ortho (5), Drahtgitter/Röntgen (Z), Achsen-Würfel – alles schreibt direkt in den Code
- Klick auf ein Objekt im 3D-Bild springt zu seiner Code-Zeile
- 6 Materialien: normal, matt, glänzend, Metall, Glas, leuchtend
- Menü mit Speichern, Speichern unter, Öffnen, Export
- 18 Beispiele: Riesenrad, Insel, Spielwürfel, Tasse, Vase, Schachfiguren, Raumschiff, Stern, Burg, Roboter …
- Deutsch oder Englisch: `würfel größe 2 bei 0 1 0` = `cube size 2 at 0 1 0`

## Claude verbinden (MCP)

Claude kann ClayStudio direkt benutzen: Code schreiben, Fehler lesen, **sich das Modell als Bild ansehen** und es verbessern, exportieren.

1. ClayStudio öffnen → oben **✦ Claude** (oder Menü *Claude → Mit Claude verbinden*)
2. **Automatisch eintragen** für Claude Desktop oder Claude Code klicken
3. Claude Desktop neu starten – dann z.B. fragen: *„Bau mir in ClayStudio eine Burg mit vier Türmen.“*

Werkzeuge für Claude: `language_reference`, `get_code`, `set_code`, `edit_code`, `screenshot` (mehrere Ansichten), `get_scene`, `get_example`, `export_model`.
Alles läuft nur auf deinem Computer (Verbindung über 127.0.0.1 mit geheimem Schlüssel). Ist ClayStudio zu, startet Claude es selbst.

Von Hand eintragen (installierte Version):

```json
{
  "mcpServers": {
    "claystudio": {
      "command": "C:\\Users\\DU\\AppData\\Local\\Programs\\ClayStudio\\ClayStudio.exe",
      "args": ["C:\\Users\\DU\\AppData\\Roaming\\ClayStudio\\mcp-server.js"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

## Die Sprache Clay

Die komplette Anleitung steht in **[SPRACHE.md](SPRACHE.md)**. Im Programm gibt's außerdem den Spickzettel (**F1**).

| Was | So geht's |
|---|---|
| Form | `cube size 2 at 0 1 0 color red rotate 45` |
| Variable | `let h = 3` |
| Schleife | `repeat 10 as i` … `end` |
| Bedingung | `if i > 5` … `else` … `end` |
| Gruppe | `group at 5 0 0` … `end` |
| Eigener Befehl | `define baum h` … `end`, dann `baum 2 at 1 0 0` |
| Löcher | `subtract` … `end` |
| Spiegeln | `mirror x` … `end` |
| Drehform | `lathe` mit `point x y` … `end` |
| Text | `text "Hallo" size 1 depth 0.3` |
| Kopien | `array 8 rotate 45` … `end` |
| Liste | `let f = ["red", "gold"]`, dann `color f[i]` |
| Funktion | `fn welle(x) = sin(x * 30) + 1` |

## Tastatur

| Taste | Was passiert |
|---|---|
| `Strg + S` / `Strg + Umschalt + S` | Speichern / Speichern unter |
| `Strg + O` | Öffnen |
| `Strg + E` | Als STL exportieren |
| `Strg + Enter` | Ganzes Modell zeigen |
| `Strg + /` | Zeile aus-/einkommentieren |
| `Tab` / `Umschalt + Tab` | Einrücken / Ausrücken |
| `F1` | Spickzettel |
| `G` / `R` / `S` | Verschieben / Drehen / Skalieren (im 3D-Bild) |
| `Umschalt + A` / `Umschalt + D` | Hinzufügen / Duplizieren |
| `X` / `H` / `Alt + H` | Löschen / Verstecken / Alles zeigen |
| `1` `3` `7` `0` `5` | Vorne / Rechts / Oben / Schräg / Ortho |
| `Z` | Darstellung wechseln |
| `Strg + Z` | Rückgängig – auch für Änderungen mit der Maus |

## Selbst bauen (für Entwickler)

Du brauchst [Node.js](https://nodejs.org).

```bash
npm install        # einmal
npm start          # Programm starten
npm test           # Tests der Sprache und des MCP-Servers
npm run build      # nur app.bundle.js neu bauen (für die Browser-Version)
npm run dist       # Installer und portable .exe bauen -> Ordner release/
```

| Datei | Inhalt |
|---|---|
| `clay.js` | Die Sprache Clay: liest den Code und baut daraus eine Liste von Formen |
| `src/main.js` | Editor und 3D-Ansicht (three.js) |
| `app.bundle.js` | Fertig gebautes `src/main.js` (damit `index.html` ohne Bauen läuft) |
| `electron/` | Das Desktop-Programm: Fenster, Menü, Datei-Dialoge, Ladebildschirm, Brücke für Claude |
| `electron/mcp-server.js` | Der MCP-Server für Claude (ohne Zusatzpakete) |
| `templates.js` | Vorlagen für Umschalt+A |
| `examples.js` | Die Beispiele |
| `test/` | Tests (`run-tests.js` für die Sprache, `mcp-test.js` für den MCP-Server) |

`clay.js` braucht kein three.js und läuft auch in Node.js:

```js
const Clay = require('./clay.js');
const { nodes, shapes } = Clay.run('cube size 2 at 0 1 0');
```

## Gebaut mit

[three.js](https://threejs.org) (3D-Grafik), [three-bvh-csg](https://github.com/gkjohnson/three-bvh-csg) (Boolean), [Electron](https://www.electronjs.org) (Desktop-Programm), Schrift „Droid Sans“ (Apache 2.0).
