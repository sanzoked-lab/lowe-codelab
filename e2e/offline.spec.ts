import { test, expect } from '@playwright/test';

/**
 * Production-only: verifies the service worker makes the static export usable
 * offline after one online visit. Enable with PLAYWRIGHT_BASE_URL.
 */
test('loads offline after the service worker caches the shell', async ({ page, context }) => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, 'Set PLAYWRIGHT_BASE_URL to test the deployed PWA.');

  const base = (process.env.PLAYWRIGHT_BASE_URL ?? '/').replace(/\/?$/, '/');
  await page.goto(base);
  await expect(page.getByRole('heading', { name: /Make logic/i })).toBeVisible();

  const active = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.ready;
    return Boolean(registration.active);
  });
  expect(active).toBe(true);

  // The first online reload lets the worker take control and cache JS/CSS/fonts.
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: /Make logic/i })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Make logic/i })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.side')).toContainText('CODELAB');
  await context.setOffline(false);
});
