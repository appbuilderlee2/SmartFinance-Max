import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  dismissConflictNotice,
  dismissSyncNotice,
  getConflict,
  getSyncNotice,
  isConflictNoticeDismissed,
  resolveConflictKeepLocal,
  resolveConflictUseBackend,
  subscribeSyncStatus,
} from '../utils/backendSync';

// Two-way sync notices, visible on whichever page is open (not buried in
// Settings): a conflict banner with the two choices, and a short toast
// after an auto-restore / conflict resolution. Confirmations go through
// the in-app dialog (showAppConfirm) — native confirm() is suppressed
// inside the Muse Space iframe.
const SyncConflictBanner: React.FC = () => {
  useSyncExternalStore(subscribeSyncStatus, () => {
    const conflict = getConflict();
    const notice = getSyncNotice();
    return `${conflict?.latestId || ''}:${conflict?.at || ''}:${isConflictNoticeDismissed()}:${notice?.at || ''}`;
  });
  const conflict = getConflict();
  const notice = getSyncNotice();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => dismissSyncNotice(), 4000);
    return () => window.clearTimeout(timer);
  }, [notice?.at]);

  const run = (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    void action().catch(() => undefined).finally(() => setBusy(false));
  };

  if (conflict && !isConflictNoticeDismissed()) {
    return (
      <div
        role="alert"
        className="fixed left-1/2 -translate-x-1/2 z-[95] w-[calc(100%-2rem)] max-w-md rounded-2xl bg-red-950 border border-red-500 px-4 py-3 shadow-lg"
        style={{ bottom: 'calc(var(--sf-safe-bottom, 0px) + 92px)' }}
      >
        <div className="text-sm font-semibold text-red-100">
          同步衝突：本機同後端都有新改動，未覆蓋任何一邊。
        </div>
        <div className="mt-1 text-xs text-red-200">
          自動備份已暫停，請揀用邊個版本。
          {conflict.receivedAt ? `後端版本時間：${new Date(conflict.receivedAt).toLocaleString()}。` : ''}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(resolveConflictUseBackend)}
            className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-red-900 disabled:opacity-60"
          >
            用後端版本
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(resolveConflictKeepLocal)}
            className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-red-900 disabled:opacity-60"
          >
            保留本機
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={dismissConflictNotice}
            className="rounded-lg border border-red-400 px-3 py-2 text-xs font-bold text-red-100 disabled:opacity-60"
          >
            稍後
          </button>
        </div>
      </div>
    );
  }

  if (notice) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed left-1/2 -translate-x-1/2 z-[95] w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-emerald-950 border border-emerald-500 px-4 py-3 shadow-lg text-sm font-medium text-emerald-100 text-center"
        style={{ bottom: 'calc(var(--sf-safe-bottom, 0px) + 92px)' }}
      >
        {notice.text}
      </div>
    );
  }

  return null;
};

export default SyncConflictBanner;
