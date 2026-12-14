import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PAGES = [
  { name: 'dashboard', path: '/' },
  { name: 'code lab', path: '/#/lab' },
  { name: 'formula studio', path: '/#/lab?tab=formula' },
  { name: 'lesson library', path: '/#/lessons' },
  { name: 'settings', path: '/#/settings' },
];

for (const target of PAGES) {
  test(`${target.name} has no serious accessibility violations`, async ({ page }) => {
    await page.goto(target.path);
    await page.waitForTimeout(600);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const serious = results.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    const summary = serious
      .map(
        (violation) =>
          `${violation.id} (${violation.impact}): ${violation.help}\n${violation.nodes
            .slice(0, 3)
            .map((node) => `  ${node.target.join(' ')}`)
            .join('\n')}`,
      )
      .join('\n\n');
    expect(serious, summary).toEqual([]);
  });
}
