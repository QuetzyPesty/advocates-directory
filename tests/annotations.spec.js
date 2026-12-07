// Your own notes and manual links (SPEC 18). Each test gets a fresh browser
// context, so localStorage starts empty.
import { test, expect } from '@playwright/test';

test('link a junior to a chamber by typing a name, and it persists', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/index.html#/person/raghuram-cadambi');
  const form = page.locator('[data-link-form]');
  await form.locator('input[name=q]').fill('ck nandakumar');
  await form.locator('[data-pick="ck-nandakumar"]').click();
  await form.locator('input[name=note]').fill('since 2015');
  await form.locator('button[type=submit]').click();
  await expect(page.locator('.rel-list')).toContainText('Junior in the chamber of');
  await expect(page.locator('.rel-list')).toContainText('CK Nandakumar');
  await expect(page.locator('.rel-mine')).toHaveCount(1);
  // the other side sees the inverse
  await page.goto('/index.html#/person/ck-nandakumar');
  await expect(page.locator('.rel-list')).toContainText('Raghuram Cadambi');
  // survives reload, shows in the network and on the summary page
  await page.reload();
  await expect(page.locator('.rel-list')).toContainText('Raghuram Cadambi');
  await page.goto('/index.html#/mine');
  await expect(page.locator('.mine-page')).toContainText('1 links');
  // and can be removed
  await page.locator('[data-unmine]').first().click();
  await expect(page.locator('.mine-page')).toContainText('0 links');
  expect(errors).toEqual([]);
});

test('add and delete a note; export carries the importer format', async ({ page }) => {
  await page.goto('/index.html#/person/raghuram-cadambi');
  const nf = page.locator('[data-note-form]');
  await nf.locator('select').selectOption('met');
  await nf.locator('textarea').fill('Met at the Bar Association dinner');
  await nf.locator('button').click();
  await expect(page.locator('.mine-panel .note-list')).toContainText('Met at the Bar Association dinner');
  const link = page.locator('[data-link-form]');
  await link.locator('input[name=q]').fill('rashmi nandakumar');
  await link.locator('[data-pick="rashmi-nandakumar"]').click();
  await link.locator('button[type=submit]').click();
  const file = await page.evaluate(() => JSON.parse(localStorage.getItem('advocates-annotations-v1')));
  expect(file.notes[0]).toMatchObject({ slug: 'raghuram-cadambi', kind: 'met' });
  expect(file.links[0]).toMatchObject({ from: 'raghuram-cadambi', to: 'rashmi-nandakumar', type: 'chamber_junior_of' });
  await page.locator('.mine-panel [data-unmine]').first().click();
  await expect(page.locator('.mine-panel .note-list')).toHaveCount(0);
});

test('a name that is not picked cannot be linked', async ({ page }) => {
  await page.goto('/index.html#/person/raghuram-cadambi');
  const form = page.locator('[data-link-form]');
  await form.locator('input[name=q]').fill('nandakumar');
  await form.locator('button[type=submit]').click();
  await expect(form.locator('[data-link-msg]')).toContainText('Pick a person');
});
