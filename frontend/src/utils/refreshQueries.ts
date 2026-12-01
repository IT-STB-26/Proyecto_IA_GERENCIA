import type { QueryClient } from '@tanstack/react-query';

/** Cada consulta conserva su cargador forzado, con sus filtros y caché originales. */
export function manualRefreshMeta<T>(load: () => Promise<T>, store?: (data: T) => void) {
  return { manualRefresh: async () => {
    const data = await load();
    store?.(data);
    return data;
  } };
}

export async function refreshActiveQueries(client: QueryClient, queryKey?: readonly unknown[]) {
  const queries = client.getQueryCache().findAll({ queryKey, type: 'active' })
    .filter(query => typeof query.meta?.manualRefresh === 'function');
  await Promise.all(queries.map(query => client.cancelQueries({ queryKey: query.queryKey, exact: true })));
  const results = await Promise.allSettled(queries.map(async query => {
    const originalOptions = query.options;
    try {
      return await client.fetchQuery({
        ...originalOptions,
        queryKey: query.queryKey,
        queryFn: query.meta!.manualRefresh as () => Promise<unknown>,
        staleTime: 0,
        retry: false,
      });
    } finally {
      // El refresco automático conserva el cargador normal y su política de caché.
      query.setOptions(originalOptions);
    }
  }));
  const failed = results.find(result => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
}
