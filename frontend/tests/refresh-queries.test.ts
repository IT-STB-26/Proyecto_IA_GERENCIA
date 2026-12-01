import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { manualRefreshMeta, refreshActiveQueries } from '../src/utils/refreshQueries';

test('actualiza cada variante en su clave original y conserva la política automática', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const cache = new Map();
  const stops: (() => void)[] = [];
  const reads: string[] = [];
  for (const period of ['dia', 'mes']) {
    const key = ['dashboard', 'libras-netas-proceso-dia:fechas-trabajadas-v3', { fechaInicial: '2026-01-01' }, { periodo: period, detalle: 'true' }];
    const normal = async () => [{ clientePrincipal: 'normal' }];
    const observer = new QueryObserver(client, {
      queryKey: key, queryFn: normal, staleTime: Infinity,
      initialData: [{ clientePrincipal: 'anterior' }],
      meta: manualRefreshMeta(async () => {
        reads.push(period);
        return [{ clientePrincipal: `nuevo-${period}` }];
      }, data => cache.set(period, data)),
    });
    stops.push(observer.subscribe(() => {}));
    // Dos widgets pueden compartir la misma consulta.
    const duplicate = new QueryObserver(client, observer.options);
    stops.push(duplicate.subscribe(() => {}));
  }
  await refreshActiveQueries(client);
  assert.deepEqual(reads.sort(), ['dia', 'mes']);
  for (const query of client.getQueryCache().getAll()) {
    const period = (query.queryKey[3] as { periodo: string }).periodo;
    assert.deepEqual(query.state.data, cache.get(period));
    assert.equal(query.options.staleTime, Infinity);
    assert.equal(typeof query.meta?.manualRefresh, 'function');
  }
  await refreshActiveQueries(client);
  assert.equal(reads.length, 4);
  stops.forEach(stop => stop());
  client.clear();
});

test('espera todas las respuestas y comunica errores sin reemplazar datos por vacíos', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let complete = false;
  const stops = ['failed', 'ok', 'inactive'].map(name => {
    const observer = new QueryObserver(client, {
      queryKey: ['dashboard', name], queryFn: async () => 'normal', initialData: 'anterior', staleTime: Infinity,
      meta: manualRefreshMeta(async () => {
        if (name === 'failed') throw new Error('SQL no disponible');
        if (name === 'inactive') throw new Error('No debe consultarse');
        await new Promise(resolve => setTimeout(resolve, 10));
        complete = true;
        return 'nuevo';
      }),
    });
    return name === 'inactive' ? () => {} : observer.subscribe(() => {});
  });
  await assert.rejects(refreshActiveQueries(client), /SQL no disponible/);
  assert.equal(complete, true);
  assert.equal(client.getQueryData(['dashboard', 'failed']), 'anterior');
  assert.equal(client.getQueryData(['dashboard', 'ok']), 'nuevo');
  assert.equal(client.getQueryData(['dashboard', 'inactive']), 'anterior');
  stops.forEach(stop => stop());
  client.clear();
});
