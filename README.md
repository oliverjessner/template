# Template

Start a new desktop app with the same foundation as the four oli apps.
The starter opens with an overview and settings for language and appearance.
You can also inspect the app identity from the command line or an MCP client.

## Start a new app

Create a fresh repository from this template and open its checkout. Use the Node
version in [.node-version](.node-version) and install the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```sh
npm run bootstrap -- --name "My App" --repo oliverjessner/MyApp
npm ci
npm run dev
```

[Bootstrap options and development commands](docs/DEVELOPMENT.md) cover the
dry run, local preview, versions, tests and native builds. Replace
[src/app-icon.svg](src/app-icon.svg) with your icon and adapt the starter
views to the new product. Keep [AGENTS.md](AGENTS.md) in the app repository.

## Interfaces

- [Command line](docs/CLI.md)
- [Local preview API](docs/API.md)
- [Read-only MCP server](docs/MCP.md)

## Product images and releases

Use the [screenshot commands](docs/SCREENSHOTS.md) to generate an overview
and settings image from the running frontend. Review the
[publishing guide](docs/PUBLISHING.md) before configuring your first release.

## Changelog

See the [changelog](docs/changelog.md) for release notes and changes.

## License

[MIT](LICENSE)
