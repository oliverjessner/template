# Arbeitsauftrag: Screenshot-Skripte erstellen

Erstelle für die jeweilige App einen reproduzierbaren Screenshot-Ablauf für README, GitHub und Produktseiten. Verwende die echte Oberfläche und vorhandene Projektkonventionen. Implementiere bei einem entsprechenden Auftrag das vollständige Skript, seine benötigten Daten und die Dokumentation.

Diese Datei ist eine Anleitung für spätere Agents. Das Template enthält in `scripts/screenshots.mjs` einen Playwright-Ablauf für die Übersicht und die Einstellungen. Passe die Motive und die [Screenshot-Dokumentation](SCREENSHOTS.md) an die neue App an.

## 1. Projekt kurz prüfen

Lies zuerst `package.json`, die README, vorhandene Screenshot-Skripte und die tatsächlichen Frontend-Einstiegspunkte. Prüfe dabei:

- Welche Ansichten und Funktionen existieren und sollen gezeigt werden?
- Wie wird die Oberfläche gestartet oder für einen isolierten Capture bereitgestellt?
- Welche Browser-Automation, Bildkonverter, Testdaten und lokalen Assets sind bereits vorhanden?
- Welche APIs, Datenbanken oder Desktop-Bridges benötigt die Oberfläche?
- Wo liegen bisherige Produktbilder und welche Dateinamen verwendet das README?
- Welche Ausgabeordner sind ignoriert, welche löscht der Publish-Cleanup?

Erweitere vorhandene Abläufe. Übernimm keine Ports, Routen, Selektoren, Bridge-Kommandos oder App-Namen ungeprüft aus einem anderen Projekt.

## 2. Dateien und Befehle

Wenn das Zielprojekt noch keine eigenen Konventionen hat, verwende:

| Zweck                                            | Standard                            |
| ------------------------------------------------ | ----------------------------------- |
| Capture-Einstiegspunkt                           | `scripts/screenshots.mjs`           |
| Getrennte Daten-/Bridge-Fixtures, falls benötigt | `scripts/screenshot-fixtures.mjs`   |
| Versionierte Fixture-Daten                       | `tests/fixtures/screenshot-data/`   |
| Finale Produktbilder                             | `src/public/assets/images/mockups/` |
| Temporäre Rohbilder und Diagnoseausgabe          | `screenshots/`                      |
| App-spezifische Anleitung und Motivliste         | `docs/SCREENSHOTS.md`               |

Die Endung `.mjs` funktioniert unabhängig vom CommonJS-/ESM-Modus des App-Pakets. Nutze das vorhandene Testverzeichnis, falls es anders heißt.

**Die aktuelle `.gitignore` enthält `screenshots/` ohne führenden Slash. Dadurch sind auch gleichnamige Unterordner ignoriert.** Lege finale Bilder und versionierte Fixtures nicht in einem solchen Ordner ab. Prüfe den tatsächlichen Git-Ignore-Status, bevor du neue README-Bilder als veröffentlichbar meldest.

Das npm-Script steht bereits zur Verfügung. Behalte den Einstieg bei:

```json
"screenshots": "node scripts/screenshots.mjs"
```

Implementiere folgenden CLI-Vertrag:

