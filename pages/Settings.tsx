import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BarChart3, AlertTriangle, ChevronRight, CloudOff, CloudUpload, Database, FileDown,
  Wallet, Globe, Info, Palette, RefreshCw, Search, ShieldCheck, Upload, X,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { toLocalYMD } from '../utils/date';
import { forceReloadPwa } from '../utils/pwa';
import {
  backupToCsv, mergeBackupSnapshots, previewBackupMerge, validateBackupSnapshot,
  createBackupFromSnapshot,
  parseBackupCsv,
  parseBackupJson,
  SmartFinanceBackup,
} from '../utils/backup';
import { getStorageSnapshot, replaceStorageSnapshot, flushStorage } from '../utils/storage';
import { BACKUP_EXPORT_MARKER, readBackupExportMarker, shouldRemindBackup } from '../utils/backupReminder';
import { ALL_CURRENCIES, loadPreferences, savePreferences, type AppPreferences } from '../utils/preferences';
import { Currency } from '../types';
import { createPinSecurity, disablePinSecurity, loadSecuritySettings, saveSecuritySettings, verifyPin, type SecuritySettings } from '../utils/security';
import { showAppAlert, showAppChoice, showAppConfirm, showAppPrompt } from '../utils/appDialog';
import { pinSnapshotCurrencies } from '../utils/ledgerCurrency';
import {
  backupToBackend, fetchLatestBackup, getAutoBackupError, getConflict, getLastSync, getToken, getUrl,
  isAutoBackupEnabled, listBackups, noteBackendRestore, setAutoBackupEnabled, setToken, setUrl,
  subscribeSyncStatus, syncOnOpen, testConnection, type SyncInfo,
} from '../utils/backendSync';

type Notice = { tone: 'success' | 'warning' | 'info'; text: string } | null;

const ARRAY_KEYS = [
  'smartfinance_transactions', 'smartfinance_categories', 'smartfinance_budgets',
  'smartfinance_subscriptions', 'smartfinance_creditcards', 'smartfinance_creditcard_cycles',
] as const;

