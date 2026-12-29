import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, planCleanup } from './cleanup.mjs';
import {
    assertNoSymlink,
    assertRoot,
    configDigest,
    extractChangelog,
    git,
    installCommand,
    loadConfig,
    matchesPattern,
    releaseUrl,
    renderCask,
    resolveArtifacts,
    run,
    sha256,
    updateTapReadme,
    validateConfig,
    withLock,
} from './release-lib.mjs';

const STATE = '.publish-state.json';
const root = fileURLToPath(new URL('../', import.meta.url));

function repoFromRemote(url) {
    const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+?)\/?$/.exec(
        url
    );
    return match?.[1].replace(/\.git$/, '').toLowerCase();
}

function assertRepository(directory, repository, branch) {
    assertRoot(directory);
    for (const flags of [[], ['--push']]) {
        const urls = git(directory, ['remote', 'get-url', ...flags, '--all', 'origin']).split('\n');
        if (!urls.length || urls.some(url => repoFromRemote(url) !== repository.toLowerCase())) {
            throw new Error(`origin ${flags.length ? 'push' : 'fetch'} URL must point to ${repository}.`);
        }
    }
    if (git(directory, ['branch', '--show-current']) !== branch)
        throw new Error(`Expected branch ${branch} in ${directory}.`);
    for (const marker of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply']) {
        const markerPath = git(directory, ['rev-parse', '--git-path', marker]);
        if (fs.existsSync(path.resolve(directory, markerPath)))
            throw new Error(`Finish the active Git operation (${marker}) first.`);
    }
}

function assertBranchNotBehind(directory, branch) {
    // Empty/new GitHub repositories may not have their first branch yet.
    const remote = run('git', ['ls-remote', '--exit-code', 'origin', `refs/heads/${branch}`], {
        cwd: directory,
        allowFailure: true,
    });
    if (!remote.ok) {
        if (remote.stderr.trim()) throw new Error(`Cannot read remote branch: ${remote.stderr}`);
        return;
    }
    git(directory, ['fetch', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`]);
    const [, behind] = git(directory, ['rev-list', '--left-right', '--count', `HEAD...origin/${branch}`])
        .split(/\s+/)
        .map(Number);
    if (behind) throw new Error(`Local ${branch} is behind or diverged. Update it before publishing.`);
}

function readState(directory) {
    const filename = path.join(directory, STATE);
    assertNoSymlink(directory, STATE);
    return fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : null;
}

function saveState(directory, state) {
    assertNoSymlink(directory, STATE);
    assertNoSymlink(directory, `${STATE}.tmp`);
    fs.writeFileSync(path.join(directory, `${STATE}.tmp`), `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(path.join(directory, `${STATE}.tmp`), path.join(directory, STATE));
}

function ghApi(endpoint, options = {}) {
    return run('gh', ['api', endpoint], options);
}

function findRelease(config, version) {
    const tag = config.github.tagPrefix + version;
    const response = ghApi(`repos/${config.github.repository}/releases/tags/${encodeURIComponent(tag)}`, {
        allowFailure: true,
    });
    if (!response.ok) {
        if (!/HTTP 404/.test(response.stderr)) throw new Error(`Cannot inspect GitHub release: ${response.stderr}`);
        // The tags endpoint only returns published releases. Authenticated listing
        // includes our drafts, which must be found again after creation or a retry.
        const listing = run('gh', [
            'api',
            '--paginate',
            '--slurp',
            `repos/${config.github.repository}/releases?per_page=100`,
        ]);
        const matches = JSON.parse(listing.stdout)
            .flat()
            .filter(release => release.tag_name === tag);
        if (matches.length > 1) throw new Error(`Multiple GitHub releases use ${tag}; resolve this ambiguity first.`);
        return matches[0] ?? null;
    }
    return JSON.parse(response.stdout);
}

function chooseBrewAsset(config, version, assets) {
    const matches = assets.filter(asset => matchesPattern(asset.name, config.homebrew.artifact, version));
    if (matches.length !== 1)
        throw new Error(`homebrew.artifact must match exactly one release asset; found ${matches.length}.`);
    if (!/\.(?:dmg|zip|tgz|tar\.gz)$/.test(matches[0].name))
        throw new Error('Homebrew asset must be an app archive (.dmg, .zip, .tgz, .tar.gz).');
    return matches[0];
}

function verifiedRemoteAsset(config, version, asset, expected = null) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(asset.name ?? '')) throw new Error('Invalid release asset filename.');
    if (asset.browser_download_url !== releaseUrl(config, version, asset.name))
        throw new Error(`Unexpected release asset URL for ${asset.name}.`);
    if (!asset.size || !Number.isSafeInteger(asset.id)) throw new Error(`Invalid release asset ${asset.name}.`);
    let digest = asset.digest?.match(/^sha256:([a-f0-9]{64})$/)?.[1];
    if (!digest) {
        const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'template-release-verify-'));
        try {
            run('gh', [
                'release',
                'download',
                config.github.tagPrefix + version,
                '--repo',
                config.github.repository,
                '--pattern',
                asset.name,
                '--dir',
                temporary,
            ]);
            const contents = fs.readFileSync(path.join(temporary, asset.name));
            if (contents.length !== asset.size) throw new Error(`Downloaded asset size mismatch: ${asset.name}.`);
            digest = sha256(contents);
        } finally {
            fs.rmSync(temporary, { recursive: true, force: true });
        }
    }
    if (expected && (digest !== expected.sha256 || asset.size !== expected.size))
        throw new Error(`Published asset SHA-256/size mismatch: ${asset.name}.`);
    return { name: asset.name, sha256: digest, size: asset.size };
}

