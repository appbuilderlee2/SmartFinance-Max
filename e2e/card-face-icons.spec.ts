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
