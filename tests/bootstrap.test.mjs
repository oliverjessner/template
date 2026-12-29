import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootstrap } from '../scripts/bootstrap.mjs';
import { synchronizeVersions } from '../scripts/sync-version.mjs';
import { checkVersions } from '../scripts/dev-checks.mjs';

function fixture(t) {
    const root = mkdtempSync(join(tmpdir(), 'bootstrap-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const dir of ['src-tauri', 'src/public']) mkdirSync(join(root, dir), { recursive: true });
    const write = (file, data) =>
        writeFileSync(join(root, file), typeof data === 'string' ? data : JSON.stringify(data));
    const read = file => readFileSync(join(root, file), 'utf8');
    const json = file => JSON.parse(read(file));
    const meta = { name: 'template', version: '0.0.1' };
    write('package.json', { ...meta, repository: {}, bugs: {} });
    write('package-lock.json', { ...meta, packages: { '': meta } });
    write('src-tauri/tauri.conf.json', {
        productName: 'Template',
        identifier: 'at.oliverjessner.template',
        version: '../package.json',
        app: { windows: [{ title: 'Template' }] },
    });
    write('src-tauri/Cargo.toml', '[package]\nname = "template"\nversion = "0.0.1"\n');
    write(
        'src-tauri/Cargo.lock',
        '[[package]]\nname = "template"\nversion = "0.0.1"\n\n[[package]]\nname = "other"\nversion = "4.5.6"\nsource = "registry"\n'
    );
    write('src/public/index.html', '<title>Template</title>');
    write('README.md', '# Template\n\nKeep this.\n');
    write('publish.config.json', {
        app: {},
        github: { repository: 'OWNER/REPOSITORY', branch: 'main', tagPrefix: 'v' },
        build: { checks: [['npm', 'test']], command: ['npm', 'run', 'build'] },
        artifacts: ['dist/*{version}*.dmg'],
        homebrew: {
            repository: 'oliverjessner/homebrew-tap',
            branch: 'main',
            directory: '../homebrew-tap',
            artifact: '*{version}*.dmg',
            arch: 'arm64',
            minimumMacos: null,
            binary: null,
            zap: [],
        },
        cleanup: { afterPublish: true, paths: ['dist'] },
    });
    return { root, read, write, json };
}

test('bootstrap previews without changes, initializes all interfaces once and supports version bumps', t => {
    const { root, read, write, json } = fixture(t);
    const options = { name: 'My App', repo: 'owner/MyApp' };
    const before = read('package.json');
    bootstrap(root, { ...options, 'dry-run': true });
    assert.equal(read('package.json'), before);
    bootstrap(root, options);
    const pkg = json('package.json');
    assert.equal(pkg.name, 'my-app');
    assert.deepEqual(pkg.bin, { 'my-app': 'bin/cli.js', 'my-app-mcp': 'bin/mcp.js' });
    assert.deepEqual(json('package-lock.json').packages[''].bin, pkg.bin);
    assert.equal(json('src-tauri/tauri.conf.json').identifier, 'com.oli.my-app');
    assert.equal(json('publish.config.json').github.repository, options.repo);
    assert.equal(json('publish.config.json').homebrew.app, 'My App.app');
    assert.equal(read('README.md'), '# My App\n\nKeep this.\n');
    assert.equal(read('src/public/index.html'), '<title>My App</title>');
    assert.match(read('src-tauri/Cargo.lock'), /name = "my-app"/);
    assert.throws(() => bootstrap(root, { name: 'Another' }), /fresh template/);
    write('package.json', { ...pkg, version: '1.2.3' });
    assert.throws(() => checkVersions(root), /version differs/);
    synchronizeVersions(root);
    assert.equal(checkVersions(root), '1.2.3');
    assert.match(read('src-tauri/Cargo.lock'), /version = "4.5.6"/);
});

test('rejects unsafe inputs and invalid lockfiles before writing', t => {
    const { root, read, write } = fixture(t);
    const before = read('package.json');
    for (const override of [
        { name: '<b>' },
        { slug: '../x' },
        { identifier: 'bad' },
        { repo: 'oliverjessner/template' },
        { name: 'Template' },
        { description: 'a\nb' },
    ]) {
        assert.throws(() => bootstrap(root, { name: 'New', ...override }));
    }
    write('src-tauri/Cargo.lock', '');
    assert.throws(() => bootstrap(root, { name: 'New' }), /Cargo.lock/);
    assert.equal(read('package.json'), before);
});
