// Once the app has painted for a signed-in user: warm the cache for the other pages of the role
// and keep it in step with the server. Does nothing on the login and register pages.
import { useEffect } from 'react';
import { prefetchPortal } from './prefetch';
import { startSyncPoller } from './syncPoller';

export function useBackgroundSync(portal: 'Admin' | 'HOD' | 'Teacher' | 'Student', ready: boolean): void {
  useEffect(() => {
    if (!ready) return undefined;
    const cancelPrefetch = prefetchPortal(portal);
    const stopPolling = startSyncPoller();
    return () => {
      cancelPrefetch();
      stopPolling();
    };
  }, [portal, ready]);
}
