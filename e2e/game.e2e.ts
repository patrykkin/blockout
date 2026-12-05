import { expect, test } from '@playwright/test';
import { EMPTY_SCENE, downloaded, floor, openScene, start } from './helpers';

test.beforeEach(async ({ page }) => {
  await start(page);
  await openScene(page, EMPTY_SCENE);
  await expect(page.getByRole('banner')).toContainText('E2E empty');
});

test('game tools place entry, exit, a zone, a QTE and a choice; they are saved and in the game sheet', async ({ page }) => {
  await page.getByRole('button', { name: 'Game mode' }).click();

  const entry = await floor(page, 0.3, 0.5);
  await page.keyboard.press('i');
  await page.mouse.click(entry.x, entry.y);
  const exit = await floor(page, 0.7, 0.5);
  await page.keyboard.press('o');
  await page.mouse.click(exit.x, exit.y);
  const zone = await floor(page, 0.5, 0.3);
  await page.keyboard.press('z');
  await page.mouse.dblclick(zone.x, zone.y); // a double-click on the floor drops a 2 × 2 m zone
  await page.keyboard.press('Escape');
  await page.keyboard.press('q'); // QTE at the playhead (0 s of beat B1)
  await page.keyboard.press('Escape');
  await page.keyboard.press('d'); // Choice at the playhead
  await page.keyboard.press('Escape');

  const saved = JSON.parse((await downloaded(page, 'Save')).data.toString('utf8'));
  expect(saved.game.entry.pos).toBeDefined();
  expect(saved.game.exit.pos).toBeDefined();
  expect(saved.game.qtes).toHaveLength(1);
  expect(saved.game.choices).toHaveLength(1);
  expect(JSON.stringify(saved)).toContain('"zoneType":"trigger"');

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export' });
  await dialog.getByRole('radio', { name: 'Game sheet' }).check();
  const sheet = JSON.parse((await downloaded(page, 'Save JSON')).data.toString('utf8'));
  expect(sheet.scene.name).toBe('E2E empty');
  const sections = sheet.rows.map((r: { section: string }) => r.section);
  expect(sections).toEqual(expect.arrayContaining(['Player', 'Entry', 'Exit', 'QTE', 'Choice']));
});

test('Film mode hides the game tools and keeps the game data', async ({ page }) => {
  await page.getByRole('button', { name: 'Game mode' }).click();
  const entry = await floor(page, 0.3, 0.5);
  await page.keyboard.press('i');
  await page.mouse.click(entry.x, entry.y);
  await page.getByRole('button', { name: 'Film mode' }).click();

  await page.keyboard.press('q'); // a game key does nothing in Film mode
  const saved = JSON.parse((await downloaded(page, 'Save')).data.toString('utf8'));
  expect(saved.game.entry.pos).toBeDefined();
  expect(saved.game.qtes ?? []).toHaveLength(0);

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Export' }).getByRole('radio', { name: 'Game sheet' })).toHaveCount(0);
});
