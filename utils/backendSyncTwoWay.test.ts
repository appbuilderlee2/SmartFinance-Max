import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adoptFragmentCredentials,
  applyEmbeddedSafeArea,
  backupToBackend,
  buildBackupPayload,
  clearBase,
  DEFAULT_URL,
  dismissSyncNotice,
  fingerprintSnapshot,
  getBase,
  getConflict,
  getToken,
  getUrl,
  isLocalEmptyOrDemo,
  localFingerprint,
  OLD_CLOADY_URL,
  resolveConflictKeepLocal,
  resolveConflictUseBackend,
  setToken,
  syncOnOpen,
  triggerAutoBackup,
} from './backendSync';
import type { KeyValueSnapshot } from './indexedDb';

class MemoryStorage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

const CATEGORIES = [
  { id: '1', name: '餐飲', icon: 'Utensils', color: 'bg-blue-500', type: 'EXPENSE' },
  { id: '7', name: '工作', icon: 'Briefcase', color: 'bg-emerald-500', type: 'INCOME' },
];
const tx = (id: string, note: string) => ({
  id, amount: 12, date: '2026-09-01', categoryId: '1', type: 'EXPENSE', note, currency: 'HKD',
});

function snapshotWith(note: string, extra: KeyValueSnapshot = {}): KeyValueSnapshot {
  return {
    smartfinance_transactions: JSON.stringify([tx('tx1', note)]),
    smartfinance_categories: JSON.stringify(CATEGORIES),
    smartfinance_currency: 'HKD',
    ...extra,
  };
}

function remotePayload(note: string, extra: KeyValueSnapshot = {}) {
  return {
    format: 'smartfinance-backup',
    backupVersion: 2,
    appVersion: '2.25.0',
    exportedAt: '2026-12-22T00:00:00.000Z',
    storage: snapshotWith(note, extra),
  };
}

let storage: MemoryStorage;
let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

// In-memory backend with one latest version; POST creates the next version.
function installFakeBackend(latest: unknown, latestId = 'b2') {
  const state = { posts: [] as unknown[], latest, latestId, nextId: 'b3' };
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === '/api/v1/backups') {
      return jsonResponse({
        ok: true,
        app: 'smartfinance-max',
        backups: state.latest
          ? [{ id: state.latestId, app: 'smartfinance-max', filename: 'x.json', receivedAt: '2026-12-22T00:00:00.000Z', sizeBytes: 1, sha256: 'x' }]
          : [],
      });
    }
    if (path === '/api/v1/backup/latest') {
      return state.latest ? jsonResponse(state.latest) : jsonResponse({ ok: false, error: 'no_backup_yet' }, 404);
    }
    if (path === '/api/v1/backup' && init?.method === 'POST') {
      const payload = JSON.parse(String(init.body));
      state.posts.push(payload);
      state.latest = payload;
      state.latestId = state.nextId;
      return jsonResponse({ ok: true, id: state.nextId, receivedAt: '2026-12-22T01:00:00.000Z' });
    }
    return jsonResponse({ ok: false, error: 'not_found' }, 404);
  });
  return state;
}

function seedLocal(snapshot: KeyValueSnapshot) {
  for (const [key, value] of Object.entries(snapshot)) storage.setItem(key, value);
}

