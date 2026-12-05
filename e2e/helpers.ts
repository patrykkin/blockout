import { expect, type Page } from '@playwright/test';

export const EMPTY_SCENE = 'e2e/fixtures/empty.blk';

/** Start the app as a returning user: any `blockout.` key in localStorage skips the first-run tour. */
export async function start(page: Page) {
  await page.addInitScript(() => localStorage.setItem('blockout.railWide', 'true'));
  await page.goto('/');
  await expect(page.getByRole('main', { name: 'Scene overhead' })).toBeVisible();
}

/** Open a .blk through the top bar's Open file input (the browser path, no dialog). */
export async function openScene(page: Page, file: string) {
  await page.locator('[data-tour="file"] input[type=file]').setInputFiles(file);
}

/** Overhead point as a fraction of the drawing (0..1 across, 0..1 down), in page pixels. */
export async function floor(page: Page, fx: number, fy: number) {
  const box = await page.getByRole('main', { name: 'Scene overhead' }).locator('svg').first().boundingBox();
  if (!box) throw new Error('overhead not drawn');
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

/** Body rows of the shot list table. */
export const shotRows = (page: Page) => page.getByRole('region', { name: 'Shot list' }).locator('tbody tr');

/** Place two actors side by side with the A tool; returns their positions. */
export async function twoActors(page: Page) {
  const a1 = await floor(page, 0.4, 0.5);
  const a2 = await floor(page, 0.6, 0.5);
  for (const p of [a1, a2]) {
    await page.keyboard.press('a');
    await page.mouse.click(p.x, p.y);
  }
  await expect(page.getByRole('main', { name: 'Scene overhead' }).getByRole('img')).toContainText('ACTOR 2');
  return { a1, a2 };
}

/** Click a button that downloads a file; returns the suggested name and the file's bytes. */
export async function downloaded(page: Page, button: string) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return { name: file.suggestedFilename(), data: Buffer.concat(chunks) };
}
