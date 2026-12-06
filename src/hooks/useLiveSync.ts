import { useEffect, useRef } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface UseLiveSyncOptions {
  /** Whether live sync is active (e.g. Boolean(user)) */
  enabled?: boolean;
  /** Public PostgreSQL tables to listen to via Supabase Realtime */
  tables: string[];
  /** Silent refresh callback executed when changes arrive or on fallback sync */
  onSync: () => void | Promise<void>;
  /** Gentle background polling interval in ms while tab is visible (0 disables) */
  intervalMs?: number;
}

/**
 * Keeps the UI synchronized across multiple devices (phone, laptop, or multiple tabs
 * logged into the same or different accounts) using:
 *  1. Supabase Realtime postgres_changes (instant WebSocket push when enabled in DB)
 *  2. Window focus / tab visibility sync
 *  3. Gentle visible-only background polling fallback (guarantees sync even if WebSockets drop)
 *  4. Browser storage event listener (for cross-tab Local Demo Mode sync)
 */
export function useLiveSync({
  enabled = true,
  tables,
  onSync,
  intervalMs = 6000,
}: UseLiveSyncOptions): void {
  const onSyncRef = useRef(onSync);
  const tablesKey = tables.join(',');

  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  useEffect(() => {
    if (!enabled) return;

    let debounceTimer: number | null = null;
    let inFlight = false;

    const triggerSync = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(async () => {
        debounceTimer = null;
        if (inFlight) return;
        inFlight = true;
        try {
          await onSyncRef.current();
        } catch {
          // Silent background sync: ignore transient network hiccups
        } finally {
          inFlight = false;
        }
      }, 250);
    };

    const tableList = tablesKey
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    // 1. Supabase Realtime subscription (unique channel per mount to avoid thrashing)
    const channel =
      isSupabaseConfigured && supabase && tableList.length > 0
        ? (() => {
            let ch = supabase.channel(
              `morastay-sync-${tableList[0]}-${Math.random().toString(36).slice(2, 9)}`
            );
            for (const table of tableList) {
              ch = ch.on(
                'postgres_changes',
                { event: '*', schema: 'public', table },
                () => {
                  triggerSync();
                }
              );
            }
            return ch.subscribe();
          })()
        : null;

    // 2. Gentle background polling fallback while tab is visible
    const intervalId =
      intervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible') {
              triggerSync();
            }
          }, intervalMs)
        : null;

    // 3. Immediate sync when switching back to the tab/window
    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync();
      }
    };

    // 4. Cross-tab sync for Local Demo Mode (localStorage)
    const handleStorage = () => {
      triggerSync();
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    window.addEventListener('storage', handleStorage);

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (intervalId !== null) window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      window.removeEventListener('storage', handleStorage);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [enabled, tablesKey, intervalMs]);
}
