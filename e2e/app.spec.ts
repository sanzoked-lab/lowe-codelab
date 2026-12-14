import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SUM_PROGRAM = 'START\nINPUT A\nINPUT B\nSUM = A + B\nPRINT "The sum is", SUM\nSTOP';

async function settle(page: Page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page
    .waitForFunction(() => document.querySelectorAll('.toast').length === 0, undefined, { timeout: 9_000 })
    .catch(() => undefined);
  await page.waitForTimeout(200);
}

mkdirSync('docs/screens', { recursive: true });

test.describe('shell, theme and roles', () => {
  test('dashboard loads, theme toggles and role switching works', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Make logic/i })).toBeVisible();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Toggle color theme' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await settle(page);
    await page.screenshot({ path: 'docs/screens/dashboard-light.png', fullPage: true });

    await page.getByRole('button', { name: 'Toggle color theme' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await settle(page);
    await page.screenshot({ path: 'docs/screens/dashboard-dark.png', fullPage: true });

    await page.getByRole('button', { name: 'Student', exact: true }).click();
    await expect(page.locator('.topbar-title')).toContainText('Student Lab');
    await expect(page.getByRole('button', { name: 'My progress', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Build something/i })).toBeVisible();

    await page.getByRole('button', { name: 'Teacher', exact: true }).click();
    await expect(page.locator('.topbar-title')).toContainText('Teacher Studio');

    expect(pageErrors).toEqual([]);
  });

  test('command palette searches and navigates', async ({ page }) => {
    await page.goto('/');
    const search = page.getByRole('button', { name: 'Search lessons, assignments and actions' });
    await expect(search).toBeVisible();
    await search.click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder(/Search lessons/).fill('loops');
    await dialog.getByRole('button', { name: /Loops That Count/ }).click();
    await expect(page.getByRole('heading', { name: 'Loops That Count' })).toBeVisible();
  });
});

