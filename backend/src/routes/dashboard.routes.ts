import { enfermeriaFilters, getEnfermeriaDashboard } from '../services/enfermeria.service';
import { getLiveProductionLines } from '../services/production-live.service';
import { saveClassifiedLineMachines, saveIqfLineAssignments } from '../services/shared-config.service';
import { compraMpFilters, getCompraMpGerencia, getCompraMpPeriods } from '../services/compra-mp-gerencia.service';
import { executiveReportDates, getExecutiveReports, executiveDetailScope, getExecutiveDetail } from '../services/executive-reports.service';
import { env } from '../config/env';
import { STAFF_RANGE_MAX_DAYS, getProductionStaff, getProductionStaffHistory, getProductionStaffRange, staffToday, validStaffDate } from '../services/production-staff.service';
import { Router } from 'express';
import { getFreshInventory, FreshInventoryStage } from '../services/fresh-inventory.service';
import { withTtlCache } from '../utils/ttlCache';
import * as controller from '../controllers/dashboard.controller';
import * as procesos from '../controllers/procesos.controller';
import { asyncHandler } from '../middleware/errorHandler';
import { requirePermission } from '../middleware/sessionAuth';
import { getUserPreference, saveUserPreference } from '../services/user-preferences.service';
import { getIqfClientOrder, saveIqfClientOrder, getPeelingDailyHoursGoal, getPeelingMonthlyHoursGoal, getPeelingMonthlyGoal, savePeelingMonthlyGoal, getPeelingDailyGoal, savePeelingDailyGoal, saveRankingsRoomGoal, getClassifiedSizeOrder, getClassifiedSizes, saveClassifiedSizeOrder } from '../services/shared-config.service';

import { getPeladoWorkdays, getPeladoPorEstiloDia, getPeladoPorEstilo } from '../services/dashboard.service';

import { getCachedProcessSummary } from '../services/process-summary.service';
import { getProductionLive } from '../services/production-live.service';

import { getEmployeeRankings } from '../services/rankings.service';
import { getRankingsRoomGoalsView, getRankingsRoomOptions, getRankingsSnapshot, resolveRankingsRoom } from '../services/rankings-views.service';

