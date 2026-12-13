import React, { useState, useEffect, useCallback } from 'react';
import { WifiOff, CheckCircle2, RefreshCw } from 'lucide-react';
import api from '../services/api';
import { getPendingOfflineEncounters, flushOfflineEncounters } from '../services/offlineQueue';

export default function OfflineIndicator({ onSyncedSlip }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showReconnected, setShowReconnected] = useState(false);
  const [pendingCount, setPendingCount] = useState(() => getPendingOfflineEncounters().length);
  const [isSyncing, setIsSyncing] = useState(false);

  const runSync = useCallback(async () => {
    const pending = getPendingOfflineEncounters();
    if (pending.length === 0) {
      setPendingCount(0);
      return;
    }
    setIsSyncing(true);
    try {
      const res = await flushOfflineEncounters(api.createConsultation);
      setPendingCount(res.remainingCount);
      if (res.syncedCount > 0) {
        setShowReconnected(true);
        if (onSyncedSlip && res.syncedSlips.length > 0) {
          onSyncedSlip(res.syncedSlips[res.syncedSlips.length - 1]);
        }
        setTimeout(() => setShowReconnected(false), 3500);
      }
    } finally {
      setIsSyncing(false);
    }
  }, [onSyncedSlip]);

  useEffect(() => {
    const updateQueueCount = () => setPendingCount(getPendingOfflineEncounters().length);

    const handleOnline = () => {
      setIsOnline(true);
      runSync();
    };

    const handleOffline = () => {
      setIsOnline(false);
      setShowReconnected(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('signbridge-offline-queue-changed', updateQueueCount);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('signbridge-offline-queue-changed', updateQueueCount);
    };
  }, [runSync]);

  if (isOnline && !showReconnected && pendingCount === 0) {
    return null;
  }

  if (isOnline && pendingCount > 0) {
    return (
      <div
        role="status"
        aria-label="Offline queue pending sync status"
        style={{
          width: '100%',
          background: '#0F766E',
          color: '#FFFFFF',
          padding: '6px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          fontSize: '12px',
          fontWeight: '700',
          zIndex: 9999,
        }}
      >
        <RefreshCw size={14} />
        <span>{pendingCount} offline PHC encounter(s) waiting for SQLite sync.</span>
        <button
          type="button"
          onClick={runSync}
          disabled={isSyncing}
          style={{ padding: '3px 10px', borderRadius: '6px', background: '#FFFFFF', color: '#0F766E', fontSize: '11px', fontWeight: '800' }}
        >
          {isSyncing ? 'Syncing...' : 'Sync Now'}
        </button>
      </div>
    );
  }

  if (showReconnected) {
    return (
      <div
        role="status"
        aria-label="Network restored notification"
        style={{
          width: '100%',
          background: 'linear-gradient(90deg, #166534 0%, #15803D 100%)',
          color: '#FFFFFF',
          padding: '6px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          fontSize: '12px',
          fontWeight: '700',
          zIndex: 9999,
        }}
      >
        <CheckCircle2 size={16} />
        <span>Network Restored — Queued clinical records synced to hospital database.</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Offline PHC mode active status"
      style={{
        width: '100%',
        background: 'linear-gradient(90deg, #92400E 0%, #B45309 100%)',
        color: '#FFFFFF',
        padding: '7px 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px',
        fontSize: '12px',
        fontWeight: '700',
        zIndex: 9999,
      }}
    >
      <WifiOff size={16} />
      <span>
        Offline PHC Mode Active — Encounters queued locally ({pendingCount} pending) for auto-sync.
      </span>
    </div>
  );
}
