# Product screenshots

Use the Node.js version in [.node-version](../.node-version). Install dependencies
and the Playwright Chromium browser once. On Linux, install the browser's system
dependencies with `npx playwright install-deps chromium` if needed.

```sh
npm ci
npm run screenshots:install
npm run screenshots -- --help
npm run screenshots -- --list
npm run screenshots
npm run screenshots -- --only settings
```

The [capture script](../scripts/screenshots.mjs) writes WebP files to
`src/public/assets/images/mockups/`. The `--only` option leaves every other file
untouched. Use `npm run screenshots:list` or `--list` to see the paths without
starting the server or browser.

| ID         | File            | View                                          |
| ---------- | --------------- | --------------------------------------------- |
| `overview` | `overview.webp` | Opening view and navigation in light mode     |
| `settings` | `settings.webp` | Appearance and language controls in dark mode |

Each shot uses the real frontend, local assets and an isolated browser context.
The starter needs no fixtures, personal files or native bridge. The script starts
its own preview server on a random loopback port and closes it after capture.
The browser blocks external requests and uses 1920 × 1080 at 1×, English (US),
Europe/Vienna, a fixed clock and reduced motion.

Rendering checks cover the active view, theme, fonts, images, browser errors and
failed requests. The script converts PNG buffers with Sharp and checks WebP format
and dimensions in a temporary `.capture-*` directory inside the output folder.
All selected shots must pass before any file is replaced.

Review the final images at full size for clipping, missing icons and private
information before using them. Browser captures only show the web interface.
Test the native desktop build separately. When changing the app, update the
shot definitions and readiness checks along with the [CLI tests](../tests/screenshots.test.mjs).

## Starter examples

These reference images are kept outside the desktop bundle. Generate new captures
in the product output folder when you change the app identity or views.

### Overview

![The starter in light mode with its version, active language and current theme](examples/overview.webp)

### Settings

![The starter in dark mode with system appearance selected, language options and the About button](examples/settings.webp)
