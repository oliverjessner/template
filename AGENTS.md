# Hinweise für Agents

Dieses Repository ist ein **Tauri-2-Desktop-Starter mit Vanilla-HTML/CSS/JavaScript,
oli-designsystem, i18next und @vscode/sqlite3**. Verwende diesen Stack beim Bootstrappen
einer neuen App weiter und implementiere die beauftragten Funktionen vollständig.

## Einstieg beim Bootstrappen

- Prüfe zuerst Arbeitsverzeichnis, Git-Status, `README.md`, `package.json`, beide
  Lockfiles, `src-tauri/tauri.conf.json` und die tatsächlichen Einstiegspunkte.
- Lies für die neue App auch die unten verlinkten Publishing-, Screenshot- und
  README-Anleitungen. Ihre Inhalte werden durch einen Link nicht automatisch
  Teil der Codex-Anweisungen; die für die Aufgabe benötigten Dateien sind zu lesen.
- Behalte diese `AGENTS.md` im Root des neuen App-Repositories und passe sie an
  das Produkt an. Die Stack-, Sprach- und UI-Vorgaben sind dauerhafte
  Projektanweisungen und bleiben nach dem Entfernen der drei Template-Anleitungen erhalten.

## Desktop-Architektur

- Die Anwendung ist eine **Tauri-2-App**, keine reine Webseite. Der native Einstieg
  liegt in `src-tauri/src/main.rs`, die App-Konfiguration in
  `src-tauri/tauri.conf.json`. Behalte Tauri und das vorhandene Vanilla-Frontend
  bei, sofern der Auftrag keinen anderen Stack verlangt.
- Tauri liefert `src/public` direkt aus. `src/public/index.html` und
  `src/public/assets/js/app.js` sind die Frontend-Einstiege; der Browser-Code ist
  ESM, obwohl das Node-Paket `type: commonjs` verwendet. Prüfe, dass Imports im
  ausgelieferten Frontend auflösbar sind; ein npm-Eintrag allein genügt dafür nicht.
- Implementiere native Funktionen über gezielte Tauri-Kommandos oder passende
  Plugins. Validiere Eingaben im Backend und begrenze benötigte Plugin-Rechte mit
  Tauri-2-Capabilities. Registrierte App-Kommandos sind dadurch nicht automatisch
  pro Fenster eingeschränkt; setze eine benötigte Command-ACL ausdrücklich um.
  Erweitere die CSP nur für tatsächlich benötigte Quellen.
- Die WebView hat keine Node-Runtime. `@vscode/sqlite3` ist ein natives Node-Modul und
  gehört in einen Node-Backend-Prozess, nicht in Browser-Imports. Das Template
  enthält noch keinen laufenden Node-Sidecar und keine App-Datenbank. Wenn die App
  einen solchen Backend-Prozess benötigt, implementiere dessen Start,
  Bereitschaft, Beenden, Datenpfade und Auslieferung vollständig.
- Nutze einmal in der neuen Kopie `npm run bootstrap -- --name "My App" --repo owner/MyApp`
  gemäß [Entwicklungsanleitung](docs/DEVELOPMENT.md). Prüfe Paket-/CLI-Namen, Repository-URLs, Bundle-Identifier,
  Fenstertitel und ersetze das Starter-Icon. Halte `package.json`,
  `src-tauri/Cargo.toml`, Lockfiles, Changelog und Release-Konfiguration konsistent;
  die Tauri-Konfiguration liest ihre Version bereits aus `package.json`.

## Mehrsprachigkeit mit i18next

- **i18next ist verbindlich.** Die App unterstützt mindestens Deutsch (`de`) und
  Englisch (`en`), mit Englisch als Fallback. Weitere Sprachen kommen als
  vollständige Ressourcen hinzu, nicht als zweite Übersetzungslogik.
- Der Starter initialisiert i18next in `src/public/assets/js/app.js` und enthält
  dort die Ressourcen für die Startansicht und die Einstellungen. Gliedere die Ressourcen beim Ausbau in eine
  zentrale, zur App passende Modul-/Namespace-Struktur aus und liefere sie lokal mit.
- Übersetze sämtliche Benutzertexte: Navigation, Einstellungen, Buttons, Dialoge,
  Platzhalter, Status-/Fehlermeldungen, Leerzustände, Tooltips, zugängliche
  Beschriftungen und vorhandene native Menüs.
  Verwende stabile Schlüssel und Interpolation/Pluralformen statt zusammengebauter
  Sätze oder hartcodierter Texte. Produktnamen und Nutzerdaten werden nicht übersetzt.
  Rendere Übersetzungen und interpolierte Nutzerdaten als Text, nicht als HTML.
- Initialisiere i18next einmal vor dem ersten übersetzten Render. Biete eine
  gespeicherte Sprachwahl in den Einstellungen; ohne gespeicherte Auswahl gilt die
  Systemsprache, bei nicht unterstützten Sprachen Englisch. Nutze zum Wechseln
  `i18next.changeLanguage()` und aktualisiere bereits sichtbare sowie später
  geöffnete Ansichten, ohne Daten oder Eingaben zu verlieren.
