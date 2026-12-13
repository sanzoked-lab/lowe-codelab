import { test, expect } from '@playwright/test';

test.describe('teacher workflows', () => {
  test('creates and publishes a lesson, then sees it as a student', async ({ page }) => {
    await page.goto('/#/lessons');
    await expect(page.getByRole('heading', { name: 'Lesson library' })).toBeVisible();

    await page.getByRole('button', { name: 'New lesson' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create a lesson' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Lesson title').fill('Fractions as Algorithms');
    await dialog.getByLabel('Description').fill('A short test lesson created in the browser.');
    await dialog.getByRole('button', { name: /Save & publish/ }).click();

    await expect(page.locator('.toast', { hasText: 'Lesson published' })).toBeVisible();
    const card = page.locator('.lesson-card', { hasText: 'Fractions as Algorithms' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Beginner');

    await page.getByRole('button', { name: 'Student', exact: true }).click();
    await page.goto('/#/lessons');
    await expect(page.locator('.lesson-card', { hasText: 'Fractions as Algorithms' })).toBeVisible();

    await page.locator('.lesson-card', { hasText: 'Fractions as Algorithms' }).click();
    await expect(page.getByRole('heading', { name: 'Fractions as Algorithms' })).toBeVisible();
    await page.screenshot({ path: 'docs/screens/lesson-created.png', fullPage: true });
  });

  test('creates an assignment that a student can open', async ({ page }) => {
    await page.goto('/#/assignments');
    await page.getByRole('button', { name: 'New assignment' }).click();
    const dialog = page.getByRole('dialog', { name: 'New assignment' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Title').fill('Doubling Practice');
    await dialog.getByLabel('Brief').fill('Read a number and print its double.');
    await dialog.getByRole('button', { name: 'Publish' }).click();

    await expect(page.locator('.toast', { hasText: 'Assignment published' })).toBeVisible();
    await expect(page.locator('.assign-card', { hasText: 'Doubling Practice' })).toBeVisible();

    await page.getByRole('button', { name: 'Student', exact: true }).click();
    await page.goto('/#/assignments');
    await expect(page.locator('.assign-card', { hasText: 'Doubling Practice' })).toBeVisible();
  });

  test('adds a student to the roster', async ({ page }) => {
    await page.goto('/#/classroom');
    await expect(page.getByRole('heading', { name: 'Classroom' })).toBeVisible();
    await expect(page.locator('.roster-row').first()).toBeVisible();
    const before = await page.locator('.roster-row').count();
    await page.getByRole('button', { name: 'Add student' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a student' });
    await dialog.getByLabel('Full name').fill('Ada Lovelace');
    await dialog.getByLabel('Email (optional)').fill('ada@codelab.school');
    await dialog.getByRole('button', { name: 'Add student' }).click();
    await expect(page.locator('.roster')).toContainText('Ada Lovelace');
    await expect(page.locator('.roster-row')).toHaveCount(before + 1);
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 9_000 }).catch(() => undefined);
    await page.screenshot({ path: 'docs/screens/classroom.png', fullPage: true });
  });

  test('settings change theme and reduced motion', async ({ page }) => {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const motion = page.getByRole('button', { name: 'Toggle reduced motion' });
    await motion.click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    await motion.click();
    await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'reduced');
    await page.screenshot({ path: 'docs/screens/settings.png', fullPage: true });
  });
});