function ensureTag(config, version, commit) {
    const tag = config.github.tagPrefix + version;
    const local = run('git', ['rev-parse', '--verify', `refs/tags/${tag}^{commit}`], { cwd: root, allowFailure: true });
    if (local.ok && local.stdout !== commit) throw new Error(`Existing local tag ${tag} points to a different commit.`);
    const remote = git(root, ['ls-remote', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`])
        .split('\n')
        .filter(Boolean);
    if (remote.length) {
        const peeled = remote.find(line => line.endsWith('^{}')) ?? remote[0];
        if (peeled.split(/\s+/)[0] !== commit)
            throw new Error(`Existing remote tag ${tag} points to a different commit.`);
    }
    if (!local.ok) git(root, ['tag', '-a', tag, commit, '-m', `${config.app.name} ${version}`]);
    if (!remote.length) git(root, ['push', 'origin', `refs/tags/${tag}`]);
}

function ensureRelease(config, state) {
    const { version, commit, notes, artifacts } = state;
    const tag = config.github.tagPrefix + version;
    let release = findRelease(config, version);
    if (!release) {
        run(
            'gh',
            [
                'release',
                'create',
                tag,
                '--repo',
                config.github.repository,
                '--verify-tag',
                '--target',
                commit,
                '--title',
                `${config.app.name} ${version}`,
                '--notes-file',
                '-',
                '--draft',
            ],
            { input: notes }
        );
        release = findRelease(config, version);
        if (!release) throw new Error('GitHub did not return the newly created draft release.');
    }
    if (release.body?.trim() !== notes.trim() || release.prerelease || release.tag_name !== tag) {
        throw new Error(
            `Existing release ${tag} does not match these release notes/version; refusing to overwrite it.`
        );
    }
    for (const artifact of artifacts) {
        let remote = release.assets.find(asset => asset.name === artifact.name);
        if (!remote) {
            if (!release.draft)
                throw new Error(`Published release is missing ${artifact.name}; refusing to modify a public release.`);
            run('gh', ['release', 'upload', tag, artifact.path, '--repo', config.github.repository]);
            release = findRelease(config, version);
            remote = release.assets.find(asset => asset.name === artifact.name);
            if (!remote) throw new Error(`Upload not found: ${artifact.name}.`);
        }
        verifiedRemoteAsset(config, version, remote, artifact);
    }
    if (release.draft)
        run('gh', ['release', 'edit', tag, '--repo', config.github.repository, '--draft=false', '--latest']);
    release = findRelease(config, version);
    if (!release || release.draft || release.prerelease)
        throw new Error('Release was not published as a stable release.');
    // Recheck the public assets before ever removing a local artifact.
    for (const artifact of artifacts)
        verifiedRemoteAsset(
            config,
            version,
            release.assets.find(asset => asset.name === artifact.name) ?? {},
            artifact
        );
    return release;
}

function tapPaths(config) {
    return [`Casks/${config.homebrew.cask}.rb`, 'README.md'];
}

function tapPreflight(directory, config, version, savedPlan = null) {
    assertRepository(directory, config.homebrew.repository, config.homebrew.branch);
    const paths = tapPaths(config);
    for (const relative of paths) assertNoSymlink(directory, relative);
    if (git(directory, ['status', '--porcelain', '--untracked-files=all', '--', ...paths])) {
        const ownChanges =
            savedPlan &&
            savedPlan.contents.length === paths.length &&
            paths.every(
                (relative, index) =>
                    fs.existsSync(path.join(directory, relative)) &&
                    fs.readFileSync(path.join(directory, relative), 'utf8') === savedPlan.contents[index]
            );
        if (!ownChanges)
            throw new Error(
                `Homebrew ${paths.join(' / ')} has pending edits. Commit or preserve those before publishing.`
            );
    }
    git(directory, [
        'fetch',
        'origin',
        `refs/heads/${config.homebrew.branch}:refs/remotes/origin/${config.homebrew.branch}`,
    ]);
    const [ahead, behind] = git(directory, [
        'rev-list',
        '--left-right',
        '--count',
        `HEAD...origin/${config.homebrew.branch}`,
    ])
        .split(/\s+/)
        .map(Number);
    if (!ahead && behind) git(directory, ['merge', '--ff-only', `origin/${config.homebrew.branch}`]);
    // A fast-forward can introduce links, so the pre-fetch check is insufficient.
    for (const relative of paths) assertNoSymlink(directory, relative);
    if (ahead) {
        const subject = git(directory, ['log', '-1', '--format=%s']);
        const changed = git(directory, ['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD'])
            .split('\n')
            .filter(Boolean);
        if (
            behind ||
            ahead !== 1 ||
            subject !== `chore(homebrew): ${config.homebrew.cask} ${version}` ||
            changed.some(name => !paths.includes(name))
        ) {
            throw new Error('Homebrew tap has unrelated unpushed/diverged commits. Resolve them first.');
        }
    }
    const cask = path.join(directory, paths[0]);
    if (fs.existsSync(cask)) {
        const installed = /\bversion "(\d+\.\d+\.\d+)"/.exec(fs.readFileSync(cask, 'utf8'))?.[1];
        if (installed && compareVersions(installed, version) > 0)
            throw new Error(`Refusing Homebrew downgrade ${installed} -> ${version}.`);
    }
    return { retry: Boolean(ahead) };
}

function compareVersions(left, right) {
    const a = left.split('.').map(Number),
        b = right.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
}

function updateTap(directory, config, version, asset, state = null) {
    const { retry } = tapPreflight(directory, config, version, state?.tapPlan);
    const previousCommit = git(directory, ['rev-parse', 'HEAD']);
    const [caskPath, readmePath] = tapPaths(config);
    const readme = fs.existsSync(path.join(directory, readmePath))
        ? fs.readFileSync(path.join(directory, readmePath), 'utf8')
        : `# ${config.homebrew.repository}\n`;
    const contents = [renderCask(config, version, asset), updateTapReadme(readme, config)];
    const paths = [caskPath, readmePath];
    if (
        retry &&
        paths.some(
            (relative, index) =>
                !fs.existsSync(path.join(directory, relative)) ||
                fs.readFileSync(path.join(directory, relative), 'utf8') !== contents[index]
        )
    ) {
        throw new Error('Unpushed Homebrew retry commit does not match the verified release.');
    }
    checkCaskStyle(config, contents[0]);
    if (state) {
        state.tapPlan = { contents };
        saveState(root, state);
    }
    for (const relative of paths) assertNoSymlink(directory, relative);
    fs.mkdirSync(path.join(directory, 'Casks'), { recursive: true });
    for (let i = 0; i < paths.length; i++) fs.writeFileSync(path.join(directory, paths[i]), contents[i]);
    if (git(directory, ['status', '--porcelain', '--untracked-files=all', '--', ...paths])) {
        git(directory, ['add', '--all', '--', ...paths]);
        git(directory, [
            'commit',
            '--only',
            '-m',
            `chore(homebrew): ${config.homebrew.cask} ${version}`,
            '--',
            ...paths,
        ]);
    }
    const commit = git(directory, ['rev-parse', 'HEAD']);
    for (let i = 0; i < paths.length; i++) {
        if (git(directory, ['show', `HEAD:${paths[i]}`]) !== contents[i].trimEnd())
            throw new Error(
                'Homebrew commit hooks changed the generated files. Review the local commit before pushing.'
            );
    }
    if (retry || commit !== previousCommit) {
        const changed = git(directory, ['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD'])
            .split('\n')
            .filter(Boolean);
        if (changed.some(name => !paths.includes(name)))
            throw new Error('Homebrew commit includes unrelated paths; review it before pushing.');
    }
    assertRepository(directory, config.homebrew.repository, config.homebrew.branch);
    git(directory, ['push', 'origin', `HEAD:refs/heads/${config.homebrew.branch}`]);
    const remote = git(directory, ['ls-remote', 'origin', `refs/heads/${config.homebrew.branch}`]).split(/\s+/)[0];
    if (remote !== commit) throw new Error('Homebrew push verification failed.');
    console.log(`Homebrew published: ${installCommand(config)}`);
    return commit;
}

function checkCaskStyle(config, content) {
    // Use Casks/ so Homebrew applies the cask-specific RuboCop rules.
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'template-cask-'));
    try {
        fs.mkdirSync(path.join(temporary, 'Casks'));
        const filename = path.join(temporary, 'Casks', `${config.homebrew.cask}.rb`);
        fs.writeFileSync(filename, content);
        run('brew', ['style', '--cask', filename], { inherit: true });
    } finally {
        fs.rmSync(temporary, { recursive: true, force: true });
    }
}

