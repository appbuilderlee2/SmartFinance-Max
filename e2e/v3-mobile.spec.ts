import {test,expect} from '@playwright/test';
for(const theme of ['light','dark'] as const){
 test('3.0 '+theme+' main screens, editors and sheets fit phones',async({page},info)=>{
  test.skip(info.project.name!=='mobile-chromium');
  test.setTimeout(90000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{localStorage.setItem('smartfinance_themecolor','applefluid-system');localStorage.setItem('smartfinance_has_onboarded','true')});
  await page.emulateMedia({colorScheme:theme});
  for(const width of [430,320]){
   await page.setViewportSize({width,height:width===430?932:720});
   const check=async(name:string)=>{
    await expect(page.locator('html')).toHaveClass(new RegExp('theme-applefluid-'+theme));
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:name}).toBeLessThanOrEqual(1);
    if(process.env.V3_CAPTURE)await page.screenshot({animations:'disabled',path:process.env.V3_CAPTURE+'/'+theme+width+name+'.png'});
   };
   for(const [route,selector] of [['add','.sf-entry-amount'],['calendar','.sf-calendar-grid'],['savings','[data-testid=wallet-section-savings]'],['cards','.sf-credit-summary'],['passes','.sf-wallet-cards'],['settings','.sf-settings-search'],['records','.sf-records-page'],['reports','.sf-reports-page'],['settings/tags','h1,h2'],['budget','h1,h2'],['subscriptions','.sf-sub-manager'],['add-subscription','.sf-service-picker']]){
    await page.goto('/#/'+route);
    await expect(page.locator(selector).first()).toBeVisible();
    await check(route.replace('/','-'));
    if(route==='add'){
     await page.getByLabel('輸入金額').click();
     await page.locator('.sf-number-grid').getByRole('button',{name:'3',exact:true}).click();
     await expect(page.locator('.sf-key-display')).toContainText('3');
     await check('keypad');
     await page.getByLabel('完成輸入').click();
    }
    if(route==='savings'){
     await page.getByText('＋ 新增戶口').click();
     await expect(page.getByRole('dialog')).toBeVisible();
     await check('sheet');
     await page.getByLabel('關閉面板').click();
    }
   }
  }
  expect(errors).toEqual([]);
 });
}

test('3.0 theme preserves mode and leaves space for all six tabs and save', async ({page})=>{
 await page.goto('/#/settings');
 await page.getByPlaceholder(/搜尋設定/).fill('主題');
 await page.getByRole('button',{name:'深色',exact:true}).click();
 await page.getByRole('button',{name:'SmartFinance 3.0',exact:true}).click();
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-sf-theme','sf3-dark');
 await page.addStyleTag({content:'html{--sf-safe-bottom:34px;--sf-safe-top:59px}'});
 for(const mode of ['dark','light','system']){
  await page.goto('/#/settings');
  await page.getByPlaceholder(/搜尋設定/).fill('主題');
  await page.getByRole('button',{name:mode==='dark'?'深色':mode==='light'?'淺色':'跟隨系統',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-sf-theme','sf3-'+mode);
  await page.goto('/#/add');
  await expect(page.locator('.sf-entry-scroll')).toBeVisible();
  for(const width of [320,390,430]){
   await page.setViewportSize({width,height:width===320?640:932});
   await expect.poll(async()=>page.evaluate(()=>{
    const rect=(s:string)=>document.querySelector(s)!.getBoundingClientRect();
    const bar=rect('.sf-tabbar'), save=rect('.sf-entry-save');
    return bar.left>=0 && Math.abs(innerWidth-bar.right-bar.left)<1 && save.bottom<=bar.top &&
     rect('.sf-entry-scroll').bottom<=save.top && rect('.sf-entry-scroll').height>100;
   })).toBe(true);
  }
 }
});
