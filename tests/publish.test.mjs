import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
    extractChangelog,
    renderCask,
    resolveArtifacts,
    updateTapReadme,
    validateConfig,
} from '../scripts/release-lib.mjs';

const version = '1.2.3';

function fixture() {
    return {
        app: {
            name: 'Example App',
            description: 'Local-first example application',
            homepage: 'https://github.com/test-owner/test-app',
        },
        github: {
            repository: 'test-owner/test-app',
            remote: 'origin',
            branch: 'main',
            tagPrefix: 'v',
        },
        build: {
            command: ['npm', 'run', 'build'],
            checks: [['npm', 'run', 'test:app']],
        },
        artifacts: ['dist/*{version}*.dmg'],
        homebrew: {
            repository: 'test-owner/homebrew-tap',
            directory: '../homebrew-tap',
            branch: 'main',
            cask: 'example-app',
            app: 'Example App.app',
            artifact: '*{version}*.dmg',
            arch: 'arm64',
            minimumMacos: null,
            binary: null,
            zap: [],
        },
        cleanup: { paths: ['dist'], afterPublish: true },
    };
}

test('release notes contain only the latest matching changelog entry', () => {
    const result = extractChangelog('# 1.2.3\n\n### Added\n\n- Export images.\n\n# 1.2.2\n\n- Old change.\n', version);
    assert.match(result.heading, /1\.2\.3/);
    assert.equal(result.body.trim(), '### Added\n\n- Export images.');
    assert.doesNotMatch(result.body, /Old change/);
});

test('changelog accepts version links, dates and fenced heading examples', () => {
    const result = extractChangelog(
        '# Changelog\n\n## [1.2.3] - 2026-12-01\n\n### Fixed\n\n```md\n# 9.9.9\n```\n\n- Current change.\n\n## [1.2.2] - 2026-11-30\n\n- Old change.\n',
        version
    );
    assert.match(result.heading, /1\.2\.3/);
    assert.match(result.body, /# 9\.9\.9/);
    assert.match(result.body, /Current change/);
    assert.doesNotMatch(result.body, /Old change/);
});

test('changelog refuses an older matching entry below a newer version', () => {
    assert.throws(
        () => extractChangelog('# 1.2.4\n\n- Newer.\n\n# 1.2.3\n\n- Older.\n', version),
        /changelog|version|latest|first/i
    );
});

test('changelog refuses empty notes and an unreleased top section', () => {
    assert.throws(() => extractChangelog('# 1.2.3\n\n# 1.2.2\n\n- Older.\n', version), /changelog|empty|notes|body/i);
    assert.throws(
        () => extractChangelog('# Changelog\n\n## Unreleased\n\n- Pending.\n\n## 1.2.3\n\n- Older.\n', version),
        /changelog|version|unreleased|latest|first/i
    );
});

test('cask uses the versioned release URL and the exact asset checksum', () => {
    const config = fixture();
    const asset = { name: 'Example-App_1.2.3_arm64.dmg', sha256: 'a'.repeat(64) };
    const cask = renderCask(config, version, asset);
    assert.match(cask, /^cask "example-app" do/m);
    assert.match(cask, /version "1\.2\.3"/);
    assert.ok(cask.includes(`sha256 "${asset.sha256}"`));
    assert.ok(cask.includes('https://github.com/test-owner/test-app/releases/download/'));
    assert.ok(cask.includes('Example-App_'));
    assert.ok(cask.includes('depends_on arch: :arm64'));
    assert.ok(cask.includes('app "Example App.app"'));
    assert.doesNotMatch(cask, /undefined|null/);
});

test('cask escapes literal Ruby interpolation and quotes in app metadata', () => {
    const config = fixture();
    config.app.description = 'A "quoted" #{danger} application';
    config.app.homepage = 'https://example.com/#{danger}';
    const cask = renderCask(config, version, { name: 'Example_1.2.3.dmg', sha256: 'b'.repeat(64) });
    assert.ok(cask.includes('\\"quoted\\"'));
    assert.ok(cask.includes('\\#{danger}'));
    assert.doesNotMatch(cask, /(?<!\\)#\{danger\}/);
});

test('cask includes optional binary, minimum macOS and zap values', () => {
    const config = fixture();
    config.homebrew.minimumMacos = 'ventura';
    config.homebrew.binary = {
        source: 'Example App.app/Contents/MacOS/example-app',
        target: 'example-app',
    };
    config.homebrew.zap = ['~/Library/Application Support/Example App'];
    const cask = renderCask(config, version, { name: 'Example_1.2.3.dmg', sha256: 'c'.repeat(64) });
    assert.ok(cask.includes('depends_on macos: :ventura'));
    assert.ok(cask.includes('binary "#{appdir}/Example App.app/Contents/MacOS/example-app"'));
    assert.ok(cask.includes('target: "example-app"'));
    assert.ok(cask.includes('zap trash: "~/Library/Application Support/Example App"'));
    assert.doesNotMatch(cask, /zap trash: \[/);
});

test('tap README adds the installation row without changing unrelated content', () => {
    const readme =
        '# Tools\n\nIntro stays.\n\n## Installable Packages\n\n' +
        '| Package | Type | Description | Install |\n' +
        '| --- | --- | --- | --- |\n' +
        '| `other` | Cask | Other application | `brew install --cask test-owner/tap/other` |\n\n' +
        '## Development\n\nDevelopment stays.\n';
    const config = fixture();
    const updated = updateTapReadme(readme, config);
    const row =
        '| `example-app` | Cask | Local-first example application | `brew install --cask test-owner/tap/example-app` |';
    assert.ok(updated.includes(row));
    assert.ok(updated.includes('| `other` | Cask | Other application | `brew install --cask test-owner/tap/other` |'));
    assert.ok(updated.includes('Intro stays.'));
    assert.ok(updated.includes('## Development\n\nDevelopment stays.'));
    assert.equal(updateTapReadme(updated, config), updated);
});

test('tap README updates an existing row and supports an empty README', () => {
    const config = fixture();
    const readme =
        '# Tools\n\n## Installable Packages\n\n' +
        '| Package | Type | Description | Install |\n' +
        '| --- | --- | --- | --- |\n' +
        '| `example-app` | Cask | Old description | `old command` |\n';
    const updated = updateTapReadme(readme, config);
    assert.doesNotMatch(updated, /Old description|old command/);
    assert.equal(updated.split('\n').filter(line => line.startsWith('| `example-app` |')).length, 1);
    const created = updateTapReadme('', config);
    assert.ok(created.includes('brew install --cask test-owner/tap/example-app'));
    assert.equal(updateTapReadme(created, config), created);
});

test('artifact selection excludes stale versions and records the actual SHA-256', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'template-release-assets-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'dist'));
    const contents = 'current release bytes';
    await writeFile(path.join(root, 'dist', 'Example_1.2.3_arm64.dmg'), contents);
    await writeFile(path.join(root, 'dist', 'Example_1.2.2_arm64.dmg'), 'stale release');
    await writeFile(path.join(root, 'dist', 'Example_1.2.30_arm64.dmg'), 'different patch release');
    await writeFile(path.join(root, 'dist', 'Example_11.2.3_arm64.dmg'), 'different major release');
    await writeFile(path.join(root, 'dist', 'notes.txt'), 'not an artifact');
    const artifacts = await resolveArtifacts(root, fixture().artifacts, version);
    assert.equal(artifacts.length, 1);
    assert.equal(artifacts[0].name, 'Example_1.2.3_arm64.dmg');
    assert.equal(artifacts[0].path, path.join(root, 'dist', artifacts[0].name));
    assert.equal(artifacts[0].sha256, createHash('sha256').update(contents).digest('hex'));
    assert.equal(artifacts[0].size, Buffer.byteLength(contents));
});

test('artifact selection refuses missing, empty and symlinked assets', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'template-release-invalid-assets-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'dist'));
    await assert.rejects(async () => resolveArtifacts(root, fixture().artifacts, version), /artifact|match|found/i);
    const filename = path.join(root, 'dist', 'Example_1.2.3.dmg');
    await writeFile(filename, '');
    await assert.rejects(async () => resolveArtifacts(root, fixture().artifacts, version), /empty|size|artifact/i);
    await rm(filename);
    await writeFile(path.join(root, 'outside.dmg'), 'should not upload');
    await symlink(path.join(root, 'outside.dmg'), filename);
    await assert.rejects(
        async () => resolveArtifacts(root, fixture().artifacts, version),
        /symlink|symbolic|artifact/i
    );
});

test('artifact selection deduplicates patterns and refuses ambiguous upload names', async t => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'template-release-duplicate-assets-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(path.join(root, 'dist'));
    await mkdir(path.join(root, 'build'));
    await writeFile(path.join(root, 'dist', 'Example_1.2.3.dmg'), 'first build');
    const artifacts = await resolveArtifacts(root, ['dist/*{version}*.dmg', 'dist/Example_{version}.dmg'], version);
    assert.equal(artifacts.length, 1);
    await writeFile(path.join(root, 'build', 'Example_1.2.3.dmg'), 'different build');
    await assert.rejects(
        async () => resolveArtifacts(root, ['dist/*{version}*.dmg', 'build/*{version}*.dmg'], version),
        /ambiguous|duplicate|filename/i
    );
});

