import { test, expect } from '@playwright/test';

const BASE = (process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/?$/, '/') || '/';

test('the input panel appears only when the program reads input', async ({ page }) => {
  await page.goto(`${BASE}#/lab`);
  const editor = page.getByLabel('Program source');
  const strip = page.locator('.input-strip');

  await expect(strip).toBeVisible();
  await editor.fill('START\nPRINT 42\nSTOP');
  await expect(strip).toBeHidden();

  await editor.fill('START\nINPUT A\nPRINT A * 2\nSTOP');
  await expect(strip).toBeVisible();
});
