'use client';

import { useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';

/**
 * Keeps student records synchronized across all devices and sessions in real time
 * via Supabase Realtime, periodic API polling (5s), and window focus refresh.
 */
export function useStudentRealtimeSync() {
  const { reconcileStudentsFromServer, applyRemoteStudentDeletions } = useAppStore();

  useEffect(() => {
    const syncAll = async () => {
      try {
        const res = await fetch(`/api/students?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const remoteStudents = Array.isArray(data.students) ? data.students : null;
        const deletedKeys = Array.isArray(data.deletedKeys) ? data.deletedKeys : [];

        if (deletedKeys.length > 0) {
          applyRemoteStudentDeletions(deletedKeys);
        }
        if (remoteStudents) {
          reconcileStudentsFromServer(remoteStudents, deletedKeys);
        }
      } catch {
        // Ignore transient network errors; keep current state until next poll
      }
    };

    syncAll();

    // Refresh on window focus, visibility change, and every 5 seconds for near-instant cross-device sync
    const onFocus = () => syncAll();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncAll();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(syncAll, 5000);

    // Subscribe to Supabase Realtime Postgres Changes if configured
    let channel: any = null;
    if (supabase) {
      channel = supabase
        .channel('students-realtime-sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'students' },
          (payload: any) => {
            if (payload.eventType === 'DELETE' && payload.old) {
              const keys: string[] = [];
              if (payload.old.id) keys.push(payload.old.id);
              if (payload.old.email) keys.push(payload.old.email);
              applyRemoteStudentDeletions(keys);
            } else {
              syncAll();
            }
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [reconcileStudentsFromServer, applyRemoteStudentDeletions]);
}
