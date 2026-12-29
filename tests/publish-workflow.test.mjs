import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const project = fileURLToPath(new URL('../', import.meta.url));
const version = '1.2.3';
const artifactName = `Example-App_${version}_arm64.dmg`;
const artifactContents = 'fixture app release bytes';
const notes = '- Current release change.\n\n### Fixed\n\n- Current fix.';

// Every publisher git command is restricted to our disposable checkouts and
// file remotes. gh and brew are entirely simulated; no account is accessed.
const wrapper = String.raw`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const args = process.argv.slice(2);
const command = path.basename(process.argv[1]);
const base = process.env.PUBLISH_FIXTURE_ROOT;
const stateFile = path.join(base, 'service.json');
const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const log = (event) => fs.appendFileSync(path.join(base, 'commands.jsonl'), JSON.stringify(event) + '\n');
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state));
const fail = (message) => { process.stderr.write(message + '\n'); process.exit(1); };
const option = (name) => args[args.indexOf(name) + 1];
log({ command, args, cwd: process.cwd(), releaseDraft: state.release?.draft ?? null });
if (command === 'git') {
  const cwd = fs.realpathSync(process.cwd());
  const app = fs.realpathSync(path.join(base, 'app'));
  const tap = fs.realpathSync(path.join(base, 'homebrew-tap'));
  if (cwd !== app && cwd !== tap) fail('git attempted outside a disposable fixture');
  const repository = cwd === app ? (state.appRemoteRepository || 'test-owner/test-app') : 'test-owner/homebrew-tap';
  const expectedRemote = path.join(base, cwd === app ? 'app.git' : 'tap.git');
  const remote = execFileSync(process.env.PUBLISH_FIXTURE_REAL_GIT,
    ['config', '--get', 'remote.origin.url'], { encoding: 'utf8', cwd }).trim();
  if (remote !== expectedRemote) fail('fixture git origin is not the expected local bare repository');
  if (args[0] === 'remote' && args[1] === 'get-url') {
    process.stdout.write('https://github.com/' + repository + '\n');
    process.exit(0);
  }
  if (cwd === tap && args[0] === 'push' && state.failTapPush > 0) {
    state.failTapPush--; save(); fail('simulated tap push failure');
  }
  const result = spawnSync(process.env.PUBLISH_FIXTURE_REAL_GIT, args,
    { cwd, env: process.env, stdio: 'inherit' });
  if (result.error) fail(result.error.message);
  process.exit(result.status ?? 1);
}
if (command === 'brew') {
  if (args[0] === '--version') { process.stdout.write('Homebrew fixture\n'); process.exit(0); }
  if (args[0] === 'style') {
    if (state.failStyle > 0) { state.failStyle--; save(); fail('simulated cask style failure'); }
    if (!fs.readFileSync(args.at(-1), 'utf8').startsWith('cask "example-app" do')) fail('invalid fixture cask');
    process.exit(0);
  }
  fail('unsupported fake brew command');
}
if (command !== 'gh') fail('unsupported fixture executable');
if (args[0] === 'auth' && args[1] === 'status') process.exit(0);
if (args[0] === 'api') {
  const endpoint = args.find(arg => arg.startsWith('repos/'));
  if (endpoint === 'repos/test-owner/test-app/releases?per_page=100') {
    if (!args.includes('--paginate') || !args.includes('--slurp')) fail('release listing must request all pages');
    process.stdout.write(JSON.stringify([state.release ? [state.release] : []])); process.exit(0);
  }
  if (endpoint !== 'repos/test-owner/test-app/releases/tags/v1.2.3') fail('unexpected fixture API endpoint');
  if (!state.release || state.release.draft) fail('release not found (HTTP 404)');
  process.stdout.write(JSON.stringify(state.release)); process.exit(0);
}
if (args[0] !== 'release' || option('--repo') !== 'test-owner/test-app') fail('unexpected fixture release repository');
if (args[1] === 'create') {
  if (state.release) fail('duplicate release creation');
  if (!args.includes('--draft') || !args.includes('--verify-tag') || option('--notes-file') !== '-') fail('unsafe release creation flags');
  const target = option('--target');
  if (!/^[a-f0-9]{40,64}$/.test(target)) fail('release target was not an exact commit');
  state.release = { id: 1, tag_name: args[2], target_commitish: target,
    body: fs.readFileSync(0, 'utf8'), draft: true, prerelease: false, assets: [] };
  save(); process.exit(0);
}
if (!state.release || args[2] !== state.release.tag_name) fail('unexpected fixture release tag');
if (args[1] === 'upload') {
  if (state.failUpload > 0) { state.failUpload--; save(); fail('simulated upload failure'); }
  const filename = args[3];
  const name = path.basename(filename);
  if (state.release.assets.some(asset => asset.name === name)) fail('duplicate release upload');
  const contents = fs.readFileSync(filename);
  state.release.assets.push({ id: 100 + state.release.assets.length, name,
    size: contents.length, state: 'uploaded',
    digest: 'sha256:' + createHash('sha256').update(contents).digest('hex'),
    browser_download_url: 'https://github.com/test-owner/test-app/releases/download/'
      + encodeURIComponent(args[2]) + '/' + encodeURIComponent(name) });
  state.uploaded = contents.toString('base64');
  save(); process.exit(0);
}
if (args[1] === 'edit' && args.includes('--draft=false')) {
  if (!state.release.assets.length) fail('attempted to publish without an asset');
  state.release.draft = false;
  state.release.published_at = '2026-12-01T10:00:00Z';
  save(); process.exit(0);
}
if (args[1] === 'download') {
  const asset = state.release.assets.find(item => item.name === option('--pattern'));
  if (!asset || !state.uploaded) fail('missing download asset');
  fs.writeFileSync(path.join(option('--dir'), asset.name), Buffer.from(state.uploaded, 'base64'));
  process.exit(0);
}
fail('unsupported fake gh command');
`;

