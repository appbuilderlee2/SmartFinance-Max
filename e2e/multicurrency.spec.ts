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

test('move bank cards without splitting currency groups',async({page})=>{
 await page.goto('/#/wallet');
 for(const name of ['ANZ Plus','ING Australia','Wise']){
  await page.getByText('＋ 新增戶口').click();
  await page.getByLabel('銀行範本').selectOption({label:name});
  await page.getByLabel('起始結餘',{exact:true}).fill('3100');
  await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
 }
 await page.getByText('＋ 新增幣別').click();
 await page.getByLabel('戶口幣別').selectOption('HKD');
 await page.getByRole('dialog').getByRole('button',{name:'儲存',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByText('返回儲蓄戶口').click();
 await page.getByRole('button',{name:'儲蓄',exact:true}).click();
 const names=page.locator('.bank-main b');
 await expect(names).toHaveText(['ANZ Plus','ING Australia','Wise']);
 await page.locator('.bank-deck').scrollIntoViewIfNeeded();
 const handle=page.locator('.bank-grab');
 const a=(await handle.nth(2).boundingBox())!,b=(await handle.nth(1).boundingBox())!;
 await page.mouse.move(a.x+20,a.y+10);
 await page.mouse.down();
 await page.mouse.move(b.x+20,b.y+10,{steps:8});
 await page.mouse.up();
 await expect(names).toHaveText(['ANZ Plus','Wise','ING Australia']);
 await page.getByRole('button',{name:'顯示列表'}).click();
 await page.getByRole('button',{name:'上移第 2 個戶口'}).click();
 await expect(names).toHaveText(['Wise','ANZ Plus','ING Australia']);
 await page.reload();
 await expect(names).toHaveText(['Wise','ANZ Plus','ING Australia']);
 await page.locator('.bank-main').first().click();
 await expect(page.locator('.bank-money')).toHaveCount(2);
});
