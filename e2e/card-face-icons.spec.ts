import { test, expect } from '@playwright/test';

test('card faces render for all seven cards (fake data)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('smartfinance_has_onboarded', 'true');
    const names = ['HSBC Red Credit Card', 'Visa Signature', 'Inmotion', 'AE Explorer', 'Red Card', 'MMpower', 'Mox'];
    localStorage.setItem('smartfinance_creditcards', JSON.stringify(names.map((name, i) => ({
      id: 'card_fake_' + i, name, annualFee: 0, cashbackType: '', expiryDate: '',
      rewardCategories: [], currency: 'HKD', dueDay: [14, 1, 10, 11, 12, 14, 29][i],
      dueInNextMonth: true, remindStatement: true, remindDue: true,
    }))));
  });
  await page.goto('/#/cards');
  await expect(page.locator('img.sf-credit-face-large')).toBeVisible();
  const faces = page.locator('img.sf-credit-face:not(.sf-credit-face-large)');
  await expect(faces).toHaveCount(7);
  for (const name of ['HSBC Red Credit Card', 'Visa Signature', 'Inmotion', 'AE Explorer', 'Red Card', 'MMpower', 'Mox']) {
    await expect(page.getByText(name, { exact: false }).first()).toBeVisible();
  }
  await page.screenshot({ path: '/tmp/card-faces-overview.png', fullPage: true });
  await page.goto('/#/cards?tab=manage');
  await expect(page.locator('.sf-card-manager img')).toHaveCount(7);
  await page.screenshot({ path: '/tmp/card-faces-manage.png', fullPage: true });
});

test('stale custom imageUrl falls back to embedded red card face (fake data)', async ({ page }) => {
  await page.route('**/images/cards/dahsing-myauto.png', route => route.fulfill({ status: 404, body: 'not found' }));
  await page.addInitScript(() => {
    localStorage.setItem('smartfinance_has_onboarded', 'true');
    localStorage.setItem('smartfinance_creditcards', JSON.stringify([{
      id: 'card_fake_red', name: 'HSBC Red Credit Card', annualFee: 0, cashbackType: '', expiryDate: '',
      rewardCategories: [], currency: 'HKD', dueDay: 14, dueInNextMonth: true,
      remindStatement: true, remindDue: true, imageUrl: '/images/cards/dahsing-myauto.png',
    }]));
  });
  await page.goto('/#/cards');
  const faces = page.locator('img[alt="HSBC Red Credit Card"]');
  await expect(faces.first()).toBeVisible();
  // Every rendered copy (hero + row) must end up on the embedded data URI
  // with real pixels, never the 404 custom path / broken-image glyph.
  await expect.poll(async () => faces.evaluateAll(imgs =>
    imgs.map(img => ({ src: (img as HTMLImageElement).src.slice(0, 22), w: (img as HTMLImageElement).naturalWidth }))))
    .toEqual(expect.arrayContaining([{ src: 'data:image/jpeg;base64', w: expect.any(Number) }]));
  const states = await faces.evaluateAll(imgs =>
    imgs.map(img => ({ src: (img as HTMLImageElement).src, w: (img as HTMLImageElement).naturalWidth })));
  expect(states.length).toBeGreaterThan(0);
  for (const state of states) {
    expect(state.src.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(state.w).toBeGreaterThan(0);
  }
  await page.screenshot({ path: '/tmp/card-face-red-fallback.png', fullPage: true });
});