const router = Router();
router.get('/enfermeria/dashboard', (_req, res, next) => {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
  next();
}, requirePermission('enfermeria'), asyncHandler(async (req, res) => {
  res.json(await getEnfermeriaDashboard(enfermeriaFilters(req.query)));
}));
router.get('/compra-mp-gerencia/periodos', requirePermission('compra_mp_gerencia'), asyncHandler(async (req, res) => {
  const period = req.query.periodo;
  if (period !== 'dia' && period !== 'semana' && period !== 'mes') { res.status(400).json({ error: 'Período no válido.' }); return; }
  const filters = compraMpFilters(req.query, staffToday(), 'mensual');
  res.json(await getCompraMpPeriods(period, filters, staffToday(), req.query.refresh === 'true'));
}));
router.get('/compra-mp-gerencia/preferencias-proveedores', requirePermission('compra_mp_gerencia'), asyncHandler(async (_req, res) => {
  res.json({ hiddenProviders: await getUserPreference<string[]>(res.locals.authUser.id, 'compra-mp-gerencia.proveedores.ocultos') });
}));
router.put('/compra-mp-gerencia/preferencias-proveedores', requirePermission('compra_mp_gerencia'), asyncHandler(async (req, res) => {
  const hidden: unknown = req.body?.hiddenProviders;
  if (!Array.isArray(hidden) || hidden.length > 500 || !hidden.every(value => typeof value === 'string' && value.length > 0 && value.length <= 200)) { res.status(400).json({ error: 'Selección de proveedores no válida.' }); return; }
  await saveUserPreference(res.locals.authUser.id, 'compra-mp-gerencia.proveedores.ocultos', [...new Set(hidden)]);
  res.json({ message: 'Selección de proveedores guardada.' });
}));
for (const report of ['mensual', 'compromisos', 'precios'] as const) {
  router.get(`/compra-mp-gerencia/${report}`, requirePermission('compra_mp_gerencia'), asyncHandler(async (req, res) => {
    const filters = compraMpFilters(req.query, staffToday(), report);
    res.json(await getCompraMpGerencia(report, filters, req.query.refresh === 'true'));
  }));
}
router.get('/reportes-ejecutivos', requirePermission('reportes_ejecutivos'), asyncHandler(async (req, res) => {
  const today = staffToday();
  const { fechaInicial, fechaFinal } = executiveReportDates(req.query.fechaInicial, req.query.fechaFinal, today);
  res.json(await getExecutiveReports(fechaInicial, fechaFinal, req.query.refresh === 'true'));
}));
router.get('/reportes-ejecutivos/detalle', requirePermission('reportes_ejecutivos'), asyncHandler(async (req, res) => {
  const { fechaInicial, fechaFinal } = executiveReportDates(req.query.fechaInicial, req.query.fechaFinal, staffToday());
  const scope = executiveDetailScope(req.query);
  res.json(await getExecutiveDetail(fechaInicial, fechaFinal, scope, req.query.refresh === 'true'));
}));
// Vista de televisor (general o por sala) tal como la verá la pantalla compartida.
router.get('/rankings/vistas', requirePermission('rankings'), asyncHandler(async (_req, res) => {
  res.json({ salas: await getRankingsRoomOptions() });
}));
router.get('/rankings/vista', requirePermission('rankings'), asyncHandler(async (req, res) => {
  res.json(await getRankingsSnapshot(await resolveRankingsRoom(req.query.sala)));
}));
// Meta diaria de libras por sala: la ven todos los de Rankings; solo la cambia quien tiene el permiso.
router.get('/rankings/metas', requirePermission('rankings'), asyncHandler(async (_req, res) => {
  res.json(await getRankingsRoomGoalsView());
}));
router.put('/rankings/metas/:salaId', requirePermission('rankings'), requirePermission('definir_metas_rankings'), asyncHandler(async (req, res) => {
  const room = await resolveRankingsRoom(req.params.salaId);
  const goal: unknown = req.body?.metaLibras;
  if (goal !== null && (typeof goal !== 'number' || !Number.isFinite(goal) || goal <= 0 || goal > 10_000_000)) {
    res.status(400).json({ error: 'La meta debe ser mayor que cero y no superar 10,000,000 lbs.' }); return;
  }
  await saveRankingsRoomGoal(room!.id, goal === null ? null : Math.round(goal));
  res.json(await getRankingsRoomGoalsView());
}));
router.get('/rankings/pelado/salas', requirePermission('rankings'), asyncHandler(controller.getPeladoPorSala));
router.get('/rankings/:process', requirePermission('rankings'), asyncHandler(async (req, res) => {
  const process = req.params.process;
  if (!['pelado', 'descabezado'].includes(process)) {
    res.status(400).json({ error: 'Proceso no válido.' }); return;
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  res.json(await withTtlCache(`rankings:today-v3-top10:${process}:${today}`, 5 * 60_000,
    () => getEmployeeRankings(process as 'pelado' | 'descabezado', today, today), req.query.refresh === 'true'));
}));
router.get('/resumen-procesos', requirePermission('resumen_procesos'), asyncHandler(async (req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const process = req.query.process;
  if (process !== undefined && (typeof process !== 'string' || !['Descabezado', 'Clasificado', 'Pelado', 'IQF'].includes(process))) {
    res.status(400).json({ error: 'Proceso no válido.' }); return;
  }
  res.json(await getCachedProcessSummary(today, req.query.refresh === 'true', process as string | undefined));
}));

for (const history of [false, true]) {
  router.get(history ? '/personal-produccion/historico' : '/personal-produccion', requirePermission('personal'), asyncHandler(async (req, res) => {
    const day = req.query.fecha ?? staffToday();
    if (!validStaffDate(day, staffToday())) {
      res.status(400).json({ error: 'Selecciona una fecha válida, hasta hoy.' }); return;
    }
    res.json(await (history
      ? withTtlCache(`personal-produccion:operativo-v4:historico:${day}`, 5 * 60_000, () => getProductionStaffHistory(day, req.query.refresh === 'true'), req.query.refresh === 'true')
      : withTtlCache(`personal-produccion:operativo-v5:dia:${day}`, 60_000, () => getProductionStaff(day, req.query.refresh === 'true'), req.query.refresh === 'true')));
  }));
}

router.get('/personal-produccion/rango', requirePermission('personal'), asyncHandler(async (req, res) => {
  const today = staffToday();
  const { desde, hasta } = req.query;
  if (!validStaffDate(desde, today) || !validStaffDate(hasta, today) || desde > hasta) {
    res.status(400).json({ error: 'Selecciona un rango de fechas válido, hasta hoy.' }); return;
  }
  const days = (Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000 + 1;
  if (days > STAFF_RANGE_MAX_DAYS) { res.status(400).json({ error: `El rango no puede pasar de ${STAFF_RANGE_MAX_DAYS} días.` }); return; }
  res.json(await getProductionStaffRange(desde, hasta, req.query.refresh === 'true'));
}));

const iqf = requirePermission('iqf');
const pelado = requirePermission('pelado');
const recepcion = requirePermission('recepcion');
const descabezado = requirePermission('descabezado');
const clasificado = requirePermission('clasificado');
const exportaciones = requirePermission('exportaciones');
const compraMp = requirePermission('compra_materia_prima');
const EXPORT_CLIENTS_PREFERENCE = 'exportaciones.clientes-mensual.ocultos';
const CLASSIFIED_MACHINES_PREFERENCE = 'clasificado.maquinas.ocultas';
const PEELING_SALA_HOURS_PREFERENCE = 'pelado.salas.horas-minimas';
const IQF_HIDDEN_PROCESSES_PREFERENCE = 'iqf.procesos.ocultos';
const PURCHASE_HIDDEN_PROVIDERS_PREFERENCE = 'compra-mp.proveedores.ocultos';
const EXPORT_WEIGHT_UNIT_PREFERENCE = 'exportaciones.unidad-peso';
const CHART_VALUES_PREFERENCE = 'dashboard.mostrar-valores-graficas';

for (const stage of ['recepcion', 'cola', 'clasificado', 'pelado'] as FreshInventoryStage[]) {
  router.get(`/inventario-fresco-${stage}`, requirePermission('inventario_fresco'), asyncHandler(async (req, res) => {
    res.json(await withTtlCache(`inventario-fresco:v2:${stage}`, 2 * 60_000,
      () => getFreshInventory(stage), req.query.refresh === 'true'));
  }));
}

router.get('/libras-netas-proceso', iqf, asyncHandler(controller.getLibrasNetasPorProceso));
router.get('/libras-netas-proceso-dia', iqf, asyncHandler(controller.getLibrasNetasPorProcesoDia));
router.get('/libras-netas-proceso-mes', iqf, asyncHandler(controller.getLibrasNetasPorProcesoMes));
router.get('/iqf-orden-clientes', iqf, asyncHandler(async (_req, res) => {
  res.json({ order: await getIqfClientOrder() });
}));
router.put('/iqf-orden-clientes', iqf, requirePermission('ordenar_clientes_iqf'), asyncHandler(async (req, res) => {
  const order: unknown = req.body?.order;
  if (!Array.isArray(order) || order.length > 500
    || !order.every(client => typeof client === 'string' && client.trim().length > 0 && client.length <= 200)
    || new Set(order).size !== order.length) {
    res.status(400).json({ error: 'El orden de clientes no es válido.' }); return;
  }
  await saveIqfClientOrder(order);
  res.json({ order });
}));
router.get('/iqf-preferencias-procesos', iqf, asyncHandler(async (_req, res) => {
  const hiddenProcesses = await getUserPreference<string[]>(res.locals.authUser.id, IQF_HIDDEN_PROCESSES_PREFERENCE);
  res.json({ hiddenProcesses });
}));
router.put('/iqf-preferencias-procesos', iqf, asyncHandler(async (req, res) => {
  const hiddenProcesses: unknown = req.body?.hiddenProcesses;
  if (!Array.isArray(hiddenProcesses) || hiddenProcesses.length > 200
    || !hiddenProcesses.every((process) => typeof process === 'string' && process.length > 0 && process.length <= 200)) {
    res.status(400).json({ error: 'La selección de procesos no es válida.' });
    return;
  }
  const normalized = Array.from(new Set(hiddenProcesses)) as string[];
  await saveUserPreference(res.locals.authUser.id, IQF_HIDDEN_PROCESSES_PREFERENCE, normalized);
  res.json({ message: 'Preferencia de procesos guardada.', hiddenProcesses: normalized });
}));
router.get('/iqf-libras-hora-dia', iqf, asyncHandler(controller.getIqfLibrasHoraDia));
router.get('/iqf-libras-hora-mes', iqf, asyncHandler(controller.getIqfLibrasHoraMes));
router.get('/iqf-horas-trabajadas-mes', iqf, asyncHandler(controller.getIqfHorasTrabajadasMes));
router.get('/iqf-horas-trabajadas', iqf, asyncHandler(controller.getIqfHorasTrabajadas));
router.get('/iqf-aros-unidades', iqf, asyncHandler(controller.getIqfArosUnidades));
router.get('/iqf-turnos-semana', iqf, asyncHandler(controller.getIqfTurnosSemana));
router.get('/iqf-tiempo-real', iqf, asyncHandler(controller.getIqfTiempoReal));
router.get('/pelado-por-estilo', pelado, asyncHandler(controller.getPeladoPorEstilo));
router.get('/pelado-por-estilo-dia', pelado, asyncHandler(controller.getPeladoPorEstiloDia));
router.get('/pelado-por-estilo-mes', pelado, asyncHandler(controller.getPeladoPorEstiloMes));
router.get('/pelado-por-talla', pelado, asyncHandler(controller.getPeladoPorTalla));
router.get('/pelado-por-talla-dia', pelado, asyncHandler(controller.getPeladoPorTallaDia));
router.get('/pelado-por-talla-mes', pelado, asyncHandler(controller.getPeladoPorTallaMes));
router.get('/pelado-orden-tallas', pelado, asyncHandler(async (_req, res) => {
  const [order, sizes] = await Promise.all([getClassifiedSizeOrder(), getClassifiedSizes()]);
  res.json({ order, sizes });
}));
router.get('/pelado-tiempo-real', pelado, asyncHandler(controller.getPeladoTiempoReal));
router.get('/pelado-meta-diaria', pelado, asyncHandler(async (_req, res) => {
  const [goal, hoursGoal] = await Promise.all([getPeelingDailyGoal(), getPeelingDailyHoursGoal()]);
  res.json({ goal, hoursGoal });
}));
router.put('/pelado-meta-diaria', pelado, requirePermission('definir_meta_pelado'), asyncHandler(async (req, res) => {
  const goal: unknown = req.body?.goal;
  if (typeof goal !== 'number' || !Number.isFinite(goal) || goal <= 0 || goal > 1_000_000_000) {
    res.status(400).json({ error: 'La meta debe ser mayor que cero y no superar 1,000,000,000 lbs.' });
    return;
  }
  const hoursGoal: unknown = req.body?.hoursGoal ?? await getPeelingDailyHoursGoal();
  if (typeof hoursGoal !== 'number' || !Number.isFinite(hoursGoal) || hoursGoal <= 0 || hoursGoal > 24) {
    res.status(400).json({ error: 'La meta de horas debe ser mayor que cero y no superar 24 horas.' });
    return;
  }
  await savePeelingDailyGoal(goal, hoursGoal);
  res.json({ goal, hoursGoal });
}));
router.get('/pelado-meta-mensual', pelado, asyncHandler(async (_req, res) => {
  const [goal, hoursGoal] = await Promise.all([getPeelingMonthlyGoal(), getPeelingMonthlyHoursGoal()]);
  res.json({ goal, hoursGoal });
}));
router.put('/pelado-meta-mensual', pelado, requirePermission('definir_meta_pelado'), asyncHandler(async (req, res) => {
  const goal: unknown = req.body?.goal;
  if (typeof goal !== 'number' || !Number.isFinite(goal) || goal <= 0 || goal > 1_000_000_000) {
    res.status(400).json({ error: 'La meta debe ser mayor que cero y no superar 1,000,000,000 lbs.' });
    return;
  }
  const hoursGoal: unknown = req.body?.hoursGoal ?? await getPeelingMonthlyHoursGoal();
  if (typeof hoursGoal !== 'number' || !Number.isFinite(hoursGoal) || hoursGoal <= 0 || hoursGoal > 744) {
    res.status(400).json({ error: 'La meta de horas debe ser mayor que cero y no superar 744 horas.' });
    return;
  }
  await savePeelingMonthlyGoal(goal, hoursGoal);
  res.json({ goal, hoursGoal });
}));
router.get('/pelado-dias-trabajados', pelado, asyncHandler(async (req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const year = req.query.year === undefined ? Number(today.slice(0, 4)) : Number(req.query.year);
  if (!Number.isInteger(year) || year < 2000 || year > Number(today.slice(0, 4))) {
    res.status(400).json({ error: 'Selecciona un año válido entre 2000 y el año actual.' });
    return;
  }
  res.json(await withTtlCache(`pelado-dias-trabajados:scope-v1:${year}:${today}`, 5 * 60_000,
    () => getPeladoWorkdays(year, today), req.query.refresh === 'true'));
}));
/** Libras peladas y horas trabajadas de planta en un rango. */
async function peladoLibrasHoras(fechaInicial: string, fechaFinal: string) {
  const rows = await getPeladoPorEstiloDia({ fechaInicial, fechaFinal });
  // Each style repeats the plant hours for its date; count each date once.
  const hoursByDay = new Map(rows.map(row => [row.periodo, row.horasTrabajadas ?? 0]));
  return { total: rows.reduce((total, row) => total + row.libras, 0), hours: Array.from(hoursByDay.values()).reduce((sum, hours) => sum + hours, 0) };
}
router.get('/pelado-libras-mes', pelado, asyncHandler(async (req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  res.json(await withTtlCache(`pelado-libras-mes:scope-v2:${today}`, 60_000, async () => ({
    mes: today.slice(0, 7), ...(await peladoLibrasHoras(`${today.slice(0, 7)}-01`, today)),
  }), req.query.refresh === 'true'));
}));
// Lbs/h acumuladas del año, del mes anterior y del mes: libras ÷ horas trabajadas de planta.
router.get('/pelado-libras-por-hora', pelado, asyncHandler(async (req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  const prevYear = month === 1 ? year - 1 : year, prevMonth = month === 1 ? 12 : month - 1;
  const prevStart = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
  const prevEnd = new Date(Date.UTC(prevYear, prevMonth, 0)).toISOString().slice(0, 10);
  const rate = ({ total, hours }: { total: number; hours: number }) => ({ libras: total, horas: hours, librasPorHora: hours > 0 ? total / hours : null });
  const refresh = req.query.refresh === 'true';
  const [anio, mesAnterior, mes] = await Promise.all([
    withTtlCache(`pelado-lbs-hora:anio:${today}`, 30 * 60_000, () => peladoLibrasHoras(`${year}-01-01`, today), refresh),
    withTtlCache(`pelado-lbs-hora:mes-anterior:${prevStart}`, 60 * 60_000, () => peladoLibrasHoras(prevStart, prevEnd), refresh),
    withTtlCache(`pelado-lbs-hora:mes:${today}`, 60_000, () => peladoLibrasHoras(`${today.slice(0, 7)}-01`, today), refresh),
  ]);
  res.json({ dia: today, anio: { periodo: String(year), ...rate(anio) }, mesAnterior: { periodo: prevStart.slice(0, 7), ...rate(mesAnterior) }, mes: { periodo: today.slice(0, 7), ...rate(mes) } });
}));
router.get('/pelado-libras-hoy', pelado, asyncHandler(controller.getPeladoLibrasHoy));
router.get('/pelado-libras-hoy-talla', pelado, asyncHandler(controller.getPeladoLibrasHoyTalla));
router.get('/pelado-por-sala', pelado, asyncHandler(controller.getPeladoPorSala));
router.get('/pelado-live', pelado, asyncHandler(controller.getPeladoLive));
router.get('/pelado-por-sala-diario', pelado, asyncHandler(controller.getPeladoPorSalaDiario));
router.get('/pelado-preferencia-horas-sala', pelado, asyncHandler(async (_req, res) => {
  const preference = await getUserPreference<{ minHours: number | null }>(res.locals.authUser.id, PEELING_SALA_HOURS_PREFERENCE);
  res.json({ minHours: preference?.minHours ?? null });
}));
router.put('/pelado-preferencia-horas-sala', pelado, asyncHandler(async (req, res) => {
  const minHours: unknown = req.body?.minHours;
  if (minHours !== null && (typeof minHours !== 'number' || !Number.isFinite(minHours) || minHours < 0 || minHours > 24)) {
    res.status(400).json({ error: 'El límite de horas debe estar entre 0 y 24.' });
    return;
  }
  await saveUserPreference(res.locals.authUser.id, PEELING_SALA_HOURS_PREFERENCE, { minHours });
  res.json({ minHours });
}));
router.get('/pelado-personal', pelado, asyncHandler(controller.getPeladoPersonal));
router.get('/pelado-personal-dia', pelado, asyncHandler(controller.getPeladoPersonalDia));
router.get('/pelado-personal-mes', pelado, asyncHandler(controller.getPeladoPersonalMes));

/* Recepción */
router.get('/recepcion-resumen', recepcion, asyncHandler(procesos.getRecepcionResumen));
router.get('/recepcion-remisiones', recepcion, asyncHandler(procesos.getRecepcionRemisiones));

/* Producción en tiempo real (Descabezado, Clasificado, Pelado e IQF de hoy) */
router.get('/produccion-tiempo-real/lineas-clasificado', requirePermission('produccion_tiempo_real'), requirePermission('asignar_lineas_produccion'), asyncHandler(async (_req, res) => {
  res.json(await getLiveProductionLines());
}));
router.put('/produccion-tiempo-real/lineas-clasificado', requirePermission('produccion_tiempo_real'), requirePermission('asignar_lineas_produccion'), asyncHandler(async (req, res) => {
  const mapping = req.body.mapping;
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping) || Object.entries(mapping).some(([id, machine]) => !/^\d+$/.test(id) || ![1, 2, 3].includes(machine as number))) {
    res.status(400).json({ error: 'Asigna cada línea de producción a una máquina del 1 al 3.' }); return;
  }
  await saveClassifiedLineMachines(mapping);
  res.json({ mapping });
}));

