import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkVersions } from './dev-checks.mjs';
import { validateConfig } from './release-lib.mjs';

const usage = `npm run bootstrap -- --name "My App" [--slug my-app] [--repo owner/MyApp]
    [--identifier com.oli.my-app] [--description "Short description"] [--dry-run]

Run once in a new copy. This only changes files, never remotes, tags or releases.`;

function identity(options) {
    const name = options.name?.trim();
    if (!/^[\p{L}\p{N}][\p{L}\p{N} .-]{0,62}[\p{L}\p{N}]$|^[\p{L}\p{N}]$/u.test(name ?? ''))
        throw new Error('Provide --name with 1 to 64 letters, numbers, spaces, dots or hyphens.');
    const slug =
        options.slug ??
        name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    if (
        !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug) ||
        slug.length > 63 ||
        /^(template|node_modules|node|npm|con|aux|nul|prn|com\d|lpt\d|test|build|deps|examples|incremental)$/i.test(
            slug
        )
    )
        throw new Error('Choose a non-reserved lowercase --slug, for example my-app.');
    const repo = options.repo ?? 'oliverjessner/' + slug;
    if (!/^[a-z\d][a-z\d-]*\/[a-z\d][a-z\d_.-]*$/i.test(repo) || /\.git$|^oliverjessner\/template$/i.test(repo))
        throw new Error('Set --repo to the new GitHub owner/repository.');
    const identifier = options.identifier ?? 'com.oli.' + slug;
    if (!/^[a-z][a-z\d-]*(?:\.[a-z][a-z\d-]*){2,}$/i.test(identifier) || identifier === 'at.oliverjessner.template')
        throw new Error('Use a unique reverse-domain --identifier, for example com.oli.my-app.');
    const description = options.description?.trim() ?? name + ' desktop app';
    return { name, slug, repo, identifier, description };
}

export function bootstrap(root, options) {
    const { name, slug, repo, identifier, description } = identity(options);
    const original = new Map();
    function read(file) {
        const path = join(root, file);
        if (!lstatSync(path).isFile()) throw new Error('Expected a regular file: ' + file);
        const text = readFileSync(path, 'utf8');
        original.set(file, text);
        return text;
    }
    const pkg = JSON.parse(read('package.json'));
    const lock = JSON.parse(read('package-lock.json'));
    const config = JSON.parse(read('src-tauri/tauri.conf.json'));
    const publish = JSON.parse(read('publish.config.json'));
    const cargo = read('src-tauri/Cargo.toml');
    const rustLock = read('src-tauri/Cargo.lock');
    const html = read('src/public/index.html');
    const readme = read('README.md');
    if (
        pkg.name !== 'template' ||
        lock.name !== 'template' ||
        lock.packages[''].name !== 'template' ||
        config.productName !== 'Template' ||
        config.identifier !== 'at.oliverjessner.template' ||
        config.app.windows[0].title !== 'Template' ||
        publish.github.repository !== 'OWNER/REPOSITORY' ||
        !cargo.includes('name = "template"') ||
        !html.includes('<title>Template</title>') ||
        !readme.startsWith('# Template\n')
    )
        throw new Error('Expected a fresh template. Refusing to overwrite an existing app.');
    checkVersions(root);
    const homepage = 'https://github.com/' + repo;
    pkg.name = lock.name = lock.packages[''].name = slug;
    pkg.bin = lock.packages[''].bin = { [slug]: 'bin/cli.js', [slug + '-mcp']: 'bin/mcp.js' };
    pkg.description = description;
    pkg.repository.url = 'git+' + homepage + '.git';
    pkg.homepage = homepage + '#readme';
    pkg.bugs.url = homepage + '/issues';
    config.productName = config.app.windows[0].title = name;
    config.identifier = identifier;
    Object.assign(publish.app, { name, description, homepage });
    publish.github.repository = repo;
    publish.homebrew.cask = slug;
    publish.homebrew.app = name + '.app';
    validateConfig(publish, pkg);

    const json = data => JSON.stringify(data, null, 4) + '\n';
    const newCargoName = 'name = "' + slug + '"';
    const changes = {
        'package.json': json(pkg),
        'package-lock.json': json(lock),
        'publish.config.json': json(publish),
        'src-tauri/tauri.conf.json': json(config),
        'src-tauri/Cargo.toml': cargo.replace(/^name = "template"$/m, newCargoName),
        'src-tauri/Cargo.lock': rustLock.replace(/^name = "template"$/m, newCargoName),
        'src/public/index.html': html.replace('<title>Template</title>', '<title>' + name + '</title>'),
        'README.md': readme.replace(/^# Template\n/, '# ' + name + '\n'),
    };
    if (!options['dry-run']) {
        const touched = [];
        try {
            for (const [file, text] of Object.entries(changes)) {
                touched.push(file);
                writeFileSync(join(root, file), text);
            }
            checkVersions(root);
        } catch (error) {
            for (const file of touched.reverse()) writeFileSync(join(root, file), original.get(file));
            throw error;
        }
    }
    return { name, slug, repo, identifier, files: Object.keys(changes) };
}

if (import.meta.main) {
    try {
        const { values } = parseArgs({
            options: {
                name: { type: 'string' },
                slug: { type: 'string' },
                repo: { type: 'string' },
                description: { type: 'string' },
                identifier: { type: 'string' },
                'dry-run': { type: 'boolean' },
                help: { type: 'boolean', short: 'h' },
            },
        });
        if (values.help) console.log(usage);
        else {
            const result = bootstrap(fileURLToPath(new URL('../', import.meta.url)), values);
            console.log(
                values['dry-run'] ? 'Preview' : 'Initialized',
                result.name,
                result.slug,
                result.identifier,
                result.repo
            );
            console.log(result.files.join('\n'));
            if (!values['dry-run']) console.log('Replace src/app-icon.svg, then run npm ci and npm run dev.');
        }
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
