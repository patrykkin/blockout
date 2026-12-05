import { expect, test } from '@playwright/test';
import { EMPTY_SCENE, floor, openScene, shotRows, start, twoActors } from './helpers';

test.beforeEach(async ({ page }) => {
  await start(page);
  await openScene(page, EMPTY_SCENE);
  await expect(page.getByRole('banner')).toContainText('E2E empty');
  await expect(shotRows(page)).toHaveCount(0);
});

test('dialogue: two actors, coverage preset (G), undo and redo', async ({ page }) => {
  const { a1 } = await twoActors(page);
  await page.keyboard.press('v');
  await page.mouse.click(a1.x, a1.y);
  await page.keyboard.press('g');
  await expect(shotRows(page)).toHaveCount(5);
  await expect(shotRows(page).nth(0)).toContainText('Master');
  await expect(shotRows(page).nth(1)).toContainText('OTS on ACTOR 1');
  await expect(shotRows(page).nth(2)).toContainText('OTS on ACTOR 2');

  await page.keyboard.press('Control+z');
  await expect(shotRows(page)).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(shotRows(page)).toHaveCount(5);
});

test('camera dragged out of an actor is aimed at it; a number key changes its lens', async ({ page }) => {
  const { a1 } = await twoActors(page);
  const to = await floor(page, 0.3, 0.75);
  await page.keyboard.press('c');
  await page.mouse.move(a1.x, a1.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  await expect(shotRows(page)).toHaveCount(1);
  const row = shotRows(page).first();
  await expect(row.getByRole('cell').nth(2)).toHaveText('ACTOR 1');

  await page.keyboard.press('5'); // fifth quick lens: 50 mm
  await expect(row.getByRole('cell').nth(4)).toHaveText('50');
  await page.keyboard.press('1'); // first: 18 mm
  await expect(row.getByRole('cell').nth(4)).toHaveText('18');
});

test('moving an actor updates the aimed camera in the shot list', async ({ page }) => {
  const { a1 } = await twoActors(page);
  await page.keyboard.press('c');
  const near = await floor(page, 0.4, 0.62);
  await page.mouse.move(a1.x, a1.y);
  await page.mouse.down();
  await page.mouse.move(near.x, near.y, { steps: 12 });
  await page.mouse.up();
  const size = shotRows(page).first().getByRole('cell').nth(3);
  const before = await size.textContent();

  // Drag the actor far from the camera: the shot gets wider.
  const far = await floor(page, 0.4, 0.1);
  await page.keyboard.press('v');
  await page.mouse.move(a1.x, a1.y);
  await page.mouse.down();
  await page.mouse.move(far.x, far.y, { steps: 12 });
  await page.mouse.up();
  await expect(size).not.toHaveText(before ?? '');
});
