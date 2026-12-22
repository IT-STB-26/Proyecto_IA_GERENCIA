import sql from 'mssql';
import { ITEM_RING_COUNTS_CTE } from './item-rings.queries';
import { ApiError } from '../middleware/errorHandler';
import { runQuery } from './sql.service';
import { reportCacheTtl, withTtlCache } from '../utils/ttlCache';

export interface RingPendingItem { codigoItem: string; item: string; libras: number }
export interface ExecutiveReportRow {
  arosPendientes?: RingPendingItem[];
  proceso?: string;
  tipoCliente?: string;
  cliente?: string;
  librasTotales: number;
  cantidadAros: number;
  arosSinConversionLb: number;
  reempaque: number;
  reproceso: number;
  librasFinales: number;
  maquila: number;
}
export type ExecutiveReportView = 'proceso' | 'proceso-cliente' | 'clientes';
export interface ExecutiveReport {
  fechaInicial: string;
  fechaFinal: string;
  updatedAt: string;
  rows: Record<ExecutiveReportView, ExecutiveReportRow[]>;
  totals: ExecutiveReportRow;
}

// VaEjecutivo belongs to the production customer, not the origin company.
// REGISTRO FRESCO stores the actual weight in LibrasRegistro; the item's
// PesoLibras is a presentation weight and overstates that production.
// Verified against AV_Produccion_Diaria_Resumen in December 2026.
const EXECUTIVE_SOURCE_FROM = `
FROM dbo.AV_Produccion_Diaria_2020 a
INNER JOIN dbo.Empresas e ON e.IDEmpresa = a.fkEmpresa
INNER JOIN dbo.ClientesProduccion cp ON cp.IDCliente = e.fkClienteProduccion
LEFT JOIN ItemAnillos ia ON ia.fkItem = a.IdItem
LEFT JOIN dbo.AV_Items item ON item.IdItem = a.IdItem
CROSS APPLY (VALUES (CAST(ISNULL(CASE WHEN a.fkTipo = 4
  THEN a.LibrasRegistro ELSE a.PesoLibras END, 0) AS decimal(28, 4)))) w(libras)
CROSS APPLY (VALUES (CASE WHEN UPPER(LTRIM(RTRIM(a.NombreTipoProceso))) = 'AROS'
  AND ia.AnillosPorMaster > 0 AND item.PesoLibras > 0 AND item.PacketsQty > 0
  THEN 1 ELSE 0 END)) conversion(valida)
CROSS APPLY (VALUES (
  CASE WHEN conversion.valida = 1 THEN
    CAST(w.libras / NULLIF(CAST(item.PesoLibras * item.PacketsQty AS decimal(28,4)), 0)
      * ia.AnillosPorMaster AS decimal(28,8)) ELSE 0 END,
  CASE WHEN UPPER(LTRIM(RTRIM(a.NombreTipoProceso))) = 'AROS' AND conversion.valida = 0
    THEN w.libras ELSE 0 END
)) aros(cantidad, sinConversionLb)
WHERE a.DiaProduccion2024 >= @Fecha_Inicial
  AND a.DiaProduccion2024 < DATEADD(day, 1, @Fecha_Final)
  AND cp.VaEjecutivo = 1
  AND a.ProcesadaPlanta = 1
`;

const PENDING_ITEM_CODE_SQL = "CASE WHEN aros.sinConversionLb <> 0 THEN COALESCE(NULLIF(LTRIM(RTRIM(item.CodigoItem)), ''), CONVERT(varchar(30), a.IdItem), 'Sin código') ELSE '' END";
const PENDING_ITEM_NAME_SQL = "CASE WHEN aros.sinConversionLb <> 0 THEN COALESCE(NULLIF(LTRIM(RTRIM(item.Item)), ''), 'Sin descripción') ELSE '' END";

