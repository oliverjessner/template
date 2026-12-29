# Local preview API

Start the browser preview using `npm start` or `npm run dev:web` (watch mode).
It binds to 127.0.0.1 on port 4173. Set `PORT` to change it.

`GET /api/info` serves the same JSON as [the CLI](CLI.md) and [MCP](MCP.md).
It contains the product name, version and bundle identifier. Only GET and HEAD
are accepted. The preview serves local frontend files with the desktop content
security policy. The bundled Tauri window loads those assets directly and never
requires a running preview server.
