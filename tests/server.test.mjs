import assert from 'node:assert/strict';
import test from 'node:test';
import { preview } from '../src/server/server.js';
import { appInfo } from '../src/server/services/app-info.js';
test('the preview exposes the same identity and local files as the app', async () => {
    assert.deepEqual(JSON.parse((await preview('/api/info')).body), appInfo());
    assert.match((await preview('/')).body.toString(), /assets\/js\/app.js/);
    assert.match((await preview('/assets/js/app.js?v=1')).type, /javascript/);
    assert.equal((await preview('/vendor/app-icon.svg')).type, 'image/svg+xml');
});
test('the preview restricts paths and methods', async () => {
    for (const path of [
        '/../server/server.js',
        '/%2e%2e/server/server.js',
        '/assets%5C..%5Capp.js',
        '/package.json',
        '/no-file.css',
        '/.hidden.js',
        '//../app-icon.svg',
    ])
        assert.equal((await preview(path)).status, 404);
    assert.equal((await preview('/%')).status, 400);
    assert.equal((await preview('/api/info', 'POST')).status, 405);
});
