import { execFileSync } from 'node:child_process';
import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const generatedRoots = Object.freeze(['dist', 'build', 'coverage', '.release-tmp', 'src-tauri/target']);

function relativePath(value) {
    if (
        typeof value !== 'string' ||
        !value ||
        value.includes('\\') ||
        value.includes('\0') ||
        path.isAbsolute(value) ||
        value.split('/').some(part => !part || part === '.' || part === '..')
    ) {
        throw new Error(`Cleanup requires a plain relative path: ${String(value)}`);
    }
    return value;
}

function overlaps(left, right) {
    return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
}

function statIfPresent(filename) {
    try {
        return lstatSync(filename);
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

function projectRoot(root) {
    if (typeof root !== 'string' || !path.isAbsolute(root)) {
        throw new Error('Cleanup requires an absolute Git checkout root.');
    }
    const stat = lstatSync(root);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
        throw new Error('Cleanup root must be a directory, not a symlink.');
    }
    const absolute = realpathSync(root);
    const checkout = execFileSync('git', ['rev-parse', '--show-toplevel'], {
        cwd: absolute,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 30_000,
    }).trim();
    if (realpathSync(checkout) !== absolute) {
        throw new Error('Cleanup requires the exact Git checkout root.');
    }
    return absolute;
}

function targetIfPresent(root, relative) {
    let current = root;
    for (const component of relative.split('/')) {
        current = path.join(current, component);
        const stat = statIfPresent(current);
        if (!stat) return null;
        if (stat.isSymbolicLink()) throw new Error(`Refusing a cleanup symlink: ${relative}`);
        if (!stat.isDirectory()) throw new Error(`Cleanup targets and parents must be directories: ${relative}`);
        assertNoRepository(current, relative);
    }
    return current;
}

function assertNoRepository(directory, relative) {
    const children = readdirSync(directory);
    if (
        children.includes('.git') ||
        (children.includes('HEAD') && children.includes('objects') && children.includes('refs'))
    ) {
        throw new Error(`Refusing a nested Git repository in cleanup path: ${relative}`);
    }
    return children;
}

function inspectTree(directory, relative, selectedRoot = directory) {
    const children = assertNoRepository(directory, relative);
    for (const name of children) {
        const filename = path.join(directory, name);
        const child = `${relative}/${name}`;
        const stat = lstatSync(filename);
        if (stat.isSymbolicLink()) {
            let destination;
            try {
                destination = realpathSync(filename);
            } catch (error) {
                throw new Error(`Refusing a dangling or unresolved cleanup symlink: ${child}`, { cause: error });
            }
            if (!destination.startsWith(`${selectedRoot}${path.sep}`)) {
                throw new Error(`Refusing a cleanup symlink outside its selected directory: ${child}`);
            }
            // App frameworks contain internal links. rm unlinks them without traversal.
            continue;
        }
        if (stat.isDirectory()) inspectTree(filename, child, selectedRoot);
    }
}

/** Plan every deletion before changing anything. Returns { root, planned: string[] }. */
export function planCleanup(root, paths, protectedPaths = []) {
    const absolute = projectRoot(root);
    if (!Array.isArray(paths) || !Array.isArray(protectedPaths)) {
        throw new Error('Cleanup paths and protectedPaths must be arrays.');
    }
    const protectedNames = protectedPaths.map(relativePath);
    const requested = [...new Set(paths.map(relativePath))];
    for (const relative of requested) {
        if (!generatedRoots.some(allowed => relative === allowed || relative.startsWith(`${allowed}/`))) {
            throw new Error(`Not an allowed generated cleanup path: ${relative}`);
        }
        if (protectedNames.some(protectedName => overlaps(relative, protectedName))) {
            throw new Error(`Cleanup overlaps a protected release artifact: ${relative}`);
        }
    }
    // Validate all requested destinations, including children of another selected root.
    const present = requested.filter(relative => targetIfPresent(absolute, relative));
    const planned = present.filter(
        relative => !present.some(other => other !== relative && relative.startsWith(`${other}/`))
    );
    for (const relative of planned) inspectTree(path.join(absolute, relative), relative);
    if (planned.length) {
        const tracked = execFileSync('git', ['--literal-pathspecs', 'ls-files', '-z', '--', ...planned], {
            cwd: absolute,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 30_000,
            maxBuffer: 8 * 1024 ** 2,
        })
            .split('\0')
            .filter(Boolean);
        if (tracked.length) throw new Error(`Refusing to remove tracked files: ${tracked.join(', ')}`);
    }
    return { root: absolute, planned };
}

/** The caller owns the publish/cleanup lock. Dry-run is the default. */
export async function cleanup({ root, paths, apply = false, protectedPaths = [] }) {
    if (typeof apply !== 'boolean') throw new Error('Cleanup apply must be a boolean.');
    const plan = planCleanup(root, paths, protectedPaths);
    const removed = [];
    if (apply) {
        for (const relative of plan.planned) {
            await rm(path.join(plan.root, relative), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
            removed.push(relative);
        }
    }
    return { removed, planned: plan.planned };
}

export async function main(args = process.argv.slice(2)) {
    if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
        console.log(
            'Usage: npm run clean -- [--dry-run | --apply]\n\nPreview configured generated directories by default. --apply removes them.\nAn unfinished publish blocks deletion. Tracked files, external symlinks and nested Git repositories are protected.'
        );
        return;
    }
    if (
        args.some(arg => !['--apply', '--dry-run'].includes(arg)) ||
        (args.includes('--apply') && args.includes('--dry-run'))
    ) {
        throw new Error('Use either --apply or --dry-run; no other cleanup options are supported.');
    }
    const root = fileURLToPath(new URL('../', import.meta.url));
    const { loadConfig, withLock } = await import('./release-lib.mjs');
    const config = await loadConfig(root);
    const apply = args.includes('--apply');
    await withLock(root, async () => {
        if (apply && statIfPresent(path.join(root, '.publish-state.json'))) {
            throw new Error('An unfinished publish exists in .publish-state.json. Resume publishing before cleanup.');
        }
        const result = await cleanup({ root, paths: config.cleanup?.paths, apply });
        console.log(`${apply ? 'Removed' : 'Would remove'} ${result.planned.length} generated directories.`);
        for (const relative of result.planned) console.log(`  ${relative}`);
    });
}

if (import.meta.main) {
    main().catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
