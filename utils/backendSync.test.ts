import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backupToBackend,
  buildBackupPayload,
  fetchLatestBackup,
  getAutoBackupError,
  getLastSync,
  getToken,
  getUrl,
  isAutoBackupEnabled,
  listBackups,
  normalizeUrl,
  setAutoBackupEnabled,
  setToken,
  setUrl,
  subscribeSyncStatus,
  testConnection,
  triggerAutoBackup,
  DEFAULT_URL,
} from './backendSync';

class MemoryStorage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

const tx = { id: 'tx1', amount: 12, date: '2026-09-01', categoryId: 'food', type: 'EXPENSE', note: '午餐' };

function seedStorage(storage: MemoryStorage) {
  storage.setItem('smartfinance_transactions', JSON.stringify([tx]));
  storage.setItem('smartfinance_currency', 'HKD');
  storage.setItem('smartfinance_backend_token', 'leaked-if-not-stripped');
  storage.setItem('smartfinance_backend_url', 'https://example.invalid');
  storage.setItem('smartfinance_backend_last_sync', JSON.stringify({ at: '2026-01-01' }));
  storage.setItem('smartfinance_backend_auto_backup', '1');
}

let storage: MemoryStorage;
let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('localStorage', storage);
  fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('backend sync settings', () => {
  it('defaults to the shared backend URL and enables auto-backup', () => {
    expect(getUrl()).toBe(DEFAULT_URL);
    expect(getToken()).toBe('');
    expect(isAutoBackupEnabled()).toBe(true);
  });

  it('stores URL and token under smartfinance_backend_ keys', () => {
    setUrl('https://backend.example/');
    setToken('  test-token  ');
    expect(getUrl()).toBe('https://backend.example');
    expect(getToken()).toBe('test-token');
    expect(storage.getItem('smartfinance_backend_url')).toBe('https://backend.example');
    expect(storage.getItem('smartfinance_backend_token')).toBe('test-token');
  });

  it('disables auto-backup only when explicitly set to 0', () => {
    setAutoBackupEnabled(false);
    expect(isAutoBackupEnabled()).toBe(false);
    setAutoBackupEnabled(true);
    expect(isAutoBackupEnabled()).toBe(true);
  });

  it('normalizes localhost http but rejects plain http and credential URLs', () => {
    expect(normalizeUrl('http://127.0.0.1:3031/')).toBe('http://127.0.0.1:3031');
    expect(normalizeUrl('https://example.test/')).toBe('https://example.test');
    expect(() => normalizeUrl('http://example.test')).toThrow('invalid_url');
    expect(() => normalizeUrl('https://user:pass@example.test')).toThrow('invalid_url');
    expect(() => normalizeUrl('not a url')).toThrow('invalid_url');
  });
});

describe('buildBackupPayload', () => {
  it('uses the app export shape and never includes the backend token', () => {
    seedStorage(storage);
    const payload = buildBackupPayload();
    expect(payload.format).toBe('smartfinance-backup');
    expect(payload.storage.smartfinance_transactions).toContain('tx1');
    expect(payload.storage.smartfinance_backend_token).toBeUndefined();
    expect(payload.storage.smartfinance_backend_url).toBeUndefined();
    expect(payload.storage.smartfinance_backend_last_sync).toBeUndefined();
    // The auto-backup preference is not a secret, so it stays in the backup.
    expect(payload.storage.smartfinance_backend_auto_backup).toBe('1');
    expect(JSON.stringify(payload)).not.toContain('leaked-if-not-stripped');
  });

  it('recursively strips secret-looking keys from the payload', () => {
    const payload = buildBackupPayload({
      smartfinance_transactions: JSON.stringify([tx]),
      smartfinance_currency: 'HKD',
      sf_preferences_v1: JSON.stringify({ enabledCurrencies: ['HKD'], nested: { apiKey: 'x', keep: 1 } }),
    });
    expect(JSON.stringify(payload)).not.toContain('apiKey');
    expect(JSON.stringify(payload)).toContain('keep');
  });
});

