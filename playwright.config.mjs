import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4174';

export default defineConfig({
    testDir: './tests/ui',
    forbidOnly: Boolean(process.env.CI),
    timeout: 45_000,
    use: { baseURL, screenshot: 'only-on-failure' },
    projects: ['chromium', 'webkit'].map(browserName => ({ name: browserName, use: { browserName } })),
    webServer: { command: 'node src/server/server.js', env: { PORT: '4174' }, url: baseURL, timeout: 15_000 },
});
