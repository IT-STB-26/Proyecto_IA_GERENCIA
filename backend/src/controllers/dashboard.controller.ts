import { ReportPeriod } from '../utils/reportPeriod';
import { Request, Response } from 'express';
import * as dashboardService from '../services/dashboard.service';
import { DashboardFilters } from '../types/dashboard.types';
import { ApiError } from '../middleware/errorHandler';
import { withTtlCache } from '../utils/ttlCache';

function parseReportPeriod(req: Request): ReportPeriod {
  const period = req.query.periodo ?? 'dia';
  if (period !== 'dia' && period !== 'semana' && period !== 'mes') {
    throw new ApiError(400, 'periodo debe ser dia, semana o mes');
  }
  return period;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TURN_REGEX = /^(?:A|B|Turno A|Turno B)$/i;
const REPORT_CACHE_MS = 5 * 60 * 1000;
const LIVE_CACHE_MS = 60 * 1000;

const formatDate = (date: Date): string => date.toISOString().slice(0, 10);

function isValidDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;

  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Lee y valida los filtros globales desde el query string.
 * Por defecto: últimos 30 días y todos los turnos.
 */
export function parseFilters(req: Request): DashboardFilters {
  const today = new Date();
  const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);

  const fechaInicial = String(req.query.fechaInicial ?? formatDate(thirtyDaysAgo));
  const fechaFinal = String(req.query.fechaFinal ?? formatDate(today));

  if (!isValidDate(fechaInicial) || !isValidDate(fechaFinal)) {
    throw new ApiError(400, 'fechaInicial y fechaFinal deben ser fechas válidas en formato YYYY-MM-DD');
  }
  if (fechaInicial > fechaFinal) {
    throw new ApiError(400, 'fechaInicial no puede ser mayor que fechaFinal');
  }

  const turno = req.query.turno ? String(req.query.turno) : undefined;
  if (turno && !TURN_REGEX.test(turno)) {
    throw new ApiError(400, 'turno debe ser A, B, Turno A o Turno B');
  }

  return { fechaInicial, fechaFinal, turno };
}

export async function getLibrasNetasPorProceso(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['libras-netas-proceso:empaque-v1', filters]),
      REPORT_CACHE_MS,
      () => dashboardService.getLibrasNetasPorProceso(filters),
      forceRefresh,
    ),
  );
}

export async function getLibrasNetasPorProcesoDia(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const period = parseReportPeriod(req);
  const detalle = req.query.detalle === 'true';
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['libras-netas-proceso-dia:principal-v2', period, filters, detalle]),
      REPORT_CACHE_MS,
      () => dashboardService.getLibrasNetasPorProcesoDia(filters, period, detalle),
      forceRefresh,
    ),
  );
}

export async function getLibrasNetasPorProcesoMes(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const meses = Math.min(Math.max(Number(req.query.meses) || 12, 1), 36);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['libras-netas-proceso-mes:periodos-v3:empaque-v1', filters.turno ?? '', meses]),
      REPORT_CACHE_MS,
      () => dashboardService.getLibrasNetasPorProcesoMes(filters, meses),
      forceRefresh,
    ),
  );
}

export async function getIqfLibrasHoraDia(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['iqf-libras-hora-dia:empaque-v1', filters]),
      REPORT_CACHE_MS,
      () => dashboardService.getIqfLibrasHoraDia(filters),
      forceRefresh,
    ),
  );
}

export async function getIqfLibrasHoraMes(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const meses = Math.min(Math.max(Number(req.query.meses) || 12, 1), 36);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['iqf-libras-hora-mes:empaque-v1', filters.turno ?? '', meses]),
      REPORT_CACHE_MS,
      () => dashboardService.getIqfLibrasHoraMes(filters, meses),
      forceRefresh,
    ),
  );
}

export async function getIqfTiempoReal(req: Request, res: Response): Promise<void> {
  const filters = req.query.fechaFinal || req.query.fechaInicial || req.query.turno
    ? parseFilters(req) : undefined;
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['iqf-tiempo-real:v2:empaque-v1', filters?.fechaFinal ?? 'current', filters?.turno ?? '']),
      LIVE_CACHE_MS,
      () => dashboardService.getIqfTiempoReal(filters),
      forceRefresh,
    ),
  );
}

