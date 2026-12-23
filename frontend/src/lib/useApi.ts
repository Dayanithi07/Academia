// Reads a cached GET path for a screen. services/apiCache.ts decides what is fresh, stale or
// expired; this hook only mirrors it into react-query: data paints at once (even stale), `isLoading`
// is true only when nothing is cached, and a finished background revalidation updates the screen.
import { useQuery } from '@tanstack/react-query';
import { peek, subscribe } from '../services/apiCache';
import { apiRequest } from '../services/apiClient';
import { queryClient } from './queryClient';

export const apiKey = (path: string) => ['api', path] as const;

// One bridge for the whole app: new data from a revalidation lands in every screen showing it, and an
// invalidation (a write, a sync change) makes mounted screens read again.
subscribe((event) => {
  if (event.type === 'updated') {
    queryClient.setQueryData(apiKey(event.path), JSON.parse(event.body));
  } else {
    void queryClient.invalidateQueries({ queryKey: ['api'] });
  }
});

interface UseApiOptions {
  /** Poll interval; react-query pauses it while the tab is hidden. */
  refetchInterval?: number;
  enabled?: boolean;
}

export function useApi<T, S = T>(path: string, select?: (data: T) => S, options: UseApiOptions = {}) {
  return useQuery({
    queryKey: apiKey(path),
    // Cheap when the cache is fresh; staleness is judged by apiCache on every mount, not here.
    queryFn: () => apiRequest<T>(path),
    initialData: () => peek<T>(path)?.value,
    initialDataUpdatedAt: () => peek<T>(path)?.at,
    select,
    enabled: options.enabled,
    refetchInterval: options.refetchInterval,
  });
}
