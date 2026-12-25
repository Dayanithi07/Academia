// Asks the server which data groups changed (GET /sync returns one version number per group) and
// ages only those groups in the browser cache, so other users' changes show up without a reload.
// Polls every 45 s while the tab is visible. Any error (including 404) ends polling for the session.
import { markStale } from '../services/apiCache';
import { apiRequest } from '../services/apiClient';
import type { CacheGroup } from './cachePolicy';

const INTERVAL_MS = 45_000;

type Versions = Partial<Record<CacheGroup, number>>;

/** Groups whose version differs from the last seen one (the first answer only records). */
export function changedGroups(previous: Versions | null, next: Versions): CacheGroup[] {
  if (!previous) return [];
  return (Object.keys(next) as CacheGroup[]).filter((group) => previous[group] !== next[group]);
}

export function startSyncPoller(): () => void {
  let last: Versions | null = null;
  let lastAt = 0;
  let stopped = false;

  const stop = () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };

  const poll = async () => {
    if (stopped || document.hidden) return;
    lastAt = Date.now();
    try {
      const { versions } = await apiRequest<{ versions: Versions }>('/sync');
      if (stopped) return;
      const changed = changedGroups(last, versions);
      last = versions;
      if (changed.length > 0) markStale(changed);
    } catch {
      stop(); // endpoint missing or failing: the TTLs keep data correct on their own
    }
  };

  const onVisible = () => {
    if (!document.hidden && Date.now() - lastAt >= INTERVAL_MS) void poll();
  };

  const timer = window.setInterval(() => void poll(), INTERVAL_MS);
  document.addEventListener('visibilitychange', onVisible);
  void poll();
  return stop;
}
