// SmartFinance-Max backend sync: two-way sync through the shared
// FuelMate backend API (multi-app vault, v1.1.0 contract), following the
// FuelMate two-way sync design.
//
// The backend copy is the single source of truth; each device (home-screen
// PWA, Space-embedded copy, Muse entering records via the backend) holds a
// local copy based on one backend backup version. This module tracks that
// base version plus a fingerprint of the local data at sync time, so it can
// tell "backend moved, local clean" (safe to auto-restore) apart from "both
// sides changed" (never overwrite either side; ask the user in-app — native
// confirm()/alert() are silently suppressed inside the Muse Space iframe).
//
// The backend token lives in localStorage under its own key, never in
// IndexedDB settings and never inside a backup. Backups are the app's own
// JSON export (see utils/backup.ts), so the backend validates them with the
// same generic-app rules as import. Every call carries
// ?app=smartfinance-max so this app's backups live in their own room and
// never touch fuelmate.
//
// Entry points: index.tsx calls installBackendSync() before first render
// (fragment credentials + embedded safe-area), DataContext calls
// syncOnOpen() once local data has loaded, and triggerAutoBackup() after a
// storage write commits. The Settings page drives the manual actions.
import {
  BACKEND_CREDENTIAL_KEYS,
  createBackupFromSnapshot,
  parseBackupJson,
  validateBackupSnapshot,
  type SmartFinanceBackup,
} from './backup';
import { getStorageSnapshot, replaceStorageSnapshot } from './storage';
import { pinSnapshotCurrencies } from './ledgerCurrency';
import { setOnboarded } from './firstRun';
import { showAppConfirm } from './appDialog';
import type { KeyValueSnapshot } from './indexedDb';

export const BACKEND_APP = 'smartfinance-max';
// Cloudflare is the primary backend since Cloady ran out of room and was
// shut down (FuelMate moved first, SmartFinance followed, same token).
// Cloady remains only as a manually-configured fallback URL.
export const DEFAULT_URL = 'https://fuelmate-backend.alphaleebackup.workers.dev';
export const OLD_CLOADY_URL = 'https://fuelmate-backend-usosuecm-workspace-smbh8e.cloady.io';
const URL_KEY = 'smartfinance_backend_url';
const TOKEN_KEY = 'smartfinance_backend_token';
const LAST_SYNC_KEY = 'smartfinance_backend_last_sync';
const BASE_KEY = 'smartfinance_backend_sync_base';
const AUTO_BACKUP_KEY = 'smartfinance_backend_auto_backup';
const AUTO_ERROR_KEY = 'smartfinance_backend_auto_backup_error';

const SECRET_KEY_RE = /apikey|token|password|secret/i;

// Device-local settings: preserved across an auto-restore and excluded from
// the fingerprint, so changing appearance/preferences/security on one
// device never looks like a data change or flips another device's prefs.
export const DEVICE_SETTING_KEYS = [
  'smartfinance_themecolor',
  'smartfinance_wallet_section_order',
  'sf_preferences_v1',
  'sf_security_v1',
  'sf_reminder_settings_v1',
  'smartfinance_backend_auto_backup',
  'sf.entryDraft.v1',
  'sf.tagHistory.v1',
  'smartfinance_has_onboarded',
  'sf_rewards_unlocked',
  'sf_theme_debug',
  'sf_last_backup_export_ymd',
  'sf_cc_match_source_a_v1',
  'sf_cc_match_source_b_v1',
  'smartfinance_schema_version',
  'sf_indexeddb_authoritative',
];

// Keys that must never leave this device inside a backend payload: the
// backend credentials/base markers, the PIN hash/salt, drafts and other
// device scratch state. (Appearance/preferences/reminder settings and the
// auto-backup toggle are not secret, so they still travel in the payload
// for a fresh device, but a restore preserves this device's own values.)
const PAYLOAD_EXCLUDED_KEYS = new Set([
  ...BACKEND_CREDENTIAL_KEYS,
  BASE_KEY,
  'sf_security_v1',
  'sf.entryDraft.v1',
  'sf.tagHistory.v1',
  'smartfinance_has_onboarded',
  'sf_rewards_unlocked',
  'sf_theme_debug',
  'sf_last_backup_export_ymd',
  'sf_cc_match_source_a_v1',
  'sf_cc_match_source_b_v1',
  'smartfinance_schema_version',
  'sf_indexeddb_authoritative',
]);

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

