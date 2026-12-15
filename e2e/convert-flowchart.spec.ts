import { test, expect } from '@playwright/test';

const BASE = (process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/?$/, '/') || '/';

test('converter repairs the source and produces a flowchart or another valid language', async ({ page }) => {
  await page.goto(`${BASE}#/lab`);
  await page.getByLabel('Program source').fill('START\nIF X > 1 THEN\nPRINT X\nSTOP');
  await page.getByTestId('lab-tab-convert').click();

  await page.locator('.convert-targets').getByRole('button', { name: 'Flowchart' }).click();
  await expect(page.getByText('Source repaired')).toBeVisible();
  await expect(page.getByLabel('Algorithm flowchart')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use as source' })).toBeEnabled();

  await page.locator('.convert-targets').getByRole('button', { name: 'Python' }).click();
  await expect(page.getByRole('button', { name: 'Use as source' })).toBeEnabled();
  await expect(page.locator('.lab-side').getByRole('button', { name: 'Run' })).toBeEnabled();
});

