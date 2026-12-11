import { withTtlCache } from '../utils/ttlCache';
import { getIqfTiempoReal, getPeladoLibrasHoy } from './dashboard.service';
import { getClasificadoPorMaquinaHoy, getClasificadoResumen, getDescabezadoResumen } from './procesos.service';
import { getPeelingDailyGoal } from './shared-config.service';

/**
 * Contadores de "Producción en tiempo real": Descabezado, Clasificado,
 * Pelado e IQF del día en curso en una sola respuesta.
 *
 * Cada proceso tiene su propia clave de caché de 5 s, así un proceso lento
 * no retrasa a los demás y un error en uno no oculta los otros tres. La
 * renovación anticipada de `withTtlCache` nunca consulta SQL más seguido
 * que 10 veces la duración de la consulta, de modo que varias pantallas
 * abiertas comparten una sola lectura.
 */
export const PRODUCTION_LIVE_CACHE_MS = 5_000;

export type LiveSection<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function section<T>(name: string, loader: () => Promise<T>, forceRefresh: boolean): Promise<LiveSection<T>> {
  try {
    return { ok: true, data: await withTtlCache(`produccion-tiempo-real:v1:${name}`, PRODUCTION_LIVE_CACHE_MS, loader, forceRefresh) };
  } catch (error) {
    console.error(`[produccion-tiempo-real] Falló ${name}:`, error);
    return { ok: false, error: `No se pudieron cargar los datos de ${name}.` };
  }
}

export async function getProductionLive(forceRefresh = false) {
  const [descabezado, clasificado, pelado, iqf] = await Promise.all([
    section('descabezado', getDescabezadoResumen, forceRefresh),
    section('clasificado', async () => {
      const [resumen, porMaquina] = await Promise.all([getClasificadoResumen(), getClasificadoPorMaquinaHoy()]);
      return { resumen, maquinas: porMaquina.maquinas };
    }, forceRefresh),
    section('pelado', async () => {
      const [hoy, metaDiaria] = await Promise.all([getPeladoLibrasHoy(), getPeelingDailyGoal()]);
      return { hoy, metaDiaria };
    }, forceRefresh),
    section('IQF', () => getIqfTiempoReal(), forceRefresh),
  ]);
  return { actualizado: new Date().toISOString(), descabezado, clasificado, pelado, iqf };
}
