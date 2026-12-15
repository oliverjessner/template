import { cp, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packages = fileURLToPath(new URL('../node_modules/', import.meta.url));
const root = fileURLToPath(new URL('../src/public/', import.meta.url));
const vendor = join(root, 'vendor');
await mkdir(vendor, { recursive: true });
const staging = await mkdtemp(join(vendor, '.sync-'));
try {
    const design = join(packages, 'oj-designsystem');
    await cp(join(design, 'dist'), join(staging, 'oj-designsystem'), { recursive: true });
    for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) {
        await cp(join(design, file), join(staging, 'oj-designsystem', file));
    }
    await cp(join(packages, 'i18next/dist/esm/i18next.js'), join(staging, 'i18next/index.js'));
    await cp(join(packages, 'i18next/LICENSE'), join(staging, 'i18next/LICENSE'));
    // Replace only generated directories. Leave any app-specific vendor files alone.
    for (const name of ['oj-designsystem', 'i18next']) {
        await rm(join(vendor, name), { recursive: true, force: true });
        await rename(join(staging, name), join(vendor, name));
    }
} finally {
    await rm(staging, { recursive: true, force: true });
}
