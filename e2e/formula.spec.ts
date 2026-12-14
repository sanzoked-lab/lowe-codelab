import { test, expect } from '@playwright/test';

const BASE = (process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/?$/, '/');
const FORMULA_URL = BASE ? `${BASE}#/lab?tab=formula` : '/#/lab?tab=formula';

test('teacher writes a formula and increment, and gets code with details', async ({ page }) => {
  await page.goto(FORMULA_URL);
  await expect(page.getByRole('heading', { name: 'Formula studio' })).toBeVisible();

  // The default example auto-generates immediately.
  const result = page.locator('.formula-result');
  await expect(result).toContainText('total = total + i');
  await expect(result.locator('.formula-metrics')).toContainText('5');
  await expect(result.locator('.formula-metrics')).toContainText('15');
  await expect(result.locator('.formula-vars')).toContainText('total');
  await expect(result.locator('.formula-vars')).toContainText('15');

  // Change the formula and increment; details update live.
  await page.getByLabel('Formula · repeated every pass').fill('balance = balance * 2');
  await page.getByLabel('Increment · runs after the formula').fill('year = year + 1');
  await page.getByLabel('Starting values · one per line').fill('balance = 5\nyear = 1');
  await page.getByLabel('Repeat count').fill('3');
  await page.getByLabel('Print when finished').fill('balance');

  await expect(result).toContainText('balance = balance * 2');
  await expect(result.locator('.formula-metrics')).toContainText('40');
  await expect(result.locator('.formula-vars')).toContainText('balance');
  await expect(result.locator('.formula-vars')).toContainText('40');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(250);
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    await page.screenshot({ path: 'docs/screens/formula-studio.png', fullPage: true });
  }

  // Hand the generated program to the Code Lab.
  await page.getByRole('button', { name: 'Open in Code Lab' }).click();
  await expect(page.getByRole('heading', { name: 'Teacher studio' })).toBeVisible();
  await expect(page.getByLabel('Program source')).toHaveValue(/balance = balance \* 2/);

  // Visualising the default formula opens the trace with the executed result.
  await page.getByRole('button', { name: 'Formula studio' }).click();
  await expect(page.getByRole('heading', { name: 'Formula studio' })).toBeVisible();
  await page.getByRole('button', { name: 'Visualise execution' }).click();
  await expect(page.getByRole('heading', { name: 'Teacher studio' })).toBeVisible();
  await expect(page.locator('.viz')).toBeVisible();
  await expect(page.locator('.viz-vars')).toContainText('total');
  await expect(page.locator('.output-console')).toContainText('15');
  await expect(page.locator('.viz-foot')).toContainText('19 steps');
});





