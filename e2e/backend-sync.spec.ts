// Backend sync end-to-end coverage (SmartFinance-Max <-> shared backend).
//
// Two modes:
// - Mock mode (default, CI): the backend is an in-memory fake installed
//   with page.route. It implements the same contract as the real server —
//   Bearer auth, ?app=smartfinance-max rooms, and the generic-app rule
//   that rejects any payload carrying a secret-looking key — so a payload
//   that leaks the token fails here exactly as it would against the server.
// - Real mode (local verification only): set SYNC_BACKEND_URL and
//   SYNC_BACKEND_TOKEN to point at a local v1.1.0 server (e.g. port 3031
//   with a throwaway DATA_DIR and test token). Run with a single project
//   (npx playwright test e2e/backend-sync.spec.ts --project=desktop-chromium)
//   because both projects share the one backend's latest backup.
import { expect, test, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

const BACKEND_URL = process.env.SYNC_BACKEND_URL || 'http://127.0.0.1:3031';
const BACKEND_TOKEN = process.env.SYNC_BACKEND_TOKEN || 'e2e-test-token-0123456789abcdef';
const REAL_BACKEND = Boolean(process.env.SYNC_BACKEND_URL);
const SECRET_KEY_RE = /apikey|token|password|secret/i;

function hasSecretKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasSecretKey);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).some(
      ([key, entry]) => SECRET_KEY_RE.test(key) || hasSecretKey(entry),
    );
  }
  return false;
}

type FakeBackend = {
  posts: Array<Record<string, any>>;
  latest: Record<string, any> | null;
  backups: Array<Record<string, any>>;
};

function makeFake(): FakeBackend {
  return { posts: [], latest: null, backups: [] };
}

async function installFake(page: Page, fake: FakeBackend) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    const reply = (status: number, body: unknown) =>
      route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
    if (request.headers().authorization !== `Bearer ${BACKEND_TOKEN}`) {
      await reply(401, { ok: false, error: 'unauthorized' });
      return;
    }
    if (url.pathname === '/api/v1/health') {
      await reply(200, {
        ok: true, service: 'fuelmate-backend', version: '1.1.0',
        apps: { 'smartfinance-max': { backups: fake.backups.length, latest: fake.backups[0] || null } },
        backups: fake.backups.length,
      });
      return;
    }
    if (url.pathname === '/api/v1/backups') {
      // A seeded latest backup is also listed, like the real backend.
      const backups = fake.backups.length || !fake.latest ? fake.backups : [{
        id: '2026-12-22T000000-00000001', app: 'smartfinance-max', filename: 'test.json',
        receivedAt: new Date().toISOString(), sizeBytes: 1, sha256: 'test',
      }];
      await reply(200, { ok: true, app: 'smartfinance-max', backups });
      return;
    }
    if (url.pathname === '/api/v1/backup/latest') {
      if (!fake.latest) { await reply(404, { ok: false, error: 'no_backup_yet' }); return; }
      await route.fulfill({ status: 200, headers: cors, body: JSON.stringify(fake.latest) });
      return;
    }
    if (url.pathname === '/api/v1/backup' && request.method() === 'POST') {
      const payload = JSON.parse(request.postData() || '{}') as Record<string, any>;
      if (payload.format !== 'smartfinance-backup' || hasSecretKey(payload)) {
        await reply(400, { ok: false, error: 'invalid_backup', errors: ['secret-looking key rejected'] });
        return;
      }
      const entry = {
        id: `2026-11-29T000000-${String(fake.posts.length).padStart(8, '0')}`,
        app: 'smartfinance-max', filename: 'test.json',
        receivedAt: new Date().toISOString(), sizeBytes: (request.postData() || '').length, sha256: 'test',
      };
      fake.posts.push(payload);
      fake.latest = payload;
      fake.backups.unshift(entry);
      await reply(200, { ok: true, ...entry });
      return;
    }
    await reply(404, { ok: false, error: 'not_found' });
  });
}

const resetAppData = async (page: Page) => {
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

const openBackendSync = async (page: Page) => {
  await page.goto('/#/settings');
  await page.getByLabel('搜尋設定').fill('同步');
  await expect(page.getByRole('heading', { name: '資料、備份與還原' })).toBeVisible();
  await expect(page.getByText('後端同步', { exact: true })).toBeVisible();
};

const setBackend = async (page: Page, url: string, token: string) => {
  await openBackendSync(page);
  await page.getByLabel('後端 URL').fill(url);
  await page.getByLabel('後端 Token').fill(token);
  await page.getByRole('button', { name: '儲存設定' }).click();
  await expect(page.getByRole('status').filter({ hasText: '後端同步設定已儲存' })).toBeVisible();
};

const addTransaction = async (page: Page, note: string, amount: string) => {
  await page.goto('/#/add');
  await page.getByRole('button', { name: '輸入金額' }).click();
  for (const digit of amount) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: '完成輸入' }).click();
  await page.getByRole('button', { name: '餐飲' }).click();
  await page.getByRole('button', { name: /詳細資訊/ }).click();
  await page.getByPlaceholder('輸入備註...').fill(note);
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page).toHaveURL(/#\/records$/);
  await expect(page.getByText(note)).toBeVisible();
};

