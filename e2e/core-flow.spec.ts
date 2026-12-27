import { expect, test } from '@playwright/test';

const resetAppData = async (page: import('@playwright/test').Page) => {
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: '已儲存' })).toBeVisible();
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('smartfinance-max');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction(['app-data', 'meta', 'transactions'], 'readwrite');
        transaction.objectStore('app-data').clear();
        transaction.objectStore('meta').clear();
        transaction.objectStore('transactions').clear();
        transaction.oncomplete = () => { database.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });
    localStorage.setItem('smartfinance_has_onboarded', 'true');
  });
  await page.reload();
};

const readIndexedDbJson = async <T,>(page: import('@playwright/test').Page, key: string): Promise<T> => {
  return page.evaluate(async (storageKey) => new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('smartfinance-max');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const request = storageKey === 'smartfinance_transactions'
        ? database.transaction('transactions', 'readonly').objectStore('transactions').getAll()
        : database.transaction('app-data', 'readonly').objectStore('app-data').get(storageKey);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        database.close();
        resolve((storageKey === 'smartfinance_transactions' ? request.result : JSON.parse(request.result || '[]')) as T);
      };
    };
  }), key);
};

test('first-time user can complete onboarding', async ({ page }) => {
  await page.goto('/#/welcome');
  await expect(page).toHaveTitle('SmartFinance');
  await expect(page.getByRole('heading', { name: '歡迎使用' })).toBeVisible();
  await page.getByRole('button', { name: '開始使用' }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('heading', { name: '總覽', exact: true })).toBeVisible();
  await expect(page.evaluate(() => localStorage.getItem('smartfinance_has_onboarded'))).resolves.toBe('true');
});

test('transaction survives navigation and reload', async ({ page }) => {
  await resetAppData(page);
  await page.goto('/#/add');

  await page.getByRole('button', { name: '輸入金額' }).click();
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: '完成輸入' }).click();
  await page.getByRole('button', { name: '餐飲' }).click();
  await page.getByRole('button', { name: /詳細資訊/ }).click();
  await page.getByPlaceholder('輸入備註...').fill('E2E 午餐');
  await page.getByRole('button', { name: '每月', exact: true }).click();
  await page.getByRole('button', { name: '儲存', exact: true }).click();

  await expect(page).toHaveURL(/#\/records$/);
  await expect(page.getByText('E2E 午餐')).toBeVisible();
  await expect(page.getByText('每月', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('E2E 午餐')).toBeVisible();
  const stored = await readIndexedDbJson<any[]>(page, 'smartfinance_transactions');
  expect(stored).toHaveLength(1);
  expect(stored[0].amount).toBe(123);
  expect(stored[0].recurrence).toBe('monthly');
});