function seedBase(id: string, hash: string) {
  storage.setItem('smartfinance_backend_sync_base', JSON.stringify({ id, hash, at: '2026-12-22T00:00:00.000Z' }));
}

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('localStorage', storage);
  fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
  vi.stubGlobal('fetch', fetchMock);
  clearBase();
  dismissSyncNotice();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('backend URL migration', () => {
  it('defaults to Cloudflare and migrates a stored old Cloady URL, keeping the token', () => {
    expect(DEFAULT_URL).toBe('https://fuelmate-backend.alphaleebackup.workers.dev');
    storage.setItem('smartfinance_backend_url', OLD_CLOADY_URL);
    storage.setItem('smartfinance_backend_token', 'kept-token');
    expect(getUrl()).toBe(DEFAULT_URL);
    expect(storage.getItem('smartfinance_backend_url')).toBe(DEFAULT_URL);
    expect(getToken()).toBe('kept-token');
  });

  it('migrates the old Cloady URL with a trailing slash but never a custom URL', () => {
    storage.setItem('smartfinance_backend_url', `${OLD_CLOADY_URL}/`);
    expect(getUrl()).toBe(DEFAULT_URL);
    storage.setItem('smartfinance_backend_url', 'https://my-own-backend.example');
    expect(getUrl()).toBe('https://my-own-backend.example');
    expect(storage.getItem('smartfinance_backend_url')).toBe('https://my-own-backend.example');
  });
});

describe('fingerprint and payload secrets', () => {
  it('excludes device settings and secrets from the fingerprint', () => {
    const base = snapshotWith('午餐');
    const withDevice = snapshotWith('午餐', {
      smartfinance_themecolor: 'applefluid-dark',
      sf_preferences_v1: JSON.stringify({ dateFormat: 'DD/MM/YYYY' }),
      sf_security_v1: JSON.stringify({ lockEnabled: true, pinHash: 'hash-value', pinSalt: 'salt-value' }),
      smartfinance_backend_token: 'token-value',
      smartfinance_backend_auto_backup: '0',
      sf_reminder_settings_v1: JSON.stringify({ enabled: false }),
    });
    expect(fingerprintSnapshot(withDevice)).toBe(fingerprintSnapshot(base));
    expect(fingerprintSnapshot(snapshotWith('晚餐'))).not.toBe(fingerprintSnapshot(base));
  });

  it('ignores derived budget spent and row order', () => {
    const a = snapshotWith('午餐', {
      smartfinance_budgets: JSON.stringify([{ categoryId: '1', limit: 3000, spent: 12 }]),
    });
    const b = snapshotWith('午餐', {
      smartfinance_budgets: JSON.stringify([{ categoryId: '1', limit: 3000, spent: 999 }]),
    });
    expect(fingerprintSnapshot(a)).toBe(fingerprintSnapshot(b));
  });

  it('never puts the token, PIN hash or draft into the backup payload', () => {
    const payload = buildBackupPayload(snapshotWith('午餐', {
      smartfinance_backend_token: 'token-value',
      smartfinance_backend_sync_base: JSON.stringify({ id: 'b1', hash: 'h' }),
      sf_security_v1: JSON.stringify({ lockEnabled: true, pinHash: 'hash-value', pinSalt: 'salt-value' }),
      'sf.entryDraft.v1': JSON.stringify({ note: 'draft-secret-note' }),
      smartfinance_backend_auto_backup: '1',
    }));
    const text = JSON.stringify(payload);
    expect(text).not.toContain('token-value');
    expect(text).not.toContain('hash-value');
    expect(text).not.toContain('draft-secret-note');
    expect(payload.storage.sf_security_v1).toBeUndefined();
    // The auto-backup preference is not a secret, so it still travels.
    expect(payload.storage.smartfinance_backend_auto_backup).toBe('1');
  });
});

