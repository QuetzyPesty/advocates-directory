// Smoke tests for the shared static export (dist/index.html).
//
// The export is one self-contained file with an embedded dataset, hash routing
// and a canvas force layout. Everything here asserts on the DOM and on the
// embedded payload — never on pixels — and one context is shared across the
// file, since none of these tests mutate durable state.
import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'parallel' });

const consoleErrors = page => {
  const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(String(e)));
  return errors;
};

const dataset = page => page.evaluate(() =>
  JSON.parse(document.getElementById('dataset').textContent));

test('loads with no console errors and renders the hub', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto('/index.html');
  await expect(page.locator('#app')).toContainText('A structured record of the Bar');
  await expect(page.locator('#app')).toContainText('people');
  expect(errors).toEqual([]);
});

test('the payload carries no private notes and no contact details', async ({ page }) => {
  await page.goto('/index.html');
  const d = await dataset(page);
  // The privacy boundary the whole export rests on. Chamber addresses, phone
  // numbers and emails are is_public:false and must never reach a shared file.
  expect(d.people.filter(p => (p.notes || []).length)).toHaveLength(0);
  expect(d.people.reduce((n, p) => n + (p.contacts || []).length, 0)).toBe(0);
});

test('every browse dimension opens and lists values', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto('/index.html');
  const dims = await page.evaluate(() =>
    [...document.querySelectorAll('a[href^="#/browse/"]')].map(a => a.getAttribute('href')));
  expect(dims.length).toBeGreaterThan(5);
  for (const href of dims) {
    await page.goto('/index.html' + href);
    await expect(page.locator('#app')).toContainText(/values in use/i);
  }
  expect(errors).toEqual([]);
});

test('a profile renders the person and their firm', async ({ page }) => {
  await page.goto('/index.html');
  const who = await page.evaluate(() => {
    const d = JSON.parse(document.getElementById('dataset').textContent);
    const p = d.people.find(x => x.affiliations?.length);
    return { slug: p.slug, name: p.name, firm: p.affiliations[0].name };
  });
  await page.goto(`/index.html#/person/${who.slug}`);
  // Not "Network": that link only exists for someone with relationships, and
  // since co-appearance edges need two shared matters most partners have none.
  await expect(page.locator('#app')).toContainText(who.name);
  await expect(page.locator('#app')).toContainText(who.firm);
});

test('the firm browse dimension filters the list', async ({ page }) => {
  await page.goto('/index.html#/browse/chamber');
  const firm = await page.evaluate(() =>
    document.querySelector('a[href^="#/list?chamber="]')?.getAttribute('href'));
  expect(firm).toBeTruthy();
  await page.goto('/index.html' + firm);
  await expect(page.locator('a[href^="#/person/"]').first()).toBeVisible();
});

test('the force layout keeps running after the profile re-renders the DOM', async ({ page }) => {
  // Regression: the views rebuild #app with innerHTML. A graph started before
  // a re-render must not be left ticking against a detached canvas, and the
  // graph mounted after it must actually animate. This is the class of bug
  // where the page looks right and is frozen.
  const errors = consoleErrors(page);
  await page.goto('/index.html');
  const slug = await page.evaluate(() => {
    const d = JSON.parse(document.getElementById('dataset').textContent);
    const linked = new Set(d.relationships.flatMap(r => [r.from, r.to]));
    return [...linked][0];
  });
  await page.goto(`/index.html#/net/${slug}`);
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await expect.poll(async () => page.evaluate(() => {
    const c = document.querySelector('canvas');
    return c ? c.width : 0;
  }), { timeout: 5000 }).toBeGreaterThan(0);

  const frame = () => page.evaluate(() => {
    const c = document.querySelector('canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 997) sum += d[i];
    return sum;
  });
  const first = await frame();
  expect(first).toBeGreaterThan(0);                 // something is drawn
  await expect.poll(frame, { timeout: 6000 }).not.toBe(first);   // and it moves
  expect(errors).toEqual([]);
});

test('hash routing survives a reload', async ({ page }) => {
  await page.goto('/index.html#/browse/chamber');
  await expect(page.locator('#app')).toContainText(/By chamber or firm/i);
  await page.reload();
  await expect(page.locator('#app')).toContainText(/By chamber or firm/i);
});

// SPEC 6, 9: the two sides are separate, and bare entries stay out until asked for.
test('litigator and transactional sections are distinct and paged', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto('/index.html');
  for (const [label, badge] of [['Litigators', 'litigation'], ['Transactional', 'transactional']]) {
    await page.getByRole('navigation').getByRole('link', { name: label, exact: true }).click();
    await expect(page.locator('.card').first()).toBeVisible();
    expect(await page.locator('.card').count()).toBe(60);
    await expect(page.locator(`.card:not(.is-${badge})`)).toHaveCount(0);
  }
  await page.locator('[data-more]').click();
  await expect(page.locator('.card')).toHaveCount(120);
  expect(errors).toEqual([]);
});

