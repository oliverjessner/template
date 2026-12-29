# Command line

From the repository root, run any of the following with Node.js 26.

```sh
node bin/cli.js --help
node bin/cli.js --version
node bin/cli.js info
node bin/cli.js info --json
```

For scripts, `npm run --silent cli -- info --json` also prints a single JSON object. Its `name` and `identifier` come from Tauri and its `version` comes from the npm package. Invalid commands print usage to stderr and exit with status 2.

These commands run independently of the desktop and web server. The [MCP tool](MCP.md) uses the same [app info service](../src/server/services/app-info.js).
