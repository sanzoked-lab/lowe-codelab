import { test, expect } from '@playwright/test';

const BASE = (process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/?$/, '/') || '/';

test('teacher and student see automatic pseudocode repairs with hover notes', async ({ page }) => {
  await page.goto(`${BASE}#/lab`);
  const editor = page.getByLabel('Program source');
  const panel = page.locator('.repair-panel');

  await editor.fill('IF X > 0\nPRINT "yes"');
  await page.getByTestId('run-program').click();

  await expect(panel).toBeVisible();
  await expect(editor).toHaveValue(/ENDIF/);
  await expect(panel).toContainText('Auto-completed');

  const completed = panel.locator('.repair-line').filter({ hasText: 'ENDIF' }).first();
  await expect(completed).toHaveClass(/completed/);
  await completed.hover();
  await expect(completed.locator('.repair-tip')).toBeVisible();
  await expect(completed.locator('.repair-tip')).toContainText('Added ENDIF');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(350);
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    await page.screenshot({ path: 'docs/screens/repair-teacher.png', fullPage: true });
  }

  await page.getByRole('button', { name: 'Student', exact: true }).click();
  await editor.fill('IF X > 0\nPRINT "yes"');
  await page.getByTestId('run-program').click();

  await expect(panel).toContainText('I fixed');
  const studentLine = panel.locator('.repair-line').filter({ hasText: 'ENDIF' }).first();
  await studentLine.hover();
  await expect(studentLine.locator('.repair-tip')).toContainText('Every IF needs its own ENDIF');
});


