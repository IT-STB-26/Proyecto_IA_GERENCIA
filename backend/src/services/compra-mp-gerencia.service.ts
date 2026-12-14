import axios from 'axios';
import { env } from '../config/env';
import { ApiError } from '../middleware/errorHandler';
import type { CompraMpFilters, CompraMpMonthly, CompraMpCommitments, CompraMpPrices } from '../types/compra-mp-gerencia';
import { withTtlCache } from '../utils/ttlCache';
import { executiveReportDates } from './executive-reports.service';

export type CompraMpReport = 'mensual' | 'compromisos' | 'precios';
export function compraMpFilters(query: Record<string, unknown>, today: string, report: CompraMpReport): CompraMpFilters {
  const dates = executiveReportDates(query.desde, query.hasta, today);
  const filters: CompraMpFilters = { desde: dates.fechaInicial, hasta: dates.fechaFinal };
  for (const key of ['proveedor_id', 'talla'] as const) {
    const value = query[key];
    if (value !== undefined && (typeof value !== 'string' || !value.trim() || value.length > 200)) throw new ApiError(400, 'Proveedor o talla no válidos.');
    if (typeof value === 'string' && (key !== 'talla' || report !== 'compromisos')) filters[key] = value.trim();
  }
  if (report === 'compromisos') {
    if (query.vista !== undefined && query.vista !== 'pedido' && query.vista !== 'fecha') throw new ApiError(400, 'Selecciona una vista de compromisos válida.');
    filters.vista = query.vista === 'fecha' ? 'fecha' : 'pedido';
  }
  return filters;
}
const invalid = () => new ApiError(502, 'La fuente de compra de materia prima devolvió datos con un formato no válido.');
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
function list(value: unknown) { if (!Array.isArray(value)) throw invalid(); return value; }
function text(value: unknown) { if (typeof value !== 'string' || !value.trim()) throw invalid(); return value.trim(); }
function num(value: unknown) { if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(); return value; }
function optionalNum(value: unknown) { return value === null ? null : num(value); }
function integer(value: unknown) { const n = num(value); if (!Number.isInteger(n) || n < 0) throw invalid(); return n; }
function date(value: unknown): string {
  const raw = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !Number.isFinite(Date.parse(raw)) || new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) !== raw) throw invalid();
  return raw;
}
function optionalDate(value: unknown) { return value === null ? null : date(value); }
function totals(raw: Record<string, unknown>) {
  return { lbs_wso: num(raw.lbs_wso), lbs_hoso: num(raw.lbs_hoso), monto_usd: num(raw.monto_usd), lbs_wso_sin_precio: num(raw.lbs_wso_sin_precio) };
}
function metadata(raw: Record<string, unknown>) {
  return { generado: typeof raw.generado === 'string' && Number.isFinite(Date.parse(raw.generado)) ? raw.generado : null, fetchedAt: new Date().toISOString() };
}
export function normalizeCompraMpMonthly(payload: unknown): CompraMpMonthly {
  const body = object(payload);
  const filas = list(body.filas).map(value => {
    const row = object(value); const mes = text(row.mes);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw invalid();
    return { mes, proveedor_id: text(row.proveedor_id), proveedor: text(row.proveedor), gramaje: row.gramaje === null ? 'Sin gramaje' : text(row.gramaje), talla: text(row.talla), codigos: integer(row.codigos),
      ...totals(row), precio_promedio_usd_lb_wso: optionalNum(row.precio_promedio_usd_lb_wso), lbs_wso_precio_compromiso: num(row.lbs_wso_precio_compromiso), lbs_wso_precio_factura: num(row.lbs_wso_precio_factura) };
  });
  return { ...metadata(body), cantidad: filas.length, filas, totales: totals(object(body.totales)) };
}
export function normalizeCompraMpCommitments(payload: unknown): CompraMpCommitments {
  const body = object(payload);
  if (body.vista !== 'pedido' && body.vista !== 'fecha') throw invalid();
  const compromisos = list(body.compromisos).map(value => {
    const row = object(value);
    return { id: integer(row.id), proveedor_id: text(row.proveedor_id), proveedor: text(row.proveedor), periodo: text(row.periodo), fecha_inicio: date(row.fecha_inicio), fecha_fin: date(row.fecha_fin),
      tamanos: list(row.tamanos).map(value => { const size = object(value); return {
        gramaje: text(size.gramaje), lbs_acordadas: num(size.lbs_acordadas), lbs_entregadas_wso: num(size.lbs_entregadas_wso), lbs_entregadas_hoso: num(size.lbs_entregadas_hoso),
        lbs_pendientes: num(size.lbs_pendientes), cumplimiento_pct: num(size.cumplimiento_pct), monto_entregado_usd: num(size.monto_entregado_usd),
      }; }),
      tallas: list(row.tallas).map(value => { const grade = object(value); return {
        gramaje: text(grade.gramaje), talla: text(grade.talla), lbs_acordadas: optionalNum(grade.lbs_acordadas), precio_usd: optionalNum(grade.precio_usd), monto_acordado_usd: optionalNum(grade.monto_acordado_usd),
        lbs_entregadas_wso: num(grade.lbs_entregadas_wso), lbs_entregadas_hoso: num(grade.lbs_entregadas_hoso), monto_entregado_usd: num(grade.monto_entregado_usd), lbs_pendientes: optionalNum(grade.lbs_pendientes), ultima_entrega: optionalDate(grade.ultima_entrega),
      }; }),
    };
  });
  return { ...metadata(body), vista: body.vista, cantidad: compromisos.length, compromisos };
}
export function normalizeCompraMpPrices(payload: unknown): CompraMpPrices {
  const body = object(payload);
  const filas = list(body.filas).map(value => {
    const row = object(value); return {
      ...(row.proveedor_id === undefined ? {} : { proveedor_id: text(row.proveedor_id) }), proveedor: text(row.proveedor), gramaje: text(row.gramaje), talla: text(row.talla), lbs_hoso: num(row.lbs_hoso), monto_usd: num(row.monto_usd),
      precio_promedio_usd: optionalNum(row.precio_promedio_usd), precio_min_usd: optionalNum(row.precio_min_usd), precio_max_usd: optionalNum(row.precio_max_usd), primera_compra: optionalDate(row.primera_compra), ultima_compra: optionalDate(row.ultima_compra),
      precios_compromiso: list(row.precios_compromiso).map(value => { const price = object(value); return {
        compromiso_id: integer(price.compromiso_id), periodo: text(price.periodo), fecha_inicio: date(price.fecha_inicio), fecha_fin: date(price.fecha_fin), precio_usd: optionalNum(price.precio_usd), lbs_acordadas: optionalNum(price.lbs_acordadas),
      }; }),
    };
  });
  return { ...metadata(body), cantidad: filas.length, filas };
}
const parsers = { mensual: normalizeCompraMpMonthly, compromisos: normalizeCompraMpCommitments, precios: normalizeCompraMpPrices };
export async function getCompraMpGerencia(report: CompraMpReport, filters: CompraMpFilters, refresh = false) {
  if (!env.API_KEY_GERENCIA_AI) throw new ApiError(503, 'La conexión de compra de materia prima gerencial no está configurada.');
  return withTtlCache(JSON.stringify(['compra-mp-gerencia:api-wso-v3', env.COMPRA_MP_API_URL, report, filters]), 60_000, async () => {
    let payload: unknown;
    try {
      const response = await axios.get<unknown>(`${env.COMPRA_MP_API_URL.replace(/\/$/, '')}/${report}`, {
        headers: { 'x-api-key': env.API_KEY_GERENCIA_AI, Accept: 'application/json' }, params: filters,
        timeout: 20000, maxRedirects: 0, maxContentLength: 10 * 1024 * 1024,
      });
      payload = response.data;
    } catch (error) {
      // Never log AxiosError: it contains the source API credential.
      if (axios.isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0)) throw new ApiError(502, 'La fuente rechazó el acceso a compra de materia prima. Revisa la configuración de la conexión.');
      if (axios.isAxiosError(error) && ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? '')) throw new ApiError(504, 'La fuente tardó demasiado en responder. Intenta actualizar.');
      if (axios.isAxiosError(error) && error.response?.status === 400) throw new ApiError(400, 'La fuente rechazó los filtros. Revisa el período, proveedor y talla.');
      throw new ApiError(502, 'No se pudo consultar la fuente de compra de materia prima. Intenta actualizar.');
    }
    return parsers[report](payload);
  }, refresh);
}

