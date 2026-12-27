import {test,expect} from '@playwright/test';
test('Budget Direct is searchable',async({page})=>{
 await page.goto('/#/add-subscription');
 await page.getByRole('searchbox',{name:'搜尋服務'}).fill('Budget Direct');
 await page.getByRole('button',{name:'Budget Direct',exact:true}).click();
 await expect(page.getByLabel('訂閱名稱')).toHaveValue('Budget Direct');
});
test('cancel and confirm removal while retaining incoming funds in another account',async({page})=>{
 await page.goto('/#/wallet');
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 const save=()=>page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 for(const name of ['ANZ','Wise']){
  await button('＋ 新增戶口').click();
  await page.getByLabel('戶口名稱').fill(name);
  await page.getByLabel('起始結餘',{exact:true}).fill('100');
  await save();
  await expect(page.getByRole('dialog')).toHaveCount(0);
 }
 await button('轉帳').click();
 await page.getByLabel('轉入戶口').selectOption({index:1});
 await page.getByLabel('金額',{exact:true}).fill('20');
 await save();
 await button('編輯戶口').click();
 await button('刪除戶口').click();
 await page.getByRole('dialog').getByRole('button',{name:'取消',exact:true}).last().click();
 await button('刪除戶口').click();
 await button('確認刪除戶口').click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.reload();
 await page.getByRole('button',{name:/ANZ/}).click();
 await expect(page.locator('.ac-account strong')).toContainText('120');
 await expect(page.locator('.ac-account')).not.toContainText('Wise');
});
test('delete only the selected currency',async({page})=>{
 await page.goto('/#/wallet');
 await page.getByRole('button',{name:'新增第一個儲蓄戶口'}).click();
 await page.getByLabel('銀行範本').selectOption({label:'Wise'});
 await page.getByLabel('戶口備註').fill('旅行基金');
 const save=async(amount:string)=>{
 await page.getByLabel('起始結餘',{exact:true}).fill(amount);
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 };
 await save('320');
 await page.getByText('＋ 新增幣別').click();
 await expect(page.getByLabel('戶口幣別').locator('option[value=AUD]')).toHaveCount(0);
 await page.getByLabel('戶口幣別').selectOption('HKD');
 await save('510');
 await page.getByText('編輯戶口').click();
 await page.getByText('刪除戶口',{exact:true}).click();
 await page.getByText('確認刪除戶口',{exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.reload();
 await expect(page.getByRole('button',{name:/Wise.*AUD.*旅行基金/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Wise.*HKD/})).toHaveCount(0);
});
