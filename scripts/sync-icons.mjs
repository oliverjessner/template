import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../node_modules/@tauri-apps/cli/tauri.js', import.meta.url));
// A production-only Node install does not include the desktop build tools.
if (existsSync(cli) || process.env.npm_lifecycle_event !== 'postinstall') {
    execFileSync(process.execPath, [cli, 'icon', 'src/app-icon.svg', '--output', 'src-tauri/icons'], {
        cwd: new URL('../', import.meta.url),
        stdio: 'pipe',
    });
}
