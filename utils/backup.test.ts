import { describe, expect, it } from 'vitest';
import {
  backupToCsv,
  clearAppStorage,
  createBackup,
  parseBackupCsv,
  parseBackupJson,
  restoreBackup,
  stringifyCsv,
  parseCsv, mergeBackupSnapshots,
} from './backup';
import { WALLET_SECTION_ORDER_KEY } from './walletSections';

const tx = { amount: 12, date: '2026-09-01', categoryId: 'food', type: 'EXPENSE', note: '' };

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

class FailingStorage extends MemoryStorage {
  failOnKey = '';
  override setItem(key: string, value: string) {
    if (key === this.failOnKey) throw new Error('quota exceeded');
    super.setItem(key, value);
  }
}

describe('CSV codec', () => {
  it('round-trips commas, quotes and newlines', () => {
    const rows = [['name', 'note'], ['餐飲,聚會', '第一行\n第二行 "測試"']];
    expect(parseCsv(stringifyCsv(rows))).toEqual(rows);
  });
});

describe('SmartFinance backup', () => {
  it('includes credit-card cycles and restores a JSON round trip', () => {
    const source = new MemoryStorage();
    source.setItem('smartfinance_transactions', JSON.stringify([{ ...tx, id: 'tx1', note: '午餐,朋友' }]));
    source.setItem('smartfinance_creditcard_cycles', JSON.stringify([{ id: 'cycle1', cardId: 'card1', year: 2026, month0: 8, yearMonth: '2026-09', status: 'closed' }]));
    source.setItem('sf.tagHistory.v1', JSON.stringify({ mru: ['朋友'] }));
    source.setItem('unrelated_key', 'keep-private');

    const parsed = parseBackupJson(JSON.stringify(createBackup(source, '1.2.0')));
    const target = new MemoryStorage();
    target.setItem('smartfinance_old', 'remove-me');
    target.setItem('unrelated_key', 'do-not-touch');
    restoreBackup(parsed, target);

    expect(JSON.parse(target.getItem('smartfinance_creditcard_cycles') || '[]')).toHaveLength(1);
    expect(target.getItem('sf.tagHistory.v1')).toContain('朋友');
    expect(target.getItem('smartfinance_old')).toBeNull();
    expect(target.getItem('unrelated_key')).toBe('do-not-touch');
  });

  it('never exports backend sync credentials, even in localStorage fallback mode', () => {
    const source = new MemoryStorage();
    source.setItem('smartfinance_transactions', JSON.stringify([{ ...tx, id: 'tx1' }]));
    source.setItem('smartfinance_backend_url', 'https://backend.example');
    source.setItem('smartfinance_backend_token', 'do-not-export');
    source.setItem('smartfinance_backend_last_sync', '{"at":"2026-01-01"}');
    source.setItem('smartfinance_backend_auto_backup_error', 'backend_unreachable');
    source.setItem('smartfinance_backend_auto_backup', '1');

    const backup = createBackup(source, '2.23.0');
    expect(backup.storage.smartfinance_transactions).toContain('tx1');
    expect(backup.storage.smartfinance_backend_token).toBeUndefined();
    expect(backup.storage.smartfinance_backend_url).toBeUndefined();
    expect(backup.storage.smartfinance_backend_last_sync).toBeUndefined();
    expect(backup.storage.smartfinance_backend_auto_backup_error).toBeUndefined();
    // The auto-backup preference is not a secret, so it stays in the backup.
    expect(backup.storage.smartfinance_backend_auto_backup).toBe('1');
    expect(JSON.stringify(backup)).not.toContain('do-not-export');
  });

  it('round-trips the complete storage backup through CSV', () => {
    const source = new MemoryStorage();
    source.setItem('smartfinance_transactions', JSON.stringify([{ ...tx, id: 'tx1', note: 'a,b\n"c"' }]));
    source.setItem('smartfinance_currency', 'AUD');
    const backup = createBackup(source, '1.2.0');
    expect(parseBackupCsv(backupToCsv(backup)).storage).toEqual(backup.storage);
  });

  it('preserves a valid wallet section order and rejects a damaged one', () => {
    const valid = JSON.stringify({ format: 'smartfinance-backup', storage: { [WALLET_SECTION_ORDER_KEY]: JSON.stringify(['cards', 'savings', 'subscriptions']) } });
    expect(parseBackupJson(valid).storage[WALLET_SECTION_ORDER_KEY]).toBe(JSON.stringify(['cards', 'savings', 'subscriptions']));
    const invalid = JSON.stringify({ format: 'smartfinance-backup', storage: { [WALLET_SECTION_ORDER_KEY]: JSON.stringify(['cards', 'cards']) } });
    expect(() => parseBackupJson(invalid)).toThrow('顯示順序');
  });

  it('rejects invalid known data instead of overwriting current data', () => {
    expect(() => parseBackupJson(JSON.stringify({
      format: 'smartfinance-backup',
      storage: { smartfinance_transactions: '{"not":"an array"}' },
    }))).toThrow('必須係陣列');
  });

  it('clears all app-owned keys but preserves other sites on the origin', () => {
    const storage = new MemoryStorage();
    storage.setItem('smartfinance_creditcard_cycles', '[]');
    storage.setItem('sf_reminders_v1', '[]');
    storage.setItem('sf.tagHistory.v1', '{}');
    storage.setItem('other_app', 'safe');
    clearAppStorage(storage);
    expect(storage.length).toBe(1);
    expect(storage.getItem('other_app')).toBe('safe');
  });

  it('rolls back the previous snapshot when restore cannot be completed', () => {
    const storage = new FailingStorage();
    storage.setItem('smartfinance_transactions', JSON.stringify([{ id: 'old' }]));
    const backup = parseBackupJson(JSON.stringify({
      format: 'smartfinance-backup',
      backupVersion: 2,
      storage: {
        smartfinance_transactions: JSON.stringify([{ ...tx, id: 'new' }]),
        smartfinance_creditcards: '[]',
      },
    }));
    storage.failOnKey = 'smartfinance_creditcards';
    expect(() => restoreBackup(backup, storage)).toThrow('quota exceeded');
    expect(storage.getItem('smartfinance_transactions')).toContain('old');
  });
});

