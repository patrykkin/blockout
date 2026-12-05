import { expect, test, type Page } from '@playwright/test';
import { downloaded, shotRows, start } from './helpers';

const exportDialog = (page: Page) => page.getByRole('dialog', { name: 'Export' });

test.beforeEach(async ({ page }) => {
  await start(page); // the sample scene, SC14_kitchen-night.blk
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(exportDialog(page)).toBeVisible();
});

test('the shot list saves as CSV, XLSX and JSON with one row per shot', async ({ page }) => {
  const shots = await shotRows(page).count();
  expect(shots).toBeGreaterThan(0);
  const dialog = exportDialog(page);

  const json = await downloaded(page, 'Save JSON');
  expect(json.name).toBe('SC14_kitchen-night_shotlist.json');
  const data = JSON.parse(json.data.toString('utf8'));
  expect(data.scene.name).toBe('SC 14 — Kitchen, night');
  expect(data.rows).toHaveLength(shots);
  await expect(dialog).toContainText(`${shots} rows · ${data.columns.length} columns`);

  const csv = await downloaded(page, 'Save CSV');
  expect(csv.name).toBe('SC14_kitchen-night_shotlist.csv');
  const header = csv.data.toString('utf8').replace(/^﻿/, '').split(/\r?\n/)[0];
  expect(header).toContain(data.columns[0].label);

  const xlsx = await downloaded(page, 'Save XLSX');
  expect(xlsx.name).toBe('SC14_kitchen-night_shotlist.xlsx');
  expect(xlsx.data.subarray(0, 2).toString('latin1')).toBe('PK'); // a zip, as every .xlsx is
});

test('the props list and the column picker change what is saved', async ({ page }) => {
  const dialog = exportDialog(page);
  await dialog.getByRole('radio', { name: 'Props' }).check();
  const all = JSON.parse((await downloaded(page, 'Save JSON')).data.toString('utf8'));
  expect(all.rows.length).toBeGreaterThan(0);

  // Untick the first column: one column fewer in the file.
  await dialog.locator('.column-grid input[type=checkbox]').first().uncheck();
  const fewer = JSON.parse((await downloaded(page, 'Save JSON')).data.toString('utf8'));
  expect(fewer.columns).toHaveLength(all.columns.length - 1);
  expect(fewer.rows).toHaveLength(all.rows.length);
});

test('the overhead saves as PNG, JPG and an animated GIF', async ({ page }) => {
  await exportDialog(page).getByRole('button', { name: 'Overhead image' }).click();

  const png = await downloaded(page, 'Save PNG');
  expect(png.name).toBe('SC14_kitchen-night_overhead.png');
  expect(png.data.subarray(1, 4).toString('latin1')).toBe('PNG');

  const jpg = await downloaded(page, 'Save JPG');
  expect(jpg.name).toBe('SC14_kitchen-night_overhead.jpg');
  expect([...jpg.data.subarray(0, 2)]).toEqual([0xff, 0xd8]);

  await exportDialog(page).getByRole('combobox', { name: 'GIF width' }).selectOption('600');
  const gif = await downloaded(page, 'Save GIF');
  expect(gif.name).toBe('SC14_kitchen-night_overhead.gif');
  expect(gif.data.subarray(0, 6).toString('latin1')).toBe('GIF89a');
});
