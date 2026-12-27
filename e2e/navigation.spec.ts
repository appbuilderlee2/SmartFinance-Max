import { test, expect } from '@playwright/test';

test('add transaction uses the same six-item navigation as calendar', async ({ page }) => {
  await page.goto('/#/calendar');
  const nav = page.getByRole('navigation', { name: '主要導航' });
  await expect(nav.getByRole('button')).toHaveText(['記帳', '儲蓄', '月曆', '信用卡', '錢包', '設定']);
  await nav.getByRole('button', { name: '記帳', exact: true }).click();
  await expect(page.getByRole('heading', { name: '新增帳目' })).toBeVisible();
  await expect(nav.getByRole('button')).toHaveText(['記帳', '儲蓄', '月曆', '信用卡', '錢包', '設定']);
  await expect(nav.getByRole('button', { name: '記帳', exact: true })).toHaveAttribute('aria-current', 'page');
  const action = page.getByTestId('navigation-action');
  await expect(action.getByRole('button', { name: '儲存', exact: true })).toBeVisible();
  const actionBox = await action.boundingBox(), navBox = await nav.boundingBox();
  expect(actionBox).not.toBeNull(); expect(navBox).not.toBeNull();
  expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(navBox!.y);
  await nav.getByRole('button', { name: '信用卡', exact: true }).click();
  await expect(page).toHaveURL(/#\/cards$/);
  await expect(nav.getByRole('button', { name: '信用卡', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('credit card rename persists without duplicating the card', async ({page})=>{
 await page.goto('/#/cards');
 await page.getByRole('button',{name:'新增第一張信用卡'}).click();
 const dialog=page.getByRole('dialog');
 const name=dialog.getByPlaceholder('例如: 渣打 Simply Cash');
 await name.fill('測試信用卡');
 await dialog.getByRole('button',{name:'新增',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await page.locator('.sf-credit-card-row').filter({hasText:'測試信用卡'}).click();
 await page.locator('.sf-credit-header').getByRole('button',{name:'編輯卡片'}).click();
 await expect(name).toHaveValue('測試信用卡');
 await name.fill('  旅行信用卡  ');
 await dialog.getByRole('button',{name:'儲存變更'}).click();
 await expect(dialog).toHaveCount(0);
 await page.goto('/#/cards');
 await page.reload();
 const rows=page.locator('.sf-credit-card-row');
 await expect(rows).toHaveCount(1);
 await expect(rows.getByText('旅行信用卡',{exact:true})).toHaveJSProperty('textContent','旅行信用卡');
});

test('savings and passes have distinct home screens and overview is in settings',async({page})=>{
 await page.goto('/#/add');
 const nav=page.getByRole('navigation',{name:'主要導航'});
 const tab=(name:string)=>nav.getByRole('button',{name,exact:true});
 await tab('儲蓄').click();
 await expect(page.getByTestId('wallet-section-savings')).toBeVisible();
 await expect(page.getByTestId('wallet-section-cards')).toHaveCount(0);
 await tab('錢包').click();
 await expect(page.getByTestId('wallet-section-cards')).toBeVisible();
 await expect(page.getByTestId('wallet-section-subscriptions')).toBeVisible();
 await expect(page.getByTestId('wallet-section-savings')).toHaveCount(0);
 await page.getByLabel('調整錢包區塊順序').click();
 await expect(page.locator('.sf-wallet-order-row')).toHaveCount(2);
 await page.getByLabel('上移卡券').click();
 await expect(page.locator('.sf-wallet-order-row strong')).toHaveText(['卡券','訂閱與定期項目']);
 await page.reload();
 await tab('設定').click();
 await page.getByRole('button',{name:'總覽',exact:true}).click();
 await expect(page.getByRole('heading',{name:'總覽',exact:true})).toBeVisible();
});
