import { test, expect } from '@playwright/test';

test('teacher builds a flowchart and sends its generated pseudocode to the Code Lab', async ({ page }) => {
  await page.goto('/#/lab?tab=flow');
  await expect(page.getByText('Live from code')).toBeVisible();
  await page.getByRole('button', { name: 'Build a flowchart' }).click();
  await expect(page.getByRole('heading', { name: 'Flowchart builder' })).toBeVisible();

  const builder = page.locator('.flow-builder');
  await builder.getByRole('button', { name: 'Code' }).click();
  await expect(builder).toContainText('IF SCORE >= 50 THEN');
  await expect(builder).toContainText('PRINT "Pass"');

  await page.getByLabel('Flow step label (decision)').fill('SCORE >= 60');
  await expect(builder).toContainText('IF SCORE >= 60 THEN');
  await builder.getByRole('button', { name: 'Diagram' }).click();
  await expect(page.locator('.flow-preview-diagram')).toBeVisible();
  await page.screenshot({ path: 'docs/screens/flowchart-builder.png', fullPage: false });

  await page.getByRole('button', { name: 'Open in Code Lab' }).click();
  await expect(page.getByRole('heading', { name: 'Teacher studio' })).toBeVisible();
  await expect(page.getByLabel('Program source')).toHaveValue(/IF SCORE >= 60 THEN/);
});

