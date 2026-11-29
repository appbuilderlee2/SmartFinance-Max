// SmartFinance-Max backend sync: backup / restore through the shared
// FuelMate backend API (multi-app vault, v1.1.0 contract).
//
// The backend token lives in localStorage under its own key, never in
// IndexedDB settings and never inside a backup — the same rule as the
// FuelMate sync module. Backups are the app's own JSON export
// (see utils/backup.ts), so the backend validates them with the same
// generic-app rules as import. Every call carries ?app=smartfinance-max
// so this app's backups live in their own room and never touch fuelmate.
//
// This module has no import-time side effects: DataContext drives the
// auto-backup hook, and the Settings page drives the manual actions.
import {
  BACKEND_CREDENTIAL_KEYS,
  createBackupFromSnapshot,
  parseBackupJson,
  type SmartFinanceBackup,
} from './backup';
import { getStorageSnapshot } from './storage';
import type { KeyValueSnapshot } from './indexedDb';

export const BACKEND_APP = 'smartfinance-max';
export const DEFAULT_URL = 'https://fuelmate-backend-usosuecm-workspace-smbh8e.cloady.io';
const URL_KEY = 'smartfinance_backend_url';
const TOKEN_KEY = 'smartfinance_backend_token';
const LAST_SYNC_KEY = 'smartfinance_backend_last_sync';
const AUTO_BACKUP_KEY = 'smartfinance_backend_auto_backup';
const AUTO_ERROR_KEY = 'smartfinance_backend_auto_backup_error';

const SECRET_KEY_RE = /apikey|token|password|secret/i;

function appVersion(): string {
  return typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
}

function read(key: string): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    return localStorage.getItem(key) || '';
  } catch (_) {
    return '';
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    throw new Error('storage_unavailable');
  }
}
function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch (_) {
    /* best-effort */
  }
}

export type SyncInfo = {
  at: string;
  direction: 'backup' | 'restore';
  id: string | null;
  transactions: number;
  subscriptions: number;
  cards: number;
};

export type BackendHealth = {
  ok: boolean;
  service: string;
  version: string;
  apps?: Record<string, { backups: number; latest: unknown }>;
};

export type BackendBackupEntry = {
  id: string;
  app: string;
  filename: string;
  receivedAt: string;
  sizeBytes: number;
  sha256: string;
  topLevelKeys?: string[];
};

export class BackendSyncError extends Error {
  status?: number;
  detail?: string;
  constructor(code: string, status?: number, detail?: string) {
    super(code);
    this.name = 'BackendSyncError';
    this.status = status;
    this.detail = detail;
  }
}

export function getUrl(): string {
  return read(URL_KEY).trim() || DEFAULT_URL;
}
export function setUrl(value: string): void {
  const clean = String(value || '').trim().replace(/\/+$/, '');
  if (clean) write(URL_KEY, clean);
  else remove(URL_KEY);
}
export function getToken(): string {
  return read(TOKEN_KEY).trim();
}
export function setToken(value: string): void {
  const clean = String(value || '').trim();
  if (clean) write(TOKEN_KEY, clean);
  else remove(TOKEN_KEY);
}
export function clearToken(): void {
  remove(TOKEN_KEY);
}

export function getLastSync(): SyncInfo | null {
  try {
    return JSON.parse(read(LAST_SYNC_KEY) || 'null') as SyncInfo | null;
  } catch (_) {
    return null;
  }
}
function setLastSync(info: SyncInfo): void {
  try {
    localStorage.setItem(LAST_SYNC_KEY, JSON.stringify(info));
  } catch (_) {
    /* best-effort */
  }
  notifySyncStatus();
}

export function isAutoBackupEnabled(): boolean {
  return read(AUTO_BACKUP_KEY) !== '0';
}
export function setAutoBackupEnabled(enabled: boolean): void {
  write(AUTO_BACKUP_KEY, enabled ? '1' : '0');
  notifySyncStatus();
}
export function getAutoBackupError(): string {
  return read(AUTO_ERROR_KEY) || '';
}
function setAutoBackupError(message: string): void {
  try {
    localStorage.setItem(AUTO_ERROR_KEY, String(message || 'backend_error').slice(0, 240));
  } catch (_) {
    /* best-effort */
  }
  notifySyncStatus();
}
function clearAutoBackupError(): void {
  remove(AUTO_ERROR_KEY);
  notifySyncStatus();
}

const syncStatusListeners = new Set<() => void>();
export function subscribeSyncStatus(listener: () => void): () => void {
  syncStatusListeners.add(listener);
  return () => {
    syncStatusListeners.delete(listener);
  };
}
function notifySyncStatus(): void {
  syncStatusListeners.forEach((listener) => listener());
}