const restoreBackupPayload = (note: string) => ({
  format: 'smartfinance-backup',
  backupVersion: 2,
  appVersion: '2.23.0',
  exportedAt: new Date().toISOString(),
  storage: {
    smartfinance_transactions: JSON.stringify([
      { id: 'tx-restore-1', amount: 77, date: '2026-11-29', note, categoryId: '1', type: 'EXPENSE', currency: 'HKD' },
    ]),
    smartfinance_currency: 'HKD',
  },
});

test('settings shows the backend sync section', async ({ page }) => {
  await resetAppData(page);
  await openBackendSync(page);
  await expect(page.getByLabel('後端 URL')).toBeVisible();
  await expect(page.getByLabel('後端 URL')).toHaveValue('https://fuelmate-backend.alphaleebackup.workers.dev');
  await expect(page.getByLabel('後端 Token')).toBeVisible();
  await expect(page.getByLabel('自動備份')).toBeChecked();
  await expect(page.getByRole('button', { name: '測試連接' })).toBeVisible();
  await expect(page.getByRole('button', { name: '備份到後端' })).toBeVisible();
  await expect(page.getByRole('button', { name: '由後端還原' })).toBeVisible();
  await expect(page.getByText('未曾備份')).toBeVisible();
});

test('backup to backend stores the export without the token', async ({ page }) => {
  const fake = makeFake();
  if (!REAL_BACKEND) await installFake(page, fake);
  await resetAppData(page);
  await setBackend(page, BACKEND_URL, BACKEND_TOKEN);
  await openBackendSync(page);
  await page.getByRole('button', { name: '測試連接' }).click();
  await expect(page.getByRole('status').filter({ hasText: '已連接後端 v1.1.0' })).toBeVisible();
  await page.getByRole('button', { name: '備份到後端' }).click();
  await expect(page.getByRole('status').filter({ hasText: '已備份到後端' })).toBeVisible();
  await expect(page.getByText(/上次同步：/)).toBeVisible();

  if (REAL_BACKEND) {
    const list = await (await fetch(`${BACKEND_URL}/api/v1/backups?app=smartfinance-max`, {
      headers: { Authorization: `Bearer ${BACKEND_TOKEN}` },
    })).json() as { backups: Array<{ id: string }> };
    expect(list.backups.length).toBeGreaterThanOrEqual(1);
    const fuelmate = await (await fetch(`${BACKEND_URL}/api/v1/backups?app=fuelmate`, {
      headers: { Authorization: `Bearer ${BACKEND_TOKEN}` },
    })).json() as { backups: unknown[] };
    expect(fuelmate.backups).toHaveLength(0);
  } else {
    expect(fake.posts).toHaveLength(1);
    expect(JSON.stringify(fake.posts[0])).not.toContain(BACKEND_TOKEN);
    expect(fake.posts[0].format).toBe('smartfinance-backup');
  }
});

