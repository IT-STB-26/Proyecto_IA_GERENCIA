import { manualRefreshMeta, refreshActiveQueries } from '../utils/refreshQueries';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchClasificadoPorMaquinaHoy,
  fetchIqfLive,
  fetchIqfRingUnits,
  fetchIqfShiftWeek,
  fetchPeladoLibrasHoy,
  fetchPeladoLive,
  type PeladoLiveResponse,
  fetchPeladoLibrasHoyTalla,
  fetchPeladoPorSala,
  fetchProcesoResumen,
  fetchProduccionTiempoReal,
  fetchWidgetData,
  ProcesoResumenEndpoint,
} from '../api/dashboard.api';
import { useFilters } from '../context/FiltersContext';
import {
  ClasificadoPorMaquinaHoyResponse,
  DashboardEndpoint,
  DataRow,
  IqfLiveResponse,
  PeladoLibrasHoyResponse,
  PeladoLibrasHoyTallaResponse,
  PeladoPorSalaResponse,
  ProduccionTiempoRealResponse,
} from '../types';
import { getDateFilterError } from '../utils/dateFilters';

/** Todo el dashboard se actualiza automáticamente cada 5 minutos */
export const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
export const LIVE_REFRESH_INTERVAL_MS = REFRESH_INTERVAL_MS;
/** La página "Producción en tiempo real" se consulta cada 30 segundos. */
export const PRODUCTION_LIVE_INTERVAL_MS = 30_000;

interface BrowserCacheEntry<T> {
  updatedAt: number;
  data: T;
}

const CACHE_PREFIX = 'dashboard-cache:v1';

function browserCacheKey(parts: unknown[]): string {
  return `${CACHE_PREFIX}:${JSON.stringify(parts)}`;
}

function readBrowserCache<T>(key: string, maxAgeMs: number): BrowserCacheEntry<T> | undefined {
  if (typeof window === 'undefined') return undefined;

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;

    const entry = JSON.parse(raw) as BrowserCacheEntry<T>;
    if (!entry.updatedAt || Date.now() - entry.updatedAt > maxAgeMs) {
      window.localStorage.removeItem(key);
      return undefined;
    }

    return entry;
  } catch {
    window.localStorage.removeItem(key);
    return undefined;
  }
}

function writeBrowserCache<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        updatedAt: Date.now(),
        data,
      } satisfies BrowserCacheEntry<T>),
    );
  } catch {
    // Si el navegador no permite localStorage o está lleno, la app sigue consultando normal.
  }
}

export function useWidgetData(endpoint: DashboardEndpoint, extraParams?: Record<string, string>, enabled = true) {
  const { filters } = useFilters();
  const queryClient = useQueryClient();
  const filtersAreValid = !getDateFilterError(filters);
  const endpointCacheVersion = endpoint === 'iqf-horas-trabajadas-mes'
    ? `${endpoint}:promedio-horas-v2`
    : endpoint === 'recepcion-remisiones'
      ? `${endpoint}:balance-laguna-v2`
    : endpoint === 'exportaciones-por-estilo'
      ? `${endpoint}:ships-exportacion-v6`
    : endpoint === 'exportaciones-por-cliente-mes'
      ? `${endpoint}:ships-exportacion-v2`
    : endpoint === 'exportaciones-contenedores'
      ? `${endpoint}:ships-exportacion-v3`
      : endpoint === 'libras-netas-proceso-dia' || endpoint === 'libras-netas-proceso-mes'
        ? `${endpoint}:fechas-trabajadas-v3`
      : endpoint === 'pelado-por-talla'
        ? `${endpoint}:scope-pbi-v8`
      : endpoint === 'pelado-por-estilo-dia'
        ? `${endpoint}:rendimiento-jornadas-v5`
      : endpoint === 'descabezado-por-dia' || endpoint === 'descabezado-por-dia-mes'
        ? `${endpoint}:pesos-v4`
      : endpoint === 'compra-mp-por-proveedor-dia'
        ? `${endpoint}:hoso-v1`
      : endpoint === 'compra-mp-materia-prima'
        ? `${endpoint}:anio-calendario-v2`
      : endpoint;
  const cacheKey = browserCacheKey([
    'widget',
    endpointCacheVersion,
    filters.fechaInicial,
    filters.fechaFinal,
    filters.turno,
    extraParams ?? {},
  ]);
  const cached = readBrowserCache<DataRow[]>(cacheKey, REFRESH_INTERVAL_MS);

  const query = useQuery<DataRow[]>({
    queryKey: ['dashboard', endpointCacheVersion, filters, extraParams ?? {}],
    queryFn: async () => {
      const data = await fetchWidgetData(endpoint, filters, false, extraParams);
      writeBrowserCache(cacheKey, data);
      return data;
    },
    meta: manualRefreshMeta(() => fetchWidgetData(endpoint, filters, true, extraParams), data => writeBrowserCache(cacheKey, data)),
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.updatedAt,
    enabled: enabled && filtersAreValid,
    staleTime: REFRESH_INTERVAL_MS,
    refetchInterval: enabled ? REFRESH_INTERVAL_MS : false,
    refetchIntervalInBackground: true,
  });
  const refreshNow = async () => {
    const data = await fetchWidgetData(endpoint, filters, true, extraParams);
    writeBrowserCache(cacheKey, data);
    queryClient.setQueryData(['dashboard', endpointCacheVersion, filters, extraParams ?? {}], data);
    return data;
  };
  return { ...query, refreshNow };
}