const downloadText = (contents: string, filename: string, type: string) => {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const countArray = (snapshot: Record<string, string>, key: string): number => {
  try {
    const value = JSON.parse(snapshot[key] || '[]');
    return Array.isArray(value) ? value.length : 0;
  } catch {
    return 0;
  }
};

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const groupIcons = [Wallet, Palette, Globe, Database, ShieldCheck, Info];

const Settings: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const section = params.get('section') || '';
  const query = params.get('q') || '';
  const setQuery = (value: string) => setParams(value ? { q: value } : {}, { replace: true });
  const groups = [
    ['finance', '帳務管理', '分類、預算、報告、標籤與提醒'],
    ['appearance', '外觀與顯示', '主題與顯示模式'],
    ['preferences', '貨幣與格式', '主貨幣、日期與數字'],
    ['data', '資料與備份', '匯出、還原與資料檢查'],
    ['security', '安全與私隱', 'PIN、金額隱藏與私隱遮罩'],
    ['update', '關於與更新', '版本、離線與更新'],
  ];
  const show = (id: string, ...keywords: string[]) => query.trim() ? matches(...keywords) : section === id;

  const {
    resetData, currency, setCurrency, themeColor, setThemeColor, storageBackend,
  } = useData();
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [lastExport, setLastExport] = useState<number | null>(() => readBackupExportMarker(localStorage));
  const [dangerOpen, setDangerOpen] = useState(false);
  const [dangerText, setDangerText] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [diagnosticTick, setDiagnosticTick] = useState(0);
  const [versionTapCount, setVersionTapCount] = useState(0);
  const [rewardsUnlocked, setRewardsUnlocked] = useState(false);
  const [preferences, setPreferences] = useState<AppPreferences>(() => loadPreferences());
  const [security, setSecurity] = useState<SecuritySettings>(() => loadSecuritySettings());
  const [biometricStatus, setBiometricStatus] = useState('檢查中…');
  const [backendUrl, setBackendUrl] = useState(() => getUrl());
  const [backendToken, setBackendToken] = useState(() => getToken());
  const [backendAutoBackup, setBackendAutoBackup] = useState(() => isAutoBackupEnabled());
  const [lastSync, setLastSync] = useState<SyncInfo | null>(() => getLastSync());
  const [autoBackupError, setAutoBackupError] = useState(() => getAutoBackupError());
  const [syncConflict, setSyncConflict] = useState(() => getConflict());
  const [syncBusy, setSyncBusy] = useState<'test' | 'backup' | 'restore' | null>(null);

  useEffect(() => subscribeSyncStatus(() => {
    setLastSync(getLastSync());
    setAutoBackupError(getAutoBackupError());
    setSyncConflict(getConflict());
  }), []);

  const syncErrorText = (error: unknown): string => {
    if (!(error instanceof Error)) return '後端錯誤';
    switch (error.message) {
      case 'missing_token': return '請先輸入後端 Token';
      case 'invalid_token': return 'Token 不正確，請檢查後再試';
      case 'invalid_url': return '後端 URL 不正確';
      case 'backend_unreachable': return '未能連接後端，請檢查網絡或 URL';
      case 'not_found': return '後端未有備份';
      case 'empty_local': return '本機係吉／示範資料，唔會覆蓋後端；重新開 App 會自動還原後端版本。';
      case 'sync_conflict': return '同步衝突：本機同後端都有新改動，未覆蓋任何一邊。請用畫面下方橫額揀「用後端版本」或「保留本機」。';
      default: {
        const detail = (error as { detail?: string }).detail;
        if (detail) return `後端錯誤：${detail}`;
        // Validation errors from the backup itself (e.g. a missing
        // category) already carry a user-facing message.
        return error.message || '後端錯誤，請稍後再試';
      }
    }
  };

  const saveBackendSettings = () => {
    setUrl(backendUrl);
    setToken(backendToken);
    setAutoBackupEnabled(backendAutoBackup);
    setNotice({ tone: 'success', text: '後端同步設定已儲存。' });
    // Saving credentials is an open-time equivalent: pull a newer backend
    // version when this device is clean/empty/demo, or surface a conflict.
    void syncOnOpen({ force: true });
  };

  const testBackendConnection = async () => {
    setSyncBusy('test');
    try {
      const health = await testConnection();
      const count = health.apps?.['smartfinance-max']?.backups ?? 0;
      setNotice({ tone: 'success', text: `已連接後端 v${health.version}，smartfinance-max 有 ${count} 個備份。` });
    } catch (error) {
      setNotice({ tone: 'warning', text: `測試連接失敗：${syncErrorText(error)}` });
    } finally {
      setSyncBusy(null);
    }
  };

  const backupNow = async () => {
    setSyncBusy('backup');
    try {
      const result = await backupToBackend();
      setLastSync(getLastSync());
      setNotice({ tone: 'success', text: `已備份到後端：${result.sync.transactions} 筆交易、${result.sync.subscriptions} 項訂閱、${result.sync.cards} 張信用卡。` });
    } catch (error) {
      setNotice({ tone: 'warning', text: `備份失敗：${syncErrorText(error)}` });
    } finally {
      setSyncBusy(null);
    }
  };

  const restoreNow = async () => {
    setSyncBusy('restore');
    try {
      const [entries, latest] = await Promise.all([
        listBackups().catch(() => []),
        fetchLatestBackup(),
      ]);
      await restoreParsedBackup(latest, () => noteBackendRestore(latest, entries[0]?.id || null));
    } catch (error) {
      setNotice({ tone: 'warning', text: `由後端還原失敗：${syncErrorText(error)}` });
    } finally {
      setSyncBusy(null);
    }
  };

  const updatePreferences = (updates: Partial<AppPreferences>) => {
    const next = { ...preferences, ...updates };
    setPreferences(next);
    savePreferences(next);
    setDiagnosticTick(value => value + 1);
  };

  useEffect(() => {
    try { setRewardsUnlocked(localStorage.getItem('sf_rewards_unlocked') === 'true'); } catch { /* ignore */ }
    if (typeof PublicKeyCredential === 'undefined' || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
      setBiometricStatus('瀏覽器不支援');
    } else {
      void PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(available => setBiometricStatus(available ? '裝置支援' : '裝置不支援')).catch(() => setBiometricStatus('無法檢查'));
    }
  }, []);

  const updateSecurity = (updates: Partial<SecuritySettings>) => {
    const next = { ...security, ...updates };
    setSecurity(next);
    saveSecuritySettings(next);
    setDiagnosticTick(value => value + 1);
  };

  const configurePin = async () => {
    const validatePin = (value: string) => /^\d{4,8}$/.test(value) ? null : '請輸入 4 至 8 位數字。';
    const pin = await showAppPrompt('用於重新開啟 App 時解鎖。', { title: '設定 App PIN', inputType: 'password', inputMode: 'numeric', maxLength: 8, validate: validatePin, confirmLabel: '下一步' });
    if (pin === null) return;
    const confirmation = await showAppPrompt('再次輸入相同 PIN 以確認。', { title: '確認 PIN', inputType: 'password', inputMode: 'numeric', maxLength: 8, validate: validatePin, confirmLabel: '開啟 PIN 鎖' });
    if (confirmation === null) return;
    if (pin !== confirmation) { setNotice({ tone: 'warning', text: '兩次 PIN 不相同，未有更改。' }); return; }
    try {
      const next = await createPinSecurity(pin, security);
      setSecurity(next);
      setNotice({ tone: 'success', text: 'App PIN 鎖已開啟。下次重新開啟 App 需要解鎖。' });
    } catch (error) {
      setNotice({ tone: 'warning', text: error instanceof Error ? error.message : 'PIN 設定失敗' });
    }
  };

  const removePin = async () => {
    const pin = await showAppPrompt('輸入現有 PIN 以關閉 App 鎖。', { title: '關閉 PIN 鎖', inputType: 'password', inputMode: 'numeric', maxLength: 8, confirmLabel: '驗證並關閉' });
    if (pin === null) return;
    if (!await verifyPin(pin, security)) { setNotice({ tone: 'warning', text: 'PIN 不正確，App 鎖未有關閉。' }); return; }
    setSecurity(disablePinSecurity());
    setNotice({ tone: 'success', text: 'App PIN 鎖已關閉。' });
  };

  useEffect(() => {
    if (!versionTapCount) return;
    const timer = window.setTimeout(() => setVersionTapCount(0), 5000);
    return () => window.clearTimeout(timer);
  }, [versionTapCount]);

  const snapshot = useMemo(() => getStorageSnapshot(), [diagnosticTick]);
  const diagnostics = useMemo(() => {
    const invalidKeys: string[] = [];
    for (const key of ARRAY_KEYS) {
      if (!snapshot[key]) continue;
      try {
        if (!Array.isArray(JSON.parse(snapshot[key]))) invalidKeys.push(key);
      } catch {
        invalidKeys.push(key);
      }
    }
    const bytes = new Blob(Object.entries(snapshot).flat()).size;
    return {
      invalidKeys,
      bytes,
      keys: Object.keys(snapshot).length,
      transactions: countArray(snapshot, 'smartfinance_transactions'),
      budgets: countArray(snapshot, 'smartfinance_budgets'),
      subscriptions: countArray(snapshot, 'smartfinance_subscriptions'),
      cards: countArray(snapshot, 'smartfinance_creditcards'),
    };
  }, [snapshot]);

  const matches = (...terms: string[]) => {
    const normalized = query.trim().toLocaleLowerCase('zh-Hant');
    return !normalized || terms.some(term => term.toLocaleLowerCase('zh-Hant').includes(normalized));
  };

  const exportBackup = async (format: 'json' | 'csv', prefix = 'smartfinance_backup') => {
    try { await flushStorage(); }
    catch { setNotice({ tone: 'warning', text: '資料尚未寫入完成，請先重試儲存再匯出備份。' }); return false; }
    const backup = createBackupFromSnapshot(getStorageSnapshot(), __APP_VERSION__);
    const date = toLocalYMD(new Date());
    if (format === 'json') {
      downloadText(JSON.stringify(backup, null, 2), `${prefix}_${date}.json`, 'application/json');
    } else {
      downloadText(`\uFEFF${backupToCsv(backup)}`, `${prefix}_${date}.csv`, 'text/csv;charset=utf-8');
    }
    if (format === 'json') {
      const timestamp = Date.now();
      try { localStorage.setItem(BACKUP_EXPORT_MARKER, new Date(timestamp).toISOString()); setLastExport(timestamp); } catch { /* UI marker is best-effort */ }
    }
    setNotice({ tone: 'success', text: '已啟動備份下載；請確認檔案已存到裝置或「檔案」App。' });
    return true;
  };

  const restoreParsedBackup = async (backup: SmartFinanceBackup, onRestored?: () => void) => {
    const summary = [
      `App 版本：${backup.appVersion}`,
      `交易：${countArray(backup.storage, 'smartfinance_transactions')} 筆`,
      `預算：${countArray(backup.storage, 'smartfinance_budgets')} 項`,
      `訂閱：${countArray(backup.storage, 'smartfinance_subscriptions')} 項`,
      `卡券：${countArray(backup.storage, 'smartfinance_wallet')} 項`,
      `信用卡：${countArray(backup.storage, 'smartfinance_creditcards')} 張`,
    ].join('\n');
    const mode = await showAppChoice(`${summary}\n\n合併會保留現有資料；取代會以備份內容完整還原。`, [
      { label: '合併資料', value: 'merge' },
      { label: '取代並還原', value: 'replace', destructive: true },
    ], '還原備份');
    if (mode !== 'merge' && mode !== 'replace') {
      setNotice({ tone: 'info', text: '已取消還原，現有資料沒有改動。' });
      return;
    }

    await flushStorage();
    const current = getStorageSnapshot();
    let conflict: 'current' | 'incoming' = 'current';
    let restoreDeleted = false;
    if (mode === 'merge') {
      const preview = previewBackupMerge(current, backup.storage);
      const choice = await showAppChoice(`新增 ${preview.added} 項；內容衝突 ${preview.conflicts} 項；已刪除交易 ${preview.deleted} 筆。\n新增項目可能包含舊版未記錄刪除狀態的帳目，請確認備份日期。\n現有偏好及安全設定會保留。`, [
        { label: '保留現有版本並合併', value: 'current' },
        { label: '衝突項目使用備份版本', value: 'incoming', destructive: true },
      ], '預覽合併');
      if (choice !== 'current' && choice !== 'incoming') return;
      conflict = choice;
      if (preview.deleted) {
        const deletedChoice = await showAppChoice(`備份含有 ${preview.deleted} 筆你已刪除的交易。`, [
          { label: '維持刪除', value: 'skip' }, { label: '恢復這些交易', value: 'restore', destructive: true },
        ], '已刪除交易');
        if (!deletedChoice) return;
        restoreDeleted = deletedChoice === 'restore';
      }
    }
    // Always give the user a recovery file before any destructive replacement.
    if (!await exportBackup('json', 'smartfinance_還原前自動備份')) return;
    const next = mode === 'merge'
      ? mergeBackupSnapshots(current, backup.storage, { conflict, restoreDeleted })
      : pinSnapshotCurrencies(backup.storage);
    validateBackupSnapshot(next);
    await replaceStorageSnapshot(next);
    onRestored?.();
    await showAppAlert(`${mode === 'merge' ? '合併' : '取代'}完成，App 將重新載入。`);
    window.location.reload();
  };

  const importBackup = (format: 'json' | 'csv') => async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setNotice({ tone: 'warning', text: '匯入失敗：備份檔案不可大過 10MB。' });
      return;
    }
    try {
      const text = await file.text();
      await restoreParsedBackup(format === 'json' ? parseBackupJson(text) : parseBackupCsv(text));
    } catch (error) {
      setNotice({ tone: 'warning', text: `匯入失敗：${error instanceof Error ? error.message : '檔案格式錯誤'}` });
    }
  };

  const checkUpdate = async () => {
    setCheckingUpdate(true);
    try {
      if (!navigator.onLine) {
        setNotice({ tone: 'info', text: '目前離線，繼續使用現有快取版本；恢復網絡後會自動檢查。' });
        return;
      }
      const registrations = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
      await Promise.all(registrations.map(registration => registration.update()));
      setNotice({ tone: 'success', text: '已完成更新檢查；如有新版，畫面上方會顯示「重新載入」。' });
    } catch {
      setNotice({ tone: 'warning', text: '暫時無法檢查更新，稍後會在背景重試。' });
    } finally {
      setCheckingUpdate(false);
    }
  };

  const runIntegrityCheck = () => {
    setDiagnosticTick(value => value + 1);
    setNotice(diagnostics.invalidKeys.length
      ? { tone: 'warning', text: `發現 ${diagnostics.invalidKeys.length} 個資料項目格式異常，請先匯出備份。` }
      : { tone: 'success', text: `資料檢查完成：${diagnostics.keys} 個資料項目格式正常。` });
  };

  const sections = {
    finance: show('finance', '帳務', '分類', '預算', '報告', '報表', '標籤', '通知', '提醒'),
    preferences: show('preferences', '個人化', '貨幣', '格式', '日期', '每週', '負數', '符號'),
    appearance: show('appearance', '外觀', '顯示', '主題', 'SmartFinance 3.0', 'Fluid', '深色', '淺色', '系統'),
    data: show('data', '資料', 'IndexedDB', '儲存', '備份', '匯出', '匯入', '還原', '完整性', 'CSV', 'JSON', '進階', '刪除', '同步', '後端'),
    update: show('update', '離線', '更新', '快取', '重新載入', '版本'),
    security: show('security', '安全', '私隱', 'PIN', '鎖定', 'Face ID', 'Touch ID', '生物認證', '切換器'),
    danger: show('data', '進階', '危險', '清除', '重置', '刪除'),
  };

  return (
    <div className="sf-settings-page p-4 pt-safe-top mt-4 space-y-6 pb-28">
      <header>
        {(section || query) && <button className="text-primary mb-3" onClick={() => setParams({})}>‹ 返回設定</button>}
        <h1 className="sf-page-title">{groups.find(g => g[0] === section)?.[1] || '設定'}</h1>
        <p className="text-xs text-gray-500 mt-1">SmartFinance v{__APP_VERSION__}</p>
      </header>

      <label className="sf-settings-search flex items-center gap-3 px-4 py-3">
        <Search size={18} className="text-gray-500" />
        <input
          aria-label="搜尋設定"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="搜尋設定，例如：備份、貨幣、更新"
          className="bg-transparent flex-1 min-w-0 text-sm text-white placeholder:text-gray-600 outline-none"
        />
        {query ? <button aria-label="清除搜尋" onClick={() => setQuery('')}><X size={17} /></button> : null}
      </label>

      {notice ? (
        <div role="status" className={`rounded-xl border p-3 text-sm ${notice.tone === 'success' ? 'border-green-500/40 bg-green-500/10 text-green-300' : notice.tone === 'warning' ? 'border-amber-500/40 bg-amber-500/10 text-amber-200' : 'border-blue-500/40 bg-blue-500/10 text-blue-200'}`}>
          {notice.text}
        </div>
      ) : null}

      {!section && !query && diagnostics.transactions + diagnostics.cards + diagnostics.subscriptions > 0 && shouldRemindBackup(lastExport) && (
        <div role="status" className="sf-panel border border-amber-500/30 p-4 text-sm text-amber-100 flex items-center justify-between gap-3">
          <span>記帳資料只在此裝置。{lastExport ? '距離上次啟動 JSON 備份下載已超過 30 日。' : '未記錄到 JSON 備份下載。'}</span>
          <button className="shrink-0 text-primary" onClick={() => setParams({ section: 'data' })}>去備份</button>
        </div>
      )}

      {!section && !query && <div className="sf-panel sf-settings-group"><button className="sf-settings-row" aria-label="總覽" onClick={()=>navigate('/')}>
        <span className="sf-settings-icon sf-settings-icon-finance"><BarChart3 size={19}/></span>
        <span className="sf-settings-copy"><span className="sf-settings-title">總覽</span><span className="sf-settings-subtitle">收支摘要、帳目明細、統計及預算</span></span>
        <ChevronRight size={17} className="sf-settings-chevron"/>
      </button></div>}
      {!section && !query && <nav aria-label="設定分類" className="sf-settings-groups">
        {[groups.slice(0, 3), groups.slice(3)].map((group, index) => <div key={index} className="sf-panel sf-settings-group">
          {group.map(([id, title, subtitle], row) => { const GroupIcon = groupIcons[index * 3 + row]; return <button key={id} className="sf-settings-row" onClick={() => setParams({ section: id })}>
            <span className={`sf-settings-icon sf-settings-icon-${id}`}><GroupIcon size={19} /></span>
            <span className="sf-settings-copy"><span className="sf-settings-title">{title}</span><span className="sf-settings-subtitle">{id === 'preferences' ? `${currency} · ${subtitle}` : subtitle}</span></span>
            <ChevronRight size={17} className="sf-settings-chevron" />
          </button>; })}
        </div>)}
        <button disabled={checkingUpdate} onClick={checkUpdate} className="sf-settings-update text-primary"><RefreshCw size={17} />{checkingUpdate ? '檢查中…' : '檢查更新'}</button>
      </nav>}
      {(section || query) && !Object.values(sections).some(Boolean) ? (
        <div className="sf-panel p-8 text-center text-gray-400">搵唔到「{query}」相關設定</div>
      ) : null}

      {sections.finance ? (
        <section>
          <h2 className="text-gray-500 text-xs ml-3 mb-2 uppercase tracking-wider">帳務管理</h2>
          <div className="sf-panel divide-y sf-divider overflow-hidden">
            {[
              ['分類管理', '/categories'], ['月預算設定', '/budget'], ['標籤管理', '/settings/tags'], ['通知與提醒', '/settings/notifications'],
              ...(rewardsUnlocked ? [['回贈助手', '/settings/creditcards2']] : []),
            ].map(([label, path]) => (
              <button key={path} onClick={() => navigate(path, path === '/subscriptions' ? { state: { from: '/settings' } } : undefined)} className="w-full p-4 flex items-center justify-between text-white hover:bg-surface/80">
                <span>{label}</span><ChevronRight size={18} className="text-gray-500" />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {sections.preferences ? (
        <section>
          <h2 className="text-gray-500 text-xs ml-3 mb-2 uppercase tracking-wider">個人化</h2>
          <div className="sf-panel divide-y sf-divider overflow-hidden">
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-2"><Database size={17} /><span>主貨幣</span></div>
              <select aria-label="主貨幣" className="bg-transparent text-gray-300 outline-none" value={currency} onChange={event => {
                const next = event.target.value as Currency;
                setCurrency(next);
                if (!preferences.enabledCurrencies.includes(next)) updatePreferences({ enabledCurrencies: [...preferences.enabledCurrencies, next] });
              }}>
                {['TWD', 'HKD', 'USD', 'AUD', 'CNY', 'JPY', 'EUR', 'GBP'].map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </div>
            <div className="p-4 space-y-3">
              <div><div className="text-sm">常用貨幣</div><div className="text-xs text-gray-500 mt-1">新增訂閱時只顯示已選貨幣；主貨幣不可停用。</div></div>
              <div className="grid grid-cols-4 gap-2">
                {ALL_CURRENCIES.map(code => {
                  const active = preferences.enabledCurrencies.includes(code);
                  const locked = code === currency;
                  return <button key={code} disabled={locked} aria-pressed={active} onClick={() => updatePreferences({ enabledCurrencies: active ? preferences.enabledCurrencies.filter(item => item !== code) : [...preferences.enabledCurrencies, code] })} className={`rounded-lg border py-2 text-xs ${active ? 'border-primary bg-primary/10 text-primary' : 'sf-divider text-gray-500'} disabled:opacity-70`}>{code}</button>;
                })}
              </div>
            </div>
            <div className="p-4 grid grid-cols-2 gap-4">
              <label className="text-sm text-gray-300">日期格式
                <select aria-label="日期格式" value={preferences.dateFormat} onChange={event => updatePreferences({ dateFormat: event.target.value as AppPreferences['dateFormat'] })} className="mt-2 w-full sf-control rounded-lg p-2 text-white">
                  <option value="YYYY-MM-DD">2026-07-18</option><option value="DD/MM/YYYY">18/07/2026</option><option value="MM/DD/YYYY">07/18/2026</option>
                </select>
              </label>
              <label className="text-sm text-gray-300">每週開始日
                <select aria-label="每週開始日" value={preferences.weekStartsOn} onChange={event => updatePreferences({ weekStartsOn: Number(event.target.value) as 0 | 1 })} className="mt-2 w-full sf-control rounded-lg p-2 text-white">
                  <option value={1}>星期一</option><option value={0}>星期日</option>
                </select>
              </label>
              <label className="text-sm text-gray-300">貨幣符號
                <select aria-label="貨幣符號位置" value={preferences.symbolPosition} onChange={event => updatePreferences({ symbolPosition: event.target.value as AppPreferences['symbolPosition'] })} className="mt-2 w-full sf-control rounded-lg p-2 text-white">
                  <option value="before">HK$ 100</option><option value="after">100 HK$</option>
                </select>
              </label>
              <label className="text-sm text-gray-300">負數格式
                <select aria-label="負數格式" value={preferences.negativeStyle} onChange={event => updatePreferences({ negativeStyle: event.target.value as AppPreferences['negativeStyle'] })} className="mt-2 w-full sf-control rounded-lg p-2 text-white">
                  <option value="minus">-HK$ 100</option><option value="parentheses">(HK$ 100)</option>
                </select>
              </label>
            </div>

          </div>
        </section>
      ) : null}

      {sections.appearance && <section><h2 className="text-sm text-gray-500 mb-3">外觀與顯示</h2><div className="sf-panel">
            <div className="p-4">
              <div className="flex items-center gap-2 mb-3"><Palette size={17} /><span>主題</span></div>
              <div className="sf-skins">
                {['SmartFinance 3.0', '經典'].map((name,i) => {
                  const prefix = i ? 'applefluid-' : 'sf3-';
                  const mode = themeColor.match(/^(?:sf3|applefluid)-(system|light|dark)$/)?.[1] ?? 'system';
                  return <button key={name} aria-pressed={themeColor.startsWith(prefix)} onClick={() => setThemeColor(prefix + mode)}>
                    <span aria-hidden="true" className="sf-skin-preview"><i/><i/><i/></span>{name}
                  </button>;
                })}
              </div>
              <div className="sf-mode-picker" role="group" aria-label="顯示模式">
                {['跟隨系統','淺色','深色'].map((label,i) => {
                  const value = (themeColor.startsWith('sf3-') ? 'sf3-' : 'applefluid-') + ['system','light','dark'][i];
                  return <button aria-pressed={themeColor === value} key={value} onClick={() => setThemeColor(value)}>{label}</button>;
                })}
              </div>
              <details open={query ? true : undefined}><summary className="cursor-pointer py-3">其他主題</summary>
              <div className="sf-swatches">
                {[
                  ['blue', '藍色'], ['red', '紅色'], ['green', '綠色'], ['purple', '紫色'], ['orange', '橙色'],
                  ['pink', '粉紅'], ['figma', 'Figma'], ['ios26', '玻璃'], ['blackgold', '黑金'], ['tech', '科技'], ['light', '經典淺色'],
                ].map(([value, label]) => (
                  <button key={value} aria-pressed={themeColor === value} onClick={() => setThemeColor(value)}>
                    <i aria-hidden="true" className={'theme-' + value} />{label}
                  </button>
                ))}
              </div></details>
            </div>
      </div></section>}

      {sections.data ? (
        <section>
          <h2 className="text-gray-500 text-xs ml-3 mb-2 uppercase tracking-wider">資料、備份與還原</h2>
          <div className="sf-panel divide-y sf-divider overflow-hidden">
            <div className="p-4 text-sm text-gray-300">上次啟動 JSON 備份下載：{lastExport ? new Date(lastExport).toLocaleString() : '未有記錄'}<p className="mt-1 text-xs text-gray-500">下載後請檢查檔案確實已儲存；此日期不代表備份已成功存好。</p></div>
            <details open={query ? true : undefined}><summary className="p-4 cursor-pointer">資料庫狀態與檢查</summary><div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2"><Database size={18} />資料庫狀態</span>
                <span className="text-xs text-green-400">{storageBackend === 'indexeddb' ? 'IndexedDB 正常' : 'localStorage 後備'}</span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                {[[diagnostics.transactions, '交易'], [diagnostics.budgets, '預算'], [diagnostics.subscriptions, '訂閱'], [diagnostics.cards, '信用卡']].map(([value, label]) => (
                  <div key={label} className="rounded-lg bg-background/60 p-2"><div className="font-semibold">{value}</div><div className="text-[11px] text-gray-500">{label}</div></div>
                ))}
              </div>
              <div className="flex justify-between text-xs text-gray-500"><span>{diagnostics.keys} 個資料項目</span><span>約 {formatBytes(diagnostics.bytes)}</span></div>
              <button onClick={runIntegrityCheck} className="w-full rounded-lg border sf-divider py-2 text-sm flex items-center justify-center gap-2"><ShieldCheck size={16} />檢查資料完整性</button>
            </div></details>
            <div className="grid grid-cols-2 divide-x sf-divider">
              <button onClick={() => void exportBackup('json')} className="p-4 flex items-center justify-center gap-2"><FileDown size={16} />匯出 JSON</button>
              <button onClick={() => jsonInputRef.current?.click()} className="p-4 flex items-center justify-center gap-2"><Upload size={16} />還原 JSON</button>
            </div>
            <details open={query ? true : undefined}><summary className="p-4 cursor-pointer">CSV 匯入／匯出</summary><div className="grid grid-cols-2 divide-x sf-divider">
              <button onClick={() => void exportBackup('csv')} className="p-4 flex items-center justify-center gap-2"><FileDown size={16} />匯出 CSV</button>
              <button onClick={() => csvInputRef.current?.click()} className="p-4 flex items-center justify-center gap-2"><Upload size={16} />還原 CSV</button>
            </div></details>
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-2"><CloudUpload size={17} /><span>後端同步</span></div>
              <label className="block text-sm text-gray-300">後端 URL
                <input aria-label="後端 URL" value={backendUrl} onChange={event => setBackendUrl(event.target.value)} placeholder="https://…" inputMode="url" autoComplete="off" className="mt-2 w-full sf-control rounded-lg p-2 text-white" />
              </label>
              <label className="block text-sm text-gray-300">後端 Token
                <input aria-label="後端 Token" type="password" value={backendToken} onChange={event => setBackendToken(event.target.value)} placeholder="與 FuelMate 共用嘅 Token" autoComplete="off" className="mt-2 w-full sf-control rounded-lg p-2 text-white" />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-gray-300"><span><span>自動備份</span><span className="block text-xs text-gray-500 mt-1">儲存帳目後自動上載；開 App／切返前景會自動下載後端新版本。兩邊都有改動時會停低等你揀，唔會覆蓋任何一邊。</span></span><input aria-label="自動備份" type="checkbox" checked={backendAutoBackup} onChange={event => setBackendAutoBackup(event.target.checked)} className="w-5 h-5 shrink-0" /></label>
              <div className="grid grid-cols-2 gap-2">
                <button disabled={syncBusy !== null} onClick={saveBackendSettings} className="rounded-lg border sf-divider py-2 text-sm disabled:opacity-60">儲存設定</button>
                <button disabled={syncBusy !== null} onClick={() => void testBackendConnection()} className="rounded-lg border sf-divider py-2 text-sm disabled:opacity-60">{syncBusy === 'test' ? '測試中…' : '測試連接'}</button>
                <button disabled={syncBusy !== null} onClick={() => void backupNow()} className="rounded-lg border sf-divider py-2 text-sm disabled:opacity-60">{syncBusy === 'backup' ? '備份中…' : '備份到後端'}</button>
                <button disabled={syncBusy !== null} onClick={() => void restoreNow()} className="rounded-lg border sf-divider py-2 text-sm disabled:opacity-60">{syncBusy === 'restore' ? '還原中…' : '由後端還原'}</button>
              </div>
              <div className="text-xs text-gray-500">{lastSync ? `上次同步：${new Date(lastSync.at).toLocaleString()} · ${lastSync.direction === 'restore' ? '由後端還原' : '備份到後端'} · ${lastSync.transactions} 筆交易` : '未曾備份'}</div>
              {syncConflict ? <div role="alert" className="text-sm text-red-300">同步衝突：本機同後端都有新改動，自動備份已暫停。請用畫面下方橫額揀「用後端版本」或「保留本機」。</div> : null}
              {autoBackupError ? <div role="alert" className="text-sm text-red-300">自動備份失敗：{syncErrorText(new Error(autoBackupError))}</div> : null}
              <p className="text-xs text-gray-500">備份會上載成份 JSON 到你嘅後端（app=smartfinance-max，預設 Cloudflare），Token 只存於此裝置，唔會寫入備份或匯出檔案。</p>
            </div>
            <div className="p-4 text-xs text-gray-400 flex gap-2"><CloudOff size={16} className="shrink-0" />資料只儲存於此裝置。還原可選擇合併或取代；操作前會自動匯出復原備份。</div>
          </div>
          <input ref={jsonInputRef} type="file" accept="application/json,.json" className="hidden" onChange={importBackup('json')} />
          <input ref={csvInputRef} type="file" accept="text/csv,.csv" className="hidden" onChange={importBackup('csv')} />
        </section>
      ) : null}

      {sections.update ? (
        <section>
          <h2 className="text-gray-500 text-xs ml-3 mb-2 uppercase tracking-wider">離線與更新</h2>
          <div className="sf-panel divide-y sf-divider overflow-hidden">
            <button
              className="w-full p-4 flex justify-between"
              title={rewardsUnlocked ? '已解鎖' : `再按 ${Math.max(0, 20 - versionTapCount)} 次解鎖`}
              onClick={() => {
                if (rewardsUnlocked) return;
                const next = versionTapCount + 1;
                if (next < 20) { setVersionTapCount(next); return; }
                try { localStorage.setItem('sf_rewards_unlocked', 'true'); } catch { /* ignore */ }
                setRewardsUnlocked(true);
                setVersionTapCount(0);
                setNotice({ tone: 'success', text: '已解鎖信用卡回贈助手。' });
              }}
            ><span>目前版本</span><span className="text-gray-400">v{__APP_VERSION__}</span></button>
            <div className="p-4 flex justify-between"><span>網絡狀態</span><span className={navigator.onLine ? 'text-green-400' : 'text-amber-300'}>{navigator.onLine ? '已連線' : '離線模式'}</span></div>
            <button disabled={checkingUpdate} onClick={checkUpdate} className="w-full p-4 flex items-center justify-center gap-2 disabled:opacity-60"><RefreshCw size={17} className={checkingUpdate ? 'animate-spin' : ''} />{checkingUpdate ? '檢查中…' : '檢查更新'}</button>
            <button onClick={async () => { try { await flushStorage(); window.location.reload(); } catch { setNotice({ tone: 'warning', text: '資料尚未儲存，請先重試或匯出備份。' }); } }} className="w-full p-4 flex items-center justify-center gap-2"><RefreshCw size={17} />重新載入 App</button>
            <button onClick={async () => { if (await showAppConfirm('只會清除 App 快取，不會刪除 IndexedDB 財務資料。', { title: '清除快取？', confirmLabel: '清除並重新載入' })) await forceReloadPwa(); }} className="w-full p-4 flex items-center justify-center gap-2"><RefreshCw size={17} />清除快取並重新載入</button>
          </div>
        </section>
      ) : null}

      {sections.security ? (
        <section>
          <h2 className="text-gray-500 text-xs ml-3 mb-2 uppercase tracking-wider">安全與私隱</h2>
          <div className="sf-panel divide-y sf-divider overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-3">
              <div><div>App PIN 鎖</div><div className="text-xs text-gray-500 mt-1">PIN 以 PBKDF2 雜湊儲存；此鎖只限制畫面存取，財務資料本身仍以可讀資料保存在本機資料庫。</div></div>
              <button onClick={security.lockEnabled ? removePin : configurePin} className={`rounded-lg px-3 py-2 text-sm ${security.lockEnabled ? 'bg-green-500/15 text-green-300' : 'bg-primary/15 text-primary'}`}>{security.lockEnabled ? '已開啟' : '設定 PIN'}</button>
            </div>
            {security.lockEnabled ? (
              <label className="p-4 flex items-center justify-between">自動鎖定
                <select aria-label="自動鎖定時間" value={security.autoLockMinutes} onChange={event => updateSecurity({ autoLockMinutes: Number(event.target.value) as SecuritySettings['autoLockMinutes'] })} className="bg-transparent text-gray-300 outline-none">
                  <option value={0}>立即</option><option value={1}>1 分鐘</option><option value={5}>5 分鐘</option><option value={15}>15 分鐘</option><option value={30}>30 分鐘</option>
                </select>
              </label>
            ) : null}
            <div className="p-4 flex items-center justify-between"><div><div>Face ID／Touch ID 狀態</div><div className="text-xs text-gray-500 mt-1">PWA 只顯示裝置支援狀態；目前以 PIN 解鎖</div></div><span className="text-xs text-gray-400">{biometricStatus}</span></div>
            <label className="p-4 flex items-center justify-between gap-3"><div><div>金額私隱模式</div><div className="text-xs text-gray-500 mt-1">將 App 金額顯示為 ••••</div></div><input aria-label="金額私隱模式" type="checkbox" checked={security.privacyMode} onChange={event => updateSecurity({ privacyMode: event.target.checked })} className="w-5 h-5" /></label>
            <label className="p-4 flex items-center justify-between gap-3"><div><div>離開 App 時隱藏畫面</div><div className="text-xs text-gray-500 mt-1">切換 App 或鎖機時顯示私隱遮罩</div></div><input aria-label="App 切換器私隱遮罩" type="checkbox" checked={security.hideInAppSwitcher} onChange={event => updateSecurity({ hideInAppSwitcher: event.target.checked })} className="w-5 h-5" /></label>
            <div className="p-4 text-xs text-amber-200 bg-amber-500/5">資料只儲存在此裝置。清除 Safari／瀏覽器網站資料會同時刪除 IndexedDB 財務資料；操作前請先匯出 JSON 備份。</div>
          </div>
        </section>
      ) : null}

      {sections.danger ? (
        <details open={query ? true : undefined} className="sf-panel"><summary className="p-4 cursor-pointer">進階操作</summary>
          <div className="rounded-xl border border-red-500/30 bg-red-500/5 overflow-hidden">
            <button onClick={() => setDangerOpen(true)} className="w-full p-4 text-red-300 flex items-center justify-center gap-2"><AlertTriangle size={17} />刪除所有財務資料</button>
          </div>
        </details>
      ) : null}

      <div className="text-center text-xs text-gray-600 flex items-center justify-center gap-1"><Info size={13} />SmartFinance-Max · 本機優先 PWA</div>

      {dangerOpen ? (
        <div className="fixed inset-0 z-[100] bg-black/70 flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="danger-title">
          <div className="sf-panel w-full max-w-md p-5 space-y-4">
            <h2 id="danger-title" className="text-lg font-bold text-red-300">永久刪除所有資料？</h2>
            <p className="text-sm text-gray-300">交易、預算、訂閱及信用卡資料將會刪除。建議先匯出 JSON 備份。</p>
            <label className="block text-xs text-gray-400">輸入「刪除」確認
              <input autoFocus value={dangerText} onChange={event => setDangerText(event.target.value)} className="mt-2 w-full rounded-lg border border-red-500/40 bg-background p-3 text-white outline-none" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => { setDangerOpen(false); setDangerText(''); }} className="rounded-lg border sf-divider p-3">取消</button>
              <button disabled={dangerText !== '刪除'} onClick={async () => { setDangerOpen(false); await resetData(true); }} className="rounded-lg bg-red-600 p-3 text-white disabled:opacity-40">確認刪除</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default Settings;
