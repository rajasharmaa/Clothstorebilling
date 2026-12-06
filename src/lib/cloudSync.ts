import { StorageService } from './storage';

const SYNC_URL_KEY = 'tara_pos_sync_url';
const SYNC_PENDING_KEY = 'tara_pos_sync_pending';
const LAST_SYNCED_KEY = 'tara_pos_last_synced';

export type SyncStatus = 'synced' | 'syncing' | 'pending' | 'offline';

type SyncListener = (status: SyncStatus) => void;
const listeners = new Set<SyncListener>();
let currentStatus: SyncStatus =
  typeof navigator !== 'undefined' && !navigator.onLine
    ? 'offline'
    : typeof localStorage !== 'undefined' && localStorage.getItem(SYNC_PENDING_KEY) === '1'
    ? 'pending'
    : 'synced';
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let initialized = false;

function notify(status: SyncStatus) {
  currentStatus = status;
  listeners.forEach((fn) => fn(status));
}

export function getSyncUrl(): string {
  return (localStorage.getItem(SYNC_URL_KEY) || 'http://localhost:5000').replace(/\/+$/, '');
}

export function setSyncUrl(url: string): void {
  localStorage.setItem(SYNC_URL_KEY, url.trim().replace(/\/+$/, ''));
}

export function getSyncStatus(): SyncStatus {
  return currentStatus;
}

export function getLastSyncedAt(): string | null {
  return localStorage.getItem(LAST_SYNCED_KEY);
}

export function subscribeSyncStatus(fn: SyncListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function markSyncPending(): void {
  try {
    localStorage.setItem(SYNC_PENDING_KEY, '1');
    notify(navigator.onLine ? 'pending' : 'offline');
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      flushCloudSync();
    }, 1200);
  } catch {
    // Ignore storage errors
  }
}

export async function flushCloudSync(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    notify('offline');
    return false;
  }

  const url = getSyncUrl();
  if (!url) return false;

  notify('syncing');
  try {
    const snapshot = JSON.parse(StorageService.exportBackup());
    const shopId = (snapshot.settings?.shopName || 'tara_collection')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');

    const res = await fetch(`${url}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shopId, snapshot }),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    localStorage.setItem(SYNC_PENDING_KEY, '0');
    localStorage.setItem(LAST_SYNCED_KEY, data.syncedAt || new Date().toISOString());
    notify('synced');
    return true;
  } catch {
    localStorage.setItem(SYNC_PENDING_KEY, '1');
    notify(navigator.onLine ? 'pending' : 'offline');
    return false;
  }
}

export async function pullFromCloud(): Promise<{ success: boolean; error?: string }> {
  try {
    const url = getSyncUrl();
    const settings = StorageService.getSettings();
    const shopId = (settings.shopName || 'tara_collection')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    const res = await fetch(`${url}/api/pull?shopId=${encodeURIComponent(shopId)}`);
    if (!res.ok) return { success: false, error: `Server error ${res.status}` };
    const data = await res.json();
    if (!data.snapshot) return { success: false, error: 'No cloud backup found yet' };
    return StorageService.importBackup(JSON.stringify(data.snapshot));
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : 'Sync server unreachable' };
  }
}

export function initCloudSync(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('online', () => {
    flushCloudSync();
  });
  window.addEventListener('offline', () => {
    notify('offline');
  });

  // Periodic retry every 30s if offline edits are waiting
  setInterval(() => {
    if (navigator.onLine && localStorage.getItem(SYNC_PENDING_KEY) === '1') {
      flushCloudSync();
    }
  }, 30000);

  if (navigator.onLine) {
    flushCloudSync();
  }
}