describe('empty / demo local detection', () => {
  it('treats seeded defaults and demo-only data as empty, real data as real', () => {
    expect(isLocalEmptyOrDemo({})).toBe(true);
    expect(isLocalEmptyOrDemo({
      smartfinance_categories: JSON.stringify(CATEGORIES),
      smartfinance_budgets: JSON.stringify([{ categoryId: '1', limit: 0, spent: 0 }]),
      smartfinance_transactions: '[]',
    })).toBe(true);
    expect(isLocalEmptyOrDemo({
      smartfinance_transactions: JSON.stringify([{ ...tx('demo-t1', '示範：午餐') }]),
      smartfinance_subscriptions: JSON.stringify([{ id: 'demo-s1', name: 'Netflix (Demo)' }]),
      smartfinance_creditcards: JSON.stringify([{ id: 'demo-cc1', name: 'Demo Card' }]),
      smartfinance_budgets: JSON.stringify([{ categoryId: '1', limit: 3000, spent: 0 }]),
      smartfinance_categories: JSON.stringify(CATEGORIES),
    })).toBe(true);
    expect(isLocalEmptyOrDemo(snapshotWith('真帳目'))).toBe(false);
    // Demo mixed with one real row is real data.
    expect(isLocalEmptyOrDemo({
      smartfinance_transactions: JSON.stringify([tx('demo-t1', '示範'), tx('tx9', '真帳目')]),
    })).toBe(false);
    // A non-zero budget alone is user data.
    expect(isLocalEmptyOrDemo({
      smartfinance_budgets: JSON.stringify([{ categoryId: '1', limit: 3000, spent: 0 }]),
    })).toBe(false);
  });
});

describe('syncOnOpen auto-pull', () => {
  it('auto-restores a newer backend version when local is clean, preserving device settings', async () => {
    seedLocal(snapshotWith('本機舊帳', {
      smartfinance_themecolor: 'applefluid-dark',
      sf_security_v1: JSON.stringify({ lockEnabled: true, pinHash: 'local-hash', pinSalt: 'local-salt' }),
    }));
    setToken('test-token');
    seedBase('b1', localFingerprint());
    installFakeBackend(remotePayload('後端新帳', {
      smartfinance_themecolor: 'blue',
      sf_security_v1: JSON.stringify({ lockEnabled: true, pinHash: 'remote-hash', pinSalt: 'remote-salt' }),
    }), 'b2');

    let applied: KeyValueSnapshot | null = null;
    const reload = vi.fn();
    const result = await syncOnOpen({
      force: true,
      applySnapshot: async (snapshot) => { applied = snapshot; },
      reload,
    });

    expect(result.status).toBe('restored');
    expect(applied!.smartfinance_transactions).toContain('後端新帳');
    // Device settings survive; a remote PIN hash is never adopted.
    expect(applied!.smartfinance_themecolor).toBe('applefluid-dark');
    expect(applied!.sf_security_v1).toContain('local-hash');
    expect(getBase()?.id).toBe('b2');
    expect(storage.getItem('smartfinance_has_onboarded')).toBe('true');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(getConflict()).toBeNull();
  });

  it('auto-restores over an empty local copy with no base', async () => {
    setToken('test-token');
    installFakeBackend(remotePayload('後端帳目'), 'b2');
    let applied: KeyValueSnapshot | null = null;
    const result = await syncOnOpen({
      force: true,
      applySnapshot: async (snapshot) => { applied = snapshot; },
      reload: vi.fn(),
    });
    expect(result.status).toBe('restored');
    expect(applied!.smartfinance_transactions).toContain('後端帳目');
    expect(getBase()?.id).toBe('b2');
  });

  it('auto-restores over a demo-only local copy', async () => {
    seedLocal({
      smartfinance_transactions: JSON.stringify([tx('demo-t1', '示範：午餐')]),
      smartfinance_categories: JSON.stringify(CATEGORIES),
      smartfinance_budgets: JSON.stringify([{ categoryId: '1', limit: 3000, spent: 0 }]),
      smartfinance_currency: 'HKD',
    });
    setToken('test-token');
    installFakeBackend(remotePayload('真帳目'), 'b2');
    let applied: KeyValueSnapshot | null = null;
    const result = await syncOnOpen({
      force: true,
      applySnapshot: async (snapshot) => { applied = snapshot; },
      reload: vi.fn(),
    });
    expect(result.status).toBe('restored');
    expect(applied!.smartfinance_transactions).toContain('真帳目');
    expect(applied!.smartfinance_transactions).not.toContain('demo-t1');
  });

  it('adopts the base without touching data when local already matches the backend', async () => {
    seedLocal(snapshotWith('相同帳目'));
    setToken('test-token');
    const backend = installFakeBackend(remotePayload('相同帳目'), 'b2');
    const applySnapshot = vi.fn(async () => undefined);
    const result = await syncOnOpen({ force: true, applySnapshot, reload: vi.fn() });
    expect(result.status).toBe('adopted');
    expect(getBase()?.id).toBe('b2');
    expect(applySnapshot).not.toHaveBeenCalled();
    expect(backend.posts).toHaveLength(0);
  });

  it('a no-token check does not wedge later checks after the token is saved', async () => {
    seedLocal(snapshotWith('本機真帳目'));
    expect((await syncOnOpen({ force: true })).status).toBe('skipped');
    setToken('test-token');
    installFakeBackend(remotePayload('後端真帳目'), 'b2');
    const result = await syncOnOpen({ force: true, applySnapshot: vi.fn(async () => undefined), reload: vi.fn() });
    expect(result.status).toBe('conflict');
  });

  it('first upgrade with no base and differing data conflicts and overwrites nothing', async () => {
    seedLocal(snapshotWith('本機真帳目'));
    setToken('test-token');
    const backend = installFakeBackend(remotePayload('後端真帳目'), 'b2');
    const applySnapshot = vi.fn(async () => undefined);
    const result = await syncOnOpen({ force: true, applySnapshot, reload: vi.fn() });
    expect(result.status).toBe('conflict');
    expect(getConflict()?.latestId).toBe('b2');
    expect(applySnapshot).not.toHaveBeenCalled();
    expect(backend.posts).toHaveLength(0);
    expect(storage.getItem('smartfinance_transactions')).toContain('本機真帳目');
  });
});

