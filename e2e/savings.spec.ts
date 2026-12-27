import {test,expect} from '@playwright/test';
test('savings deposits and interest persist without counting deposits as income',async({page})=>{
 await page.goto('/#/wallet');
 await page.getByRole('button',{name:'新增第一個儲蓄戶口'}).click();
 await page.getByLabel('戶口名稱').fill('銀行儲蓄');await page.getByLabel('戶口幣別').selectOption('AUD');await page.getByLabel('起始結餘',{exact:true}).fill('5000');await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'存入',exact:true}).click();await page.getByLabel('金額',{exact:true}).fill('500');await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'利息',exact:true}).click();await page.getByLabel('金額',{exact:true}).fill('20');await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('A$ 5,520',{exact:true})).toBeVisible();await page.reload();await page.getByRole('button',{name:/銀行儲蓄/}).click();await expect(page.getByText('A$ 5,520',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'編輯戶口'}).click();
 await expect(page.getByLabel('戶口幣別')).toBeDisabled();
 await expect(page.getByLabel('起始結餘',{exact:true})).toBeDisabled();
 await page.getByLabel('戶口名稱').fill('   ');
 const save=page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true});
 await save.click();
 await expect(page.getByRole('alert')).toContainText('請輸入戶口名稱');
 await page.getByLabel('戶口名稱').fill('  旅行基金  ');
 await save.click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'旅行基金'})).toBeVisible();
 await page.reload();
 await expect(page.getByRole('button',{name:/銀行儲蓄/})).toHaveCount(0);
 await page.getByRole('button',{name:/旅行基金/}).click();
 await expect(page.getByText('A$ 5,520',{exact:true})).toBeVisible();
 await expect(page.getByText('今年利息 A$ 20')).toBeVisible();
 await page.getByRole('button',{name:'提取',exact:true}).click();await page.getByLabel('金額',{exact:true}).fill('6000');await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();await expect(page.getByRole('alert')).toContainText('餘額不足');
});

test('correct opening balance and currency before the first entry', async ({page})=>{
 await page.goto('/#/wallet');
 await page.getByRole('button',{name:'新增第一個儲蓄戶口'}).click();
 const save=page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true});
 await page.getByLabel('戶口名稱').fill('假期');
 await page.getByLabel('戶口幣別').selectOption('HKD');
 await page.getByLabel('起始結餘',{exact:true}).fill('10');
 await save.click();
 await page.getByRole('button',{name:'編輯戶口'}).click();
 await expect(page.getByLabel('戶口名稱')).toHaveValue('假期');
 await page.getByLabel('戶口幣別').selectOption('AUD');
 await page.getByLabel('起始結餘',{exact:true}).fill('150');
 await save.click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByTestId('wallet-section-savings').locator('strong')).toHaveText('A$ 150');
 await page.reload();
 await expect(page.getByRole('button',{name:/假期/})).toContainText('AUD');
});

test('withdrawal amount and note stay editable right after editing the account', async ({page})=>{
 await page.goto('/#/wallet');
 await page.getByRole('button',{name:'新增第一個儲蓄戶口'}).click();
 await page.getByLabel('戶口名稱').fill('銀行儲蓄');await page.getByLabel('戶口幣別').selectOption('AUD');await page.getByLabel('起始結餘',{exact:true}).fill('5000');await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'存入',exact:true}).click();await page.getByLabel('金額',{exact:true}).fill('500');await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 // Edit the account (opening balance locked by history), save, then add a
 // withdrawal immediately without reloading (reported 2026-12-27).
 await page.getByRole('button',{name:'編輯戶口'}).click();
 await expect(page.getByLabel('起始結餘',{exact:true})).toBeDisabled();
 await page.getByLabel('戶口名稱').fill('旅行基金');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'提取',exact:true}).click();
 const amount=page.getByLabel('金額',{exact:true});
 const note=page.getByLabel('備註',{exact:true});
 await expect(amount).toBeEnabled();await expect(note).toBeEnabled();
 await amount.click();await amount.pressSequentially('123');
 await note.click();await note.pressSequentially('測試提取');
 await expect(amount).toHaveValue('123');await expect(note).toHaveValue('測試提取');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('A$ 5,377',{exact:true})).toBeVisible();
 await expect(page.getByText(/測試提取/)).toBeVisible();
 // Sibling flow: edit again, then a deposit must also stay editable.
 await page.getByRole('button',{name:'編輯戶口'}).click();
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'存入',exact:true}).click();
 await expect(page.getByLabel('金額',{exact:true})).toBeEnabled();
 await page.getByLabel('金額',{exact:true}).pressSequentially('23');
 await page.getByLabel('備註',{exact:true}).pressSequentially('測試存入');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('A$ 5,400',{exact:true})).toBeVisible();
});

test('savings records can be edited and deleted from the history list', async ({page})=>{
 await page.goto('/#/wallet');
 await page.getByRole('button',{name:'新增第一個儲蓄戶口'}).click();
 await page.getByLabel('戶口名稱').fill('銀行儲蓄');await page.getByLabel('戶口幣別').selectOption('AUD');await page.getByLabel('起始結餘',{exact:true}).fill('5000');await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'提取',exact:true}).click();
 await page.getByLabel('金額',{exact:true}).fill('123');await page.getByLabel('備註',{exact:true}).fill('舊備註');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('A$ 4,877',{exact:true})).toBeVisible();
 // The withdrawal row must have an edit button (reported 2026-12-27).
 await page.getByRole('button',{name:'編輯',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('編輯提取紀錄');
 await expect(page.getByLabel('金額',{exact:true})).toHaveValue('123');
 await expect(page.getByLabel('備註',{exact:true})).toHaveValue('舊備註');
 await page.getByLabel('金額',{exact:true}).fill('200');
 await page.getByLabel('備註',{exact:true}).fill('新備註');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('A$ 4,800',{exact:true})).toBeVisible();
 await expect(page.getByText(/新備註/)).toBeVisible();
 await page.reload();await page.getByRole('button',{name:/銀行儲蓄/}).click();
 await expect(page.getByText('A$ 4,800',{exact:true})).toBeVisible();
 // Interest edit syncs the linked income record and totals.
 await page.getByRole('button',{name:'利息',exact:true}).click();
 await page.getByLabel('金額',{exact:true}).fill('20');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByText('今年利息 A$ 20')).toBeVisible();
 const interestRow=page.locator('.sf-wallet-history',{hasText:'利息'});
 await interestRow.getByRole('button',{name:'編輯',exact:true}).click();
 await page.getByLabel('金額',{exact:true}).fill('35');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('今年利息 A$ 35')).toBeVisible();
 await expect(page.getByText('A$ 4,835',{exact:true})).toBeVisible();
 // Delete the withdrawal with confirmation; balance updates.
 const withdrawRow=page.locator('.sf-wallet-history',{hasText:'提取'});
 await withdrawRow.getByRole('button',{name:'編輯',exact:true}).click();
 await page.getByRole('button',{name:'刪除紀錄'}).click();
 await page.getByRole('button',{name:/確認刪除/}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByText('A$ 5,035',{exact:true})).toBeVisible();
});