export interface CompraMpPeriodRow { fecha: string; proveedor: string; proveedor_id: string; librasWso: number; librasHoso: number; costoUsd: number; sinPrecio: number }
function offsetDate(day: string, days: number) { const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }
export function compraMpPeriodRanges(period: 'dia' | 'semana' | 'mes', desde: string, hasta: string, today: string) {
  if (period === 'mes') return [{ key: 'mensual', desde: `${today.slice(0, 4)}-01-01`, hasta: today }];
  if (period === 'semana') {
    const monday = offsetDate(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    return Array.from({ length: 12 }, (_, index) => { const start = offsetDate(monday, (index - 11) * 7); const end = offsetDate(start, 6); return { key: start, desde: start, hasta: end > today ? today : end }; });
  }
  const count = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000 + 1;
  if (count > 366) throw new ApiError(400, 'El reporte diario admite hasta 366 días. Selecciona un rango menor o consulta el reporte mensual.');
  return Array.from({ length: count }, (_, index) => { const day = offsetDate(desde, index); return { key: day, desde: day, hasta: day }; });
}
export async function getCompraMpPeriods(period: 'dia' | 'semana' | 'mes', filters: CompraMpFilters, today: string, refresh = false) {
  const ranges = compraMpPeriodRanges(period, filters.desde, filters.hasta, today);
  const results: CompraMpPeriodRow[][] = new Array(ranges.length);
  let next = 0;
  let failed = false;
  // A day/week is requested as its own range; monthly totals are never
  // spread evenly across days or weeks. At most four source requests at once.
  const jobs = await Promise.allSettled(Array.from({ length: Math.min(4, ranges.length) }, async () => {
    while (!failed && next < ranges.length) {
      const index = next++; const range = ranges[index];
      let source: CompraMpMonthly;
      try { source = await getCompraMpGerencia('mensual', { desde: range.desde, hasta: range.hasta }, refresh) as CompraMpMonthly; }
      catch (error) { failed = true; throw error; }
      const grouped = new Map<string, CompraMpPeriodRow>();
      for (const row of source.filas) {
        const fecha = period === 'mes' ? row.mes : range.key;
        const key = JSON.stringify([fecha, row.proveedor_id]);
        const entry = grouped.get(key) ?? { fecha, proveedor: row.proveedor, proveedor_id: row.proveedor_id, librasWso: 0, librasHoso: 0, costoUsd: 0, sinPrecio: 0 };
        entry.librasWso += Math.round(row.lbs_wso * 100); entry.librasHoso += Math.round(row.lbs_hoso * 100); entry.costoUsd += Math.round(row.monto_usd * 100); entry.sinPrecio += Math.round(row.lbs_wso_sin_precio * 100);
        grouped.set(key, entry);
      }
      results[index] = [...grouped.values()].map(row => ({ ...row, librasWso: row.librasWso / 100, librasHoso: row.librasHoso / 100, costoUsd: row.costoUsd / 100, sinPrecio: row.sinPrecio / 100 }));
    }
  }));
  const failure = jobs.find((job): job is PromiseRejectedResult => job.status === 'rejected');
  if (failure) throw failure.reason;
  return { rows: results.flat(), updatedAt: new Date().toISOString() };
}