test('calendar summary follows rapid month changes immediately', async ({ page }) => {
  await resetAppData(page);
  const monthFixtures = await page.evaluate(async () => {
    const start = new Date();
    const fixtures = [0, 1, 2].map((offset, index) => {
      const date = new Date(start.getFullYear(), start.getMonth() + offset, 15);
      return {
        id: `calendar-summary-${offset}`,
        type: 'EXPENSE',
        amount: (index + 1) * 111,
        categoryId: 'food',
        date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-15`,
        note: `月曆摘要 ${offset}`,
        currency: 'HKD',
      };
    });

    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('smartfinance-max');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result;
        const transaction = database.transaction('app-data', 'readwrite');
        transaction.objectStore('app-data').put(JSON.stringify(fixtures), 'smartfinance_transactions');
        transaction.oncomplete = () => { database.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });

    return fixtures.map(fixture => {
      const date = new Date(`${fixture.date}T12:00:00`);
      return {
        heading: `${date.getFullYear()}年${date.getMonth() + 1}月摘要`,
        amount: fixture.amount,
        year: date.getFullYear(),
        monthIndex: date.getMonth(),
      };
    });
  });

  await page.reload();
  await page.goto('/#/calendar');
  const summary = page.locator('[data-month-key]');
  await expect(summary.getByRole('heading', { name: monthFixtures[0].heading })).toBeVisible();
  await expect(summary).toContainText(`HK$ ${monthFixtures[0].amount}`);

  await page.getByRole('button', { name: '下個月' }).click();
  await expect(summary.getByRole('heading', { name: monthFixtures[1].heading })).toBeVisible();
  await expect(summary).toContainText(`HK$ ${monthFixtures[1].amount}`);

  await page.getByRole('button', { name: '下個月' }).click();
  await expect(summary.getByRole('heading', { name: monthFixtures[2].heading })).toBeVisible();
  await expect(summary).toContainText(`HK$ ${monthFixtures[2].amount}`);

  const yearSelect = page.getByRole('combobox').nth(0);
  const monthSelect = page.getByRole('combobox').nth(1);
  await yearSelect.selectOption(String(monthFixtures[0].year));
  await monthSelect.selectOption(String(monthFixtures[0].monthIndex));
  await expect(summary.getByRole('heading', { name: monthFixtures[0].heading })).toBeVisible();
  await expect(summary).toHaveAttribute('data-month-key', monthFixtures[0].heading.replace('年', '-').replace('月摘要', '').replace(/-(\d)$/, '-0$1'));
  await expect(summary).toContainText(`HK$ ${monthFixtures[0].amount}`);
});

test('subscription keeps its own currency', async ({ page }) => {
  await resetAppData(page);
  await page.goto('/#/subscriptions');
  await page.getByRole('button', { name: '新增訂閱' }).click();
  await page.getByRole('button', { name: '自訂服務' }).click();
  await page.getByRole('textbox', { name: '訂閱名稱' }).fill('E2E Australian service');
  await page.getByRole('spinbutton', { name: '訂閱金額' }).fill('12.50');
  await page.getByRole('combobox', { name: '訂閱幣別' }).selectOption('AUD');
  await page.getByRole('button', { name: '儲存', exact: true }).click();

  await expect(page).toHaveURL(/#\/subscriptions$/);
  await page.getByRole('combobox', { name: '訂閱幣別篩選' }).selectOption('AUD');
  await expect(page.getByText('E2E Australian service')).toBeVisible();
  await expect(page.getByText('A$ 12.5').first()).toBeVisible();
  const stored = await readIndexedDbJson<any[]>(page, 'smartfinance_subscriptions');
  expect(stored).toHaveLength(1);
  expect(stored[0].currency).toBe('AUD');
});

test('legacy localStorage data migrates to IndexedDB', async ({ page }) => {
  // Seed before the app ever hydrates, as on a genuine first upgrade.
  await page.addInitScript(() => {
    localStorage.setItem('smartfinance_has_onboarded', 'true');
    localStorage.setItem('smartfinance_transactions', JSON.stringify([{
      id: 'legacy-e2e', type: 'EXPENSE', amount: 88, categoryId: 'food',
      date: new Date().toISOString(), note: '舊資料遷移', currency: 'HKD',
    }]));
  });
  await page.goto('/#/records');
  await expect(page.getByText('舊資料遷移')).toBeVisible();
  const stored = await readIndexedDbJson<any[]>(page, 'smartfinance_transactions');
  expect(stored[0].id).toBe('legacy-e2e');
  expect(await page.evaluate(() => localStorage.getItem('smartfinance_transactions'))).toContain('legacy-e2e');
});

test('cached app opens immediately offline and reports reconnection', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('smartfinance_has_onboarded', 'true'));
  await page.reload();
  await expect(page.getByRole('heading', { name: '總覽', exact: true })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) {
    await page.reload();
    await expect(page.getByRole('heading', { name: '總覽', exact: true })).toBeVisible();
  }
  const indexCached = await page.evaluate(async () => (
    Boolean(await caches.match(new URL('index.html', location.href).href))
  ));
  expect(indexCached).toBe(true);

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: '總覽', exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '離線模式' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: '網絡已恢復' })).toBeVisible();
});

test('settings data centre protects IndexedDB data during cache maintenance', async ({ page }) => {
  await resetAppData(page);
  await page.goto('/#/settings');

  await expect(page.getByRole('heading', { name: '設定', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '設定分類' })).toBeVisible();
  await page.getByLabel('搜尋設定').fill('IndexedDB');
  await expect(page.getByText('IndexedDB 正常')).toBeVisible();

  const search = page.getByLabel('搜尋設定');
  await search.fill('日期');
  await page.getByLabel('日期格式').selectOption('DD/MM/YYYY');
  await page.getByLabel('每週開始日').selectOption('0');
  await page.getByLabel('貨幣符號位置').selectOption('after');
  await page.getByLabel('負數格式').selectOption('parentheses');
  await page.reload();
  await expect(page.getByLabel('日期格式')).toHaveValue('DD/MM/YYYY');
  await expect(page.getByLabel('每週開始日')).toHaveValue('0');

  await search.fill('主題');
  await page.getByRole('button', { name: '深色', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-sf-theme', 'applefluid-dark');
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/theme-applefluid-dark/);

  await page.getByRole('button', { name: '淺色', exact: true }).click();
  await expect(page.locator('html')).toHaveClass(/theme-applefluid-light/);
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: '跟隨系統', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-sf-theme', 'applefluid-system');
  await expect(page.locator('html')).toHaveAttribute('data-sf-resolved-theme', 'applefluid-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-sf-resolved-theme', 'applefluid-light');
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/theme-applefluid-light/);

  await search.fill('備份');
  await expect(page.getByRole('heading', { name: '資料、備份與還原' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '帳務管理' })).toBeHidden();
  await page.getByRole('button', { name: '檢查資料完整性' }).click();
  await expect(page.getByRole('status').filter({ hasText: '資料檢查完成' })).toBeVisible();

  await search.fill('刪除');
  await page.getByRole('button', { name: '刪除所有財務資料' }).click();
  const deleteButton = page.getByRole('button', { name: '確認刪除' });
  await expect(deleteButton).toBeDisabled();
  await page.getByLabel('輸入「刪除」確認').fill('刪除');
  await expect(deleteButton).toBeEnabled();
  await page.getByRole('button', { name: '取消' }).click();

  await page.evaluate(async () => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('smartfinance-max');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction('transactions', 'readwrite');
      transaction.objectStore('transactions').put({ id: 'cache-safe', amount: 1, date: '2026-09-01', note: '', categoryId: 'food', type: 'EXPENSE' });
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  }));

  await search.fill('快取');
  await page.getByRole('button', { name: '清除快取並重新載入' }).click();
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('alertdialog', { name: '清除快取？' }).getByRole('button', { name: '清除並重新載入' }).click(),
  ]);
  await expect(page.getByRole('heading', { name: '設定', exact: true })).toBeVisible();
  const stored = await readIndexedDbJson<Array<{ id: string }>>(page, 'smartfinance_transactions');
  expect(stored).toEqual([expect.objectContaining({ id: 'cache-safe', amount: 1 })]);
});

test('PIN lock rejects an incorrect PIN and unlocks with the correct PIN', async ({ page }) => {
  await resetAppData(page);
  await page.goto('/#/settings');
  await page.getByLabel('搜尋設定').fill('PIN');
  await page.getByRole('button', { name: '設定 PIN' }).click();
  await page.getByRole('dialog', { name: '設定 App PIN' }).getByLabel('設定 App PIN').fill('2468');
  await page.getByRole('dialog', { name: '設定 App PIN' }).getByRole('button', { name: '下一步' }).click();
  await page.getByRole('dialog', { name: '確認 PIN' }).getByLabel('確認 PIN').fill('2468');
  await page.getByRole('dialog', { name: '確認 PIN' }).getByRole('button', { name: '開啟 PIN 鎖' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'App PIN 鎖已開啟' })).toBeVisible({ timeout: 10000 });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'SmartFinance 已鎖定' })).toBeVisible();
  await page.getByLabel('解鎖 PIN').fill('0000');
  await page.getByRole('button', { name: '解鎖' }).click();
  await expect(page.getByRole('alert')).toHaveText('PIN 不正確');
  await page.getByLabel('解鎖 PIN').fill('2468');
  await page.getByRole('button', { name: '解鎖' }).click();
  await expect(page.getByRole('heading', { name: '設定', exact: true })).toBeVisible();
});

test('track-only subscription rolls to the next charge date without posting, then auto posts only future charges', async ({page})=>{
 await page.clock.setFixedTime(new Date(2026,11,19,12));
 await page.goto('/#/subscriptions');
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 await button('新增訂閱').click();
 await button('自訂服務').click();
 await page.getByLabel('訂閱名稱').fill('Fortnightly Service');
 await page.getByLabel('訂閱金額').fill('20');
 await page.getByLabel('訂閱幣別',{exact:true}).selectOption('AUD');
 await page.getByLabel('扣款週期',{exact:true}).selectOption('BiWeekly');
 await page.getByLabel('扣款日期').fill('2026-12-11');
 await button('儲存').click();
 // Past-due track-only date rolls forward; nothing is posted.
 await expect(page.getByText(/下次扣款.*2026-12-25/)).toBeVisible();
 await expect(page.getByText('距扣款還有 6 天')).toBeVisible();
 await expect(page.getByText('只追蹤 · 待核對')).toHaveCount(0);
 await button('編輯').click();
 await expect(page.getByText(/付款歷史 · 0 筆/)).toBeVisible();
 await expect(page.getByLabel('記帳方式')).toHaveValue('track');
 await expect(page.getByLabel('扣款日期')).toHaveValue('2026-12-25');
 await page.goto('/#/subscriptions');
 // Due today stays today.
 await page.clock.setFixedTime(new Date(2026,11,25,12));
 await page.reload();
 await page.getByLabel('訂閱幣別篩選').selectOption('AUD');
 await expect(page.getByText(/下次扣款.*2026-12-25/)).toBeVisible();
 await expect(page.getByText('今日扣款')).toBeVisible();
 // The day after, it rolls to the following charge date, still no posting.
 await page.clock.setFixedTime(new Date(2026,11,26,12));
 await page.reload();
 await page.getByLabel('訂閱幣別篩選').selectOption('AUD');
 await expect(page.getByText(/下次扣款.*2027-01-08/)).toBeVisible();
 await button('編輯').click();
 await expect(page.getByText(/付款歷史 · 0 筆/)).toBeVisible();
 // Switching to auto must not backfill the skipped track periods.
 await page.getByLabel('記帳方式').selectOption('auto');
 await button('更新').click();
 await expect(page.getByText(/下次扣款.*2027-01-08/)).toBeVisible();
 await page.reload();
 await page.getByLabel('訂閱幣別篩選').selectOption('AUD');
 await button('編輯').click();
 await expect(page.getByText(/付款歷史 · 0 筆/)).toBeVisible();
 await page.goto('/#/subscriptions');
 await page.clock.setFixedTime(new Date(2027,0,8,12));
 await page.reload();
 await page.getByLabel('訂閱幣別篩選').selectOption('AUD');
 await expect(page.getByText(/下次扣款.*2027-01-22/)).toBeVisible();
 await button('編輯').click();
 const history=await readIndexedDbJson<any[]>(page,'smartfinance_transactions');
 expect(history).toMatchObject([{amount:20,currency:'AUD',date:'2027-01-08'}]);
 await expect(page.getByText(/付款歷史 · 1 筆/)).toBeVisible();
});
