import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { staffService } from '@/services/api';

function formatHHMM12Hour(hhmm?: string | null): string | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.slice(0, 5))) return null;
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  const d = new Date(2000, 0, 1, h, m, 0);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

/**
 * Triggers server-side auto check-out for any staff still checked in 15 minutes
 * after the school's configured close_time, and schedules a live foreground tick
 * when the cutoff time arrives while the app is open.
 */
export function useAutoCheckoutSync(enabled = true) {
  const qc = useQueryClient();

  const syncQ = useQuery({
    queryKey: ['staff-auto-checkout-sync'],
    enabled,
    queryFn: async () => {
      const res = await staffService.syncAutoCheckout();
      if (res && res.updated_count > 0) {
        void qc.invalidateQueries({ queryKey: ['teacher-my-attendance'] });
        void qc.invalidateQueries({ queryKey: ['teacher-my-attendance-today'] });
        void qc.invalidateQueries({ queryKey: ['staff-attendance'] });
        void qc.invalidateQueries({ queryKey: ['staff-attendance-history'] });
        void qc.invalidateQueries({ queryKey: ['staff-attendance-monthly'] });
      }
      return res;
    },
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  const autoTime = syncQ.data?.auto_checkout_time ?? null;
  const closeTime = syncQ.data?.close_time ?? null;
  const refetchSync = syncQ.refetch;

  // Schedule a single exact timer if cutoff is later today (within 12 hours)
  useEffect(() => {
    if (!enabled || !autoTime || !/^\d{1,2}:\d{2}$/.test(autoTime.slice(0, 5))) return;
    const [h, m] = autoTime.slice(0, 5).split(':').map(Number);
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 5);
    const delayMs = target.getTime() - now.getTime();
    if (delayMs <= 0 || delayMs > 12 * 60 * 60 * 1000) return;

    const timer = setTimeout(() => {
      void refetchSync();
    }, delayMs);
    return () => clearTimeout(timer);
  }, [enabled, autoTime, refetchSync]);

  return {
    closeTime,
    autoCheckoutTime: autoTime,
    closeTimeLabel: formatHHMM12Hour(closeTime),
    autoCheckoutLabel: formatHHMM12Hour(autoTime),
  };
}
