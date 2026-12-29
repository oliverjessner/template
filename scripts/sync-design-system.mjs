import { writeFile, cp, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { appInfo } from '../src/server/services/app-info.js';

const packages = fileURLToPath(new URL('../node_modules/', import.meta.url));
const root = fileURLToPath(new URL('../src/public/', import.meta.url));
const vendor = join(root, 'vendor');
await mkdir(vendor, { recursive: true });
const staging = await mkdtemp(join(vendor, '.sync-'));
try {
    const design = join(packages, 'oli-designsystem');
    await cp(join(design, 'dist'), join(staging, 'oli-designsystem'), { recursive: true });
    for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) {
        await cp(join(design, file), join(staging, 'oli-designsystem', file));
    }
    await cp(join(packages, 'i18next/dist/esm/i18next.js'), join(staging, 'i18next/index.js'));
    await cp(join(packages, 'i18next/LICENSE'), join(staging, 'i18next/LICENSE'));
    // Replace only generated directories. Leave any app-specific vendor files alone.
    for (const name of ['oli-designsystem', 'i18next']) {
        await rm(join(vendor, name), { recursive: true, force: true });
        await rename(join(staging, name), join(vendor, name));
    }
} finally {
    await rm(staging, { recursive: true, force: true });
}

const { name, version } = appInfo();
await cp(join(root, '../app-icon.svg'), join(vendor, 'app-icon.svg'));
await writeFile(
    join(root, 'assets/js/identity.js'),
    `export const appName = ${JSON.stringify(name)};\nexport const version = ${JSON.stringify(version)};\n`
);