test('restore from backend merges the latest backup after a safety export', async ({ page }) => {
  const fake = makeFake();
  if (!REAL_BACKEND) {
    await installFake(page, fake);
    fake.latest = restoreBackupPayload('後端還原交易');
  } else {
    await fetch(`${BACKEND_URL}/api/v1/backup?app=smartfinance-max`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${BACKEND_TOKEN}` },
      body: JSON.stringify(restoreBackupPayload('後端還原交易')),
    });
  }
  await resetAppData(page);
  // A real local record that differs from the backend: saving the backend
  // settings must raise the conflict banner, never auto-overwrite.
  await addTransaction(page, '本機原有交易', '33');
  await setBackend(page, BACKEND_URL, BACKEND_TOKEN);
  await expect(page.getByRole('alert').filter({ hasText: '未覆蓋任何一邊' })).toBeVisible();
  await openBackendSync(page);
  await page.getByRole('button', { name: '由後端還原' }).click();
  await page.getByRole('dialog', { name: '還原備份' }).getByRole('button', { name: '合併資料' }).click();
  await page.getByRole('dialog', { name: '預覽合併' }).getByRole('button', { name: '保留現有版本並合併' }).click();
  // The app reloads the same settings route (HashRouter keeps the hash).
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('alertdialog').getByRole('button', { name: '好' }).click(),
  ]);
  await expect(page.getByRole('heading', { name: '設定', exact: true })).toBeVisible();
  await page.goto('/#/records');
  await expect(page.getByText('後端還原交易')).toBeVisible();
  await expect(page.getByText('本機原有交易')).toBeVisible();
});

test('fragment credentials auto-restore an empty copy and are stripped from the URL', async ({ page }) => {
  test.skip(REAL_BACKEND, 'mock backend only');
  const fake = makeFake();
  await installFake(page, fake);
  fake.latest = restoreBackupPayload('嵌入還原交易');
  fake.backups = [{
    id: '2026-12-22T000000-00000001', app: 'smartfinance-max', filename: 'test.json',
    receivedAt: new Date().toISOString(), sizeBytes: 1, sha256: 'test',
  }];
  await resetAppData(page);
  await page.evaluate(() => localStorage.removeItem('smartfinance_has_onboarded'));
  // Fresh load carrying Space fragment credentials (query bust forces a
  // full navigation, like the iframe embed).
  await page.goto(`/?embed=1#smartfinance_token=${BACKEND_TOKEN}&smartfinance_backend=${encodeURIComponent(BACKEND_URL)}`);
  await page.waitForFunction(() => !window.location.hash.includes('smartfinance_token'));
  await page.goto('/#/records');
  await expect(page.getByText('嵌入還原交易')).toBeVisible();
  expect(page.url()).not.toContain(BACKEND_TOKEN);
});

test('conflict banner keep-local pushes local data after in-app confirmation', async ({ page }) => {
  test.skip(REAL_BACKEND, 'mock backend only');
  const fake = makeFake();
  await installFake(page, fake);
  fake.latest = restoreBackupPayload('後端衝突交易');
  fake.backups = [{
    id: '2026-12-22T000000-00000001', app: 'smartfinance-max', filename: 'test.json',
    receivedAt: new Date().toISOString(), sizeBytes: 1, sha256: 'test',
  }];
  await resetAppData(page);
  await addTransaction(page, '本機衝突交易', '44');
  await setBackend(page, BACKEND_URL, BACKEND_TOKEN);
  const banner = page.getByRole('alert').filter({ hasText: '未覆蓋任何一邊' });
  await expect(banner).toBeVisible();
  expect(fake.posts).toHaveLength(0);
  await banner.getByRole('button', { name: '保留本機' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '保留本機' }).click();
  await expect(banner).toBeHidden();
  expect(fake.posts).toHaveLength(1);
  expect(JSON.stringify(fake.posts[0])).toContain('本機衝突交易');
});

test('saving a transaction auto-backs up, and saving without a token still works', async ({ page }) => {
  const fake = makeFake();
  if (!REAL_BACKEND) await installFake(page, fake);
  await resetAppData(page);
  await addTransaction(page, '無 Token 交易', '55');
  expect(fake.posts).toHaveLength(0);

  await setBackend(page, BACKEND_URL, BACKEND_TOKEN);
  const posted = page.waitForRequest(
    (request) => request.url().includes('/api/v1/backup') && request.method() === 'POST',
  );
  await addTransaction(page, '自動備份午餐', '55');
  await posted;
  // The record write and the derived budget write commit separately;
  // the debounce must collapse them into a single backup.
  await page.waitForTimeout(1500);
  if (!REAL_BACKEND) {
    expect(fake.posts).toHaveLength(1);
    expect(JSON.stringify(fake.posts[0])).toContain('自動備份午餐');
  }
  await openBackendSync(page);
  await expect(page.getByText(/上次同步：/)).toBeVisible();
  await expect(page.getByText('未曾備份')).toBeHidden();
});

test('unreachable backend fails the backup but never blocks saving', async ({ page }) => {
  await resetAppData(page);
  await setBackend(page, 'http://127.0.0.1:9', BACKEND_TOKEN);
  await openBackendSync(page);
  await page.getByRole('button', { name: '備份到後端' }).click();
  await expect(page.getByRole('status').filter({ hasText: '未能連接後端' })).toBeVisible();
  await addTransaction(page, '斷網都儲存到', '66');
});

test('sync code ships in the precache manifest', async ({ page }) => {
  const manifestResponse = await page.request.get('/precache-manifest.json');
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json() as { buildId: string; assets: { path: string }[] };
  expect(manifest.buildId).toMatch(/^[a-f0-9]{20}$/);
  expect(manifest.assets.map((asset) => asset.path)).toContain('./index.html');
  const scripts = manifest.assets.filter((asset) => asset.path.endsWith('.js'));
  expect(scripts.length).toBeGreaterThan(0);
  let found = false;
  for (const script of scripts) {
    const response = await page.request.get(script.path.replace(/^\.\//, '/'));
    expect(response.ok()).toBe(true);
    if ((await response.text()).includes('smartfinance_backend_token')) found = true;
  }
  expect(found).toBe(true);
});