function validateBuildScripts(config, pkg) {
    for (const command of [...config.build.checks, config.build.command]) {
        if (command[0] !== 'npm') continue;
        const script = command[1] === 'run' ? command[2] : command[1] === 'test' ? 'test' : null;
        if (script && !pkg.scripts?.[script])
            throw new Error(
                `Missing npm script ${script}. Connect the app's build/check command in package.json or publish.config.json first.`
            );
        if (script?.startsWith('publish') || script === 'clean' || script === 'cleanup')
            throw new Error('Build/check commands cannot recursively publish or clean.');
    }
}

function printPlan(config, version, notes, state) {
    console.log(`${config.app.name} ${version} -> ${config.github.repository} (${config.github.branch})`);
    console.log(`Tag: ${config.github.tagPrefix}${version}`);
    console.log(`Checks: ${config.build.checks.map(command => command.join(' ')).join('; ')}`);
    console.log(`Build: ${config.build.command.join(' ')}`);
    console.log(`Assets: ${config.artifacts.map(pattern => pattern.replaceAll('{version}', version)).join(', ')}`);
    console.log(`Homebrew: ${config.homebrew.repository} / Casks/${config.homebrew.cask}.rb + README.md`);
    console.log(`Install: ${installCommand(config)}`);
    console.log(`Cleanup after success: ${config.cleanup.afterPublish ? config.cleanup.paths.join(', ') : 'disabled'}`);
    console.log(
        `Pending app changes (all will be committed by publish):\n${git(root, ['status', '--short']) || '(none)'}`
    );
    console.log(`\nRelease notes:\n${notes}`);
    if (state) console.log('\nAn unfinished release exists. Use npm run publish:resume.');
}

