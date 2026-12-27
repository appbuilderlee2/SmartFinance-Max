import {test,expect} from '@playwright/test';
for(const [kind,choice,unit] of [['儲值卡','八達通','HKD'],['禮券','Bunnings','AUD'],['禮券','美心餅卡','HKD'],['儲值卡','Adelaide MetroCARD','AUD']]){
 test('wallet preset '+choice,async({page})=>{
 await page.goto('/#/wallet');
 await page.getByRole('button',{name:'新增錢包項目',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:new RegExp(kind)}).click();
 await page.getByLabel(kind+'範本').selectOption({label:choice});
 await expect(page.getByLabel('名稱',{exact:true})).toHaveValue(choice);
 await expect(page.getByLabel('幣別',{exact:true})).toHaveValue(unit);
 });
}
test('bank defaults',async({page})=>{
 await page.goto('/#/wallet');
 await page.getByRole('button',{name:'新增第一個儲蓄戶口'}).click();
 await page.getByLabel('銀行範本').selectOption({label:'BankSA'});
 await expect(page.getByLabel('戶口幣別')).toHaveValue('AUD');
 await page.goto('/#/cards');
 await page.getByRole('button',{name:'新增第一張信用卡'}).click();
 await page.getByLabel('銀行範本').selectOption({label:'恒生銀行'});
 await expect(page.getByLabel('卡片幣別',{exact:true})).toHaveValue('HKD');
});
