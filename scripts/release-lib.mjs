import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const VERSION = /^\d+\.\d+\.\d+$/;
const REPOSITORY = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*\/[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const PLACEHOLDER = /APP_NAME|APP_DESCRIPTION|APP_SLUG|\bOWNER\b|\bREPOSITORY\b|YOUR[_-]/;

export function run(command, args = [], { cwd, input, inherit = false, allowFailure = false } = {}) {
    try {
        return {
            ok: true,
            stdout:
                execFileSync(command, args, {
                    cwd,
                    input,
                    encoding: 'utf8',
                    stdio: inherit ? ['inherit', 'inherit', 'inherit'] : ['pipe', 'pipe', 'pipe'],
                    env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
                    maxBuffer: 32 * 1024 * 1024,
                })?.trimEnd() ?? '',
        };
    } catch (error) {
        const stderr = error.stderr?.toString() ?? '';
        if (allowFailure) return { ok: false, stdout: error.stdout?.toString() ?? '', stderr };
        throw new Error(`${command} ${args.join(' ')} failed${stderr ? `:\n${stderr.trim()}` : ''}`, { cause: error });
    }
}

export function git(root, args, options = {}) {
    return run('git', args, { cwd: root, ...options }).stdout;
}

export function assertRoot(root) {
    const resolved = fs.realpathSync(root);
    if (fs.realpathSync(git(root, ['rev-parse', '--show-toplevel'])) !== resolved) {
        throw new Error('Run this command from the repository root.');
    }
    return resolved;
}

export function loadConfig(root) {
    return JSON.parse(fs.readFileSync(path.join(root, 'publish.config.json'), 'utf8'));
}

export function sha256(value) {
    return createHash('sha256').update(value).digest('hex');
}

export function configDigest(config) {
    return sha256(JSON.stringify(config));
}

function commandValid(command) {
    return (
        Array.isArray(command) &&
        command.length > 0 &&
        command.every(item => typeof item === 'string' && item.length > 0)
    );
}

export function relativePath(value, label) {
    if (
        typeof value !== 'string' ||
        !value ||
        path.isAbsolute(value) ||
        value.includes('\\') ||
        value.split('/').some(part => !part || part === '.' || part === '..') ||
        /[\0\r\n]/.test(value)
    ) {
        throw new Error(`${label} must be a safe relative path.`);
    }
    return value;
}

export function validateConfig(config, pkg) {
    if (PLACEHOLDER.test(JSON.stringify(config)))
        throw new Error('Replace the placeholder names and URLs in publish.config.json first.');
    if (!VERSION.test(pkg.version)) throw new Error('package.json version must be a stable x.y.z version.');
    for (const section of ['app', 'github', 'build', 'homebrew', 'cleanup']) {
        if (!config[section] || typeof config[section] !== 'object')
            throw new Error(`Missing ${section} configuration.`);
    }
    for (const field of ['name', 'description', 'homepage']) {
        if (typeof config.app[field] !== 'string' || !config.app[field].trim() || /[\r\n\0]/.test(config.app[field]))
            throw new Error(`Invalid app.${field}.`);
    }
    let homepage;
    try {
        homepage = new URL(config.app.homepage);
    } catch {
        throw new Error('Invalid app.homepage URL.');
    }
    if (homepage.protocol !== 'https:' || homepage.username || homepage.password)
        throw new Error('app.homepage must use HTTPS.');
    for (const section of ['github', 'homebrew']) {
        if (!REPOSITORY.test(config[section].repository))
            throw new Error(`Invalid ${section}.repository; use owner/repo.`);
        if (
            typeof config[section].branch !== 'string' ||
            !run('git', ['check-ref-format', '--branch', config[section].branch], { allowFailure: true }).ok
        )
            throw new Error(`Invalid ${section}.branch.`);
    }
    if (!/^[a-zA-Z0-9._-]*$/.test(config.github.tagPrefix ?? '')) throw new Error('Invalid github.tagPrefix.');
    if (typeof config.github.tagPrefix !== 'string') throw new Error('Set github.tagPrefix (usually v).');
    if (
        !run('git', ['check-ref-format', `refs/tags/${config.github.tagPrefix}${pkg.version}`], { allowFailure: true })
            .ok
    )
        throw new Error('Invalid release tag prefix.');
    if (!commandValid(config.build.command)) throw new Error('build.command must be a non-empty command array.');
    if (!Array.isArray(config.build.checks) || !config.build.checks.length || !config.build.checks.every(commandValid))
        throw new Error('build.checks must contain at least one check command array.');
    if (!Array.isArray(config.artifacts) || !config.artifacts.length) throw new Error('Configure artifact patterns.');
    for (const pattern of config.artifacts) {
        relativePath(pattern, 'Artifact pattern');
        if (!pattern.includes('{version}') || pattern.includes('**') || path.dirname(pattern).includes('*'))
            throw new Error('Artifact patterns need {version}; only filename wildcards (*) are supported.');
    }
    const brew = config.homebrew;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(brew.cask)) throw new Error('Invalid homebrew.cask token.');
    if (!brew.repository.split('/')[1].startsWith('homebrew-'))
        throw new Error('homebrew.repository must be an owner/homebrew-tap repository.');
    if (typeof brew.directory !== 'string' || !brew.directory || /[\0\r\n]/.test(brew.directory))
        throw new Error('Set homebrew.directory.');
    relativePath(brew.app, 'homebrew.app');
    if (!brew.app.endsWith('.app')) throw new Error('homebrew.app must name an .app bundle inside the artifact.');
    if (typeof brew.artifact !== 'string' || !brew.artifact.includes('{version}') || /[/\\]/.test(brew.artifact))
        throw new Error('homebrew.artifact must be a filename pattern with {version}.');
    if (![null, 'arm64', 'intel'].includes(brew.arch)) throw new Error('homebrew.arch must be arm64, intel, or null.');
    if (brew.minimumMacos !== null && !/^[a-z][a-z0-9_]*$/.test(brew.minimumMacos))
        throw new Error('Invalid homebrew.minimumMacos.');
    if (brew.binary !== null) {
        relativePath(brew.binary?.source, 'homebrew.binary.source');
        if (!brew.binary.source.startsWith(`${brew.app}/`))
            throw new Error('homebrew.binary.source must be inside homebrew.app.');
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(brew.binary?.target))
            throw new Error('Invalid homebrew.binary.target.');
    }
    if (
        !Array.isArray(brew.zap) ||
        brew.zap.some(
            item =>
                typeof item !== 'string' ||
                !item.startsWith('~/Library/') ||
                /[\r\n\0*]/.test(item) ||
                item
                    .slice(10)
                    .split('/')
                    .some(part => !part || part === '.' || part === '..')
        )
    )
        throw new Error('homebrew.zap must contain explicit paths below ~/Library/.');
    if (typeof config.cleanup.afterPublish !== 'boolean' || !Array.isArray(config.cleanup.paths))
        throw new Error('Invalid cleanup configuration.');
    return config;
}

