import { test as base, expect } from '@playwright/test';

// Third-party requests are blocked so results do not depend on the network.
// Every test also fails on an uncaught error in the page.
const test = base.extend({
  page: async ({ page }, runTest) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route((url) => url.hostname !== 'localhost', (route) => route.abort());
    await runTest(page);
    expect(errors).toEqual([]);
  },
});

test('pet window loads its avatar', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('#avatar-host > *').first()).toBeAttached();
});

test('gallery renders a tile per skin', async ({ page }) => {
  await page.goto('/gallery.html');
  await expect.poll(() => page.locator('#bento .tile').count()).toBeGreaterThan(1);
});