router.get('/produccion-tiempo-real/lineas-iqf', requirePermission('produccion_tiempo_real'), requirePermission('asignar_lineas_produccion'), asyncHandler(async (_req, res) => {
  res.json(await getLiveProductionLines('iqf'));
}));
router.put('/produccion-tiempo-real/lineas-iqf', requirePermission('produccion_tiempo_real'), requirePermission('asignar_lineas_produccion'), asyncHandler(async (req, res) => {
  const mapping = req.body.mapping;
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping) || Object.entries(mapping).some(([id, equipment]) => !/^\d+$/.test(id) || ![1, 2, 3].includes(equipment as number))) {
    res.status(400).json({ error: 'Asigna cada línea de producción a un IQF del 1 al 3.' }); return;
  }
  await saveIqfLineAssignments(mapping);
  res.json({ mapping });
}));

router.get('/produccion-tiempo-real', requirePermission('produccion_tiempo_real'), asyncHandler(async (req, res) => {
  res.json(await getProductionLive(req.query.refresh === 'true'));
}));

/* Descabezado */
router.get('/descabezado-resumen', descabezado, asyncHandler(procesos.getDescabezadoResumen));
router.get('/descabezado-por-dia', descabezado, asyncHandler(procesos.getDescabezadoPorDia));
router.get('/descabezado-por-dia-mes', descabezado, asyncHandler(procesos.getDescabezadoPorDiaMes));

