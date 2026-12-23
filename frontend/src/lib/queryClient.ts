import { QueryClient } from '@tanstack/react-query';

// Server data is also cached by services/apiCache.ts (see lib/cachePolicy.ts for lifetimes);
// these defaults only decide how long a mounted screen keeps its own copy.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000, // keep unused results so going back is instant
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
