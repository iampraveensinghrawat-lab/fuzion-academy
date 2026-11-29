'use client';

import { useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { useAuthStore } from '@/lib/authStore';
import { supabase } from '@/lib/supabase';

/**
 * Keeps student records synchronized across all devices and sessions in real time
 * via Supabase Realtime, periodic API polling, and local auth account merging.
 */
export function useStudentRealtimeSync() {
  const { syncEnrolledStudents, applyRemoteStudentDeletions } = useAppStore();
  const { accounts } = useAuthStore();

  useEffect(() => {
    const syncAll = async () => {
      const authStudents = accounts.filter((a) => a.role === 'student');
      try {
        const res = await fetch('/api/students', { cache: 'no-store' });
        const data = await res.json();
        const remoteStudents = Array.isArray(data.students) ? data.students : [];
        const deletedKeys = Array.isArray(data.deletedKeys) ? data.deletedKeys : [];

        if (deletedKeys.length > 0) {
          applyRemoteStudentDeletions(deletedKeys);
        }
        syncEnrolledStudents([...authStudents, ...remoteStudents], deletedKeys);
      } catch {
        syncEnrolledStudents(authStudents);
      }
    };

    syncAll();

    // Refresh on window focus and every 8 seconds for near-instant cross-device sync
    const onFocus = () => syncAll();
    window.addEventListener('focus', onFocus);
    const interval = setInterval(syncAll, 8000);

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
      clearInterval(interval);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [accounts, syncEnrolledStudents, applyRemoteStudentDeletions]);
}
