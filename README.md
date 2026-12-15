# template

A desktop starter using Tauri 2, oj-designsystem, sqlite3 and i18next.

## Bootstrapping with Codex

Keep [AGENTS.md](AGENTS.md) at the root of each new app repository, together with
its referenced guides. Start a new Codex session in that repository so it discovers
the app's instructions. The guide requires Tauri 2, multilingual UI through
i18next and oj-designsystem, and distinguishes implemented starter code from
reserved commands that the app still needs to complete.

For UI examples, check the [live OJ Storybook](https://oliverjessner.at/designsystem/).
Use the documentation shipped with the installed package for version-specific APIs.

## Getting started

Install Node.js 22.12 or later and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Run `npm ci` to install the pinned packages, copy local UI assets and generate icons. Use `npm run dev` to launch the desktop window and `npm run test:unit` for the Node tests. Commit both lockfiles when updating dependencies.

- Tauri serves `src/public` directly. Change the product name, window title and identifier in `src-tauri/tauri.conf.json` before shipping a new app.
- The frontend loads oj-designsystem and i18next locally. German and English strings live in `src/public/assets/js/app.js`. Other locales fall back to English.
- Use `sqlite3` in the Node backend. The test suite checks the native binding with an in-memory database. The starter does not launch a Node sidecar or create an application database.
- Replace `src/app-icon.svg` and run `npm run sync:icons` to regenerate the desktop icons.

The shared command list also reserves app-specific entry points. Implement the server, CLI, MCP tools, screenshots and remaining checks when creating an app.

## Publishing

Configure the GitHub release, Homebrew cask and cleanup workflow once for the next app. See [Publishing an app](docs/PUBLISHING.md) for setup and commands.

## Screenshot tooling

See the [screenshot script guidelines](docs/SCREENSHOT_GUIDELINES.md) for the agent brief and conventions for reproducible product images.

## Changelog

You can find the changelog [here](docs/changelog.md)

## CLI

See the CLI [documentation](/docs/CLI.md) for resources, actions, options, and examples.

## API

See the API [documentation](/docs/API.md) for resources, actions, options, and examples.

## MCP

See the MCP [documentation](/docs/MCP.md) for resources, actions, options, and examples.

## License

[MIT](LICENSE)
