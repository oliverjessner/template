import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import sqlite3 from '@vscode/sqlite3';
import { createInstance } from 'i18next';
import { isTauri } from '@tauri-apps/api/core';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');

test('SQLite native bindings can create, write and read a database without disk access', async () => {
    const db = new sqlite3.Database(':memory:');
    try {
        await promisify(db.exec.bind(db))("CREATE TABLE example (name TEXT); INSERT INTO example VALUES ('ok');");
        const row = await promisify(db.get.bind(db))('SELECT name FROM example');
        assert.equal(row.name, 'ok');
    } finally {
        await promisify(db.close.bind(db))();
    }
});

test('the installed design system and translations are available to the Tauri frontend offline', async () => {
    const config = JSON.parse(await read('src-tauri/tauri.conf.json'));
    const frontend = 'src-tauri/' + config.build.frontendDist + '/';
    assert.equal(typeof isTauri, 'function');
    for (const [asset, source] of [
        ['oli-designsystem/index.js', 'oli-designsystem/dist/index.js'],
        ['oli-designsystem/styles.css', 'oli-designsystem/dist/styles.css'],
        ['i18next/index.js', 'i18next/dist/esm/i18next.js'],
    ]) {
        assert.equal(await read(frontend + 'vendor/' + asset), await read('node_modules/' + source));
    }
    const i18n = createInstance();
    await i18n.init({ lng: 'de-AT', resources: { de: { translation: { ready: 'Bereit' } } } });
    assert.equal(i18n.t('ready'), 'Bereit');
});
