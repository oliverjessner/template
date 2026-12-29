import { expect, test } from '@playwright/test';
import { appName, version } from '../../src/public/assets/js/identity.js';

test.use({ locale: 'de-AT', colorScheme: 'light', reducedMotion: 'reduce' });

test('language, theme and sidebar choices survive a reload', async ({ page }) => {
    await page.goto('/');
    const root = page.locator('html');
    await expect(root).toHaveAttribute('lang', 'de');
    await expect(page.getByRole('heading', { name: 'Übersicht', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: appName, exact: true, level: 2 })).toBeVisible();
    await expect(page.getByText(`Version ${version}`, { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Einstellungen', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Deutsch' })).toBeChecked();
    await page.getByText('English', { exact: true }).click();
    await expect(root).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await page.getByText('Dark', { exact: true }).click();
    await expect(root).toHaveAttribute('data-oj-theme', 'dark');
    await page.getByRole('button', { name: 'Collapse sidebar' }).press('Space');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect(root).toHaveAttribute('data-oj-theme', 'dark');
    await page.getByRole('link', { name: 'Overview' }).click();
    await expect(page.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true');
});

test.describe('unsupported locale', () => {
    test.use({ locale: 'fr-FR' });

    test('falls back to English, follows system theme and opens About', async ({ page }) => {
        await page.goto('/');
        const root = page.locator('html');
        await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
        await expect(root).toHaveAttribute('lang', 'en');
        await page.emulateMedia({ colorScheme: 'dark' });
        await expect(root).toHaveAttribute('data-oj-theme', 'dark');
        await page.getByRole('link', { name: 'Open settings' }).click();
        const about = page.getByRole('button', { name: `About ${appName}`, exact: true });
        await about.click();
        await expect(page.getByRole('dialog')).toContainText(appName);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
        await expect(about).toBeFocused();
    });
});