test('bare entries are hidden by default', async ({ page }) => {
  await page.goto('/index.html#/list');
  const count = async () => Number(await page.locator('.count strong').textContent());
  const before = await count();
  await page.locator('[data-bare]').check();
  await expect.poll(count).toBeGreaterThan(before);
});

test('the NLS section is reachable from the top navigation', async ({ page }) => {
  await page.goto('/index.html');
  await page.getByRole('navigation').getByRole('link', { name: 'NLS alumni' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'NLS alumni' })).toBeVisible();
  const d = await dataset(page);
  await expect(page.locator('.card')).toHaveCount(d.people.filter(p => p.nls).length);
});

// SPEC 4: the activity score is never published.
test('the payload carries no activity score', async ({ page }) => {
  await page.goto('/index.html');
  expect(JSON.stringify(await dataset(page))).not.toMatch(/window_days|"activity"|"score"|value_inr/);
});

// SPEC 11: the deceased are hidden until asked for, but keep their relationships.
test('deceased people are hidden by default', async ({ page }) => {
  await page.goto('/index.html#/list');
  await page.locator('[data-bare]').check();
  const count = async () => Number(await page.locator('.count strong').textContent());
  const before = await count();
  const d = await dataset(page);
  expect(d.people.some(p => p.status === 'deceased')).toBe(true);
  await page.locator('[data-deceased]').check();
  await expect.poll(count).toBeGreaterThan(before);
});

// SPEC 9: nobody is on both sides. SPEC 12: no placeholder records.
test('sides are exclusive and placeholders are gone', async ({ page }) => {
  await page.goto('/index.html');
  const d = await dataset(page);
  expect(d.people.filter(p => p.sides.length > 1)).toHaveLength(0);
  expect(d.people.filter(p => /no name/i.test(p.name))).toHaveLength(0);
});

// SPEC 13: the best-connected person still gets a readable network.
test('the network is capped and its controls work', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto('/index.html');
  const d = await dataset(page);
  const degree = {};
  for (const r of d.relationships) for (const s of [r.from, r.to]) degree[s] = (degree[s] || 0) + 1;
  const [hub] = Object.entries(degree).sort((a, b) => b[1] - a[1])[0];
  await page.goto(`/index.html#/net/${hub}`);
  const shown = async () => Number(await page.locator('[data-netcount]').textContent());
  expect(await shown()).toBeLessThanOrEqual(40);
  await page.locator('[data-depth]').selectOption('2');
  expect(await shown()).toBeLessThanOrEqual(40);
  await page.locator('[data-cocounsel]').uncheck();
  await expect(page.locator('canvas')).toBeVisible();
  expect(errors).toEqual([]);
});

// SPEC 14-17: approach and chambers views.
test('the approach view groups people and filters by field', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto('/index.html');
  await page.getByRole('navigation').getByRole('link', { name: 'Who to approach' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Who to approach' })).toBeVisible();
  await expect(page.locator('.cards .card').first()).toBeVisible();
  const before = await page.locator('.cards .card').count();
  await page.locator('[data-approach] select[name="area"]').selectOption({ index: 1 });
  await expect(page).toHaveURL(/area=/);
  await expect(page.locator('.cards .card, .empty').first()).toBeVisible();
  expect(before).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('the chambers guide is sorted by listings and each chamber has a page', async ({ page }) => {
  const errors = consoleErrors(page);
  await page.goto('/index.html#/chambers');
  const counts = await page.locator('table.chambers tbody tr td:nth-child(2)').allTextContents();
  expect(counts.length).toBeGreaterThan(10);
  const nums = counts.map(Number);
  expect(nums).toEqual([...nums].sort((a, b) => b - a));
  await page.locator('table.chambers tbody a').first().click();
  await expect(page.locator('#app')).toContainText('does not say the matter was reached');
  expect(errors).toEqual([]);
});

test('no individual activity figures are published', async ({ page }) => {
  await page.goto('/index.html');
  const d = await dataset(page);
  for (const p of d.people) expect(Object.keys(p)).not.toContain('listings');
});