export async function getPeladoPorEstilo(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-por-estilo:scope-v2-todas-las-libras', filters]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPorEstilo(filters),
      forceRefresh,
    ),
  );
}

export async function getPeladoPorEstiloDia(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const period = parseReportPeriod(req);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-por-estilo-dia:rendimiento-jornadas-v5', period, filters]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPorEstiloDia(filters, period),
      forceRefresh,
    ),
  );
}

export async function getPeladoPorEstiloMes(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const meses = Math.min(Math.max(Number(req.query.meses) || 12, 1), 36);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-por-estilo-mes:scope-v2-todas-las-libras', filters.turno ?? '', meses]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPorEstiloMes(filters, meses),
      forceRefresh,
    ),
  );
}

export async function getPeladoPorTalla(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const minHours = req.query.minHours === undefined || req.query.minHours === '' ? null : Number(req.query.minHours);
  if (minHours !== null && (!Number.isFinite(minHours) || minHours < 0 || minHours > 24)) throw new ApiError(400, 'minHours debe estar entre 0 y 24');
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-por-talla:scope-pbi-v8', filters, minHours]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPorTalla(filters, minHours),
      forceRefresh,
    ),
  );
}

export async function getPeladoPorTallaDia(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-por-talla-dia:scope-v2-todas-las-libras', filters]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPorTallaDia(filters),
      forceRefresh,
    ),
  );
}

export async function getPeladoPorTallaMes(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const meses = Math.min(Math.max(Number(req.query.meses) || 12, 1), 36);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-por-talla-mes:scope-v2-todas-las-libras', filters.turno ?? '', meses]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPorTallaMes(filters, meses),
      forceRefresh,
    ),
  );
}

export async function getPeladoTiempoReal(req: Request, res: Response): Promise<void> {
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      'pelado-tiempo-real:scope-v2-todas-las-libras',
      LIVE_CACHE_MS,
      () => dashboardService.getPeladoTiempoReal(),
      forceRefresh,
    ),
  );
}

export async function getPeladoLibrasHoy(req: Request, res: Response): Promise<void> {
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      'pelado-libras-hoy:scope-v3-todas-las-libras',
      LIVE_CACHE_MS,
      () => dashboardService.getPeladoLibrasHoy(),
      forceRefresh,
    ),
  );
}

export async function getPeladoLibrasHoyTalla(req: Request, res: Response): Promise<void> {
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      'pelado-libras-hoy-talla:scope-v3-todas-las-libras',
      LIVE_CACHE_MS,
      () => dashboardService.getPeladoLibrasHoyTalla(),
      forceRefresh,
    ),
  );
}

export async function getPeladoPorSala(req: Request, res: Response): Promise<void> {
  const minHours = req.query.minHours === undefined || req.query.minHours === '' ? null : Number(req.query.minHours);
  if (minHours !== null && (!Number.isFinite(minHours) || minHours < 0 || minHours > 24)) throw new ApiError(400, 'minHours debe estar entre 0 y 24');
  const turno = req.query.turno ? String(req.query.turno) : undefined;
  if (turno && !TURN_REGEX.test(turno)) throw new ApiError(400, 'turno debe ser A, B, Turno A o Turno B');
  res.json(await withTtlCache(
    JSON.stringify(['pelado-por-sala:snapshot-v5-todas', minHours, turno ?? '']), LIVE_CACHE_MS,
    () => dashboardService.getPeladoPorSala(minHours, turno), req.query.refresh === 'true',
  ));
}

/**
 * Pelado en vivo en una sola foto: tarjetas, salas (con y sin filtro) y tallas
 * se leen juntas, así el total de las tarjetas cuadra con la suma por sala, y
 * la foto queda en caché compartida (con renovación en segundo plano) para que
 * la página no espere la consulta de salas en cada visita.
 */