// Auto-backup after a record is saved: DataContext calls triggerAutoBackup
// once a storage write commits (see contexts/DataContext.tsx), so every
// save path — transactions, categories, budgets, subscriptions, wallet,
// reserves, savings, credit cards — backs up the same way.
// Fire-and-forget: a backup must never block or break saving a record.
// No token / disabled / already up to date means do nothing, silently.
//
// Triggers are debounced: one save usually commits twice in quick
// succession (the record, then the derived budget totals), and both must
// collapse into a single backup instead of two identical uploads.
let autoBackupTimer: ReturnType<typeof setTimeout> | null = null;
let autoBackupInFlight = false;
let autoBackupQueued = false;

export function triggerAutoBackup(): void {
  if (!isAutoBackupEnabled() || !getToken()) return;
  if (autoBackupTimer) return;
  autoBackupTimer = setTimeout(() => {
    autoBackupTimer = null;
    runAutoBackup();
  }, 1000);
}

function runAutoBackup(): void {
  if (autoBackupInFlight) {
    autoBackupQueued = true;
    return;
  }
  autoBackupInFlight = true;
  backupToBackend().then(
    () => {
      clearAutoBackupError();
    },
    (error) => {
      setAutoBackupError(error instanceof Error ? error.message : 'backend_error');
    },
  ).finally(() => {
    autoBackupInFlight = false;
    if (autoBackupQueued) {
      autoBackupQueued = false;
      runAutoBackup();
    }
  });
}

export function normalizeUrl(value: string): string {
  const clean = String(value || '').trim().replace(/\/+$/, '');
  if (!clean) return DEFAULT_URL;
  let url: URL;
  try {
    url = new URL(clean);
  } catch (_) {
    throw new BackendSyncError('invalid_url');
  }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new BackendSyncError('invalid_url');
  }
  if (url.username || url.password) throw new BackendSyncError('invalid_url');
  return url.toString().replace(/\/$/, '');
}

function countArray(snapshot: KeyValueSnapshot, key: string): number {
  try {
    const value = JSON.parse(snapshot[key] || '[]');
    return Array.isArray(value) ? value.length : 0;
  } catch (_) {
    return 0;
  }
}

// Recursively drop any key that looks like a secret. The backend rejects
// payloads carrying one, and a secret must never leave this device inside
// a backup. Storage values are JSON strings, so parsed string values are
// stripped too (best-effort: an unparsable value is left untouched).
function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_RE.test(key)) continue;
      result[key] = stripSecrets(entry);
    }
    return result;
  }
  if (typeof value === 'string') {
    try {
      return JSON.stringify(stripSecrets(JSON.parse(value)));
    } catch (_) {
      return value;
    }
  }
  return value;
}

// The backup payload is the app's own JSON export. Backend credential keys
// are stripped by createBackupFromSnapshot as well; strip them here too so
// a snapshot handed in directly can never leak the token into a payload.
export function buildBackupPayload(snapshot: KeyValueSnapshot = getStorageSnapshot()): SmartFinanceBackup {
  const clean: KeyValueSnapshot = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (BACKEND_CREDENTIAL_KEYS.has(key)) continue;
    clean[key] = value;
  }
  const backup = createBackupFromSnapshot(clean, appVersion());
  return stripSecrets(backup) as SmartFinanceBackup;
}

async function request(path: string, options: { method?: string; body?: unknown } = {}): Promise<Record<string, any>> {
  const token = getToken();
  if (!token) throw new BackendSyncError('missing_token');
  const base = normalizeUrl(getUrl());
  let response: Response;
  try {
    response = await fetch(`${base}${path}?app=${BACKEND_APP}`, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(60000),
    });
  } catch (_) {
    throw new BackendSyncError('backend_unreachable');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new BackendSyncError(
      response.status === 401 || response.status === 403
        ? 'invalid_token'
        : response.status === 404
          ? 'not_found'
          : 'backend_error',
      response.status,
      String(data?.error?.message || data?.message || data?.error || '').slice(0, 240),
    );
    throw error;
  }
  return data as Record<string, any>;
}

export async function backupToBackend(): Promise<{ sync: SyncInfo } & Record<string, any>> {
  const payload = buildBackupPayload();
  const result = await request('/api/v1/backup', { method: 'POST', body: payload });
  const info: SyncInfo = {
    at: result.receivedAt || new Date().toISOString(),
    direction: 'backup',
    id: result.id || null,
    transactions: countArray(payload.storage, 'smartfinance_transactions'),
    subscriptions: countArray(payload.storage, 'smartfinance_subscriptions'),
    cards: countArray(payload.storage, 'smartfinance_creditcards'),
  };
  setLastSync(info);
  return { ...result, sync: info };
}

export async function listBackups(): Promise<BackendBackupEntry[]> {
  const result = await request('/api/v1/backups');
  return Array.isArray(result?.backups) ? (result.backups as BackendBackupEntry[]) : [];
}

export async function fetchLatestBackup(): Promise<SmartFinanceBackup> {
  const data = await request('/api/v1/backup/latest');
  return parseBackupJson(JSON.stringify(data));
}

export async function testConnection(): Promise<BackendHealth> {
  return (await request('/api/v1/health')) as BackendHealth;
}