/* Clasificado */
router.get('/clasificado-resumen', clasificado, asyncHandler(procesos.getClasificadoResumen));
router.get('/clasificado-por-maquina-hoy', clasificado, asyncHandler(procesos.getClasificadoPorMaquinaHoy));
router.get('/clasificado-inventario', clasificado, asyncHandler(procesos.getClasificadoInventario));
router.get('/clasificado-inventario-detalle', clasificado, asyncHandler(procesos.getClasificadoInventarioDetalle));
router.get('/clasificado-por-maquina', clasificado, asyncHandler(procesos.getClasificadoPorMaquina));
router.get('/clasificado-preferencias-maquinas', clasificado, asyncHandler(async (_req, res) => {
  const hiddenMachines = await getUserPreference<string[]>(res.locals.authUser.id, CLASSIFIED_MACHINES_PREFERENCE);
  res.json({ hiddenMachines });
}));
router.put('/clasificado-preferencias-maquinas', clasificado, asyncHandler(async (req, res) => {
  const hiddenMachines: unknown = req.body?.hiddenMachines;
  if (!Array.isArray(hiddenMachines) || hiddenMachines.length > 500
    || !hiddenMachines.every((machine) => typeof machine === 'string' && machine.length > 0 && machine.length <= 200)) {
    res.status(400).json({ error: 'La selección de máquinas no es válida.' });
    return;
  }
  const normalized = Array.from(new Set(hiddenMachines)) as string[];
  await saveUserPreference(res.locals.authUser.id, CLASSIFIED_MACHINES_PREFERENCE, normalized);
  res.json({ hiddenMachines: normalized });
}));
router.get('/clasificado-por-talla-dia', clasificado, asyncHandler(procesos.getClasificadoPorTallaDia));
router.get('/clasificado-por-talla-mes', clasificado, asyncHandler(procesos.getClasificadoPorTallaMes));
router.get('/clasificado-por-talla', clasificado, asyncHandler(procesos.getClasificadoPorTalla));
router.get('/clasificado-orden-tallas', clasificado, asyncHandler(async (_req, res) => {
  const [order, sizes] = await Promise.all([getClassifiedSizeOrder(), getClassifiedSizes()]);
  res.json({ order, sizes });
}));
router.put('/clasificado-orden-tallas', clasificado, requirePermission('ordenar_tallas_clasificado'), asyncHandler(async (req, res) => {
  const order: unknown = req.body?.order;
  if (!Array.isArray(order) || order.length > 200
    || !order.every((size) => typeof size === 'string' && size.length > 0 && size.length <= 100 && size.trim() === size)
    || new Set(order).size !== order.length) {
    res.status(400).json({ error: 'El orden de tallas no es válido.' });
    return;
  }
  const validSizes = new Set(await getClassifiedSizes());
  if (!order.every((size) => validSizes.has(size))) {
    res.status(400).json({ error: 'El orden contiene tallas desconocidas.' });
    return;
  }
  await saveClassifiedSizeOrder(order);
  res.json({ order });
}));

