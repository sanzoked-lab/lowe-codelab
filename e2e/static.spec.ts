import { test, expect } from '@playwright/test';

/**
 * Runs against a real static export (including the GitHub Pages base path).
 * Start a server and set PLAYWRIGHT_BASE_URL to enable this spec.
 */
test('static export boots, runs pseudocode and loads its manifest', async ({ page }) => {
  test.skip(!process.env.PLAYWRIGHT_BASE_URL, 'Set PLAYWRIGHT_BASE_URL to test the static export.');

  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const base = (process.env.PLAYWRIGHT_BASE_URL ?? '/').replace(/\/?$/, '/');
  await page.goto(base);
  await expect(page.getByRole('heading', { name: /Make logic/i })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.goto(`${base}#/lab`);
  await page.getByLabel('Program source').fill('START\nINPUT A\nINPUT B\nPRINT A + B\nSTOP');
  await page.getByLabel(/Program input/).fill('20\n22');
  await page.getByTestId('run-program').click();
  await expect(page.locator('.output-console')).toContainText('42', { timeout: 20_000 });

  const manifest = await page.request.get(`${base}manifest.webmanifest`);
  expect(manifest.status()).toBe(200);
  const icon = await page.request.get(`${base}icon.svg`);
  expect(icon.status()).toBe(200);

  await page.screenshot({ path: 'docs/screens/static-export.png', fullPage: true });
  expect(pageErrors).toEqual([]);
});