describe('conflict handling', () => {
  async function setupConflict() {
    seedLocal(snapshotWith('原版帳目'));
    setToken('test-token');
    seedBase('b1', localFingerprint());
    // Local edits after the base version...
    seedLocal(snapshotWith('本機改動'));
    // ...and the backend moved too.
    const backend = installFakeBackend(remotePayload('後端改動'), 'b2');
    const result = await syncOnOpen({ force: true, applySnapshot: vi.fn(async () => undefined), reload: vi.fn() });
    expect(result.status).toBe('conflict');
    return backend;
  }

  it('blocks auto-push and manual push until the user chooses', async () => {
    const backend = await setupConflict();
    triggerAutoBackup();
    await expect(backupToBackend()).rejects.toThrow('sync_conflict');
    expect(backend.posts).toHaveLength(0);
    expect(getConflict()).not.toBeNull();
  });

  it('keep-local pushes local over the backend and updates the base', async () => {
    const backend = await setupConflict();
    const result = await resolveConflictKeepLocal({ confirm: async () => true });
    expect(result.status).toBe('pushed');
    expect(backend.posts).toHaveLength(1);
    expect(JSON.stringify(backend.posts[0])).toContain('本機改動');
    expect(getBase()?.id).toBe('b3');
    expect(getConflict()).toBeNull();
  });

  it('use-backend restores the backend version and updates the base', async () => {
    await setupConflict();
    let applied: KeyValueSnapshot | null = null;
    const result = await resolveConflictUseBackend({
      confirm: async () => true,
      applySnapshot: async (snapshot) => { applied = snapshot; },
      reload: vi.fn(),
    });
    expect(result.status).toBe('restored');
    expect(applied!.smartfinance_transactions).toContain('後端改動');
    expect(getBase()?.id).toBe('b2');
    expect(getConflict()).toBeNull();
  });

  it('cancelling the in-app confirmation changes nothing', async () => {
    const backend = await setupConflict();
    const applySnapshot = vi.fn(async () => undefined);
    expect((await resolveConflictUseBackend({ confirm: async () => false, applySnapshot, reload: vi.fn() })).status).toBe('cancelled');
    expect((await resolveConflictKeepLocal({ confirm: async () => false })).status).toBe('cancelled');
    expect(applySnapshot).not.toHaveBeenCalled();
    expect(backend.posts).toHaveLength(0);
    expect(getConflict()).not.toBeNull();
  });

  it('push guard rejects overwriting a backend version this device is not based on', async () => {
    seedLocal(snapshotWith('原版帳目'));
    setToken('test-token');
    seedBase('b1', localFingerprint());
    seedLocal(snapshotWith('本機改動'));
    const backend = installFakeBackend(remotePayload('後端改動'), 'b2');
    await expect(backupToBackend()).rejects.toThrow('sync_conflict');
    expect(backend.posts).toHaveLength(0);
    expect(getConflict()?.latestId).toBe('b2');
  });
});