async function finishCleanup(config, state, skipCleanup) {
    // Re-verify external state even when this is a retry of cleanup alone.
    const release = findRelease(config, state.version);
    if (!release || release.draft || release.prerelease)
        throw new Error('Public release is missing; retaining local artifacts.');
    for (const artifact of state.artifacts)
        verifiedRemoteAsset(
            config,
            state.version,
            release.assets.find(asset => asset.name === artifact.name) ?? {},
            artifact
        );
    const tag = config.github.tagPrefix + state.version;
    const refs = git(root, ['ls-remote', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`])
        .split('\n')
        .filter(Boolean);
    if ((refs.find(line => line.endsWith('^{}')) ?? refs[0] ?? '').split(/\s+/)[0] !== state.commit)
        throw new Error('Published tag changed; retaining local artifacts.');
    assertRepository(state.tapDirectory, config.homebrew.repository, config.homebrew.branch);
    git(state.tapDirectory, [
        'fetch',
        'origin',
        `refs/heads/${config.homebrew.branch}:refs/remotes/origin/${config.homebrew.branch}`,
    ]);
    if (
        !run('git', ['merge-base', '--is-ancestor', state.tapCommit, `origin/${config.homebrew.branch}`], {
            cwd: state.tapDirectory,
            allowFailure: true,
        }).ok
    )
        throw new Error('Homebrew published commit is missing; retaining local artifacts.');
    const remoteCask = git(state.tapDirectory, [
        'show',
        `origin/${config.homebrew.branch}:Casks/${config.homebrew.cask}.rb`,
    ]);
    const brewAsset = verifiedRemoteAsset(
        config,
        state.version,
        chooseBrewAsset(config, state.version, release.assets)
    );
    if (remoteCask.trimEnd() !== renderCask(config, state.version, brewAsset).trimEnd())
        throw new Error('Published Homebrew cask changed; retaining local artifacts.');
    if (config.cleanup.afterPublish && !skipCleanup) {
        try {
            const result = await cleanup({ root, paths: config.cleanup.paths, apply: true });
            console.log(`Removed generated directories: ${result.removed.join(', ') || '(none)'}`);
        } catch (error) {
            throw new Error(
                'GitHub and Homebrew publishing succeeded, but cleanup failed. Artifacts remain where deletion was blocked. Fix the cause, then use npm run publish:resume.',
                { cause: error }
            );
        }
    }
    fs.unlinkSync(path.join(root, STATE));
    console.log(
        `Published ${config.app.name} ${state.version}: https://github.com/${config.github.repository}/releases/tag/${config.github.tagPrefix}${state.version}`
    );
}

export async function main(args = process.argv.slice(2)) {
    if (args.includes('--help') || args.includes('-h')) {
        console.log(
            'Usage: npm run publish -- [--dry-run | --resume | --homebrew-only] [--skip-cleanup]\n\nConfigure publish.config.json first. Publish commits ALL non-ignored app changes, pushes branch/tag, publishes GitHub assets and Homebrew, then cleans generated output.\n--dry-run is local/read-only. --resume continues the exact saved release without rebuilding. --homebrew-only updates the tap from an existing stable GitHub release.'
        );
        return;
    }
    if (
        args.some(arg => !['--dry-run', '--resume', '--homebrew-only', '--skip-cleanup'].includes(arg)) ||
        ['--dry-run', '--resume', '--homebrew-only'].filter(arg => args.includes(arg)).length > 1
    )
        throw new Error('Invalid publish options; see --help.');
    assertRoot(root);
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const config = validateConfig(loadConfig(root), pkg);
    const version = pkg.version;
    const homebrewOnly = args.includes('--homebrew-only');
    const notes = homebrewOnly
        ? ''
        : extractChangelog(fs.readFileSync(path.join(root, 'docs/changelog.md'), 'utf8'), version).body;
    const tapDirectory = path.resolve(root, process.env.HOMEBREW_TAP_DIR || config.homebrew.directory);
    assertRepository(root, config.github.repository, config.github.branch);
    if (fs.realpathSync(root) === fs.realpathSync(tapDirectory))
        throw new Error('Homebrew tap must be a separate checkout.');
    if (args.includes('--dry-run')) {
        validateBuildScripts(config, pkg);
        assertRepository(tapDirectory, config.homebrew.repository, config.homebrew.branch);
        planCleanup(root, config.cleanup.paths);
        printPlan(config, version, notes, readState(root));
        return;
    }
    await withLock(root, () =>
        withLock(tapDirectory, async () => {
            let state = readState(root);
            if (homebrewOnly && state)
                throw new Error('An unfinished release exists; use npm run publish:resume instead.');
            if (args.includes('--resume') && !state) throw new Error('No unfinished release to resume.');
            if (state && !args.includes('--resume'))
                throw new Error('An unfinished release exists; use npm run publish:resume.');
            if (state?.tapDirectory && fs.realpathSync(state.tapDirectory) !== fs.realpathSync(tapDirectory))
                throw new Error('Resume requires the original Homebrew tap checkout.');
            run('gh', ['auth', 'status']);
            run('brew', ['--version']);
            tapPreflight(tapDirectory, config, version, state?.tapPlan);
            if (homebrewOnly) {
                const release = findRelease(config, version);
                if (!release || release.draft || release.prerelease)
                    throw new Error('Homebrew requires an existing stable public GitHub release.');
                const remote = chooseBrewAsset(config, version, release.assets);
                updateTap(tapDirectory, config, version, verifiedRemoteAsset(config, version, remote));
                return;
            }
            assertBranchNotBehind(root, config.github.branch);
            if (state) {
                if (
                    state.configDigest !== configDigest(config) ||
                    state.version !== version ||
                    state.notes !== notes ||
                    state.commit !== git(root, ['rev-parse', 'HEAD']) ||
                    git(root, ['status', '--porcelain'])
                ) {
                    throw new Error(
                        'Resume requires the same clean source commit, version, changelog and publish configuration.'
                    );
                }
                if (state.complete) {
                    await finishCleanup(config, state, args.includes('--skip-cleanup'));
                    return;
                }
                for (const artifact of state.artifacts) {
                    const relative = path.relative(root, artifact.path);
                    if (relative.startsWith('..') || path.isAbsolute(relative))
                        throw new Error('Saved artifact escaped the checkout.');
                    assertNoSymlink(root, relative);
                    if (sha256(fs.readFileSync(artifact.path)) !== artifact.sha256)
                        throw new Error(`Saved artifact changed: ${artifact.name}.`);
                }
            } else {
                validateBuildScripts(config, pkg);
                planCleanup(root, config.cleanup.paths);
                if (findRelease(config, version))
                    throw new Error(
                        'This GitHub version already exists. Use publish:brew for its tap, or bump the version/changelog for a new release.'
                    );
                const tag = config.github.tagPrefix + version;
                if (
                    git(root, ['ls-remote', 'origin', `refs/tags/${tag}`]) ||
                    run('git', ['rev-parse', '--verify', `refs/tags/${tag}`], { cwd: root, allowFailure: true }).ok
                )
                    throw new Error(`Tag ${tag} already exists. Use a new version or resume its saved release.`);
                for (const command of config.build.checks)
                    run(command[0], command.slice(1), { cwd: root, inherit: true });
                const buildStarted = Date.now();
                run(config.build.command[0], config.build.command.slice(1), { cwd: root, inherit: true });
                if (
                    JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version !== version ||
                    configDigest(loadConfig(root)) !== configDigest(config) ||
                    extractChangelog(fs.readFileSync(path.join(root, 'docs/changelog.md'), 'utf8'), version).body !==
                        notes
                )
                    throw new Error('Build changed the release version, notes or configuration. Review and retry.');
                const artifacts = resolveArtifacts(root, config.artifacts, version);
                const brewAsset = chooseBrewAsset(config, version, artifacts);
                checkCaskStyle(config, renderCask(config, version, brewAsset));
                for (const artifact of artifacts) {
                    if (fs.statSync(artifact.path).mtimeMs + 1000 < buildStarted)
                        throw new Error(`Build did not refresh release artifact: ${artifact.name}.`);
                    const relative = path.relative(root, artifact.path);
                    if (
                        git(root, ['ls-files', '--', relative]) ||
                        !run('git', ['check-ignore', '-q', '--', relative], { cwd: root, allowFailure: true }).ok
                    )
                        throw new Error(`Release artifacts must be Git-ignored and untracked: ${relative}.`);
                }
                planCleanup(root, config.cleanup.paths);
                if (git(root, ['status', '--porcelain'])) {
                    git(root, ['add', '--all']);
                    const builtTree = git(root, ['write-tree']);
                    git(root, ['commit', '-m', `chore(release): ${version}`]);
                    if (git(root, ['rev-parse', 'HEAD^{tree}']) !== builtTree)
                        throw new Error(
                            'Commit hooks changed the built source tree. Review and rebuild before publishing.'
                        );
                }
                if (git(root, ['status', '--porcelain']))
                    throw new Error('App checkout must be clean after its release commit.');
                state = {
                    version,
                    commit: git(root, ['rev-parse', 'HEAD']),
                    notes,
                    configDigest: configDigest(config),
                    artifacts,
                    complete: false,
                };
                saveState(root, state);
            }
            assertRepository(root, config.github.repository, config.github.branch);
            git(root, ['push', 'origin', `HEAD:refs/heads/${config.github.branch}`]);
            if (
                git(root, ['ls-remote', 'origin', `refs/heads/${config.github.branch}`]).split(/\s+/)[0] !==
                state.commit
            )
                throw new Error('App branch push verification failed.');
            ensureTag(config, version, state.commit);
            const release = ensureRelease(config, state);
            const asset = chooseBrewAsset(config, version, release.assets);
            state.tapCommit = updateTap(
                tapDirectory,
                config,
                version,
                verifiedRemoteAsset(
                    config,
                    version,
                    asset,
                    state.artifacts.find(local => local.name === asset.name)
                ),
                state
            );
            state.tapDirectory = tapDirectory;
            state.complete = true;
            saveState(root, state);
            await finishCleanup(config, state, args.includes('--skip-cleanup'));
        })
    );
}

if (import.meta.main) {
    main().catch(error => {
        console.error(error.message);
        if (error.cause) console.error(error.cause.message);
        if (fs.existsSync(path.join(root, STATE)))
            console.error('Saved release state retained. Resume with: npm run publish:resume');
        process.exitCode = 1;
    });
}
