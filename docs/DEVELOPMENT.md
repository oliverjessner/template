# Desktop development

## Bootstrap

Run this once in a **new copy** before editing the starter identity. Use Git and
Node 26 from [.node-version](../.node-version). The first command only previews.

```sh
npm run bootstrap -- --name "My App" --repo oliverjessner/MyApp --dry-run
npm run bootstrap -- --name "My App" --repo oliverjessner/MyApp
npm ci
npm run dev
```

The example uses `my-app` for the npm package, Cargo package, CLI and Homebrew
cask. The second executable is `my-app-mcp`. The bundle ID is `com.oli.my-app`.
Use `--slug`, `--identifier`, `--repo owner/repo` or `--description` to override
the defaults. The default repository is `oliverjessner/<slug>`. Use a unique
identifier before storing any user data. Bootstrap updates both lockfiles,
the initial window and page titles, the README heading and release metadata.
It leaves Git remotes, the Homebrew tap and existing tags alone. It refuses to
reinitialize a configured app.

Replace [the icon](../src/app-icon.svg) and the starter text, including the
changelog, before shipping. Adjust the tap and signing setup in the
[publishing guide](PUBLISHING.md). Use a new app checkout for each new product.

## Local development

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/),
including Rust via rustup, and a native build environment for SQLite with Python
and a C++ compiler. [The Rust toolchain](../rust-toolchain.toml) pins rustfmt and
Clippy. `npm ci` stages local assets and icons. Do not edit the generated
`src/public/vendor/`, `src/public/assets/js/identity.js` or `src-tauri/icons/`.

| Command                                     | Purpose                                                                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                               | Open the native Tauri window.                                                                                    |
| `npm start` or `npm run dev:web`            | Serve the [local preview](API.md), optionally watching the server.                                               |
| `npm run prepare:app`                       | Verify versions and refresh frontend assets, identity and icons.                                                 |
| `npm run update:designsystem`               | Install the latest oli-designsystem with an exact pin and refresh local assets. Review the lockfile.             |
| `npm run sync:version`                      | After editing package.json, update Cargo.toml and both lockfiles. Tauri reads package.json directly.             |
| `npm run check:js` and `npm run check:docs` | Check versions, syntax, lint, formatting and tracked documentation links. Stage new documentation targets first. |
| `npm run check:fast`                        | Run static checks including Rust and all Node tests.                                                             |
| `npm run test:ui:install`                   | Install Chromium, WebKit and system dependencies for Playwright.                                                 |
| `npm run check`                             | Run static, Node, Rust and browser tests.                                                                        |
| `npm run build:check`                       | Compile and link with Cargo using the locked dependency graph.                                                   |
| `npm run build`                             | Create the desktop bundle for the host system.                                                                   |
| `npm run screenshots`                       | Generate [both product images](SCREENSHOTS.md).                                                                  |

## Where to start

Tauri loads [the frontend](../src/public/index.html) directly. The initial
JavaScript module uses i18next for English and German and the local
oli-designsystem for the sidebar, theme, preferences and About dialog.
The [web preview](../src/server/server.js), [CLI](CLI.md) and [MCP](MCP.md)
share a read-only identity service. The SQLite smoke test uses an in-memory
database with the same Node binding as NO-BULLSHIT-RSS. No database or Node
sidecar starts in the native window. Add native commands and capabilities
only when the app needs them.

CI checks documentation-only changes separately. Code changes also run Node,
Chromium, WebKit, screenshot generation and a macOS build. The Quality Gate
requires all applicable jobs. CI does not publish releases.