/* Exportaciones */
router.get('/exportaciones-resumen', exportaciones, asyncHandler(procesos.getExportacionesResumen));
router.get('/exportaciones-por-estilo', exportaciones, asyncHandler(procesos.getExportacionesPorEstilo));
router.get('/exportaciones-contenedores', exportaciones, asyncHandler(procesos.getExportacionesContenedores));
router.get('/exportaciones-contenedor-detalle', exportaciones, asyncHandler(procesos.getExportacionesContenedorDetalle));
router.get('/exportaciones-contenedor-trazabilidad', exportaciones, asyncHandler(procesos.descargarExportacionesTrazabilidad));
router.get('/exportaciones-por-cliente-mes', exportaciones, asyncHandler(procesos.getExportacionesPorClienteMes));
router.get('/exportaciones-preferencias-clientes', exportaciones, asyncHandler(async (_req, res) => {
  const hiddenClients = await getUserPreference<string[]>(res.locals.authUser.id, EXPORT_CLIENTS_PREFERENCE);
  res.json({ hiddenClients });
}));
router.put('/exportaciones-preferencias-clientes', exportaciones, asyncHandler(async (req, res) => {
  const hiddenClients = req.body?.hiddenClients;
  if (!Array.isArray(hiddenClients)
    || hiddenClients.length > 500
    || !hiddenClients.every((client) => typeof client === 'string' && client.length <= 500)) {
    res.status(400).json({ error: 'La selección de clientes no es válida.' });
    return;
  }
  const normalized = Array.from(new Set(hiddenClients)) as string[];
  await saveUserPreference(res.locals.authUser.id, EXPORT_CLIENTS_PREFERENCE, normalized);
  res.json({ message: 'Preferencia de clientes guardada.', hiddenClients: normalized });
}));
router.get('/exportaciones-preferencia-unidad', exportaciones, asyncHandler(async (_req, res) => {
  const preference = await getUserPreference<{ weightUnit: 'lbs' | 'kg' }>(res.locals.authUser.id, EXPORT_WEIGHT_UNIT_PREFERENCE);
  res.json({ weightUnit: preference?.weightUnit ?? null });
}));
router.put('/exportaciones-preferencia-unidad', exportaciones, asyncHandler(async (req, res) => {
  const weightUnit: unknown = req.body?.weightUnit;
  if (weightUnit !== 'lbs' && weightUnit !== 'kg') {
    res.status(400).json({ error: 'La unidad de peso no es válida.' });
    return;
  }
  await saveUserPreference(res.locals.authUser.id, EXPORT_WEIGHT_UNIT_PREFERENCE, { weightUnit });
  res.json({ weightUnit });
}));