export async function getPeladoLive(req: Request, res: Response): Promise<void> {
  const minHours = req.query.minHours === undefined || req.query.minHours === '' ? null : Number(req.query.minHours);
  if (minHours !== null && (!Number.isFinite(minHours) || minHours < 0 || minHours > 24)) throw new ApiError(400, 'minHours debe estar entre 0 y 24');
  const turno = req.query.turno ? String(req.query.turno) : undefined;
  if (turno && !TURN_REGEX.test(turno)) throw new ApiError(400, 'turno debe ser A, B, Turno A o Turno B');
  res.json(await withTtlCache(
    JSON.stringify(['pelado-live:foto-v1', minHours, turno ?? '']), LIVE_CACHE_MS,
    async () => {
      const actividadPromise = dashboardService.getPeladoPorSala();
      const [hoy, actividad, salas, tallas] = await Promise.all([
        dashboardService.getPeladoLibrasHoy(),
        actividadPromise,
        minHours === null && !turno ? actividadPromise : dashboardService.getPeladoPorSala(minHours, turno),
        dashboardService.getPeladoLibrasHoyTalla(),
      ]);
      if ([actividad.dia, salas.dia, tallas.dia].some(dia => dia !== hoy.dia)) {
        throw new ApiError(503, 'El día de producción cambió durante la actualización. Intenta actualizar nuevamente.');
      }
      return { hoy, actividad, salas, tallas };
    },
    req.query.refresh === 'true',
  ));
}

export async function getPeladoPorSalaDiario(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const period = parseReportPeriod(req);
  const raw = req.query.minHours;
  const minHours = raw === undefined || raw === '' ? null : Number(raw);
  if (minHours !== null && (!Number.isFinite(minHours) || minHours < 0 || minHours > 24)) {
    throw new ApiError(400, 'minHours debe estar entre 0 y 24');
  }
  res.json(await withTtlCache(
    JSON.stringify([period === 'mes' ? 'pelado-por-sala-diario:mensual-scope-v5-todas' : 'pelado-por-sala-diario:periodos-scope-v4-todas', period, filters, minHours]),
    REPORT_CACHE_MS,
    () => dashboardService.getPeladoPorSalaDiario(filters, minHours, period),
    req.query.refresh === 'true',
  ));
}

export async function getPeladoPersonal(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-personal', filters]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPersonal(filters),
      forceRefresh,
    ),
  );
}

export async function getPeladoPersonalDia(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-personal-dia', filters]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPersonalDia(filters),
      forceRefresh,
    ),
  );
}

export async function getPeladoPersonalMes(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const meses = Math.min(Math.max(Number(req.query.meses) || 12, 1), 36);
  const forceRefresh = req.query.refresh === 'true';
  res.json(
    await withTtlCache(
      JSON.stringify(['pelado-personal-mes', filters.turno ?? '', meses]),
      REPORT_CACHE_MS,
      () => dashboardService.getPeladoPersonalMes(filters, meses),
      forceRefresh,
    ),
  );
}

export async function getIqfHorasTrabajadas(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  res.json(await withTtlCache(
    JSON.stringify(['iqf-horas-trabajadas:empaque-v1', filters]),
    REPORT_CACHE_MS,
    () => dashboardService.getIqfHorasTrabajadas(filters),
    req.query.refresh === 'true',
  ));
}

export async function getIqfHorasTrabajadasMes(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  const meses = Math.min(Math.max(Number(req.query.meses) || 12, 1), 36);
  res.json(await withTtlCache(
    JSON.stringify(['iqf-horas-trabajadas-mes:empaque-v1', filters.turno ?? '', meses]),
    REPORT_CACHE_MS,
    () => dashboardService.getIqfHorasTrabajadasMes(filters, meses),
    req.query.refresh === 'true',
  ));
}

export async function getIqfArosUnidades(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  res.json(await withTtlCache(
    JSON.stringify(['iqf-aros-unidades:v1', filters]),
    REPORT_CACHE_MS,
    () => dashboardService.getIqfArosUnidades(filters),
    req.query.refresh === 'true',
  ));
}

export async function getIqfTurnosSemana(req: Request, res: Response): Promise<void> {
  const filters = parseFilters(req);
  res.json(await withTtlCache(
    JSON.stringify(['iqf-turnos-semana:v1:empaque-v1', filters.fechaFinal, filters.turno ?? '']),
    LIVE_CACHE_MS,
    () => dashboardService.getIqfTurnosSemana(filters),
    req.query.refresh === 'true',
  ));
}