- Halte `document.documentElement.lang` mit `i18next.resolvedLanguage` synchron.
  Formatiere Zahlen, Daten und Währungen passend zur aktiven Sprache mit `Intl`.
  Übersetze Meldungen aus Backend-Fehlercodes in der UI, statt lokalisierte Texte
  als technische Zustandswerte zu speichern.

## UI mit oli-designsystem

- **oli-designsystem ist die verbindliche UI-Basis.** Verwende vorhandene
  Komponenten, Tokens, Themes, lokale Fonts und Icons; ergänze app-eigenes Layout
  und Fachlogik, statt ein zweites Komponenten- oder Designsystem aufzubauen.
- Prüfe die installierte Version mit `npm ls oli-designsystem`. Lies danach die
  mit dieser Version ausgelieferte `node_modules/oli-designsystem/docs/AI-AGENTS.md`
  sowie `COMPONENTS.md`, `JS-API.md` und `THEMING.md` im selben Paketverzeichnis. Verwende nur
  dessen öffentliche APIs; die Maintainer-`AGENTS.md` des Bibliotheks-Repositories
  ist keine Integrationsanleitung für die App.
- Prüfe Komponenten und interaktive Beispiele auch im
  [öffentlichen Storybook](https://oliverjessner.at/designsystem/)
  ([Vollbild](https://oliverjessner.at/designsystem/storybook/)). Die dort gezeigte
  Version kann von der installierten Paketversion abweichen; für API und Markup
  sind die zur installierten Version gehörenden Dokumente maßgeblich.
- `npm ci` synchronisiert über `postinstall` die UI-Assets und Lizenzen nach
  `src/public/vendor/`. Der Einstieg bindet `vendor/oli-designsystem/styles.css`
  und die lokalen ESM-Dateien ein. Behalte lokale Assets und Lizenzhinweise bei;
  ändere die Abhängigkeit oder den Sync, nicht generierte Vendor-Dateien.
- Verwende `oj-app`, `oj-site` oder `oj-root` am UI-Root und Tokens wie
  `--oj-accent` für Branding. Initialisiere `initTheme` separat und `initOJ` nach
  dem Mounten im passenden Scope. Bewahre die zurückgegebenen Cleanup-Funktionen
  auf und rufe sie vor dem Entfernen des jeweiligen UI-Scopes auf.
- Factory-Komponenten wie Multiselect und About verwalten ihren eigenen
  Lebenszyklus: Handle behalten, bei Bedarf `dispose()` und `node.remove()`
  aufrufen. Übergib About-Komponenten bei externen URLs ein app-eigenes
  `onOpenExternal` und implementiere den benötigten Tauri-Öffner einschließlich
  Plugin-Registrierung und Berechtigungen; der Callback allein stellt ihn nicht bereit.
- Nutze öffentliche Label-/Formatierungsoptionen für i18next-Texte und übersetzte
  zugängliche Labels. Dokumentiere fehlende Übersetzungsschnittstellen, statt
  Optionen zu erfinden oder private DOM-Strukturen zu patchen. Erhalte Tastatur-,
  Fokus- und Screenreader-Verhalten sowie die Kopierbarkeit angezeigter Daten.

## Fertigstellung und Ausführung

- Übersicht und Einstellungen bilden den Starter. Nutze die gemeinsame
  Settings-Komponente des Designsystems und prüfe beide Sprachen, Sprachwechsel,
  Themes und das tatsächliche Desktop-Verhalten der App.
- Die Webvorschau, CLI und der lesende MCP-Server teilen sich den Dienst
  `src/server/services/app-info.js`. Ergänze fachliche Aktionen im passenden
  Backend und prüfe sie mit Tests. Die Webvorschau startet keinen Sidecar.
- Beachte die Toolchain in `.node-version` und `rust-toolchain.toml`.
  [Entwicklungsanleitung](docs/DEVELOPMENT.md) und
  [Screenshot-Ablauf](docs/SCREENSHOTS.md) enthalten die gemeinsamen Befehle.
- Der User startet Befehle und Prozesse normalerweise selbst. Führe Installationen,
  Builds, Tests und App-Starts nur im Rahmen eines ausdrücklichen
  Ausführungsauftrags aus; andernfalls liefere die passenden Befehle. Erhalte
  vorhandene Änderungen. Keine automatischen Commits, Pushes, Tags oder Releases
  ohne entsprechenden Auftrag.
- Berichte nur tatsächlich ausgeführte Prüfungen. Browser-Captures belegen die
  Darstellung, aber keine native Installation, Systemintegration oder erfolgreiche
  Ausführung eines durch Fixtures ersetzten Backend-Kommandos.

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
Die dauerhaften Bootstrap-, Tauri-, i18next- und oli-designsystem-Vorgaben in dieser
`AGENTS.md` werden dabei nicht entfernt.
