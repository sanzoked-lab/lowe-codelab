import { test, expect } from '@playwright/test';

test('core learning flow works across browsers', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Make logic/i })).toBeVisible();

  await page.goto('/#/lab');
  await page.getByTestId('run-program').click();
  await expect(page.locator('.output-console')).toContainText('11', { timeout: 30_000 });

  await page.goto('/#/lab?tab=formula');
  await expect(page.getByRole('heading', { name: 'Formula studio' })).toBeVisible();
  await expect(page.locator('.formula-metrics')).toContainText('15');

  expect(errors).toEqual([]);
});