export const EXECUTIVE_REPORTS_QUERY = `
WITH ${ITEM_RING_COUNTS_CTE}
SELECT
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreTipoProceso)), ''), 'Sin proceso') AS proceso,
  COALESCE(NULLIF(LTRIM(RTRIM(a.ClienteTipoTexto)), ''), 'Sin tipo de cliente') AS tipoCliente,
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreGrupo)), ''), 'Sin cliente') AS cliente,
  SUM(w.libras) AS librasTotales,
  SUM(aros.cantidad) AS cantidadAros,
  SUM(aros.sinConversionLb) AS arosSinConversionLb,
  ${PENDING_ITEM_CODE_SQL} AS aroPendienteCodigo,
  ${PENDING_ITEM_NAME_SQL} AS aroPendienteDescripcion,
  SUM(CASE WHEN a.fkTipo = 2 THEN w.libras ELSE 0 END) AS reempaque,
  SUM(CASE WHEN a.fkTipo = 1 THEN w.libras ELSE 0 END) AS reproceso,
  SUM(CASE WHEN a.fkTipo IN (1, 2) THEN 0 ELSE w.libras END) AS librasFinales,
  SUM(CAST(ISNULL(a.SubTotal, 0) AS decimal(28, 4))) AS maquila
${EXECUTIVE_SOURCE_FROM}
GROUP BY
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreTipoProceso)), ''), 'Sin proceso'),
  COALESCE(NULLIF(LTRIM(RTRIM(a.ClienteTipoTexto)), ''), 'Sin tipo de cliente'),
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreGrupo)), ''), 'Sin cliente'),
  ${PENDING_ITEM_CODE_SQL}, ${PENDING_ITEM_NAME_SQL}
`;

export function executiveReportDates(initial: unknown, final: unknown, today: string) {
  const fechaInicial = initial === undefined ? `${today.slice(0, 7)}-01` : initial;
  const fechaFinal = final === undefined ? today : final;
  const valid = (value: unknown): value is string => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
      && value >= '0001-01-01' && value < '9999-12-31';
  };
  if (!valid(fechaInicial) || !valid(fechaFinal)) throw new ApiError(400, 'Selecciona fechas válidas en formato YYYY-MM-DD.');
  if (fechaInicial > fechaFinal) throw new ApiError(400, 'La fecha inicial no puede ser posterior a la fecha final.');
  return { fechaInicial, fechaFinal };
}

const metrics = ['librasTotales', 'cantidadAros', 'arosSinConversionLb', 'reempaque', 'reproceso', 'librasFinales', 'maquila'] as const;
const emptyRow = (): ExecutiveReportRow => ({ arosPendientes: [], librasTotales: 0, cantidadAros: 0, arosSinConversionLb: 0, reempaque: 0, reproceso: 0, librasFinales: 0, maquila: 0 });

function pendingItemsFromRow(row: Record<string, unknown>): RingPendingItem[] {
  const libras = Number(row.arosSinConversionLb);
  return libras !== 0 && Number.isFinite(libras) ? [{ codigoItem: String(row.aroPendienteCodigo ?? 'Sin código'), item: String(row.aroPendienteDescripcion ?? 'Sin descripción'), libras }] : [];
}

function mergePendingItems(items: RingPendingItem[]): RingPendingItem[] {
  const grouped = new Map<string, RingPendingItem>();
  for (const item of items) {
    const key = JSON.stringify([item.codigoItem, item.item]);
    const previous = grouped.get(key);
    grouped.set(key, { ...item, libras: (previous?.libras ?? 0) + Math.round(item.libras * 10_000) });
  }
  return [...grouped.values()].map(item => ({ ...item, libras: item.libras / 10_000 }));
}

/** Accumulate at source precision; round only for display, never per serial. */
function groupRows(source: ExecutiveReportRow[], dimensions: ('proceso' | 'tipoCliente' | 'cliente')[]): ExecutiveReportRow[] {
  const groups = new Map<string, ExecutiveReportRow>();
  for (const row of source) {
    const key = JSON.stringify(dimensions.map(dimension => row[dimension]));
    let target = groups.get(key);
    if (!target) {
      target = emptyRow();
      for (const dimension of dimensions) target[dimension] = row[dimension];
      groups.set(key, target);
    }
    for (const metric of metrics) target[metric] += Math.round(row[metric] * 10_000);
    target.arosPendientes = mergePendingItems([...(target.arosPendientes ?? []), ...(row.arosPendientes ?? [])]);
  }
  return [...groups.values()].map(row => {
    for (const metric of metrics) row[metric] /= 10_000;
    return row;
  }).sort((a, b) => {
    for (const dimension of dimensions) {
      const result = (a[dimension] ?? '').localeCompare(b[dimension] ?? '', 'es');
      if (result) return result;
    }
    return 0;
  });
}