export type SyncBase = { id: string; hash: string | null; at: string };
export type SyncConflict = { latestId: string | null; receivedAt: string | null; at: string };
export type SyncNotice = { text: string; at: string };

export class BackendSyncError extends Error {
  status?: number;
  detail?: string;
  conflict?: SyncConflict;
  constructor(code: string, status?: number, detail?: string) {
    super(code);
    this.name = 'BackendSyncError';
    this.status = status;
    this.detail = detail;
  }
}

export function getUrl(): string {
  const stored = read(URL_KEY).trim().replace(/\/+$/, '');
  // One-time migration: a stored copy of the old Cloady default moves to
  // Cloudflare (same backend data, same token, token untouched). A custom
  // URL the user typed themselves is never rewritten.
  if (stored === OLD_CLOADY_URL) {
    try { write(URL_KEY, DEFAULT_URL); } catch (_) { /* return default anyway */ }
    return DEFAULT_URL;
  }
  return stored || DEFAULT_URL;
}
export function setUrl(value: string): void {
  const clean = String(value || '').trim().replace(/\/+$/, '');
  const previous = getUrl();
  if (clean) write(URL_KEY, clean);
  else remove(URL_KEY);
  // A different backend means the tracked base version is meaningless.
  if (getUrl() !== previous) clearBase();
  notifySyncStatus();
}
export function getToken(): string {
  return read(TOKEN_KEY).trim();
}
export function setToken(value: string): void {
  const clean = String(value || '').trim();
  const previous = getToken();
  if (clean) write(TOKEN_KEY, clean);
  else remove(TOKEN_KEY);
  if (clean !== previous) clearBase();
  notifySyncStatus();
}
export function clearToken(): void {
  remove(TOKEN_KEY);
  clearBase();
  notifySyncStatus();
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

// The backend backup version this device's data is based on, plus the
// fingerprint of the local data when it matched that version.
export function getBase(): SyncBase | null {
  try {
    const base = JSON.parse(read(BASE_KEY) || 'null') as SyncBase | null;
    return base && typeof base === 'object' && base.id ? base : null;
  } catch (_) {
    return null;
  }
}
function setBase(id: string | null, hash: string | null): void {
  if (!id) return;
  try {
    localStorage.setItem(BASE_KEY, JSON.stringify({ id, hash: hash || null, at: new Date().toISOString() }));
  } catch (_) {
    /* best-effort */
  }
}
export function clearBase(): void {
  remove(BASE_KEY);
  conflictInfo = null;
  conflictDismissed = false;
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

// ---- conflict / notice state (rendered by components/SyncConflictBanner) --
let conflictInfo: SyncConflict | null = null;
let conflictDismissed = false;
let syncNotice: SyncNotice | null = null;

export function getConflict(): SyncConflict | null {
  return conflictInfo;
}
export function isConflictNoticeDismissed(): boolean {
  return conflictDismissed;
}
export function dismissConflictNotice(): void {
  // "Later" only hides the banner; the conflict still blocks auto-push
  // until the user picks a side.
  conflictDismissed = true;
  notifySyncStatus();
}
export function getSyncNotice(): SyncNotice | null {
  return syncNotice;
}
export function dismissSyncNotice(): void {
  syncNotice = null;
  notifySyncStatus();
}
function showConflict(info: SyncConflict): void {
  conflictInfo = info;
  conflictDismissed = false;
  notifySyncStatus();
}
function clearConflict(): void {
  conflictInfo = null;
  conflictDismissed = false;
  notifySyncStatus();
}
function showSyncNotice(text: string): void {
  syncNotice = { text, at: new Date().toISOString() };
  notifySyncStatus();
}
function conflictError(latest: BackendBackupEntry | null): BackendSyncError {
  const info: SyncConflict = {
    latestId: latest?.id || conflictInfo?.latestId || null,
    receivedAt: latest?.receivedAt || conflictInfo?.receivedAt || null,
    at: new Date().toISOString(),
  };
  showConflict(info);
  const error = new BackendSyncError('sync_conflict');
  error.conflict = info;
  return error;
}

// ---- fingerprint -----------------------------------------------------------
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`).join(',')}}`;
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

function parseStored(value: string | undefined): unknown {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(value);
  } catch (_) {
    return value;
  }
}

// Normalise one stored value so the same data fingerprints identically
// whether it came from local IndexedDB or from the backend JSON: array
// rows sorted by id, derived budget `spent` dropped (it is recomputed
// from transactions and changes on month rollover without any user edit),
// deletion ids sorted, secret-looking nested keys stripped.
function normalizeStoredValue(key: string, value: string): unknown {
  const parsed = stripSecrets(parseStored(value));
  if (!Array.isArray(parsed)) return parsed;
  if (key === 'smartfinance_deleted_transaction_ids') {
    return [...parsed].sort((a, b) => String(a).localeCompare(String(b)));
  }
  const rows = parsed.map((row) => {
    if (key === 'smartfinance_budgets' && row && typeof row === 'object') {
      const { spent: _spent, ...rest } = row as Record<string, unknown>;
      return rest;
    }
    return row;
  });
  const rowId = (row: unknown): string => {
    if (row && typeof row === 'object') {
      const record = row as Record<string, unknown>;
      return String(record.id ?? record.categoryId ?? '');
    }
    return '';
  };
  return rows.sort((a, b) => rowId(a).localeCompare(rowId(b)));
}

// Fingerprint of a storage snapshot, excluding device settings, backend
// credentials/base markers and secret-looking keys.
export function fingerprintSnapshot(snapshot: KeyValueSnapshot): string {
  const pinned = pinSnapshotCurrencies({ ...snapshot });
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(pinned)) {
    if (BACKEND_CREDENTIAL_KEYS.has(key) || key === BASE_KEY) continue;
    if (DEVICE_SETTING_KEYS.includes(key)) continue;
    if (SECRET_KEY_RE.test(key)) continue;
    normalized[key] = normalizeStoredValue(key, value);
  }
  const text = stableStringify(normalized);
  // cyrb53: small, deterministic, good enough to spot local edits.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function fingerprintBackup(backup: SmartFinanceBackup): string {
  return fingerprintSnapshot(backup.storage);
}

