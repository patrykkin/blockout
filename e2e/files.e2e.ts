import { readFile, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { EMPTY_SCENE, openScene, shotRows, start, twoActors } from './helpers';

test('save downloads a .blk that opens again with the same shots', async ({ page }, info) => {
  await start(page);
  await openScene(page, EMPTY_SCENE);
  const { a1 } = await twoActors(page);
  await page.keyboard.press('v');
  await page.mouse.click(a1.x, a1.y);
  await page.keyboard.press('g');
  await expect(shotRows(page)).toHaveCount(5);
  const rows = await shotRows(page).allTextContents();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('empty.blk');
  await expect(page.getByRole('banner')).toContainText('Saved');
  const saved = info.outputPath('saved.blk');
  await file.saveAs(saved);
  expect(JSON.parse(await readFile(saved, 'utf8'))).toMatchObject({ schema: 'blockout.scene', version: 1 });

  await page.reload();
  await openScene(page, EMPTY_SCENE);
  await expect(shotRows(page)).toHaveCount(0);
  await openScene(page, saved);
  await expect(shotRows(page)).toHaveCount(5);
  expect(await shotRows(page).allTextContents()).toEqual(rows);
});

test('a broken file shows what went wrong and keeps the open scene', async ({ page }, info) => {
  await start(page);
  const bad = info.outputPath('bad.blk');
  await writeFile(bad, '{ "schema": "blockout.scene", ');
  await openScene(page, bad);
  await expect(page.getByText(/not valid JSON/)).toBeVisible();
  await expect(page.getByRole('banner')).toContainText('SC 14 — Kitchen, night');
});
