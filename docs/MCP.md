# Model Context Protocol

Run `node bin/mcp.js` from the checkout or configure a local stdio client with the absolute script path. Replace the example path with your checkout location.

```json
{
  "mcpServers": {
    "desktop-app": {
      "command": "node",
      "args": ["/absolute/path/to/checkout/bin/mcp.js"]
    }
  }
}
```

The server exposes one read-only tool, `app_info`. Pass `{}` or omit arguments. Its structured output and JSON text match [CLI](CLI.md) `info --json`. The process reads the local app identity without launching Tauri, opening a database or contacting a network service.

## Stdio contract

Use one newline-terminated JSON-RPC 2.0 message per line, up to 1 MiB. Send `initialize`, then `notifications/initialized` after the response. Supported protocol versions are `2025-11-25` and `2025-06-18`. The server accepts `ping`, `tools/list` and `tools/call`. Close stdin to stop it.

Run `node --test tests/interfaces.test.mjs` to exercise the CLI and the MCP handshake over real process pipes.