export function buildExecutiveReport(source: ExecutiveReportRow[], fechaInicial: string, fechaFinal: string): ExecutiveReport {
  // Keep ALMACENAMIENTO: the old process/customer screenshot omitted its
  // 37.4782 lb while including them in the other reports. Every view here
  // reconciles to the same source total.
  const clients = groupRows(source, ['cliente']).map(row => ({
    ...row,
    tipoCliente: [...new Set(source.filter(item => item.cliente === row.cliente).map(item => item.tipoCliente))].sort().join(' / '),
  }));
  return {
    fechaInicial, fechaFinal, updatedAt: new Date().toISOString(),
    rows: {
      proceso: groupRows(source, ['proceso']),
      'proceso-cliente': groupRows(source, ['tipoCliente', 'proceso']),
      clientes: clients,
    },
    totals: groupRows(source, [])[0] ?? emptyRow(),
  };
}

export async function getExecutiveReports(fechaInicial: string, fechaFinal: string, refresh = false): Promise<ExecutiveReport> {
  return withTtlCache(JSON.stringify(['reportes-ejecutivos:v4:aros-pendientes-items', { fechaInicial, fechaFinal }]), reportCacheTtl(fechaFinal, fechaInicial), async () => {
    const raw = await runQuery(EXECUTIVE_REPORTS_QUERY, [
      { name: 'Fecha_Inicial', type: sql.Date, value: fechaInicial },
      { name: 'Fecha_Final', type: sql.Date, value: fechaFinal },
    ]);
    const source = raw.map(row => {
      const item: ExecutiveReportRow = {
        proceso: String(row.proceso), tipoCliente: String(row.tipoCliente), cliente: String(row.cliente), ...emptyRow(), arosPendientes: pendingItemsFromRow(row),
      };
      for (const metric of metrics) {
        const value = Number(row[metric]);
        if (!Number.isFinite(value)) throw new Error(`Métrica ejecutiva inválida: ${metric}`);
        item[metric] = value;
      }
      return item;
    });
    return buildExecutiveReport(source, fechaInicial, fechaFinal);
  }, refresh);
}

export interface ExecutiveDetailScope {
  view: ExecutiveReportView;
  proceso?: string;
  tipoCliente?: string;
  cliente?: string;
}
export interface ExecutiveDetailRow extends ExecutiveReportRow {
  fecha: string;
  ordenProduccion: string;
  talla: string;
  estiloFinal: string;
  registros: number;
}
export function executiveDetailScope(query: Record<string, unknown>): ExecutiveDetailScope {
  const view = query.view;
  if (view !== 'proceso' && view !== 'proceso-cliente' && view !== 'clientes') throw new ApiError(400, 'Selecciona un reporte válido.');
  const keys = view === 'clientes' ? ['cliente'] as const : view === 'proceso-cliente' ? ['proceso', 'tipoCliente'] as const : ['proceso'] as const;
  const scope: ExecutiveDetailScope = { view };
  for (const key of keys) {
    const value = query[key];
    if (typeof value !== 'string' || !value.trim() || value.length > 500) throw new ApiError(400, 'La fila seleccionada no es válida.');
    scope[key] = value;
  }
  return scope;
}