| Aufruf                                   | Verhalten                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run screenshots`                    | Alle definierten Motive erzeugen.                                                               |
| `npm run screenshots -- --list`          | Motiv-IDs und Zieldateien auflisten, ohne Browser oder Server zu starten.                       |
| `npm run screenshots -- --only overview` | Nur das Motiv mit dieser ID erzeugen. `overview` durch eine tatsächlich definierte ID ersetzen. |
| `npm run screenshots -- --help`          | Optionen, Voraussetzungen und Ausgabeordner anzeigen.                                           |

Unbekannte IDs und Optionen müssen vor dem Capture mit einem Fehler abbrechen. `--only` darf andere Motive nicht löschen oder neu schreiben. Ergänze Optionen wie `--base-url` oder eine Theme-Auswahl nur, wenn der konkrete Ablauf sie benötigt; dokumentiere dann deren tatsächliches Verhalten.

## 3. Motive einmal zentral definieren

Verwende ein Manifest im Skript oder eine separate Konfiguration. Jeder Eintrag enthält:

- Eine stabile, eindeutige ID, etwa `overview`.
- Einen stabilen Dateinamen, etwa `overview.webp`.
- Die reale Ansicht und ihren Zweck im README.
- Die benötigten Daten und Schritte zum Öffnen der Ansicht.
- Eine konkrete Bedingung, die den vollständig gerenderten Inhalt bestätigt.

Zeige zuerst die Hauptansicht mit einem verständlichen Arbeitszustand. Weitere Motive sollen jeweils eine tatsächlich verfügbare Funktion erklären. Übernimm nur passende Ansichten; eine App braucht keine erfundenen History-, Analytics- oder Settings-Motive.

Bewahre vorhandene Dateinamen, wenn Links bereits darauf zeigen. Ersetze eine Zieldatei erst, wenn der neue Capture und eine etwaige Konvertierung erfolgreich abgeschlossen sind. Ein fehlgeschlagener Lauf darf vorhandene gute Produktbilder nicht entfernen.

## 4. Echte Oberfläche, nachvollziehbare Daten

Verwende die echte App-Oberfläche mit ihren Styles, Komponenten, Schriftarten und Icons. Baue keine zweite Oberfläche nur für die Bilder und ergänze keine erfundenen Funktionen oder nachträglich eingesetzten UI-Elemente.

Für reproduzierbare Zustände sind isolierte Fixtures sinnvoll:

- Trenne Daten und Setup von der Capture-Steuerung.
- Verwende konsistente IDs, Beziehungen, Mengen, Summen und lokal verfügbare Medien.
- Beschreibe in `docs/SCREENSHOTS.md`, ob ein Motiv Demo-Fixtures, aufgezeichnete öffentliche Daten oder freigegebene echte Daten nutzt.
- Wenn ein konkreter Import oder eine bestimmte URL gezeigt werden soll, bilde diesen Vorgang mit nachvollziehbaren Daten ab. Erfinde kein angebliches Importergebnis.
- Greife ohne ausdrücklichen Auftrag nicht auf persönliche App-Datenbanken, Sessions, Tokens oder private Dateien zu. Benutze ein separates Datenverzeichnis und Browserprofil.

Eine benötigte Desktop-Bridge darf im isolierten Capture-Harness durch passende Fixtures ersetzt werden. Unbekannte Kommandos oder fehlende Daten müssen dort Fehler auslösen; liefere nicht pauschal leere Arrays zurück. Halte diese Brücke aus dem normalen Produktbetrieb heraus.

Eine Browser-Aufnahme einer Tauri- oder Electron-Oberfläche belegt deren sichtbaren Zustand. Behaupte damit keine erfolgreiche native Installation, Systemintegration oder Ausführung eines ersetzten Backend-Kommandos.

## 5. Capture deterministisch machen

Nutze bevorzugt die vorhandene Browser-Automation des Projekts. Wenn noch keine vorhanden ist, passt für eine browserfähige Oberfläche ein Playwright-Ablauf; ergänze nur die dafür benötigten Entwicklungsabhängigkeiten. Native Fenster benötigen einen passenden separaten Capture-Weg.

Lege die Darstellung zentral fest:

- Standard für Desktop-Produktbilder: 1920 × 1080 Pixel bei Skalierungsfaktor 1, sofern die App keine andere bestehende Vorgabe hat.
- Ein festes Theme sowie eine feste Sprache, Zeitzone und Testzeit, soweit die App diese Werte verwendet.
- Lokale oder aufgezeichnete Bilder und Fonts, ohne wechselnde externe Inhalte im Capture.
- Abgeschlossene Animationen und Übergänge, definierter Scrollzustand und kein Mauszeiger über einem unbeabsichtigten Tooltip.
- Ein frischer, isolierter Zustand je Motiv, damit die Reihenfolge der Captures das Ergebnis nicht verändert.

Warte auf sichtbare, fachlich relevante Inhalte und geladene Fonts/Bilder. Ein geladener DOM oder eine feste Wartezeit allein genügt nicht. Soll ein Motiv beispielsweise Ergebnisse zeigen, muss mindestens ein erwartetes Ergebnis sichtbar sein. Ein Ladeindikator oder eine unerwartet leere Liste darf die Bereitschaftsprüfung nicht bestehen.

Verwende stabile Rollen, Labels oder vorhandene Test-IDs statt zufälliger CSS-Klassen oder Bildschirmkoordinaten. Setze begrenzte Timeouts für Start, Navigation und Inhaltsbereitschaft.

## 6. Dateien und Fehler sauber behandeln

Erfasse zunächst ein tatsächlich unterstütztes Bildformat, üblicherweise PNG. Wenn das Projekt WebP-Produktbilder verwendet, konvertiere mit einem vorhandenen oder bewusst ergänzten Bildkonverter. Eine andere Dateiendung ist keine Konvertierung. Setze nicht ungeprüft voraus, dass die Screenshot-API direkt WebP ausgibt.

Der Ablauf muss:

- Browserfehler, unerwartete Console-Errors, fehlgeschlagene Fixture-Kommandos und fehlende benötigte Assets melden und mit einem Fehlercode abbrechen.
- Erwartete Dateinamen, tatsächliches Bildformat, Abmessungen und nicht leere Ausgaben prüfen.
- Pro Motiv ID und Ausgabepfad ausgeben; bei Fehlern das betroffene Motiv und die fehlende Bereitschaftsbedingung nennen.
- Browser, Kontexte, temporäre Daten und selbst gestartete Testserver in einem `finally`-Pfad freigeben.
- Nur selbst gestartete Prozesse beenden; eine übergebene vorhandene App-/Serverinstanz erhalten.
- Erfolgreiche finale Bilder erhalten und ausschließlich eigene temporäre Dateien aufräumen.

Externe Zugriffe sollen im Fixture-Modus nicht unbemerkt echte Dienste erreichen. Erlaube die App selbst und benötigte lokale Assets; ersetze sonstige Datenzugriffe gezielt oder melde sie als unerwartet.

## 7. Sichtprüfung und README

Öffne nach einem freigegebenen Lauf jedes finale Bild und kontrolliere:

- Hauptinhalt vollständig sichtbar, keine abgeschnittenen Texte oder ungewollten Überlagerungen.
- Lesbare Schrift, korrekte Icons, vollständig geladene Bilder und nachvollziehbare Daten.
- Das Motiv zeigt genau die beschriebene Funktion und den beabsichtigten Zustand.
- Keine privaten Daten, Zugangsdaten, Debug-Ausgaben oder Fehlermeldungen im Produktbild.

Behebe Probleme im echten Layout, in den Fixtures oder im Capture-Ablauf und erzeuge das betroffene Motiv neu. Kaschiere keine Produktfehler durch Bildmontage.

Beachte [README_GUIDELINES.md](README_GUIDELINES.md): eine starke Hauptansicht, weitere Bilder bei den passenden Funktionen und aussagekräftige englische Alt-Texte. Ergänze Links nur zu vorhandenen, geprüften Bildern.

Wenn der Lauf oder die Sichtprüfung nicht ausgeführt wurde, melde den entsprechenden Stand ausdrücklich. Vorbereitete Skripte und vorhandene Bilddateien allein sind keine visuelle Prüfung.

## 8. Publish und Cleanup anbinden

Halte den Screenshot-Befehl zunächst eigenständig. Wenn der Auftrag auch Screenshots vor jedem Publish umfasst, binde ihn bewusst als passenden Schritt unter `build.checks` in `publish.config.json` ein und beachte [PUBLISHING.md](PUBLISHING.md).

Produktbilder dürfen nicht in `dist`, `build`, `coverage`, `.release-tmp` oder `src-tauri/target` liegen: Der bestehende Cleanup kann diese Verzeichnisse löschen. Finale Bilder gehören in versionierte Asset-Verzeichnisse, damit der spätere Publish-Commit sie mitnimmt.

Führe Capture und andere Abläufe, die dieselben generierten Assets vorbereiten, nacheinander aus. Ein Screenshot-Fehler muss einen entsprechend angebundenen Publish vor Commit und Veröffentlichung stoppen.

## 9. Ausführung und Übergabe

Der Nutzer startet Befehle und Prozesse selbst. Erstelle Skripte und Dokumentation; starte Server, Browser-Captures, Installationen, Tests oder Builds nur, wenn der Nutzer deren Ausführung ausdrücklich beauftragt hat. Commits, Pushes und Veröffentlichungen benötigen ebenfalls einen entsprechenden Auftrag.

Dokumentiere in `docs/SCREENSHOTS.md`:

1. Tatsächlich benötigte Voraussetzungen und die passenden Setup-Befehle.
2. Den vollständigen Screenshot-Aufruf sowie `--list` und ein echtes `--only`-Beispiel.
3. Alle Motiv-IDs, Zieldateien, Ansichten und Datenquellen.
4. Festgelegte Darstellung, Server-/Bridge-Verhalten und temporäre Verzeichnisse.
5. Die relevanten Prüfungen und bekannte Grenzen des Capture-Verfahrens.

Berichte abschließend knapp: implementierte Dateien, verfügbare Motive, benötigte Nutzerbefehle und was tatsächlich ausgeführt beziehungsweise visuell geprüft wurde. Erfinde keine erfolgreiche Validierung.

## Wiederverwendbarer Kurzauftrag

> Erstelle oder erweitere den Screenshot-Ablauf nach `docs/SCREENSHOT_GUIDELINES.md`. Verwende die echte Oberfläche und vorhandene Daten-/Asset-Konventionen. Implementiere `npm run screenshots`, eine zentrale Motivliste, `--list` und `--only`, reproduzierbare Zustände, Fehlerprüfungen und `docs/SCREENSHOTS.md`. Erhalte bestehende Bilder und lokale Änderungen. Bereite die Befehle vor; führe sie nur aus, wenn ich das ausdrücklich beauftrage.
