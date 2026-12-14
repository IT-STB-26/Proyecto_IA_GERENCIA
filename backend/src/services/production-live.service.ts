import { withTtlCache } from '../utils/ttlCache';
import { getIqfTiempoReal, getPeladoLibrasHoy, getPeladoPorSala } from './dashboard.service';
import { getClasificadoPorMaquinaHoy, getClasificadoResumen, getDescabezadoResumen } from './procesos.service';
import { getClassifiedLineMachines, getIqfLineAssignments, getPeelingDailyGoal } from './shared-config.service';

import { runStbQuery } from './stb.service';
import { STAFF_CHECKS_FROM } from './production-staff.queries';
import { pickNumber, pickString } from '../utils/rows';

export async function getLiveProductionLines(area: 'clasificado' | 'iqf' = 'clasificado') {
  const [activities, mapping] = await Promise.all([
    runStbQuery(`SELECT l.IdLineaProduccion id, l.LineaProduccion nombre,
      COALESCE(NULLIF(UPPER(LTRIM(RTRIM(p.NOMBRE_PROCESO))), ''), 'SIN ÁREA') area
      FROM dbo.dcp_LineasProduccion l
      LEFT JOIN dbo.DCP_PROCESOS p ON p.ID_PROCESO = l.IdProceso
      ORDER BY area, l.LineaProduccion`, []),
    area === 'iqf' ? getIqfLineAssignments() : getClassifiedLineMachines(),
  ]);
  return { activities, mapping };
}

export async function getLiveCheckCounts() {
  const [rows, mapping, iqfMapping] = await Promise.all([
    runStbQuery(`
      DECLARE @Now datetime = CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Central America Standard Time' AS datetime);
      SELECT d.IdEmpleado, d.idActividad, h.IdLineaProduccion, CONVERT(varchar(8),d.HoraHasta,108) Salida, CONVERT(varchar(8),@Now,108) Corte,
        ROW_NUMBER() OVER (PARTITION BY d.IdEmpleado ORDER BY d.HoraDesde DESC, d.IdPagoGrupalAsistenciaDetalle DESC) Orden
      ${STAFF_CHECKS_FROM}
      WHERE h.Fecha >= CAST(@Now AS date) AND h.Fecha < DATEADD(day, 1, CAST(@Now AS date))
        AND d.HoraDesde IS NOT NULL AND d.HoraDesde <= CAST(@Now AS time)

    `, []),
    getClassifiedLineMachines(),
    getIqfLineAssignments(),
  ]);
  return countLiveChecks(rows, mapping, iqfMapping);
}

export function countLiveChecks(rows: import('./sql.service').SqlRow[], mapping: Record<string, number>, iqfMapping: Record<string, number> = {}) {
  const maquinas = [1, 2, 3].map(numero => ({ numero, personas: 0 }));
  const iqfs = [1, 2, 3].map(numero => ({ numero, personas: 0 }));
  for (const row of rows.filter(row => pickNumber(row, 'Orden') === 1)) {
    const exit = pickString(row, 'Salida');
    if (exit && exit <= pickString(row, 'Corte')) continue;
    const machine = mapping[String(pickNumber(row, 'IdLineaProduccion'))];
    if (machine) maquinas[machine - 1].personas++;
    const iqf = iqfMapping[String(pickNumber(row, 'IdLineaProduccion'))];
    if ([1, 2, 3].includes(iqf)) iqfs[iqf - 1].personas++;
  }
  return { maquinas, iqfs };
}

/**
 * Contadores de "Producción en tiempo real": Descabezado, Clasificado,
 * Pelado e IQF del día en curso en una sola respuesta.
 *
 * Los cuatro procesos se consultan juntos y se publican como una sola
 * respuesta con una hora de actualización común. La caché conserva el
 * conjunto completo, sin renovaciones independientes por proceso.
 */
export const PRODUCTION_LIVE_CACHE_MS = 30_000;

export type LiveSection<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function section<T>(name: string, loader: () => Promise<T>): Promise<LiveSection<T>> {
  try {
    return { ok: true, data: await loader() };
  } catch (error) {
    console.error(`[produccion-tiempo-real] Falló ${name}:`, error);
    return { ok: false, error: `No se pudieron cargar los datos de ${name}.` };
  }
}

export async function getProductionLive(forceRefresh = false) {
  return withTtlCache('produccion-tiempo-real:v7:pelado-libras-completas', PRODUCTION_LIVE_CACHE_MS, async () => {
    const personal = getLiveCheckCounts();
    const checks = () => personal;
    const [descabezado, clasificado, pelado, iqf] = await Promise.all([
      section('descabezado', getDescabezadoResumen),
      section('clasificado', async () => {
        const [resumen, porMaquina, personal] = await Promise.all([getClasificadoResumen(), getClasificadoPorMaquinaHoy(), checks()]);
        return { resumen, maquinas: porMaquina.maquinas, personasPorMaquina: personal.maquinas };
      }),
      section('pelado', async () => {
        const [hoy, metaDiaria, salas] = await Promise.all([getPeladoLibrasHoy(), getPeelingDailyGoal(), getPeladoPorSala(null, undefined, 'pelado')]);
        return { hoy, metaDiaria, salas: salas.salas };
      }),
      section('IQF', async () => {
        const [produccion, personal] = await Promise.all([getIqfTiempoReal(), checks()]);
        return { ...produccion, personasPorIqf: personal.iqfs };
      }),
    ]);
    return { actualizado: new Date().toISOString(), descabezado, clasificado, pelado, iqf };
  }, forceRefresh);
}