export function localFingerprint(): string {
  return fingerprintSnapshot(buildBackupPayload().storage);
}

// ---- empty / demo-only local copy ------------------------------------------
const REAL_ARRAY_KEYS = [
  'smartfinance_transactions',
  'smartfinance_subscriptions',
  'smartfinance_creditcards',
  'smartfinance_wallet',
  'smartfinance_annual_reserves',
  'smartfinance_savings',
];

function parseArray(snapshot: KeyValueSnapshot, key: string): unknown[] | null {
  if (!snapshot[key]) return [];
  try {
    const value = JSON.parse(snapshot[key]);
    return Array.isArray(value) ? value : null;
  } catch (_) {
    return null;
  }
}

// A local copy with no real financial data — brand new / wiped (only the
// default categories and zero-limit budget rows the app seeds on open), or
// holding only the Welcome demo payload (demo-* ids, demo budgets, default
// categories) — has nothing to protect, so it may auto-restore from the
// backend instead of raising a conflict. Anything unparsable or mixed with
// real rows counts as real data.
export function isLocalEmptyOrDemo(snapshot: KeyValueSnapshot = getStorageSnapshot()): boolean {
  const arrays = new Map<string, unknown[]>();
  for (const key of [...REAL_ARRAY_KEYS, 'smartfinance_budgets', 'smartfinance_categories', 'smartfinance_deleted_transaction_ids']) {
    const rows = parseArray(snapshot, key);
    if (rows === null) return false;
    arrays.set(key, rows);
  }
  if ((arrays.get('smartfinance_deleted_transaction_ids') || []).length) return false;
  const budgets = arrays.get('smartfinance_budgets') as Array<Record<string, unknown>>;
  const realCounts = REAL_ARRAY_KEYS.map((key) => (arrays.get(key) || []).length);
  const isEmpty = realCounts.every((count) => count === 0)
    && budgets.every((row) => !Number(row?.limit));
  if (isEmpty) return true;

  const demoIds = (key: string): boolean => (arrays.get(key) || []).every(
    (row) => typeof (row as Record<string, unknown>)?.id === 'string'
      && String((row as Record<string, unknown>).id).startsWith('demo-'),
  );
  const categories = arrays.get('smartfinance_categories') as Array<Record<string, unknown>>;
  const hasDemoRow = ['smartfinance_transactions', 'smartfinance_subscriptions', 'smartfinance_creditcards']
    .some((key) => (arrays.get(key) || []).length > 0);
  return hasDemoRow
    && demoIds('smartfinance_transactions')
    && demoIds('smartfinance_subscriptions')
    && demoIds('smartfinance_creditcards')
    && !(arrays.get('smartfinance_wallet') || []).length
    && !(arrays.get('smartfinance_annual_reserves') || []).length
    && !(arrays.get('smartfinance_savings') || []).length
    && budgets.every((row) => ['1', '2'].includes(String(row?.categoryId)))
    && categories.every((row) => ['1', '2', '3', '4', '5', '6', '7'].includes(String(row?.id)));
}