export function extractChangelog(text, version) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    let fence = null;
    let start = -1;
    let depth = 0;
    let heading = '';
    let end = lines.length;
    for (let i = 0; i < lines.length; i++) {
        const fenced = /^\s{0,3}(`{3,}|~{3,})/.exec(lines[i]);
        if (fenced) {
            if (!fence) fence = fenced[1];
            else if (fenced[1][0] === fence[0] && fenced[1].length >= fence.length) fence = null;
            continue;
        }
        if (fence) continue;
        const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(lines[i]);
        if (!match) continue;
        if (start >= 0 && match[1].length <= depth) {
            end = i;
            break;
        }
        const release = /^\[?v?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\]?(?:\s|$)/.exec(match[2]);
        if (start < 0 && /^\[?unreleased\]?/i.test(match[2]))
            throw new Error('Changelog starts with Unreleased; move its changes into the release version first.');
        if (start < 0 && release) {
            if (release[1] !== version)
                throw new Error(`Latest changelog version ${release[1]} does not match package.json ${version}.`);
            start = i + 1;
            depth = match[1].length;
            heading = match[2];
        }
    }
    if (start < 0) throw new Error(`No version heading found in docs/changelog.md for ${version}.`);
    const body = lines.slice(start, end).join('\n').trim();
    if (!body || !body.replace(/<!--[^]*?-->/g, '').trim()) throw new Error(`Changelog entry ${version} is empty.`);
    return { heading, body };
}

export function matchesPattern(name, pattern, version) {
    const expanded = pattern.replaceAll('{version}', version);
    const regex = expanded
        .split('*')
        .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*');
    const versionPattern = version.replaceAll('.', '\\.');
    return (
        new RegExp(`^${regex}$`).test(name) &&
        new RegExp(`(?<!\\d)(?<!\\d\\.)${versionPattern}(?!\\d|\\.\\d)`).test(name)
    );
}

export function assertNoSymlink(root, relative) {
    let current = root;
    for (const part of relative.split('/')) {
        current = path.join(current, part);
        try {
            if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`Symlink is not allowed: ${relative}`);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            break;
        }
    }
}

export function resolveArtifacts(root, patterns, version) {
    const files = new Map();
    for (const pattern of patterns) {
        relativePath(pattern, 'Artifact pattern');
        if (!pattern.includes('{version}') || path.dirname(pattern).includes('*'))
            throw new Error('Artifact patterns require {version} and fixed directories.');
        const directory = path.dirname(pattern);
        assertNoSymlink(root, directory);
        const absoluteDir = path.join(root, directory);
        if (!fs.existsSync(absoluteDir)) continue;
        for (const name of fs.readdirSync(absoluteDir)) {
            if (!matchesPattern(name, path.basename(pattern), version)) continue;
            if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name))
                throw new Error(
                    `Use a release asset filename with letters, digits, dots, underscores or hyphens: ${name}`
                );
            const relative = `${directory}/${name}`;
            assertNoSymlink(root, relative);
            const absolute = path.join(absoluteDir, name);
            if (!fs.statSync(absolute).isFile()) throw new Error(`Artifact must be a file: ${relative}`);
            const size = fs.statSync(absolute).size;
            if (!size) throw new Error(`Artifact is empty: ${relative}`);
            if (files.has(name) && files.get(name).path !== absolute)
                throw new Error(`Ambiguous artifact filename: ${name}`);
            files.set(name, { path: absolute, name, size, sha256: sha256(fs.readFileSync(absolute)) });
        }
    }
    if (!files.size) throw new Error(`No release artifacts for ${version}; check the build and artifact patterns.`);
    return [...files.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function ruby(value) {
    return `"${String(value)
        .replaceAll('\\', '\\\\')
        .replaceAll('"', '\\"')
        .replace(/#(?=[{@$])/g, '\\#')
        .replaceAll('\n', '\\n')
        .replaceAll('\r', '\\r')}"`;
}

export function releaseUrl(config, version, assetName) {
    return `https://github.com/${config.github.repository}/releases/download/${encodeURIComponent(config.github.tagPrefix + version)}/${encodeURIComponent(assetName)}`;
}

export function renderCask(config, version, asset) {
    const brew = config.homebrew;
    const lines = [
        `cask ${ruby(brew.cask)} do`,
        `  version ${ruby(version)}`,
        `  sha256 ${ruby(asset.sha256)}`,
        '',
        `  url ${ruby(releaseUrl(config, version, asset.name))}`,
        `  name ${ruby(config.app.name)}`,
        `  desc ${ruby(config.app.description)}`,
        `  homepage ${ruby(config.app.homepage)}`,
    ];
    if (brew.arch || brew.minimumMacos) lines.push('');
    if (brew.arch) lines.push(`  depends_on arch: :${brew.arch}`);
    if (brew.minimumMacos) lines.push(`  depends_on macos: :${brew.minimumMacos}`);
    lines.push('', `  app ${ruby(brew.app)}`);
    if (brew.binary)
        lines.push(
            `  binary "#{appdir}/${ruby(brew.binary.source).slice(1, -1)}", target: ${ruby(brew.binary.target)}`
        );
    const zap = [...new Set(brew.zap)].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), 'en'));
    if (zap.length === 1) lines.push('', `  zap trash: ${ruby(zap[0])}`);
    else if (zap.length > 1) lines.push('', '  zap trash: [', ...zap.map(item => `    ${ruby(item)},`), '  ]');
    return `${lines.join('\n')}\nend\n`;
}