router.get('/preferencia-valores-graficas', asyncHandler(async (_req, res) => {
  const preference = await getUserPreference<{ showChartValues: boolean }>(res.locals.authUser.id, CHART_VALUES_PREFERENCE);
  res.json({ showChartValues: preference?.showChartValues ?? null });
}));
router.put('/preferencia-valores-graficas', asyncHandler(async (req, res) => {
  const showChartValues: unknown = req.body?.showChartValues;
  if (typeof showChartValues !== 'boolean') {
    res.status(400).json({ error: 'La preferencia de valores no es válida.' });
    return;
  }
  await saveUserPreference(res.locals.authUser.id, CHART_VALUES_PREFERENCE, { showChartValues });
  res.json({ showChartValues });
}));

/* Compra de materia prima */
router.get('/compra-mp-preferencias-proveedores', compraMp, asyncHandler(async (_req, res) => {
  const hiddenProviders = await getUserPreference<string[]>(res.locals.authUser.id, PURCHASE_HIDDEN_PROVIDERS_PREFERENCE);
  res.json({ hiddenProviders });
}));
router.put('/compra-mp-preferencias-proveedores', compraMp, asyncHandler(async (req, res) => {
  const hiddenProviders: unknown = req.body?.hiddenProviders;
  if (!Array.isArray(hiddenProviders) || hiddenProviders.length > 500
    || !hiddenProviders.every((provider) => typeof provider === 'string' && provider.length > 0 && provider.length <= 500)) {
    res.status(400).json({ error: 'La selección de proveedores no es válida.' });
    return;
  }
  const normalized = Array.from(new Set(hiddenProviders)) as string[];
  await saveUserPreference(res.locals.authUser.id, PURCHASE_HIDDEN_PROVIDERS_PREFERENCE, normalized);
  res.json({ hiddenProviders: normalized });
}));
router.get('/compra-mp-resumen', compraMp, asyncHandler(procesos.getCompraMpResumen));
router.get('/compra-mp-por-proveedor', compraMp, asyncHandler(procesos.getCompraMpPorProveedor));
router.get('/compra-mp-por-proveedor-dia', compraMp, asyncHandler(procesos.getCompraMpPorProveedorDia));
router.get('/compra-mp-por-item', compraMp, asyncHandler(procesos.getCompraMpPorItem));
router.get('/compra-mp-por-talla', compraMp, asyncHandler(procesos.getCompraMpPorTalla));
router.get('/compra-mp-materia-prima', compraMp, asyncHandler(procesos.getCompraMpMateriaPrima));

export default router;
