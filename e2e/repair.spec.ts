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
  await expect(panel).toContainText('Repaired format & logic');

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



test('the explicit Repair & Run button repairs Python and C too', async ({ page }) => {
  const base = (process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/?$/, '/') || '/';
  await page.goto(`${base}#/lab`);

  await page.getByLabel('Source language').selectOption('python');
  await page.getByLabel('Program source').fill('x = 4\nif x > 0:\nprint("yes")');
  await page.getByTestId('repair-program').click();
  await expect(page.locator('.repair-panel')).toContainText('Repaired format & logic');
  await expect(page.getByLabel('Program source')).toHaveValue(/    print\("yes"\)/);
  await expect(page.locator('.output-console')).toContainText('yes');

  await page.getByLabel('Source language').selectOption('c');
  await page.getByLabel('Program source').fill('printf("hi");');
  await page.getByTestId('repair-program').click();
  await expect(page.getByLabel('Program source')).toHaveValue(/int main\(void\)/);
  await expect(page.locator('.repair-panel')).toBeVisible();
  await expect(page.locator('.output-console')).toContainText('hi');
});


test('repairs the reported FOR loop with PRINT i++ and runs it', async ({ page }) => {
  const base = (process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/?$/, '/') || '/';
  await page.goto(`${base}#/lab`);
  await page.getByLabel('Program source').fill('START\nfor i=0 to 30 DO\nPRINT i++\nprint  i\nENDFOR\nSTOP');
  await page.getByTestId('run-program').click();
  await expect(page.locator('.repair-panel')).toContainText('FOR loop already increments');
  await expect(page.getByLabel('Program source')).not.toHaveValue(/i\+\+/);
  await expect(page.locator('.output-console')).toContainText('0');
  await expect(page.locator('.output-console')).toContainText('30');
});