export function installCommand(config) {
    const [owner, repository] = config.homebrew.repository.split('/');
    return `brew install --cask ${owner}/${repository.replace(/^homebrew-/, '')}/${config.homebrew.cask}`;
}

export function updateTapReadme(text, config) {
    const token = config.homebrew.cask;
    const description = config.app.description.replaceAll('|', '\\|').replaceAll('\n', ' ');
    const row = `| \`${token}\` | Cask | ${description} | \`${installCommand(config)}\` |`;
    const lines = text.trimEnd().split('\n');
    const existing = lines.findIndex(line => line.startsWith(`| \`${token}\` |`));
    if (existing >= 0) lines[existing] = row;
    else {
        const header = lines.findIndex(line => /^\|\s*(?:Name|Package)\s*\|\s*Type\s*\|/i.test(line));
        if (header >= 0 && /^\|[\s:|-]+\|$/.test(lines[header + 1] ?? '')) {
            let end = header + 2;
            while (lines[end]?.startsWith('|')) end++;
            lines.splice(end, 0, row);
        } else
            lines.push(
                '',
                '## Installable Packages',
                '',
                '| Package | Type | Description | Install |',
                '| --- | --- | --- | --- |',
                row
            );
    }
    return `${lines.join('\n')}\n`;
}

export async function withLock(root, callback) {
    const lockPath = path.join(root, '.publish.lock');
    const owner = JSON.stringify({ pid: process.pid, token: randomUUID(), started: new Date().toISOString() });
    let fd;
    try {
        fd = fs.openSync(lockPath, 'wx', 0o600);
    } catch (error) {
        throw new Error(
            `Publish/cleanup lock exists at ${lockPath}. Check for an active run before removing a stale lock.`,
            { cause: error }
        );
    }
    fs.writeFileSync(fd, owner);
    try {
        return await callback();
    } finally {
        fs.closeSync(fd);
        if (fs.readFileSync(lockPath, 'utf8') === owner) fs.unlinkSync(lockPath);
    }
}
