import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = 'src/public/assets/images/mockups';
const output = fileURLToPath(new URL('../' + directory, import.meta.url));
const viewport = { width: 1920, height: 1080 };
const shots = [
    {
        id: 'overview',
        file: 'overview.webp',
        theme: 'light',
        async prepare(page) {
            await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
            await page
                .locator('#version')
                .filter({ hasText: /\d+\.\d+\.\d+/ })
                .waitFor();
            await page.locator('#theme').filter({ hasText: /light/i }).waitFor();
        },
    },
    {
        id: 'settings',
        file: 'settings.webp',
        theme: 'dark',
        async prepare(page) {
            await page.getByRole('link', { name: 'Settings', exact: true }).click();
            await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
            await page.getByRole('radiogroup', { name: 'Appearance' }).waitFor();
        },
    },
];

const describe = shot => console.log(shot.id, directory + '/' + shot.file);
const usage = `npm run screenshots [-- --list | --only ID | --help]
Run npm ci and npm run screenshots:install before capturing.
Output: ${directory}/`;

async function capture(browser, origin, shot, sharp, path) {
    const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'Europe/Vienna',
        colorScheme: shot.theme,
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
    });
    const errors = [];
    try {
        context.setDefaultTimeout(10_000);
        await context.route('**/*', route => {
            if (new URL(route.request().url()).origin === origin) return route.continue();
            return route.abort('blockedbyclient');
        });
        await context.routeWebSocket('**/*', socket => {
            errors.push('Unexpected WebSocket: ' + socket.url());
            return socket.close();
        });
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error') errors.push(message.text());
        });
        page.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
        page.on('response', response => {
            if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
        });
        await page.clock.setFixedTime(new Date('2026-01-15T12:00:00Z'));
        await page.goto(origin);
        await page.locator(`html[data-ready="true"][lang="en"][data-oj-theme="${shot.theme}"]`).waitFor();
        await shot.prepare(page);
        await page.mouse.move(0, 0);
        await page.waitForFunction(() => {
            const { fonts, images } = globalThis.document;
            return (
                fonts.status === 'loaded' && Array.from(images).every(image => image.complete && image.naturalWidth > 0)
            );
        });
        const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
        if (errors.length) throw new Error('Browser errors');
        await sharp(png).webp({ quality: 95 }).toFile(path);
        const image = await sharp(path).metadata();
        assert.equal(image.format, 'webp');
        assert.equal(image.width, viewport.width);
        assert.equal(image.height, viewport.height);
    } catch (error) {
        throw new Error([shot.id, error.message, ...errors].join('\n'), { cause: error });
    } finally {
        await context.close();
    }
}

async function generate(selected) {
    const { chromium } = await import('@playwright/test');
    const { default: sharp } = await import('sharp');
    const { startServer } = await import('../src/server/server.js');
    await mkdir(output, { recursive: true });
    const staging = await mkdtemp(join(output, '.capture-'));
    let server;
    let browser;
    try {
        server = await startServer(0);
        const origin = 'http://127.0.0.1:' + server.address().port;
        browser = await chromium.launch({ timeout: 20_000 });
        for (const shot of selected) {
            await capture(browser, origin, shot, sharp, join(staging, shot.file));
        }
        // Validate the entire selection before replacing any existing image.
        for (const shot of selected) {
            await rename(join(staging, shot.file), join(output, shot.file));
            describe(shot);
        }
    } finally {
        server?.close();
        await Promise.all([browser?.close(), rm(staging, { recursive: true, force: true })]);
    }
}

async function main(args) {
    if (args.length === 0) return generate(shots);
    if (args.length === 1 && args[0] === '--list') return shots.forEach(describe);
    if (args.length === 1 && args[0] === '--help') return console.log(usage);
    if (args.length === 2 && args[0] === '--only') {
        const shot = shots.find(item => item.id === args[1]);
        if (!shot) throw new Error('Unknown screenshot: ' + args[1]);
        return generate([shot]);
    }
    throw new Error('Invalid arguments. ' + usage);
}

main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
