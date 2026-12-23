// The signed-in user's notifications: one shared read (30 s fresh / 5 min stale in apiCache),
// re-read every minute while the tab is visible, and refreshed right after "mark all as read".
import { useCallback, useMemo } from 'react';
import { invalidatePath } from '../services/apiCache';
import { apiRequest } from '../services/apiClient';
import type { NotificationItem } from '../types/academia';
import { useApi } from './useApi';

const PATH = '/notifications';
const POLL_MS = 60_000;

interface ApiNotification {
  id: string;
  title: string;
  detail: string;
  time_ago: string;
  path: string;
  unread: boolean;
}

const toItem = (n: ApiNotification): NotificationItem => ({
  id: n.id,
  title: n.title,
  detail: n.detail,
  timeAgo: n.time_ago,
  path: n.path,
  unread: n.unread,
});

export function useNotifications(enabled: boolean) {
  const query = useApi<ApiNotification[], NotificationItem[]>(PATH, (rows) => rows.map(toItem), {
    enabled,
    refetchInterval: POLL_MS,
  });
  const items = useMemo(() => query.data ?? [], [query.data]);

  const markAllRead = useCallback(async () => {
    await apiRequest(`${PATH}/read-all`, { method: 'POST' });
    invalidatePath(PATH); // the write rule keeps other screens cached; this list must reload
  }, []);

  return { items, markAllRead };
}
