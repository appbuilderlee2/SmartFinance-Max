import { test, expect } from '@playwright/test';

test('main titles share a baseline across tabs and safe areas', async ({page}) => {
  test.setTimeout(90000);
  for (const [width, theme] of [[320,'applefluid-light'],[430,'sf3-dark'],[390,'sf3-light']] as const) {
    await page.setViewportSize({width,height:850});
    await page.goto('/#/add');
    await page.evaluate(t=>localStorage.setItem('smartfinance_themecolor', t),theme);
    await page.reload();
    await page.addStyleTag({content:':root{--sf-safe-top:59px!important;--sf-safe-bottom:34px!important}'});
    let baseline: number | undefined;
    for (const [route,title] of [['add','記帳'],['calendar','月曆'],['savings','儲蓄'],['cards','信用卡'],['passes','錢包'],['settings','設定']]) {
      await page.goto('/#/'+route);
      const label=page.locator('h1,h2').filter({hasText:new RegExp('^'+title+'$')}).first();
      await expect(label).toBeVisible();
      const [x,y]=await label.evaluate(el=>{
        const range=document.createRange();
        range.selectNodeContents(el);
        const box=range.getBoundingClientRect();
        return [box.x, Math.round(box.y+box.height/2)];
      });
      expect.soft(x,route).toBe(16);
      baseline ??= y;
      expect.soft(y,route).toBe(baseline);
      expect.soft(Math.abs(y-95),route+' '+y).toBeLessThanOrEqual(2);
    }
  }
});

test('income and expense keypad evaluates, corrects and applies amounts',async({page})=>{
  await page.goto('/#/add');
  const amount=page.getByLabel('輸入金額');
  await expect(amount).toHaveCSS('background-image',/162, 28, 57/);
  await page.getByRole('button',{name:'收入',exact:true}).click();
  await expect(amount).toHaveCSS('background-image',/8, 100, 68/);
  await amount.click();
  const dialog=page.getByRole('dialog',{name:'金額鍵盤'});
  const tap=(name:string)=>dialog.getByRole('button',{name,exact:true}).click();
  for(const key of '3+4×2−1=') await tap(key);
  await expect(dialog.locator('.sf-key-display')).toContainText('10');
  for(const key of '÷0=') await tap(key);
  await expect(dialog.getByRole('alert')).toContainText('不能除以零');
  await tap('刪除一位');
  await tap('4');
  await tap('完成輸入');
  await expect(amount).toContainText('2.5');
});
