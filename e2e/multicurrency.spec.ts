import {test,expect} from '@playwright/test';
test('Wise currency balances and memo survive reload',async({page})=>{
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
 await page.reload();
 await page.getByRole('button',{name:/Wise.*HKD.*旅行基金/}).click();
 await expect(page.locator('.ac-account strong')).toContainText('510');
 await page.getByRole('button',{name:'AUD',exact:true}).click();
 await expect(page.locator('.ac-account strong')).toContainText('320');
 await expect(page.locator('.ac-account img')).toHaveJSProperty('complete',true);
});