test.describe('code lab', () => {
  test('runs pseudocode, visualises it, converts it and draws a flowchart', async ({ page }) => {
    await page.goto('/#/lab');
    await expect(page.getByLabel('Program source')).toBeVisible();

    await page.getByLabel('Program source').fill(SUM_PROGRAM);
    await page.getByLabel(/Program input/).fill('4\n7');
    await page.getByTestId('run-program').click();
    await expect(page.locator('.output-console')).toContainText('The sum is 11', { timeout: 20_000 });

    await page.getByTestId('visualise-program').click();
    await expect(page.locator('.viz')).toBeVisible();
    await expect(page.locator('.viz-desc')).toContainText(/PRINT|INPUT|SUM/i);
    await expect(page.locator('.viz-vars')).toContainText('A');
    await page.getByRole('button', { name: 'Next step' }).click();
    await page.getByRole('button', { name: 'Next step' }).click();
    await expect(page.locator('.viz-vars')).toContainText('SUM');
    await settle(page);
    await page.screenshot({ path: 'docs/screens/lab-visualizer.png', fullPage: true });

    await page.getByTestId('lab-tab-convert').click();
    await page.locator('.seg').getByRole('button', { name: 'Python' }).click();
    await page.getByTestId('convert-run').click();
    await expect(page.locator('.lab-side')).toContainText('input(', { timeout: 20_000 });

    // The converter's Run button should load and execute the generated program.
    await page.locator('.lab-side').getByRole('button', { name: 'Run', exact: true }).click();
    await expect(page.getByLabel('Program source')).toHaveValue(/input\(/);
    await expect(page.locator('.output-console')).toContainText('The sum is 11');

    await settle(page);
    await page.screenshot({ path: 'docs/screens/conversion-studio.png', fullPage: true });

    await page.getByTestId('lab-tab-flow').click();
    await expect(page.getByRole('img', { name: 'Algorithm flowchart' })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: 'docs/screens/flowchart.png', fullPage: true });

    await page.getByTestId('lab-tab-tutor').click();
    await expect(page.getByText('AI tutor', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    await expect(page.locator('.ai-msg.bot').last()).not.toBeEmpty();

    await page.getByTestId('ai-prompt').fill('factorial of a number');
    await page.getByTestId('ai-generate').click();
    await expect(page.getByTestId('ai-generate-use')).toBeVisible();
    await page.getByTestId('ai-generate-use').click();
    await expect(page.getByLabel('Program source')).toHaveValue(/FOR|WHILE/i);
    await settle(page);
    await page.screenshot({ path: 'docs/screens/ai-generator.png', fullPage: true });
  });
});

test.describe('smartboard', () => {
  test('snaps a drawn rectangle and converts handwriting into text', async ({ page }) => {
    await page.goto('/#/lab?tab=board');
    await expect(page.getByRole('heading', { name: 'SmartBoard studio' })).toBeVisible();

    const board = page.getByRole('img', { name: 'SmartBoard drawing surface' });
    const box = await board.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;

    const left = box.x + box.width * 0.24;
    const top = box.y + box.height * 0.3;
    const right = box.x + box.width * 0.48;
    const bottom = box.y + box.height * 0.68;

    await page.mouse.move(left, top);
    await page.mouse.down();
    await page.mouse.move(right, top, { steps: 8 });
    await page.mouse.move(right, bottom, { steps: 8 });
    await page.mouse.move(left, bottom, { steps: 8 });
    await page.mouse.move(left, top, { steps: 8 });
    await page.mouse.up();

    await page.getByTestId('board-recognise').click();
    await expect(page.locator('.recognized')).toContainText('rectangle', { timeout: 20_000 });

    await settle(page);
    await page.screenshot({ path: 'docs/screens/smartboard.png', fullPage: true });

    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByTestId('board-handwriting').click();
    const out = page.getByTestId('handwriting-out');

    await board.scrollIntoViewIfNeeded();
    const liveBox = (await board.boundingBox()) ?? box;
    const sx = liveBox.x + liveBox.width * 0.32;
    const sy = liveBox.y + liveBox.height * 0.3;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx, liveBox.y + liveBox.height * 0.62, { steps: 12 });
    await page.mouse.move(liveBox.x + liveBox.width * 0.46, liveBox.y + liveBox.height * 0.62, { steps: 10 });
    await page.mouse.up();

    await expect(out).toContainText('L');

    await settle(page);
    await page.screenshot({ path: 'docs/screens/handwriting.png', fullPage: true });
    await page.getByTestId('handwriting-fix-run').click();
    await expect(page.getByLabel('Program source')).toBeVisible();
    await expect(page.locator('.repair-panel')).toBeVisible();
    await expect(page.getByLabel('Program source')).toHaveValue(/PRINT L/);
  });
});

test.describe('lessons and assignments', () => {
  test('student completes a block, answers a quiz and sees progress', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Student', exact: true }).click();

    await page.goto('/#/lesson/lesson-4');
    await expect(page.getByRole('heading', { name: 'Functions & Reuse' })).toBeVisible();

    const firstBlock = page.locator('#block-l4-b1');
    await firstBlock.getByRole('button', { name: /Mark complete/ }).click();
    await expect(firstBlock.getByText('Done', { exact: true })).toBeVisible();

    const quiz = page.locator('#block-l4-b3');
    await quiz.getByRole('button', { name: /Ends the function and hands a value back/ }).click();
    await expect(quiz.getByText(/Correct\./)).toBeVisible();
    await expect(page.locator('.lesson-outline')).toContainText('%');

    await settle(page);
    await page.screenshot({ path: 'docs/screens/lesson-player.png', fullPage: true });
  });

  test('student solves and submits an assignment', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Student', exact: true }).click();

    await page.goto('/#/assignment/assignment-1');
    await expect(page.getByRole('heading', { name: 'Sum of Two Numbers' })).toBeVisible();

    await page.getByLabel('Assignment solution').fill('START\nINPUT A\nINPUT B\nSUM = A + B\nPRINT SUM\nSTOP');
    await page.getByTestId('run-assignment-tests').click();
    await expect(page.locator('.toast', { hasText: 'All tests passed' })).toBeVisible({ timeout: 20_000 });

    await page.getByTestId('submit-assignment').click();
    await expect(page.locator('.submission-banner')).toContainText('Passed with 100%');
    await settle(page);
    await page.screenshot({ path: 'docs/screens/assignment-passed.png', fullPage: true });
  });
});








