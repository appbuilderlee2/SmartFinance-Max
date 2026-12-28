import {test,expect} from '@playwright/test';
test('AUD home shows HKD and AUD bills before opening a card',async({page})=>{
 await page.addInitScript(()=>{
  localStorage.setItem('smartfinance_currency','AUD');
  localStorage.setItem('smartfinance_themecolor','sf3-dark');
  localStorage.setItem('smartfinance_creditcards',JSON.stringify(['HSBC Red Credit Card','Mox'].map((name,i)=>({
   id:'test'+i,name,annualFee:0,rewardCategories:[],currency:i?'AUD':'HKD'
  }))));
  localStorage.setItem('smartfinance_creditcard_cycles',JSON.stringify([1200.45,32,5,undefined,888].map((amountDue,i)=>({
   id:'bill'+i,cardId:i===1?'test1':'test0',currency:i===1?'AUD':'HKD',year:2026,month0:i,yearMonth:'2026-0'+(i+1),
   statementDate:'2026-0'+(i+1)+'-19',dueDate:'2026-0'+(i+2)+'-12',amountDue,status:i===4?'closed':'open'
  }))));
 });
 await page.setViewportSize({width:390,height:844});
 await page.goto('/#/cards');
 const rows=page.locator('.sf-open-bill'), summary=page.locator('.sf-credit-summary');
 await expect(rows).toHaveCount(4);
 await expect(summary).toContainText(/HKD\s*1,205.45/);
 await expect(summary).toContainText(/AUD\s*32.00/);
 await expect(rows.first()).toContainText(/HKD\s*1,200.45/);
 await expect(rows.first()).toContainText('繳款 2/12');
 await expect(rows.last()).toContainText('未輸入金額');
 if(process.env.V3_CAPTURE) await page.screenshot({path:'/tmp/cc307.png',scale:'css'});
 await page.setViewportSize({width:320,height:710});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
 await page.getByLabel('信用卡幣別').selectOption('AUD');
 await expect(rows).toHaveCount(1);
 await expect(summary).not.toContainText('HKD');
 await page.getByLabel('信用卡幣別').selectOption('all');
 await rows.first().click();
 await expect(page).toHaveURL(/cycle=bill0/);
});