test('a completed release configuration is accepted', () => {
    const config = fixture();
    assert.equal(validateConfig(config, { name: 'test-app', version }), config);
});

test('configuration refuses placeholders and ambiguous command strings', () => {
    for (const change of [
        config => {
            config.app.name = 'YOUR_APP_NAME';
        },
        config => {
            config.github.repository = 'https://github.com/test-owner/test-app';
        },
        config => {
            config.homebrew.repository = 'owner/repo/extra';
        },
        config => {
            config.build.command = [];
        },
        config => {
            config.build.command = 'npm run build';
        },
        config => {
            config.build.checks = [[]];
        },
        config => {
            config.artifacts = ['dist/*.dmg'];
        },
    ]) {
        const config = fixture();
        change(config);
        assert.throws(() => validateConfig(config, { name: 'test-app', version }));
    }
});

test('configuration refuses unsafe paths, metadata and unsupported release versions', () => {
    for (const change of [
        config => {
            config.app.homepage = 'http://example.com';
        },
        config => {
            config.app.name = 'Example\nApp';
        },
        config => {
            config.github.branch = '../other';
        },
        config => {
            config.build.checks = [];
        },
        config => {
            config.artifacts = ['../dist/*{version}*.dmg'];
        },
        config => {
            config.artifacts = ['*/app-{version}.dmg'];
        },
        config => {
            config.homebrew.cask = 'Example App';
        },
        config => {
            config.homebrew.app = '../Example App.app';
        },
        config => {
            config.homebrew.arch = 'anything';
        },
        config => {
            config.homebrew.binary = { source: '../example', target: 'example' };
        },
        config => {
            config.homebrew.zap = ['~/Library/*'];
        },
    ]) {
        const config = fixture();
        change(config);
        assert.throws(() => validateConfig(config, { name: 'test-app', version }));
    }
    assert.throws(() => validateConfig(fixture(), { name: 'test-app', version: '1.2.3-beta.1' }), /version|stable/i);
});
