import { test, expect } from '@playwright/test';

const CLOUD_URL = process.env.CLOUD_E2E_URL ?? '';

test.skip(!CLOUD_URL, 'Set CLOUD_E2E_URL to run the cloud classroom flow.');

test('teacher and student share a cloud classroom; teacher runs code natively', async ({ page, browser }) => {
  const stamp = Date.now();
  const teacherEmail = `teacher-${stamp}@example.com`;
  const studentEmail = `student-${stamp}@example.com`;
  const className = `E2E Cloud ${stamp}`;
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Cloud classroom' }).click();
  await page.getByRole('button', { name: 'Create account' }).first().click();
  await page.getByLabel('Classroom server URL').fill(CLOUD_URL);
  await page.getByLabel('Full name').fill('Cloud Teacher');
  await page.getByLabel('Email').fill(teacherEmail);
  await page.getByLabel('Password').fill('cloud teacher password');
  await page.getByLabel('Class name').fill(className);
  await page.getByRole('button', { name: 'Create account' }).last().click();

  await expect(page.getByRole('heading', { name: className })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  const joinCode = (await page.locator('.cloud-facts b.mono').first().innerText()).trim();
  expect(joinCode).toMatch(/^[A-Z2-9]{6}$/);

  // A brand-new cloud class has no students yet; the teacher shell must still render.
  await page.goto('/#/');
  await expect(page.locator('.content h1').first()).toBeVisible();
  await page.goto('/#/classroom');
  await expect(page.locator('.content h1').first()).toBeVisible();

  // Teacher gets native execution from the classroom server.
  await page.goto('/#/lab');
  await page.getByLabel('Source language').selectOption('python');
  await page.getByLabel('Program source').fill('print(6 * 7)');
  await page.getByTestId('native-run').click();
  await expect(page.getByRole('heading', { name: 'Native execution' })).toBeVisible();
  await expect(page.locator('.native-output').first()).toContainText('42', { timeout: 30_000 });

  // A student registers with the join code and receives the shared class content.
  const studentContext = await browser.newContext();
  const student = await studentContext.newPage();
  await student.goto('/#/settings');
  await student.getByRole('button', { name: 'Cloud classroom' }).click();
  await student.getByRole('button', { name: 'Create account' }).first().click();
  await student.getByLabel('Classroom server URL').fill(CLOUD_URL);
  await student.getByLabel('Full name').fill('Cloud Student');
  await student.getByLabel('Email').fill(studentEmail);
  await student.getByLabel('Password').fill('cloud student password');
  await student.getByRole('main').getByRole('button', { name: 'Student', exact: true }).click();
  await student.getByLabel('Class join code').fill(joinCode);
  await student.getByRole('button', { name: 'Create account' }).last().click();

  await expect(student.getByRole('heading', { name: className })).toBeVisible({ timeout: 30_000 });
  await student.goto('/#/lessons');
  await expect(student.getByText('Think in Pseudocode').first()).toBeVisible();
  await student.screenshot({ path: 'docs/screens/cloud-student.png', fullPage: false });

  // The teacher watches the class version while the student completes a block.
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Cloud classroom' }).click();
  await expect(page.getByRole('heading', { name: className })).toBeVisible();
  const versionNode = page.locator('.cloud-facts > div').nth(2).locator('b');
  const versionBefore = Number(await versionNode.innerText());

  await student.goto('/#/lesson/lesson-1');
  await expect(student.getByRole('heading', { name: 'Think in Pseudocode' })).toBeVisible();
  const firstBlock = student.locator('#block-l1-b1');
  await firstBlock.getByRole('button', { name: /Mark complete/ }).click();
  await expect(firstBlock.getByText('Done', { exact: true })).toBeVisible();

  await expect
    .poll(async () => Number(await versionNode.innerText()), { timeout: 20_000 })
    .toBeGreaterThan(versionBefore);

  // Teachers can create and switch between multiple classes.
  await page.getByLabel('New class name').fill(`${className} Two`);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('heading', { name: `${className} Two` })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.cloud-class')).toHaveCount(2);
  await page.screenshot({ path: 'docs/screens/cloud-classes.png', fullPage: false });

  await page
    .locator('.cloud-class')
    .filter({ has: page.getByText(className, { exact: true }) })
    .click();
  await expect(page.getByRole('heading', { name: className })).toBeVisible({ timeout: 20_000 });

  // Account security: change the teacher password and keep the session alive.
  await page.getByText('Account security', { exact: true }).click();
  await page.getByLabel('Current password').fill('cloud teacher password');
  await page.getByLabel('New password').fill('cloud teacher password 2');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.locator('.toast', { hasText: 'Password updated' })).toBeVisible();

  await studentContext.close();
  expect(pageErrors).toEqual([]);
});