describe('backend requests', () => {
  it('backs up to ?app=smartfinance-max with the export payload', async () => {
    seedStorage(storage);
    setUrl(DEFAULT_URL);
    setToken('test-token');
    // Two-way guard first lists the backend versions, then pushes.
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, app: 'smartfinance-max', backups: [] }));
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, id: '2026-11-29T000000-abcdef01', receivedAt: '2026-11-29T00:00:00.000Z' }));
    const result = await backupToBackend();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/v1/backups?app=smartfinance-max');
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_URL}/api/v1/backup?app=smartfinance-max`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-token' });
    const body = JSON.parse(String(init.body));
    expect(body.format).toBe('smartfinance-backup');
    expect(JSON.stringify(body)).not.toContain('leaked-if-not-stripped');
    expect(result.sync.transactions).toBe(1);
    expect(result.sync.direction).toBe('backup');
    expect(getLastSync()?.transactions).toBe(1);
  });

  it('lists backups and checks health under the smartfinance-max room', async () => {
    setToken('test-token');
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, app: 'smartfinance-max', backups: [{ id: 'b1' }] }));
    expect(await listBackups()).toEqual([{ id: 'b1' }]);
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, service: 'fuelmate-backend', version: '1.1.0', apps: { 'smartfinance-max': { backups: 1, latest: null } } }));
    const health = await testConnection();
    expect(health.version).toBe('1.1.0');
    expect(health.apps?.['smartfinance-max'].backups).toBe(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/v1/backups?app=smartfinance-max');
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/health?app=smartfinance-max');
  });

  it('fetches and validates the latest backup for restore', async () => {
    setToken('test-token');
    const latest = { format: 'smartfinance-backup', backupVersion: 2, appVersion: '2.23.0', exportedAt: '', storage: { smartfinance_transactions: JSON.stringify([tx]) } };
    fetchMock.mockResolvedValueOnce(jsonResponse(latest));
    const parsed = await fetchLatestBackup();
    expect(parsed.storage.smartfinance_transactions).toContain('tx1');
    expect(fetchMock.mock.calls[0][0]).toContain('/api/v1/backup/latest?app=smartfinance-max');
  });

  it('throws missing_token without a token and invalid_token on 401', async () => {
    await expect(backupToBackend()).rejects.toThrow('missing_token');
    expect(fetchMock).not.toHaveBeenCalled();
    setToken('bad-token');
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: false, error: 'unauthorized' }, 401));
    await expect(testConnection()).rejects.toThrow('invalid_token');
  });

  it('throws backend_unreachable when fetch fails and not_found on 404', async () => {
    setToken('test-token');
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await expect(testConnection()).rejects.toThrow('backend_unreachable');
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: false, error: 'no_backup_yet' }, 404));
    await expect(fetchLatestBackup()).rejects.toThrow('not_found');
  });
});

describe('auto-backup', () => {
  it('does nothing without a token or when disabled', async () => {
    triggerAutoBackup();
    expect(fetchMock).not.toHaveBeenCalled();
    setToken('test-token');
    setAutoBackupEnabled(false);
    triggerAutoBackup();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('backs up once per trigger and records failures for the settings page', async () => {
    seedStorage(storage);
    setToken('test-token');
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, app: 'smartfinance-max', backups: [] }));
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, id: 'b1', receivedAt: '2026-11-29T00:00:00.000Z' }));
    let notified = 0;
    const unsubscribe = subscribeSyncStatus(() => { notified += 1; });
    triggerAutoBackup();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2), { timeout: 5000 });
    await vi.waitFor(() => expect(getLastSync()?.id).toBe('b1'), { timeout: 5000 });
    expect(getAutoBackupError()).toBe('');
    expect(notified).toBeGreaterThan(0);
    unsubscribe();

    // A further edit (unchanged data since the base version is skipped),
    // then the network drops: the failure is recorded for Settings.
    storage.setItem('smartfinance_transactions', JSON.stringify([tx, { ...tx, id: 'tx2', note: '晚餐' }]));
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    triggerAutoBackup();
    await vi.waitFor(() => expect(getAutoBackupError()).toBe('backend_unreachable'), { timeout: 5000 });
    expect(getLastSync()?.id).toBe('b1');
  });
});
