import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

mkdirSync('docs/screens', { recursive: true });

test('mobile dashboard and code lab are usable without horizontal overflow', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('.bottom-nav')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Make logic/i })).toBeVisible();
  await page.screenshot({ path: 'docs/screens/mobile-home.png', fullPage: false });

  const overflowHome = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflowHome).toBeLessThanOrEqual(1);

  await page.goto('/#/lab');
  await expect(page.getByLabel('Program source')).toBeVisible();
  await page.getByLabel('Program source').fill('START\nINPUT A\nPRINT A\nSTOP');
  await page.getByLabel(/Program input/).fill('7');
  await page.getByTestId('run-program').click();
  await expect(page.locator('.output-console')).toContainText('7', { timeout: 20_000 });
  await page.screenshot({ path: 'docs/screens/mobile-lab.png', fullPage: false });

  const overflowLab = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflowLab).toBeLessThanOrEqual(1);
  expect(pageErrors).toEqual([]);
});

test('mobile navigation opens the drawer and reaches settings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.locator('.side.open')).toBeVisible();
  await page.locator('.side').getByRole('button', { name: 'Lesson library' }).click();
  await expect(page.getByRole('heading', { name: 'Lesson library' })).toBeVisible();
  await page.screenshot({ path: 'docs/screens/mobile-lessons.png', fullPage: false });
});

test('formula studio is usable on mobile without overflow', async ({ page }) => {
  await page.goto('/#/lab?tab=formula');
  await expect(page.getByRole('heading', { name: 'Formula studio' })).toBeVisible();
  await expect(page.locator('.formula-result')).toContainText('total = total + i');

  await page.getByLabel('Formula · repeated every pass').fill('total = total + 2');
  await expect(page.locator('.formula-result')).toContainText('total = total + 2');
  await expect(page.locator('.formula-metrics')).toContainText('10');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'docs/screens/mobile-formula.png', fullPage: false });
});