export const EXECUTIVE_DETAIL_QUERY = `
WITH ${ITEM_RING_COUNTS_CTE}
SELECT
  CONVERT(varchar(10), a.DiaProduccion2024, 23) AS fecha,
  COALESCE(NULLIF(LTRIM(RTRIM(a.OrdenProduccion)), ''), 'Sin orden') AS ordenProduccion,
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreTipoProceso)), ''), 'Sin proceso') AS proceso,
  COALESCE(NULLIF(LTRIM(RTRIM(a.ClienteTipoTexto)), ''), 'Sin tipo de cliente') AS tipoCliente,
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreGrupo)), ''), 'Sin cliente') AS cliente,
  COALESCE(NULLIF(LTRIM(RTRIM(a.TallaExport)), ''), 'Sin talla') AS talla,
  COALESCE(NULLIF(LTRIM(RTRIM(a.EstiloFinal)), ''), 'Sin estilo final') AS estiloFinal,
  COUNT_BIG(*) AS registros,
  SUM(w.libras) AS librasTotales,
  SUM(aros.cantidad) AS cantidadAros,
  SUM(aros.sinConversionLb) AS arosSinConversionLb,
  ${PENDING_ITEM_CODE_SQL} AS aroPendienteCodigo,
  ${PENDING_ITEM_NAME_SQL} AS aroPendienteDescripcion,
  SUM(CASE WHEN a.fkTipo = 2 THEN w.libras ELSE 0 END) AS reempaque,
  SUM(CASE WHEN a.fkTipo = 1 THEN w.libras ELSE 0 END) AS reproceso,
  SUM(CASE WHEN a.fkTipo IN (1, 2) THEN 0 ELSE w.libras END) AS librasFinales,
  SUM(CAST(ISNULL(a.SubTotal, 0) AS decimal(28, 4))) AS maquila
${EXECUTIVE_SOURCE_FROM}
  AND (@Proceso IS NULL OR COALESCE(NULLIF(LTRIM(RTRIM(a.NombreTipoProceso)), ''), 'Sin proceso') = @Proceso)
  AND (@TipoCliente IS NULL OR COALESCE(NULLIF(LTRIM(RTRIM(a.ClienteTipoTexto)), ''), 'Sin tipo de cliente') = @TipoCliente)
  AND (@Cliente IS NULL OR COALESCE(NULLIF(LTRIM(RTRIM(a.NombreGrupo)), ''), 'Sin cliente') = @Cliente)
GROUP BY
  CONVERT(varchar(10), a.DiaProduccion2024, 23),
  COALESCE(NULLIF(LTRIM(RTRIM(a.OrdenProduccion)), ''), 'Sin orden'),
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreTipoProceso)), ''), 'Sin proceso'),
  COALESCE(NULLIF(LTRIM(RTRIM(a.ClienteTipoTexto)), ''), 'Sin tipo de cliente'),
  COALESCE(NULLIF(LTRIM(RTRIM(a.NombreGrupo)), ''), 'Sin cliente'),
  COALESCE(NULLIF(LTRIM(RTRIM(a.TallaExport)), ''), 'Sin talla'),
  COALESCE(NULLIF(LTRIM(RTRIM(a.EstiloFinal)), ''), 'Sin estilo final'),
  ${PENDING_ITEM_CODE_SQL}, ${PENDING_ITEM_NAME_SQL}
ORDER BY fecha DESC, ordenProduccion, cliente, proceso, tipoCliente, talla, estiloFinal
`;

export async function getExecutiveDetail(fechaInicial: string, fechaFinal: string, scope: ExecutiveDetailScope, refresh = false) {
  return withTtlCache(JSON.stringify(['reportes-ejecutivos-detalle:v5:aros-pendientes-items', { fechaInicial, fechaFinal }, scope]), reportCacheTtl(fechaFinal, fechaInicial), async () => {
    const raw = await runQuery(EXECUTIVE_DETAIL_QUERY, [
      { name: 'Fecha_Inicial', type: sql.Date, value: fechaInicial },
      { name: 'Fecha_Final', type: sql.Date, value: fechaFinal },
      { name: 'Proceso', type: sql.NVarChar(500), value: scope.proceso ?? null },
      { name: 'TipoCliente', type: sql.NVarChar(500), value: scope.tipoCliente ?? null },
      { name: 'Cliente', type: sql.NVarChar(500), value: scope.cliente ?? null },
    ]);
    const rows: ExecutiveDetailRow[] = raw.map(row => {
      const registros = Number(row.registros);
      if (!Number.isSafeInteger(registros) || registros < 0) throw new Error('Conteo de lecturas inválido.');
      const item: ExecutiveDetailRow = {
        fecha: String(row.fecha), ordenProduccion: String(row.ordenProduccion),
        proceso: String(row.proceso), tipoCliente: String(row.tipoCliente), cliente: String(row.cliente),
        talla: String(row.talla), estiloFinal: String(row.estiloFinal), registros, ...emptyRow(), arosPendientes: pendingItemsFromRow(row),
      };
      for (const metric of metrics) {
        const value = Number(row[metric]);
        if (!Number.isFinite(value)) throw new Error(`Métrica ejecutiva inválida: ${metric}`);
        item[metric] = value;
      }
      return item;
    });
    const totals = groupRows(rows, [])[0] ?? emptyRow();
    // Use integer source precision for daily subtotals as for the report.
    const days = new Map<string, ExecutiveDetailRow[]>();
    for (const row of rows) {
      const entries = days.get(row.fecha) ?? [];
      entries.push(row);
      days.set(row.fecha, entries);
    }
    const daily = [...days].map(([fecha, entries]) => ({ fecha, ...groupRows(entries, [])[0] }));
    return { fechaInicial, fechaFinal, scope, updatedAt: new Date().toISOString(), rows, daily, totals };
  }, refresh);
}