describe('fragment credentials', () => {
  function fakeLocation(hash: string) {
    const calls: string[] = [];
    return {
      loc: { hash, pathname: '/SmartFinance-Max/', search: '' },
      hist: { replaceState: (_s: unknown, _t: string, url?: string) => { calls.push(String(url)); } },
      calls,
    };
  }

  it('adopts token/backend from a bare fragment and clears it', () => {
    const { loc, hist, calls } = fakeLocation('#smartfinance_token=frag-token&smartfinance_backend=https%3A%2F%2Fbackend.example');
    expect(adoptFragmentCredentials(loc as Location, hist as History)).toBe(true);
    expect(getToken()).toBe('frag-token');
    expect(getUrl()).toBe('https://backend.example');
    expect(calls).toEqual(['/SmartFinance-Max/']);
  });

  it('preserves the hash route and other params, removing only credentials', () => {
    const { loc, hist, calls } = fakeLocation('#/settings?section=data&smartfinance_token=frag-token');
    expect(adoptFragmentCredentials(loc as Location, hist as History)).toBe(true);
    expect(getToken()).toBe('frag-token');
    expect(calls).toEqual(['/SmartFinance-Max/#/settings?section=data']);
  });

  it('preserves a bare route with no other params', () => {
    const { loc, hist, calls } = fakeLocation('#/records?smartfinance_backend=https%3A%2F%2Fbackend.example&smartfinance_token=t');
    expect(adoptFragmentCredentials(loc as Location, hist as History)).toBe(true);
    expect(calls).toEqual(['/SmartFinance-Max/#/records']);
  });

  it('preserves the GitHub Pages base path and search string', () => {
    // Buzz's own copy is https://appbuilderlee2.github.io/SmartFinance-Max/
    const calls: string[] = [];
    const loc = { hash: '#/settings?section=data&smartfinance_token=frag-token', pathname: '/SmartFinance-Max/', search: '?embed=1' };
    const hist = { replaceState: (_s: unknown, _t: string, url?: string) => { calls.push(String(url)); } };
    expect(adoptFragmentCredentials(loc as Location, hist as History)).toBe(true);
    expect(calls).toEqual(['/SmartFinance-Max/?embed=1#/settings?section=data']);
  });

  it('does nothing without credential params', () => {
    const { loc, hist, calls } = fakeLocation('#/settings?section=data');
    expect(adoptFragmentCredentials(loc as Location, hist as History)).toBe(false);
    expect(calls).toHaveLength(0);
    expect(getToken()).toBe('');
  });
});

describe('embedded safe-area', () => {
  it('pins safe-area variables only inside an iframe', () => {
    const setProperty = vi.fn();
    const doc = { documentElement: { style: { setProperty }, dataset: {} as Record<string, string> } };
    const embedded = { self: {}, top: {} };
    expect(applyEmbeddedSafeArea(embedded as unknown as Window, doc as unknown as Document)).toBe(true);
    expect(setProperty).toHaveBeenCalledWith('--sf-safe-bottom', '10px');
    expect(setProperty).toHaveBeenCalledWith('--sf-safe-top', '0px');

    setProperty.mockClear();
    const same = {};
    expect(applyEmbeddedSafeArea({ self: same, top: same } as unknown as Window, doc as unknown as Document)).toBe(false);
    expect(setProperty).not.toHaveBeenCalled();
  });
});