describe('backup integrity', () => {
  const backup = (rows: unknown[], extra = {}) => JSON.stringify({ format: 'smartfinance-backup', backupVersion: 2, storage: { smartfinance_transactions: JSON.stringify(rows), ...extra } });
  it.each([{ ...tx, id: 'bad', amount: '12' }, { ...tx, id: 'bad', date: '2026-02-31' }, { ...tx, id: 'bad', type: 'INVALID' }, null])('rejects malformed rows %j', row => {
    expect(() => parseBackupJson(backup([row]))).toThrow();
  });
  it('rejects duplicate IDs, missing categories and future versions', () => {
    expect(() => parseBackupJson(backup([{ ...tx, id: 'a' }, { ...tx, id: 'a' }]))).toThrow('ID');
    expect(() => parseBackupJson(backup([{ ...tx, id: 'a' }], { smartfinance_categories: '[]' }))).toThrow('不存在');
    expect(() => parseBackupJson(JSON.stringify({ format: 'smartfinance-backup', backupVersion: 999, storage: { smartfinance_transactions: '[]' } }))).toThrow('版本');
  });
  it('merges independent rows without erasing current records', () => {
    const current = { smartfinance_transactions: JSON.stringify([{ ...tx, id: 'a' }, { ...tx, id: 'b' }]) };
    const incoming = { smartfinance_transactions: JSON.stringify([{ ...tx, id: 'b', amount: 30 }, { ...tx, id: 'c' }]) };
    const rows = JSON.parse(mergeBackupSnapshots(current, incoming).smartfinance_transactions);
    expect(rows.map((row: { id: string }) => row.id)).toEqual(['a', 'b', 'c']);
    expect(rows[1].amount).toBe(12);
    expect(JSON.parse(mergeBackupSnapshots(current, incoming, { conflict: 'incoming' }).smartfinance_transactions)[1].amount).toBe(30);
  });
});
