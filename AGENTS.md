# Hinweise für Agents

## Publishing

Lies vor Änderungen am Release-, Homebrew- oder Cleanup-Ablauf
[docs/PUBLISHING.md](docs/PUBLISHING.md).
Die zentrale Konfiguration liegt in [publish.config.json](publish.config.json).
Die Anleitung beschreibt Einrichtung, Changelog, App-Artefakte, Commit/Push,
GitHub-Releases, Homebrew, Wiederaufnahme und Cleanup.

## Screenshot-Skripte

Lies vor dem Erstellen oder Erweitern von Screenshot-Skripten
[docs/SCREENSHOT_GUIDELINES.md](docs/SCREENSHOT_GUIDELINES.md).
Die Datei enthält den Arbeitsauftrag, Dateikonventionen, den CLI-Vertrag und die Qualitätskriterien.

## Readme

Beachte für die Verwendung der Bilder im README außerdem
[docs/README_GUIDELINES.md](docs/README_GUIDELINES.md).
Erhalte vorhandene Änderungen und vorhandene Screenshot-Abläufe.

## Nach vollständiger Umsetzung

Sobald Publishing, Screenshot-Skripte und README für die konkrete App vollständig
umgesetzt sind, lösche diese drei Template-Anleitungen:

- `docs/PUBLISHING.md`
- `docs/SCREENSHOT_GUIDELINES.md`
- `docs/README_GUIDELINES.md`

Übertrage weiterhin benötigte app-spezifische Anleitungen vorher in die dauerhafte
Projektdokumentation. Entferne anschließend die zugehörigen Verweise aus dieser
`AGENTS.md`, der README und anderen Dateien, damit keine toten Links zurückbleiben.