// ---- auto-backup after a record is saved -----------------------------------
// DataContext calls triggerAutoBackup once a storage write commits, so
// every save path backs up the same way. Fire-and-forget: a backup must
// never block or break saving a record. If the backend has moved since
// this device's base version, the push is blocked (see backupToBackend)
// and the conflict banner is shown instead of overwriting.
//
// Triggers are debounced: one save usually commits twice in quick
// succession (the record, then the derived budget totals), and both must
// collapse into a single backup instead of two identical uploads.
let autoBackupTimer: ReturnType<typeof setTimeout> | null = null;
let autoBackupInFlight = false;
let autoBackupQueued = false;

export function triggerAutoBackup(): void {
  if (!isAutoBackupEnabled() || !getToken()) return;
  if (conflictInfo) return; // blocked until the user picks a side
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
  // Derived writes (budget totals, hydration replay) can trigger this
  // with no real change since the base version: nothing to push.
  const base = getBase();
  if (base && localFingerprint() === base.hash) return;
  autoBackupInFlight = true;
  backupToBackend().then(
    () => {
      clearAutoBackupError();
    },
    (error) => {
      // A conflict already shows the banner; it is not an auto-backup error.
      if (error instanceof Error && (error.message === 'sync_conflict' || error.message === 'empty_local')) return;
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

// ---- fragment credentials + embedded safe-area ------------------------------
// The Muse Space embeds this app in an iframe whose storage may not
// persist between opens. The Space can hand over the backend URL/token in
// the URL fragment (never sent to any server); adopt them, then strip them
// from the fragment so the token does not linger in the address/history.
// This app uses HashRouter, so the fragment may also carry a route:
// '#smartfinance_token=…&smartfinance_backend=…' (no route),
// '#/settings?smartfinance_token=…' or '#/settings?section=data&…' — only
// the two credential params are removed, the route and other params stay.
export function adoptFragmentCredentials(
  loc: Pick<Location, 'hash' | 'pathname' | 'search'> = location,
  hist: Pick<History, 'replaceState'> = history,
): boolean {
  try {
    const hash = loc.hash || '';
    if (!hash || hash === '#') return false;
    const raw = hash.slice(1);
    let route = '';
    let paramString = raw;
    if (raw.startsWith('/')) {
      const queryIndex = raw.indexOf('?');
      route = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;
      paramString = queryIndex >= 0 ? raw.slice(queryIndex + 1) : '';
    }
    const params = new URLSearchParams(paramString);
    const token = params.get('smartfinance_token');
    const backend = params.get('smartfinance_backend');
    if (!token && !backend) return false;
    if (backend) {
      try { setUrl(normalizeUrl(backend)); } catch (_) { /* invalid backend param: ignore, still strip */ }
    }
    if (token) setToken(token);
    params.delete('smartfinance_token');
    params.delete('smartfinance_backend');
    const remaining = params.toString();
    const newHash = route
      ? `#${route}${remaining ? `?${remaining}` : ''}`
      : (remaining ? `#${remaining}` : '');
    hist.replaceState(null, '', `${loc.pathname}${loc.search}${newHash}`);
    return true;
  } catch (_) {
    return false;
  }
}

// Embedded in the Muse Space iframe, env(safe-area-inset-*) reflects the
// host app's bars and lifts the floating nav mid-page. Inside an iframe
// the host already keeps us clear of them, so pin the safe-area variables
// (index.css / tailwind spacing read them) to small fixed values. The
// home-screen PWA is not embedded and keeps the real insets.
export function applyEmbeddedSafeArea(
  win: Pick<Window, 'self' | 'top'> = window,
  doc: Document = document,
): boolean {
  try {
    if (win.self === win.top) return false;
    doc.documentElement.style.setProperty('--sf-safe-bottom', '10px');
    doc.documentElement.style.setProperty('--sf-safe-top', '0px');
    doc.documentElement.dataset.sfEmbedded = 'true';
    return true;
  } catch (_) {
    return false;
  }
}

let syncListenersInstalled = false;
// Called from index.tsx before first render (fragment strip must happen
// before HashRouter reads the hash) and safe to call again later.
export function installBackendSync(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  applyEmbeddedSafeArea();
  adoptFragmentCredentials();
  getUrl(); // apply the Cloady -> Cloudflare migration eagerly
  if (syncListenersInstalled) return;
  syncListenersInstalled = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncOnOpen();
  });
  window.addEventListener('online', () => {
    void syncOnOpen();
  });
}

// ---- backend requests --------------------------------------------------------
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

// The backup payload is the app's own JSON export. Device-secret keys are
// stripped here on top of createBackupFromSnapshot's credential filter, so
// a snapshot handed in directly can never leak the token/PIN into a payload.
export function buildBackupPayload(snapshot: KeyValueSnapshot = getStorageSnapshot()): SmartFinanceBackup {
  const clean: KeyValueSnapshot = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (PAYLOAD_EXCLUDED_KEYS.has(key)) continue;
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

export async function listBackups(): Promise<BackendBackupEntry[]> {
  const result = await request('/api/v1/backups');
  return Array.isArray(result?.backups) ? (result.backups as BackendBackupEntry[]) : [];
}

async function latestBackupMeta(): Promise<BackendBackupEntry | null> {
  const backups = await listBackups();
  return backups[0] || null;
}

export async function fetchLatestBackup(): Promise<SmartFinanceBackup> {
  const data = await request('/api/v1/backup/latest');
  return parseBackupJson(JSON.stringify(data));
}

export async function testConnection(): Promise<BackendHealth> {
  return (await request('/api/v1/health')) as BackendHealth;
}

// Push local data to the backend. Unless forced (the user explicitly chose
// "keep this device"), never overwrite a backend version this device is
// not based on: someone else (another device, or Muse) pushed since our
// base, and overwriting would silently lose that change.
export async function backupToBackend(options: { force?: boolean } = {}): Promise<{ sync: SyncInfo } & Record<string, any>> {
  const payload = buildBackupPayload();
  const hash = fingerprintSnapshot(payload.storage);
  if (!options.force) {
    if (conflictInfo) throw conflictError(null);
    const latest = await latestBackupMeta();
    if (latest) {
      const base = getBase();
      if (base && latest.id !== base.id) throw conflictError(latest);
      if (!base && getLastSync()?.id !== latest.id) {
        // Unknown base (first run after upgrade, or a fresh device): only
        // push if local data already matches the backend exactly.
        const remote = await fetchLatestBackup();
        if (fingerprintBackup(remote) !== hash) throw conflictError(latest);
        setBase(latest.id, hash);
      }
      if (isLocalEmptyOrDemo(payload.storage) && getBase()?.id !== latest.id) {
        // An empty/demo local copy must not wipe the backend. This is not
        // a user-facing conflict: auto-pull restores the backend instead.
        throw new BackendSyncError('empty_local');
      }
    }
  }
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
  setBase(info.id, hash);
  clearConflict();
  clearAutoBackupError();
  return { ...result, sync: info };
}

// ---- restore / auto-pull -----------------------------------------------------
export type SyncDeps = {
  applySnapshot?: (snapshot: KeyValueSnapshot) => Promise<void>;
  reload?: () => void;
  confirm?: (message: string, confirmLabel: string) => Promise<boolean>;
};

function defaultReload(): void {
  try {
    if (typeof window !== 'undefined') window.location.reload();
  } catch (_) {
    /* best-effort */
  }
}

// Replace local data with a backend payload the user (or the clean-local
// auto-sync) has accepted. Device-local settings survive; device-secret
// keys from an old backup are dropped, never adopted. The base fingerprint
// is taken from the restored snapshot. React state is rebuilt by reloading,
// the same way the manual restore in Settings finishes.
async function applyBackendData(
  backup: SmartFinanceBackup,
  meta: BackendBackupEntry | null,
  deps: SyncDeps = {},
): Promise<void> {
  const local = getStorageSnapshot();
  const next: KeyValueSnapshot = { ...pinSnapshotCurrencies({ ...backup.storage }) };
  for (const key of PAYLOAD_EXCLUDED_KEYS) delete next[key];
  for (const key of DEVICE_SETTING_KEYS) {
    if (key in local) next[key] = local[key];
  }
  validateBackupSnapshot(next);
  await (deps.applySnapshot || replaceStorageSnapshot)(next);
  setBase(meta?.id || null, fingerprintSnapshot(next));
  setLastSync({
    at: new Date().toISOString(),
    direction: 'restore',
    id: meta?.id || null,
    transactions: countArray(next, 'smartfinance_transactions'),
    subscriptions: countArray(next, 'smartfinance_subscriptions'),
    cards: countArray(next, 'smartfinance_creditcards'),
  });
  clearConflict();
  clearAutoBackupError();
  // Restored real data means first-run is done: close the Welcome/demo
  // landing instead of leaving the user on it after the reload.
  setOnboarded();
  try {
    if (typeof window !== 'undefined' && /^#\/welcome(\?|$)/.test(window.location.hash)) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`);
    }
  } catch (_) {
    /* best-effort */
  }
  (deps.reload || defaultReload)();
}

async function autoRestore(
  latest: BackendBackupEntry,
  expectedHash: string | null,
  deps: SyncDeps,
): Promise<{ status: string; id?: string }> {
  // Re-check at apply time: the user may have edited while we fetched.
  const localMoved = () => !isLocalEmptyOrDemo() && !!expectedHash && localFingerprint() !== expectedHash;
  if (localMoved()) {
    showConflict({ latestId: latest.id, receivedAt: latest.receivedAt || null, at: new Date().toISOString() });
    return { status: 'conflict' };
  }
  const backup = await fetchLatestBackup();
  if (localMoved()) {
    showConflict({ latestId: latest.id, receivedAt: latest.receivedAt || null, at: new Date().toISOString() });
    return { status: 'conflict' };
  }
  await applyBackendData(backup, latest, deps);
  showSyncNotice('已同步後端最新記錄。');
  return { status: 'restored', id: latest.id };
}

// Open-time (and resume / reconnect / fragment / token-save) check. Safe
// cases sync silently; anything ambiguous leaves both sides untouched and
// shows the conflict banner.
let syncCheckInFlight: Promise<{ status: string; id?: string; error?: string }> | null = null;
let lastSyncCheckAt = 0;
export function syncOnOpen(
  options: { force?: boolean } & SyncDeps = {},
): Promise<{ status: string; id?: string; error?: string }> {
  if (syncCheckInFlight) return syncCheckInFlight;
  if (!getToken()) return Promise.resolve({ status: 'skipped' });
  if (!options.force && Date.now() - lastSyncCheckAt < 30000) {
    return Promise.resolve({ status: 'skipped' });
  }
  syncCheckInFlight = (async () => {
    lastSyncCheckAt = Date.now();
    try {
      const latest = await latestBackupMeta();
      if (!latest) return { status: 'no-backend' };
      const base = getBase();
      // Empty/demo copy: nothing real to protect, whatever base or
      // last-sync markers an earlier attempt left behind — unless it is
      // already based on the latest version (a deliberate wipe, which is
      // a local change to push, not something to resurrect over).
      if (isLocalEmptyOrDemo() && base?.id !== latest.id) {
        return await autoRestore(latest, null, options);
      }
      if (base) {
        if (latest.id === base.id) {
          return { status: localFingerprint() === base.hash ? 'up-to-date' : 'local-changes' };
        }
        if (localFingerprint() === base.hash) {
          return await autoRestore(latest, base.hash, options);
        }
        showConflict({ latestId: latest.id, receivedAt: latest.receivedAt || null, at: new Date().toISOString() });
        return { status: 'conflict' };
      }
      // No tracked base: first run after upgrade, or a fresh device.
      const remote = await fetchLatestBackup();
      const remoteHash = fingerprintBackup(remote);
      const localHash = localFingerprint();
      if (remoteHash === localHash) {
        // Local data already matches the backend exactly: adopt the base.
        setBase(latest.id, localHash);
        return { status: 'adopted', id: latest.id };
      }
      if (getLastSync()?.id === latest.id) {
        // Backend is still this device's own last push; local edits since
        // then are simply unsynced and will push normally.
        setBase(latest.id, remoteHash);
        return { status: 'local-changes' };
      }
      // Cannot tell whether the backend or this device moved: ask, and
      // overwrite nothing until the user chooses. Never auto-overwrite
      // real financial data on a first upgrade.
      showConflict({ latestId: latest.id, receivedAt: latest.receivedAt || null, at: new Date().toISOString() });
      return { status: 'conflict' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'backend_error';
      if (message !== 'backend_unreachable') setAutoBackupError(message);
      return { status: 'error', error: message };
    } finally {
      syncCheckInFlight = null;
    }
  })();
  return syncCheckInFlight;
}

async function askInApp(
  deps: SyncDeps,
  message: string,
  confirmLabel: string,
): Promise<boolean> {
  if (deps.confirm) return deps.confirm(message, confirmLabel);
  // In-app confirmation (AppDialogHost), never native confirm(): native
  // dialogs are silently suppressed inside the Muse Space iframe.
  return showAppConfirm(message, { title: '同步衝突', confirmLabel, cancelLabel: '取消', destructive: true });
}

export async function resolveConflictUseBackend(
  deps: SyncDeps = {},
): Promise<{ status: string; id?: string }> {
  if (!await askInApp(deps, '用後端版本覆蓋本機？本機未同步嘅改動會無咗。', '用後端版本')) {
    return { status: 'cancelled' };
  }
  const latest = await latestBackupMeta();
  if (!latest) return { status: 'no-backend' };
  const backup = await fetchLatestBackup();
  await applyBackendData(backup, latest, deps);
  showSyncNotice('已用後端版本。');
  return { status: 'restored', id: latest.id };
}

export async function resolveConflictKeepLocal(
  deps: SyncDeps = {},
): Promise<{ status: string; id?: string | null }> {
  if (!await askInApp(deps, '保留本機版本，並覆蓋後端？後端嗰份改動會俾本機蓋住（舊版本仍保留喺後端）。', '保留本機')) {
    return { status: 'cancelled' };
  }
  const result = await backupToBackend({ force: true });
  showSyncNotice('已保留本機版本並備份到後端。');
  return { status: 'pushed', id: result.id || null };
}

// Manual "restore from backend" in Settings finished (merge or replace):
// the backend latest is now this device's base, with the remote
// fingerprint, so any merged-in local rows count as local changes that
// may push normally instead of looking like a fresh conflict.
export function noteBackendRestore(backup: SmartFinanceBackup, latestId: string | null): void {
  setBase(latestId, fingerprintBackup(backup));
  setLastSync({
    at: new Date().toISOString(),
    direction: 'restore',
    id: latestId,
    transactions: countArray(backup.storage, 'smartfinance_transactions'),
    subscriptions: countArray(backup.storage, 'smartfinance_subscriptions'),
    cards: countArray(backup.storage, 'smartfinance_creditcards'),
  });
  clearConflict();
  clearAutoBackupError();
}
