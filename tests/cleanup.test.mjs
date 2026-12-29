import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { cleanup, planCleanup } from '../scripts/cleanup.mjs';

function fixture(t) {
    const root = mkdtempSync(path.join(os.tmpdir(), 'template-cleanup-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    execFileSync('git', ['init', '--quiet', root], { stdio: 'pipe' });
    const file = (relative, text = 'generated') => {
        const filename = path.join(root, relative);
        mkdirSync(path.dirname(filename), { recursive: true });
        writeFileSync(filename, text);
        return filename;
    };
    return { root, file };
}

test('default cleanup previews generated output; apply removes only selected directories', async t => {
    const { root, file } = fixture(t);
    const output = file('dist/App.dmg');
    file('build/cache');
    const source = file('src/app.js', 'source');
    const preview = await cleanup({ root, paths: ['dist', 'build', 'coverage'] });
    assert.deepEqual(preview, { removed: [], planned: ['dist', 'build'] });
    assert.equal(existsSync(output), true);
    assert.deepEqual(await cleanup({ root, paths: ['dist', 'build'], apply: true }), {
        removed: ['dist', 'build'],
        planned: ['dist', 'build'],
    });
    assert.equal(existsSync(output), false);
    assert.equal(readFileSync(source, 'utf8'), 'source');
});

test('tracked files abort the entire operation before an earlier safe candidate is removed', async t => {
    const { root, file } = fixture(t);
    const retained = file('dist/output');
    file('build/keep.txt');
    execFileSync('git', ['add', '--', 'build/keep.txt'], { cwd: root, stdio: 'pipe' });
    await assert.rejects(cleanup({ root, paths: ['dist', 'build'], apply: true }), /tracked files/);
    assert.equal(existsSync(retained), true);
    assert.equal(existsSync(path.join(root, 'build/keep.txt')), true);
});

test('source paths, traversal, absolute paths and the checkout itself are never accepted', t => {
    const { root, file } = fixture(t);
    file('src/app.js');
    for (const candidate of [
        'src',
        'node_modules',
        '.',
        '',
        '../dist',
        'dist/../src',
        '/tmp',
        'dist//sub',
        'dist\\sub',
    ]) {
        assert.throws(() => planCleanup(root, [candidate]), /relative path|allowed generated/);
    }
    assert.equal(existsSync(path.join(root, 'src/app.js')), true);
});

test('symlink targets, ancestors and external descendants block all deletion', async t => {
    const { root, file } = fixture(t);
    const outside = file('source/important.txt');
    const safe = file('coverage/safe');
    symlinkSync(path.dirname(outside), path.join(root, 'dist'));
    await assert.rejects(cleanup({ root, paths: ['coverage', 'dist'], apply: true }), /symlink/);
    assert.throws(() => planCleanup(root, ['dist/nested']), /symlink/);
    rmSync(path.join(root, 'dist'));
    mkdirSync(path.join(root, 'dist'));
    symlinkSync(outside, path.join(root, 'dist/link'));
    await assert.rejects(cleanup({ root, paths: ['coverage', 'dist'], apply: true }), /symlink/);
    assert.equal(existsSync(safe), true);
    assert.equal(readFileSync(outside, 'utf8'), 'generated');
});

test('contained framework symlinks are removed without traversing them', async t => {
    const { root, file } = fixture(t);
    file('dist/App.app/Contents/Frameworks/Example.framework/Versions/A/Example');
    const framework = path.join(root, 'dist/App.app/Contents/Frameworks/Example.framework');
    symlinkSync('A', path.join(framework, 'Versions/Current'));
    symlinkSync('Versions/Current/Example', path.join(framework, 'Example'));
    const result = await cleanup({ root, paths: ['dist'], apply: true });
    assert.deepEqual(result.removed, ['dist']);
    assert.equal(existsSync(path.join(root, 'dist')), false);
});

test('dangling descendant symlinks retain all generated directories', async t => {
    const { root, file } = fixture(t);
    const safe = file('coverage/safe');
    mkdirSync(path.join(root, 'dist'));
    symlinkSync('missing', path.join(root, 'dist/link'));
    await assert.rejects(cleanup({ root, paths: ['coverage', 'dist'], apply: true }), /unresolved cleanup symlink/);
    assert.equal(existsSync(safe), true);
});

test('nested Git repositories are retained even inside generated output', async t => {
    const { root, file } = fixture(t);
    const safe = file('coverage/safe');
    const nested = path.join(root, 'dist/checkout');
    mkdirSync(nested, { recursive: true });
    execFileSync('git', ['init', '--quiet', nested], { stdio: 'pipe' });
    file('dist/checkout/output/generated');
    await assert.rejects(cleanup({ root, paths: ['coverage', 'dist'], apply: true }), /nested Git repository/);
    assert.throws(() => planCleanup(root, ['dist/checkout/output']), /nested Git repository/);
    assert.equal(existsSync(safe), true);
    assert.equal(existsSync(path.join(nested, '.git')), true);
});

test('overlapping protected artifacts abort planning and deletion', async t => {
    const { root, file } = fixture(t);
    const artifact = file('dist/releases/App.dmg');
    const safe = file('coverage/report');
    await assert.rejects(
        cleanup({
            root,
            paths: ['coverage', 'dist'],
            protectedPaths: ['dist/releases/App.dmg'],
            apply: true,
        }),
        /protected release artifact/
    );
    assert.throws(() => planCleanup(root, ['dist/releases'], ['dist']), /protected release artifact/);
    assert.equal(existsSync(artifact), true);
    assert.equal(existsSync(safe), true);
});

test('cleanup requires the exact checkout root and only deletes a nested selection once', async t => {
    const { root, file } = fixture(t);
    file('dist/releases/App.dmg');
    assert.throws(() => planCleanup(path.join(root, 'dist'), ['build']), /exact Git checkout root/);
    assert.deepEqual(planCleanup(root, ['dist/releases', 'dist', 'dist']).planned, ['dist']);
    await cleanup({ root, paths: ['dist/releases'], apply: true });
    assert.equal(existsSync(path.join(root, 'dist')), true);
    assert.equal(existsSync(path.join(root, 'dist/releases')), false);
});