export function useIqfLive() {
  const { filters } = useFilters();
  const queryClient = useQueryClient();
  const queryKey = ['dashboard', 'iqf-tiempo-real', filters.fechaFinal, filters.turno] as const;
  const cacheKey = browserCacheKey(['live', 'by-day-v2', filters.fechaFinal, filters.turno]);
  const cached = readBrowserCache<IqfLiveResponse>(cacheKey, LIVE_REFRESH_INTERVAL_MS);

  const query = useQuery<IqfLiveResponse>({
    queryKey,
    queryFn: async () => {
      const data = await fetchIqfLive(false, filters);
      writeBrowserCache(cacheKey, data);
      return data;
    },
    meta: manualRefreshMeta(() => fetchIqfLive(true, filters), data => writeBrowserCache(cacheKey, data)),
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.updatedAt,
    enabled: !getDateFilterError(filters),
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: LIVE_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const refreshNow = async (): Promise<IqfLiveResponse> => {
    const data = await fetchIqfLive(true, filters);
    writeBrowserCache(cacheKey, data);
    queryClient.setQueryData<IqfLiveResponse>(queryKey, data);
    return data;
  };

  return { ...query, refreshNow };
}

/**
 * Tarjetas, salas y tallas de pelado en una sola foto del servidor (el total
 * cuadra con la suma por sala). Usa la caché compartida del servidor y la del
 * navegador para mostrar al instante; solo «Actualizar» fuerza datos frescos.
 */
export function usePeladoLive(minHours: number | null, turno: string) {
  const cacheKey = browserCacheKey(['pelado-live:foto-v1', minHours, turno]);
  const cached = readBrowserCache<PeladoLiveResponse>(cacheKey, LIVE_REFRESH_INTERVAL_MS);
  const load = async (refresh: boolean) => {
    const data = await fetchPeladoLive(refresh, minHours, turno);
    writeBrowserCache(cacheKey, data);
    return data;
  };
  return useQuery({
    queryKey: ['dashboard', 'pelado-live:foto-v1', minHours, turno],
    queryFn: () => load(false),
    meta: manualRefreshMeta(() => load(true)),
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.updatedAt,
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: LIVE_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });
}

export type PeladoLiveQuery = ReturnType<typeof usePeladoLive>;

export function usePeladoLibrasHoy() {
  const queryClient = useQueryClient();
  const queryKey = ['dashboard', 'pelado-libras-hoy:todas-las-libras-v2'] as const;
  const cacheKey = browserCacheKey(['pelado-libras-hoy:todas-las-libras-v2', 'current']);
  const cached = readBrowserCache<PeladoLibrasHoyResponse>(cacheKey, LIVE_REFRESH_INTERVAL_MS);
  const currentCache = cached?.data.estilos.every((estilo) => typeof estilo.librasPorHora === 'number')
    && typeof cached.data.ritmoUltimaHora?.libras === 'number' ? cached : null;

  const query = useQuery<PeladoLibrasHoyResponse>({
    queryKey,
    queryFn: async () => {
      const data = await fetchPeladoLibrasHoy();
      writeBrowserCache(cacheKey, data);
      return data;
    },
    meta: manualRefreshMeta(() => fetchPeladoLibrasHoy(true), data => writeBrowserCache(cacheKey, data)),
    initialData: currentCache?.data,
    initialDataUpdatedAt: currentCache?.updatedAt,
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: LIVE_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const refreshNow = async (): Promise<PeladoLibrasHoyResponse> => {
    const data = await fetchPeladoLibrasHoy(true);
    writeBrowserCache(cacheKey, data);
    queryClient.setQueryData<PeladoLibrasHoyResponse>(queryKey, data);
    return data;
  };

  return { ...query, refreshNow };
}

/**
 * Libras peladas hoy por talla. Se consulta de forma perezosa (`enabled`):
 * cuando se muestra la talla dominante o se abre el diálogo por talla.
 */
export function usePeladoLibrasHoyTalla(enabled: boolean) {
  const queryClient = useQueryClient();
  const queryKey = ['dashboard', 'pelado-libras-hoy-talla:todas-las-libras-v2'] as const;
  const cacheKey = browserCacheKey(['pelado-libras-hoy-talla:todas-las-libras-v2', 'current']);
  const cached = readBrowserCache<PeladoLibrasHoyTallaResponse>(cacheKey, LIVE_REFRESH_INTERVAL_MS);

  const query = useQuery<PeladoLibrasHoyTallaResponse>({
    queryKey,
    queryFn: async () => {
      const data = await fetchPeladoLibrasHoyTalla();
      writeBrowserCache(cacheKey, data);
      return data;
    },
    enabled,
    meta: manualRefreshMeta(() => fetchPeladoLibrasHoyTalla(true), data => writeBrowserCache(cacheKey, data)),
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.updatedAt,
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: enabled ? LIVE_REFRESH_INTERVAL_MS : false,
    refetchIntervalInBackground: true,
  });

  const refreshNow = async (): Promise<PeladoLibrasHoyTallaResponse> => {
    const data = await fetchPeladoLibrasHoyTalla(true);
    writeBrowserCache(cacheKey, data);
    queryClient.setQueryData<PeladoLibrasHoyTallaResponse>(queryKey, data);
    return data;
  };

  return { ...query, refreshNow };
}

export function usePeladoPorSala(minHours: number | null = null, turno = '', enabled = true) {
  const queryClient = useQueryClient();
  const queryKey = ['dashboard', 'pelado-por-sala:snapshot-v5-todas', minHours, turno] as const;
  const cacheKey = browserCacheKey(['pelado-por-sala:snapshot-v5-todas', minHours, turno]);
  const cached = readBrowserCache<PeladoPorSalaResponse>(cacheKey, LIVE_REFRESH_INTERVAL_MS);
  const currentCache = Array.isArray(cached?.data.detalleTallas) && cached?.data.salas.every((sala) => typeof sala.horasTrabajadas === 'number' && Array.isArray(sala.tallasHoy)) ? cached : null;

  const query = useQuery<PeladoPorSalaResponse>({
    queryKey,
    enabled,
    queryFn: async () => {
      const data = await fetchPeladoPorSala(false, minHours, turno);
      writeBrowserCache(cacheKey, data);
      return data;
    },
    meta: manualRefreshMeta(() => fetchPeladoPorSala(true, minHours, turno), data => writeBrowserCache(cacheKey, data)),
    initialData: currentCache?.data,
    initialDataUpdatedAt: currentCache?.updatedAt,
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: enabled ? LIVE_REFRESH_INTERVAL_MS : false,
    refetchIntervalInBackground: true,
  });

  const refreshNow = async (): Promise<PeladoPorSalaResponse> => {
    const data = await fetchPeladoPorSala(true, minHours, turno);
    writeBrowserCache(cacheKey, data);
    queryClient.setQueryData<PeladoPorSalaResponse>(queryKey, data);
    return data;
  };

  return { ...query, refreshNow };
}

export function useClasificadoPorMaquinaHoy() {
  const queryClient = useQueryClient();
  const queryKey = ['dashboard', 'clasificado-por-maquina-hoy'] as const;
  const cacheKey = browserCacheKey(['clasificado-por-maquina-hoy', 'current']);
  const cached = readBrowserCache<ClasificadoPorMaquinaHoyResponse>(cacheKey, LIVE_REFRESH_INTERVAL_MS);

  const query = useQuery<ClasificadoPorMaquinaHoyResponse>({
    queryKey,
    queryFn: async () => {
      const data = await fetchClasificadoPorMaquinaHoy();
      writeBrowserCache(cacheKey, data);
      return data;
    },
    meta: manualRefreshMeta(() => fetchClasificadoPorMaquinaHoy(true), data => writeBrowserCache(cacheKey, data)),
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.updatedAt,
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: LIVE_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const refreshNow = async (): Promise<ClasificadoPorMaquinaHoyResponse> => {
    const data = await fetchClasificadoPorMaquinaHoy(true);
    writeBrowserCache(cacheKey, data);
    queryClient.setQueryData<ClasificadoPorMaquinaHoyResponse>(queryKey, data);
    return data;
  };

  return { ...query, refreshNow };
}

/**
 * Contador "en vivo" de un módulo de proceso (Recepción, Descabezado,
 * Clasificado, Exportaciones, Compra MP). Mismo patrón que `useIqfLive`:
 * refresco automático cada 5 min + caché de navegador, y `refreshNow`
 * para el botón "Actualizar".
 */
export function useProcesoResumen<T>(endpoint: ProcesoResumenEndpoint, extraParams?: Record<string, string>) {
  const queryClient = useQueryClient();
  const endpointCacheVersion = endpoint === 'descabezado-resumen'
    ? `${endpoint}:cola-entero-v3`
    : endpoint === 'recepcion-resumen'
      ? `${endpoint}:balance-laguna-v3`
    : endpoint === 'exportaciones-resumen'
      ? `${endpoint}:ships-exportacion-v2`
    : endpoint === 'compra-mp-resumen'
      ? `${endpoint}:hoy-real-v2`
    : endpoint;
  const hasExtraParams = Boolean(extraParams && Object.keys(extraParams).length > 0);
  const queryKey = ['dashboard', endpointCacheVersion, extraParams ?? {}] as const;
  const cacheKey = browserCacheKey([endpointCacheVersion, hasExtraParams ? extraParams : 'current']);
  const cached = readBrowserCache<T>(cacheKey, LIVE_REFRESH_INTERVAL_MS);
  const validCached = endpoint !== 'recepcion-resumen' || !cached
    || typeof (cached.data as Record<string, unknown>).librasRemisionHoy === 'number'
    ? cached
    : undefined;

  const query = useQuery<T>({
    queryKey,
    queryFn: async () => {
      const data = await fetchProcesoResumen<T>(endpoint, false, extraParams);
      writeBrowserCache(cacheKey, data);
      return data;
    },
    meta: manualRefreshMeta(() => fetchProcesoResumen<T>(endpoint, true, extraParams), data => writeBrowserCache(cacheKey, data)),
    initialData: validCached?.data,
    initialDataUpdatedAt: validCached?.updatedAt,
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: LIVE_REFRESH_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const refreshNow = async (): Promise<T> => {
    const data = await fetchProcesoResumen<T>(endpoint, true, extraParams);
    writeBrowserCache(cacheKey, data);
    queryClient.setQueryData<T>(queryKey, data);
    return data;
  };

  return { ...query, refreshNow };
}

/**
 * Contadores de Descabezado, Clasificado, Pelado e IQF de hoy, cada 30 s.
 * Sin caché de navegador: con este intervalo solo mostraría datos viejos.
 * Se pausa mientras la pestaña está oculta para no consultar sin que nadie mire.
 */
export function useProduccionTiempoReal() {
  return useQuery<ProduccionTiempoRealResponse>({
    queryKey: ['dashboard', 'produccion-tiempo-real'],
    queryFn: () => fetchProduccionTiempoReal(),
    meta: manualRefreshMeta(() => fetchProduccionTiempoReal(true)),
    staleTime: PRODUCTION_LIVE_INTERVAL_MS,
    refetchInterval: PRODUCTION_LIVE_INTERVAL_MS,
    refetchIntervalInBackground: false,
    placeholderData: (previous) => previous,
  });
}

/** Fuerza las consultas activas usando sus filtros y claves reales. */
export function useRefreshDashboard() {
  const { filters } = useFilters();
  const queryClient = useQueryClient();
  return async (): Promise<void> => {
    const error = getDateFilterError(filters);
    if (error) throw new Error(error);
    await refreshActiveQueries(queryClient);
  };
}

/** Unidades de aros para la tarjeta AROS de libras netas. */
export function useIqfRingUnits(enabled: boolean) {
  const { filters } = useFilters();
  return useQuery({
    queryKey: ['iqf-aros-unidades', filters.fechaInicial, filters.fechaFinal, filters.turno],
    queryFn: () => fetchIqfRingUnits(filters),
    meta: manualRefreshMeta(() => fetchIqfRingUnits(filters, true)),
    enabled: enabled && !getDateFilterError(filters),
    staleTime: REFRESH_INTERVAL_MS,
    refetchInterval: enabled ? REFRESH_INTERVAL_MS : false,
  });
}

export function useIqfShiftWeek(enabled: boolean) {
  const { filters } = useFilters();
  return useQuery({
    queryKey: ['iqf-turnos-semana', filters.fechaFinal, filters.turno],
    queryFn: () => fetchIqfShiftWeek(filters),
    meta: manualRefreshMeta(() => fetchIqfShiftWeek(filters, true)),
    enabled: enabled && !getDateFilterError(filters),
    staleTime: LIVE_REFRESH_INTERVAL_MS,
    refetchInterval: enabled ? LIVE_REFRESH_INTERVAL_MS : false,
  });
}
