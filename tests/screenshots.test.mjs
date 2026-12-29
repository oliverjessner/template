import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/screenshots.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 5000 });

test('screenshot help and manifest work without starting Chromium', () => {
    const help = run('--help');
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /--only ID/);
    const list = run('--list');
    assert.equal(list.status, 0, list.stderr);
    assert.deepEqual(list.stdout.trim().split(/\r?\n/), [
        'overview src/public/assets/images/mockups/overview.webp',
        'settings src/public/assets/images/mockups/settings.webp',
    ]);
});

test('invalid screenshot options and IDs fail before capture', () => {
    for (const args of [['--unknown'], ['--only'], ['--only', '../other'], ['--list', '--only', 'settings']]) {
        const result = run(...args);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Invalid arguments|Unknown screenshot/);
    }
});
