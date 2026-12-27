/** Live counts of active/pending items per admin sidebar section. */
import { useEffect, useRef } from 'react';
import { useAsync } from '../../lib/hooks';
import { getAdminActionCounts, subscribeAdminActionCounts } from './api';

export type AdminSectionKey = 'rooms' | 'admissions' | 'payments' | 'paymentApprovals' | 'food' | 'complaints' | 'communication';

export const NOTIFICATIONS_UPDATED_EVENT = 'zipnary:notifications-updated';

/** Live active/pending item counts per admin sidebar section. */
export function useSectionNotificationCounts(): Record<AdminSectionKey, number> {
  const st = useAsync(() => getAdminActionCounts(), []);
  const reloadRef = useRef(st.reload);
  reloadRef.current = st.reload;

  useEffect(() => {
    const refresh = () => reloadRef.current();
    const unsub = subscribeAdminActionCounts(refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 15_000);
    return () => {
      unsub();
      window.removeEventListener('focus', refresh);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
      window.clearInterval(timer);
    };
  }, []);

  return {
    rooms: 0,
    admissions: st.data?.admissions ?? 0,
    payments: 0,
    paymentApprovals: st.data?.paymentApprovals ?? 0,
    food: 0,
    complaints: st.data?.complaints ?? 0,
    communication: st.data?.communication ?? 0,
  };
}
