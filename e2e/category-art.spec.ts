import { test, expect } from '@playwright/test';

test('category miniatures match bilingual labels and can revert to stored icons',async({page})=>{
  const names = ['入油','定期支出','帳單','餐飲','醫療','House Bill','electricity bill','個人','internet bill','車保養維修','water bill','Gas','泊車','交通','購物','娛樂','私教','利息收入','工作','其他','City Triathlon Club','Uber Eat','自訂'];
  await page.addInitScript(labels=>{
    localStorage.setItem('smartfinance_themecolor','sf3-dark');
    localStorage.setItem('smartfinance_categories',JSON.stringify(labels.map((name,i)=>({
      name,id:'c'+i,type:i<16?'EXPENSE':'INCOME',color:'bg-blue-500',icon:'emoji:⭐'
    }))));
  },names);
  await page.setViewportSize({width:430,height:932});
  await page.goto('/#/add');
  const art=page.locator('.sf-category-art');
  await expect(art).toHaveCount(16);
  if(process.env.V3_CAPTURE) await page.screenshot({path:process.env.V3_CAPTURE+'/expense.png'});
  await page.getByRole('button',{name:'收入',exact:true}).click();
  await expect(art).toHaveCount(6);
  await expect(page.locator('.sf-category-grid button').filter({hasText:'自訂'})).toContainText('⭐');
  if(process.env.V3_CAPTURE) await page.screenshot({path:process.env.V3_CAPTURE+'/income.png'});
  await page.setViewportSize({width:320,height:680});
  expect(await page.locator('.sf-category-grid').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
  await page.getByRole('button',{name:'用原圖示'}).click();
  await expect(art).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button',{name:'用新圖示'})).toBeVisible();
});

test('existing calendar entries share artwork with details and respect the original icon setting',async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem('smartfinance_categories',JSON.stringify([
      {id:'coach',name:'私教',icon:'emoji:🏊',color:'bg-blue-500',type:'INCOME'},
      {id:'fuel',name:'入油',icon:'emoji:⛽',color:'bg-yellow-500',type:'EXPENSE'}
    ]));
    localStorage.setItem('smartfinance_transactions',JSON.stringify(['coach','fuel'].map((id,i)=>({
      id,categoryId:id,type:i?'EXPENSE':'INCOME',amount:10+i,date:new Date().toISOString(),currency:'HKD',note:''
    }))));
  });
  await page.goto('/#/calendar');
  const art=page.locator('.sf-category-art');
  await expect(art).toHaveCount(2);
  const coach=page.getByText('私教',{exact:true});
  const swimmer=await coach.locator('..').locator('svg.sf-category-art').innerHTML();
  await coach.click();
  await expect(page).toHaveURL(/view\/coach/);
  await expect(art).toHaveCount(1);
  expect(await art.innerHTML()).toBe(swimmer);
  await page.goto('/#/edit/coach');
  await expect(art.first()).toBeVisible();
  await page.goto('/#/records');
  await expect(art).toHaveCount(2);
  await page.goto('/#/add');
  await page.getByRole('button',{name:'用原圖示'}).click();
  await page.goto('/#/calendar');
  await expect(coach).toBeVisible();
  await expect(art).toHaveCount(0);
  await expect(page.getByText('🏊',{exact:true})).toBeVisible();
});