function makeFixture(t, failures = {}) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'template-publish-workflow-'));
    t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 }));
    const app = path.join(base, 'app');
    const tap = path.join(base, 'homebrew-tap');
    const bin = path.join(base, 'bin');
    for (const directory of [app, tap, bin]) fs.mkdirSync(directory);
    fs.writeFileSync(path.join(base, 'gitconfig'), '');
    const realGit = execFileSync('/usr/bin/which', ['git'], { encoding: 'utf8' }).trim();
    const env = {
        ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
        GIT_CONFIG_GLOBAL: path.join(base, 'gitconfig'),
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_ALLOW_PROTOCOL: 'file',
        GIT_TERMINAL_PROMPT: '0',
        GH_TOKEN: 'fixture-only-token',
        HOMEBREW_TAP_DIR: tap,
        PUBLISH_FIXTURE_ROOT: base,
        PUBLISH_FIXTURE_REAL_GIT: realGit,
        PUBLISH_FIXTURE_FAIL_CHECK: failures.checks ? '1' : '',
        PUBLISH_FIXTURE_FAIL_BUILD: failures.build ? '1' : '',
    };
    const git = (cwd, args) =>
        execFileSync(realGit, args, {
            cwd,
            env,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 15_000,
        }).trim();
    fs.cpSync(path.join(project, 'scripts'), path.join(app, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(app, 'docs'));
    fs.writeFileSync(path.join(app, 'docs/changelog.md'), `# ${version}\n\n${notes}\n\n# 1.2.2\n\n- Old release.\n`);
    fs.writeFileSync(
        path.join(app, '.gitignore'),
        'dist/\n.publish-state.json\n.publish-state.json.tmp\n.publish.lock\n'
    );
    fs.writeFileSync(path.join(tap, '.gitignore'), '.publish.lock\n');
    fs.writeFileSync(
        path.join(app, 'package.json'),
        JSON.stringify({
            name: 'test-app',
            version,
            type: 'module',
            scripts: {},
        })
    );
    const marker = label =>
        `require('node:fs').appendFileSync(require('node:path').join(process.env.PUBLISH_FIXTURE_ROOT, '${label}.log'), 'ran\\n'); ` +
        `if(process.env.PUBLISH_FIXTURE_FAIL_CHECK){console.error('simulated check failure');process.exit(17);}`;
    const build =
        `const fs=require('node:fs'); const path=require('node:path'); ` +
        `fs.appendFileSync(path.join(process.env.PUBLISH_FIXTURE_ROOT,'build.log'),'ran\\n'); ` +
        `if(process.env.PUBLISH_FIXTURE_FAIL_BUILD){console.error('simulated build failure');process.exit(18);} ` +
        `fs.mkdirSync('dist',{recursive:true}); fs.writeFileSync('dist/${artifactName}',${JSON.stringify(artifactContents)});`;
    const config = {
        app: {
            name: 'Example App',
            description: 'Fixture desktop app',
            homepage: 'https://github.com/test-owner/test-app',
        },
        github: { repository: 'test-owner/test-app', branch: 'main', tagPrefix: 'v' },
        build: {
            checks: [[process.execPath, '--input-type=commonjs', '-e', marker('checks')]],
            command: [process.execPath, '--input-type=commonjs', '-e', build],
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
    fs.writeFileSync(path.join(app, 'publish.config.json'), JSON.stringify(config, null, 2));
    fs.writeFileSync(path.join(app, 'README.md'), '# Original app\n');
    fs.writeFileSync(
        path.join(tap, 'README.md'),
        '# Test tap\n\n## Installable Packages\n\n' +
            '| Package | Type | Description | Install |\n| --- | --- | --- | --- |\n' +
            '| `other` | Cask | Keep this app | `brew install --cask test-owner/tap/other` |\n'
    );
    const initialize = (directory, remote) => {
        git(base, ['init', '--bare', remote]);
        git(directory, ['init', '-b', 'main']);
        git(directory, ['config', 'user.name', 'Release Fixture']);
        git(directory, ['config', 'user.email', 'release-fixture@example.invalid']);
        git(directory, ['config', 'commit.gpgsign', 'false']);
        git(directory, ['config', 'tag.gpgsign', 'false']);
        git(directory, ['add', '--all']);
        git(directory, ['commit', '-m', 'Initial fixture']);
        git(directory, ['remote', 'add', 'origin', remote]);
        git(directory, ['push', '-u', 'origin', 'main']);
        return git(directory, ['rev-parse', 'HEAD']);
    };
    const appRemote = path.join(base, 'app.git');
    const tapRemote = path.join(base, 'tap.git');
    const initialApp = initialize(app, appRemote);
    const initialTap = initialize(tap, tapRemote);
    fs.writeFileSync(path.join(app, 'README.md'), '# Ready for release\n');
    fs.writeFileSync(path.join(tap, 'unrelated.md'), 'Do not publish this tap edit.\n');
    git(tap, ['add', 'unrelated.md']);
    fs.writeFileSync(
        path.join(base, 'service.json'),
        JSON.stringify({
            release: null,
            failUpload: failures.upload ?? 0,
            failTapPush: failures.tapPush ?? 0,
            failStyle: failures.style ?? 0,
            appRemoteRepository: failures.remoteMismatch ? 'wrong-owner/unrelated-app' : null,
        })
    );
    for (const command of ['git', 'gh', 'brew']) fs.writeFileSync(path.join(bin, command), wrapper, { mode: 0o755 });
    const publish = (...args) =>
        spawnSync(process.execPath, [path.join(app, 'scripts/publish.mjs'), ...args], {
            cwd: app,
            env: { ...env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` },
            encoding: 'utf8',
            timeout: 60_000,
            maxBuffer: 8 * 1024 ** 2,
        });
    return {
        base,
        app,
        tap,
        appRemote,
        tapRemote,
        initialApp,
        initialTap,
        git,
        publish,
        service: () => JSON.parse(fs.readFileSync(path.join(base, 'service.json'), 'utf8')),
        commands: () =>
            fs
                .readFileSync(path.join(base, 'commands.jsonl'), 'utf8')
                .trim()
                .split('\n')
                .map(line => JSON.parse(line)),
        count: label =>
            fs.existsSync(path.join(base, `${label}.log`))
                ? fs.readFileSync(path.join(base, `${label}.log`), 'utf8').split('ran').length - 1
                : 0,
    };
}

function assertSuccess(result) {
    assert.ifError(result.error);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

function assertUnpublished(fixture) {
    const { app, tap, git, appRemote, tapRemote } = fixture;
    assert.equal(git(app, ['rev-parse', 'HEAD']), fixture.initialApp);
    assert.equal(git(fixture.base, ['--git-dir', appRemote, 'rev-parse', 'refs/heads/main']), fixture.initialApp);
    assert.equal(git(fixture.base, ['--git-dir', tapRemote, 'rev-parse', 'refs/heads/main']), fixture.initialTap);
    assert.equal(git(fixture.base, ['--git-dir', appRemote, 'for-each-ref', '--format=%(refname)', 'refs/tags']), '');
    assert.equal(fixture.service().release, null);
    assert.ok(!fs.existsSync(path.join(app, '.publish-state.json')));
    assert.ok(!fs.existsSync(path.join(app, '.publish.lock')));
    assert.ok(!fs.existsSync(path.join(tap, '.publish.lock')));
    assert.equal(git(tap, ['diff', '--cached', '--name-only']), 'unrelated.md');
    assert.ok(
        fixture.commands().every(item => item.command !== 'git' || !['commit', 'push', 'tag'].includes(item.args[0]))
    );
}

function assertPublished(fixture) {
    const { app, tap, git, appRemote, tapRemote } = fixture;
    const appCommit = git(app, ['rev-parse', 'HEAD']);
    assert.notEqual(appCommit, fixture.initialApp);
    assert.equal(git(app, ['log', '-1', '--format=%s']), `chore(release): ${version}`);
    assert.equal(git(fixture.base, ['--git-dir', appRemote, 'rev-parse', 'refs/heads/main']), appCommit);
    assert.equal(git(fixture.base, ['--git-dir', appRemote, 'rev-parse', `refs/tags/v${version}^{commit}`]), appCommit);
    assert.equal(git(fixture.base, ['--git-dir', appRemote, 'show', 'main:README.md']), '# Ready for release');
    const service = fixture.service();
    assert.equal(service.release.draft, false);
    assert.equal(service.release.body, notes);
    assert.equal(service.release.target_commitish, appCommit);
    assert.equal(service.release.assets.length, 1);
    const checksum = createHash('sha256').update(artifactContents).digest('hex');
    assert.equal(service.release.assets[0].digest, `sha256:${checksum}`);
    const cask = git(fixture.base, ['--git-dir', tapRemote, 'show', 'main:Casks/example-app.rb']);
    assert.ok(cask.includes(`sha256 "${checksum}"`));
    assert.ok(cask.includes(`https://github.com/test-owner/test-app/releases/download/v${version}/${artifactName}`));
    const readme = git(fixture.base, ['--git-dir', tapRemote, 'show', 'main:README.md']);
    assert.ok(readme.includes('brew install --cask test-owner/tap/example-app'));
    assert.ok(readme.includes('Keep this app'));
    assert.equal(git(tap, ['diff', '--cached', '--name-only']), 'unrelated.md');
    assert.ok(!git(fixture.base, ['--git-dir', tapRemote, 'ls-tree', '--name-only', 'main']).includes('unrelated.md'));
    assert.ok(!fs.existsSync(path.join(app, 'dist')));
    assert.ok(!fs.existsSync(path.join(app, '.publish-state.json')));
    assert.ok(!fs.existsSync(path.join(app, '.publish.lock')));
    assert.ok(!fs.existsSync(path.join(tap, '.publish.lock')));
    assert.equal(fixture.count('checks'), 1);
    assert.equal(fixture.count('build'), 1);
}

test(
    'publish commits and pushes source, verifies release, updates only its tap files, then cleans',
    { timeout: 90_000 },
    t => {
        const fixture = makeFixture(t);
        assertSuccess(fixture.publish());
        assertPublished(fixture);
        const gh = fixture.commands().filter(item => item.command === 'gh');
        const created = gh.findIndex(item => item.args[0] === 'release' && item.args[1] === 'create');
        const uploaded = gh.findIndex(item => item.args[0] === 'release' && item.args[1] === 'upload');
        const published = gh.findIndex(item => item.args[0] === 'release' && item.args[1] === 'edit');
        assert.ok(created >= 0 && uploaded > created && published > uploaded);
    }
);

test(
    'failed upload retains the draft and local artifact; resume skips checks and rebuilding',
    { timeout: 90_000 },
    t => {
        const fixture = makeFixture(t, { upload: 1 });
        const failed = fixture.publish();
        assert.ifError(failed.error);
        assert.notEqual(failed.status, 0, failed.stdout);
        assert.match(failed.stderr, /simulated upload failure/);
        assert.equal(fixture.service().release.draft, true);
        assert.equal(fixture.service().release.assets.length, 0);
        assert.ok(
            fixture
                .commands()
                .some(
                    item =>
                        item.command === 'gh' &&
                        item.releaseDraft === true &&
                        item.args.includes('repos/test-owner/test-app/releases?per_page=100') &&
                        item.args.includes('--slurp')
                )
        );
        assert.ok(fs.existsSync(path.join(fixture.app, '.publish-state.json')));
        assert.equal(fs.readFileSync(path.join(fixture.app, 'dist', artifactName), 'utf8'), artifactContents);
        assert.equal(
            fixture.git(fixture.base, ['--git-dir', fixture.tapRemote, 'rev-parse', 'refs/heads/main']),
            fixture.initialTap
        );
        assertSuccess(fixture.publish('--resume'));
        assertPublished(fixture);
        const draftListings = fixture
            .commands()
            .filter(
                item =>
                    item.command === 'gh' &&
                    item.releaseDraft === true &&
                    item.args.includes('repos/test-owner/test-app/releases?per_page=100')
            );
        assert.ok(draftListings.length >= 2, 'The same draft must be rediscovered after failure and on resume.');
        assert.equal(fixture.commands().filter(item => item.command === 'gh' && item.args[1] === 'create').length, 1);
    }
);

test(
    'failed tap push resumes its exact pending cask commit without re-uploading the release',
    { timeout: 90_000 },
    t => {
        const fixture = makeFixture(t, { tapPush: 1 });
        const failed = fixture.publish();
        assert.ifError(failed.error);
        assert.notEqual(failed.status, 0, failed.stdout);
        assert.match(failed.stderr, /simulated tap push failure/);
        assert.equal(fixture.service().release.draft, false);
        assert.equal(fixture.service().release.assets.length, 1);
        const pendingTapCommit = fixture.git(fixture.tap, ['rev-parse', 'HEAD']);
        assert.notEqual(pendingTapCommit, fixture.initialTap);
        assert.equal(
            fixture.git(fixture.base, ['--git-dir', fixture.tapRemote, 'rev-parse', 'refs/heads/main']),
            fixture.initialTap
        );
        assert.ok(fs.existsSync(path.join(fixture.app, 'dist', artifactName)));
        assert.ok(fs.existsSync(path.join(fixture.app, '.publish-state.json')));
        assertSuccess(fixture.publish('--resume'));
        assertPublished(fixture);
        assert.equal(fixture.git(fixture.tap, ['rev-parse', 'HEAD']), pendingTapCommit);
        assert.equal(fixture.commands().filter(item => item.command === 'gh' && item.args[1] === 'upload').length, 1);
    }
);

test('dry-run keeps source, staged tap changes and artifacts and never invokes gh or brew', { timeout: 90_000 }, t => {
    const fixture = makeFixture(t);
    fs.mkdirSync(path.join(fixture.app, 'dist'));
    const artifact = path.join(fixture.app, 'dist', artifactName);
    fs.writeFileSync(artifact, 'existing unpublished build');
    const appStatus = fixture.git(fixture.app, ['status', '--porcelain']);
    const tapStatus = fixture.git(fixture.tap, ['status', '--porcelain']);
    assertSuccess(fixture.publish('--dry-run'));
    assertUnpublished(fixture);
    assert.equal(fixture.git(fixture.app, ['status', '--porcelain']), appStatus);
    assert.equal(fixture.git(fixture.tap, ['status', '--porcelain']), tapStatus);
    assert.equal(fs.readFileSync(artifact, 'utf8'), 'existing unpublished build');
    assert.equal(fixture.count('checks'), 0);
    assert.equal(fixture.count('build'), 0);
    assert.ok(fixture.commands().every(item => item.command === 'git'));
    assert.ok(fixture.commands().every(item => !['fetch', 'merge'].includes(item.args[0])));
});

test('failed quality check stops before build, source commit and publication', { timeout: 90_000 }, t => {
    const fixture = makeFixture(t, { checks: true });
    const result = fixture.publish();
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /simulated check failure/);
    assertUnpublished(fixture);
    assert.equal(fixture.count('checks'), 1);
    assert.equal(fixture.count('build'), 0);
    assert.ok(!fs.existsSync(path.join(fixture.app, 'dist')));
});

test('failed build stops before source commit and publication', { timeout: 90_000 }, t => {
    const fixture = makeFixture(t, { build: true });
    const result = fixture.publish();
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /simulated build failure/);
    assertUnpublished(fixture);
    assert.equal(fixture.count('checks'), 1);
    assert.equal(fixture.count('build'), 1);
});

test('cask style failure preserves the built artifact and stops before source commit', { timeout: 90_000 }, t => {
    const fixture = makeFixture(t, { style: 1 });
    const result = fixture.publish();
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /simulated cask style failure/);
    assertUnpublished(fixture);
    assert.equal(fs.readFileSync(path.join(fixture.app, 'dist', artifactName), 'utf8'), artifactContents);
    assert.equal(fixture.count('checks'), 1);
    assert.equal(fixture.count('build'), 1);
});

test('newest changelog version mismatch stops before checks and external service access', { timeout: 90_000 }, t => {
    const fixture = makeFixture(t);
    fs.writeFileSync(path.join(fixture.app, 'docs/changelog.md'), '# 1.2.4\n\n- Future release.\n');
    const result = fixture.publish();
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /changelog.*version|version.*changelog/i);
    assertUnpublished(fixture);
    assert.equal(fixture.count('checks'), 0);
    assert.equal(fixture.count('build'), 0);
    assert.ok(fixture.commands().every(item => item.command === 'git'));
});

test('repository mismatch stops before checks, commit or push', { timeout: 90_000 }, t => {
    const fixture = makeFixture(t, { remoteMismatch: true });
    const result = fixture.publish();
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /origin.*URL|repository|remote/i);
    assertUnpublished(fixture);
    assert.equal(fixture.count('checks'), 0);
    assert.ok(fixture.commands().every(item => item.command === 'git'));
});

test('unexpected source branch stops before checks, commit or push', { timeout: 90_000 }, t => {
    const fixture = makeFixture(t);
    fixture.git(fixture.app, ['checkout', '-b', 'different-branch']);
    const result = fixture.publish();
    assert.ifError(result.error);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /branch.*main|expected branch/i);
    assertUnpublished(fixture);
    assert.equal(fixture.count('checks'), 0);
    assert.ok(fixture.commands().every(item => item.command === 'git'));
});
