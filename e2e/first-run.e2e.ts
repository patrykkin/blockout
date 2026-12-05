import { expect, test } from '@playwright/test';
import { shotRows } from './helpers';

test('first start: sample scene, tour, then the note on the sample', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('BLOCKOUT in 8 steps')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('banner')).toContainText('SC 14 — Kitchen, night');
  await expect(shotRows(page)).toHaveCount(3);
});
