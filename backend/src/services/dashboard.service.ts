import { peelingSizePerformance } from '../utils/peladoTallaPerformance';
import { normalizarTalla, tallaMasPelada } from '../utils/peladoTallas';
import { summarizePeelingWorkdays } from '../utils/peelingWorkdays';
import { ReportPeriod, reportPeriodOf } from '../utils/reportPeriod';
import sql from 'mssql';
import { runQuery } from './sql.service';
import { runStbQuery } from './stb.service';
import {
  IQF_DAILY_RATE_QUERY,
  IQF_RING_UNITS_DAILY_QUERY,
  IQF_WORKED_HOURS_QUERY,
  IQF_LIVE_LINES_QUERY,
  IQF_LIVE_QUERY,
  IQF_SHIFT_TOTALS_QUERY,
  IQF_SHIFT_RANGE_QUERY,
  NET_FROZEN_BY_PROCESS_DAILY_QUERY,
  NET_FROZEN_BY_PROCESS_QUERY,
  PELADO_LIVE_ORDENES_ACTIVAS_QUERY,
  PELADO_LIVE_QUERY,
  PELADO_LIVE_STYLES_QUERY,
} from './reports.queries';
import {
  PELADO_BY_DIMENSION_DAILY_QUERY,
  PELADO_TALLA_PERSONAL_RENDIMIENTO_QUERY,
  PELADO_INCLUDED_RECORDS,
  PELADO_ROOM_FILTER,
  PELADO_BY_DIMENSION_QUERY,
  PELADO_LIBRAS_HOY_ESTILOS_FALLBACK_QUERY,
  PELADO_LIBRAS_HOY_ESTILOS_QUERY,
  PELADO_LIBRAS_HOY_QUERY,
  PELADO_LIBRAS_HOY_TALLA_QUERY,
  PELADO_RITMO_ULTIMA_HORA_QUERY,
  PELADO_MINUTOS_TRANSCURRIDOS_HOY_QUERY,
  PELADO_PERSONAL_DAILY_QUERY,
  PELADO_POR_SALA_ACTIVOS_QUERY,
  PELADO_POR_SALA_HOY_QUERY,
  PELADO_SALAS_MINUTOS_HOY_QUERY,
  PELADO_TALLAS_POR_SALA_HOY_QUERY,
  PELADO_POR_SALA_DIARIO_QUERY,
  PELADO_POR_SALA_MENSUAL_QUERY,
  PELADO_HORAS_TRABAJADAS_DIA_QUERY,
} from './stb.queries';
import type { SqlRow } from './sql.service';
import { matchesTurno, pickNumber, pickString } from '../utils/rows';
import {
  DashboardFilters,
  IqfLiveResponse,
  IqfRateRow,
  IqfRingUnitsPeriod,
  IqfRingUnitsResponse,
  NetProcessPeriodRow,
  NetProcessRow,
  PeladoLibrasHoyResponse,
  PeladoLibrasHoyTallaResponse,
  PeladoLiveResponse,
  PeladoPersonalPeriodRow,
  PeladoPersonalRow,
  PeladoPorSalaResponse,
  PeladoStylePeriodRow,
  PeladoStyleRow,
  PeladoTallaPeriodRow,
  PeladoTallaRow,
} from '../types/dashboard.types';

function dateParams(fechaInicial: string, fechaFinal: string) {
  return [
    { name: 'Fecha_Inicial', type: sql.Date, value: fechaInicial },
    { name: 'Fecha_Final', type: sql.Date, value: fechaFinal },
  ];
}

const round2 = (n: number): number => Number(n.toFixed(2));

/* ------------------------------------------------------------------ */
/* Reporte 1: libras congeladas netas por tipo de proceso              */
/* (incluye FRESCO y REEMPAQUE como categorías seleccionables)          */
/* ------------------------------------------------------------------ */

export async function getLibrasNetasPorProceso(
  filters: DashboardFilters,
): Promise<NetProcessRow[]> {
  const rows = await runQuery(
    NET_FROZEN_BY_PROCESS_QUERY,
    dateParams(filters.fechaInicial, filters.fechaFinal),
  );

  const porProceso = new Map<string, number>();
  for (const row of rows) {
    const proceso = pickString(row, 'Proceso');
    if (proceso === '') continue;
    if (filters.turno && !matchesTurno(pickString(row, 'Turno'), filters.turno)) continue;
    porProceso.set(proceso, (porProceso.get(proceso) ?? 0) + pickNumber(row, 'Libras'));
  }

  const total = Array.from(porProceso.values()).reduce((acc, v) => acc + v, 0);
  return Array.from(porProceso.entries())
    .map(([proceso, libras]) => ({
      proceso,
      libras: round2(libras),
      porcentaje: total > 0 ? round2((libras / total) * 100) : 0,
    }))
    .sort((a, b) => b.libras - a.libras);
}

/**
 * Libras netas por proceso, agrupadas por período (día o mes) además de
 * por tipo de proceso — alimenta la vista "Día" / "Mensual" del mismo
 * reporte, sin alterar la consulta ni el agregado "Total" original.
 */
/** Categorías comerciales según el cliente principal del destino de la OP. */
function netFrozenCategory(row: SqlRow): string {
  const principal = pickString(row, 'ClientePrincipal').toUpperCase();
  if (principal.includes('RECHAZO')) {
    if (principal.includes('PELADO') || principal.includes('PD')) return 'Lbs Rechazo PD';
    if (principal.includes('WSO') || `${pickString(row, 'Proceso')} ${pickString(row, 'EstiloFinal')}`.toUpperCase().includes('WSO')) return 'Lbs Rechazo WSO';
    return 'Otros';
  }
  if (principal.includes('FRANCIA')) return 'Lbs Francias';
  if (principal.includes('UK') || principal.includes('LFF')) return 'Lbs UK';
  return 'Otros';
}

async function fetchNetProcessGroups(
  fechaInicial: string,
  fechaFinal: string,
  turno?: string,
): Promise<{ dia: string; proceso: string; libras: number; clientePrincipal: string; talla: string; categoria: string }[]> {
  const rows = await runQuery(
    NET_FROZEN_BY_PROCESS_DAILY_QUERY,
    dateParams(fechaInicial, fechaFinal),
  );
  return rows
    .filter((row) => !turno || matchesTurno(pickString(row, 'Turno'), turno))
    .map((row) => ({
      clientePrincipal: pickString(row, 'ClientePrincipal').trim() || 'Sin cliente principal',
      talla: pickString(row, 'Talla').trim() || 'Sin talla',
      categoria: netFrozenCategory(row),
      dia: pickString(row, 'Dia'),
      proceso: pickString(row, 'Proceso'),
      libras: pickNumber(row, 'Libras'),
    }))
    .filter((g) => g.dia !== '' && g.proceso !== '');
}

function aggregateNetProcessByPeriod(
  groups: { dia: string; proceso: string; libras: number }[],
  periodOf: (dia: string) => string,
): NetProcessPeriodRow[] {
  const map = new Map<string, { periodo: string; proceso: string; libras: number }>();
  const diasPorPeriodo = new Map<string, Set<string>>();
  const diasPorProceso = new Map<string, Set<string>>();
  for (const g of groups) {
    const periodo = periodOf(g.dia);
    const key = `${periodo}|${g.proceso}`;
    const acc = map.get(key) ?? { periodo, proceso: g.proceso, libras: 0 };
    acc.libras += g.libras;
    map.set(key, acc);
    if (g.libras > 0) {
      const diasProceso = diasPorProceso.get(key) ?? new Set<string>();
      diasProceso.add(g.dia);
      diasPorProceso.set(key, diasProceso);
      const dias = diasPorPeriodo.get(periodo) ?? new Set<string>();
      dias.add(g.dia);
      diasPorPeriodo.set(periodo, dias);
    }
  }
  return Array.from(map.values())
    .map((c) => ({
      periodo: c.periodo, proceso: c.proceso, libras: round2(c.libras),
      diasTrabajados: diasPorPeriodo.get(c.periodo)?.size ?? 0,
      fechasTrabajadas: Array.from(diasPorProceso.get(`${c.periodo}|${c.proceso}`) ?? []).sort(),
    }))
    .sort((a, b) => a.periodo.localeCompare(b.periodo) || a.proceso.localeCompare(b.proceso));
}

/** Libras netas por proceso, por día, dentro del rango de fechas filtrado. */
export async function getLibrasNetasPorProcesoDia(
  filters: DashboardFilters, period: ReportPeriod = 'dia', detalle = false,
): Promise<NetProcessPeriodRow[]> {
  const groups = await fetchNetProcessGroups(filters.fechaInicial, filters.fechaFinal, filters.turno);
  if (detalle) {
    const dimensions = new Map<string, typeof groups>();
    for (const group of groups) {
      const key = JSON.stringify([group.clientePrincipal, group.talla, group.categoria]);
      const items = dimensions.get(key) ?? [];
      items.push(group);
      dimensions.set(key, items);
    }
    return Array.from(dimensions.values()).flatMap(items =>
      aggregateNetProcessByPeriod(items, dia => reportPeriodOf(dia, period)).map(row => ({
        ...row, clientePrincipal: items[0].clientePrincipal, talla: items[0].talla, categoria: items[0].categoria,
      })));
  }
  return aggregateNetProcessByPeriod(groups, (dia) => reportPeriodOf(dia, period));
}

/**
 * Libras netas por proceso, por mes. Usa una ventana de meses calendario
 * que termina hoy (independiente del filtro de fechas, que es para la
 * vista diaria), igual que el reporte mensual de rendimientos IQF.
 */
export async function getLibrasNetasPorProcesoMes(
  filters: DashboardFilters,
  meses: number,
): Promise<NetProcessPeriodRow[]> {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  const groups = await fetchNetProcessGroups(formatDate(inicio), formatDate(hoy), filters.turno);
  return aggregateNetProcessByPeriod(groups, (dia) => dia.slice(0, 7));
}

/** Lunes de la semana ISO de una fecha YYYY-MM-DD. */
function isoWeekStart(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() || 7) - 1));
  return date.toISOString().slice(0, 10);
}

/**
 * Unidades de aros del rango filtrado y del día, la semana (desde el lunes) y
 * el mes que terminan en la fecha final. Si esa fecha es futura se usa hoy.
 */
export async function getIqfArosUnidades(
  filters: DashboardFilters,
  today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
): Promise<IqfRingUnitsResponse> {
  const corte = filters.fechaFinal > today ? today : filters.fechaFinal;
  const semana = isoWeekStart(corte);
  const mes = `${corte.slice(0, 7)}-01`;
  const desde = [filters.fechaInicial, semana, mes].sort()[0];
  const rows = (await runQuery(IQF_RING_UNITS_DAILY_QUERY, dateParams(desde, filters.fechaFinal)))
    .filter((row) => !filters.turno || matchesTurno(pickString(row, 'Turno'), filters.turno));

  const sumar = (inicio: string, fin: string): IqfRingUnitsPeriod => {
    let unidades = 0;
    let sinConversionLb = 0;
    for (const row of rows) {
      const dia = pickString(row, 'Dia');
      if (dia < inicio || dia > fin) continue;
      unidades += pickNumber(row, 'Unidades');
      sinConversionLb += pickNumber(row, 'SinConversionLb');
    }
    return { desde: inicio, hasta: fin, unidades: Math.round(unidades), sinConversionLb: round2(sinConversionLb) };
  };
  return {
    rango: sumar(filters.fechaInicial, filters.fechaFinal),
    dia: sumar(corte, corte),
    semana: sumar(semana, corte),
    mes: sumar(mes, corte),
  };
}

/* ------------------------------------------------------------------ */
/* Reportes 2 y 3: libras por hora IQF por día y por mes               */
/* ------------------------------------------------------------------ */

interface IqfGroup {
  turno: string;
  dia: string;
  linea: string;
  libras: number;
  horas: number;
  /** Rendimiento del grupo (libras/horas), la unidad que promedia el reporte oficial */
  rate: number;
}

const IQF_LINE_NAMES: Record<string, string> = {
  '1': 'IQF # 1 (Espiral)',
  '2': 'IQF # 2 (Lineal)',
  '3': 'IQF # 3 (Lineal)',
};

function normalizeIqfLine(value: string): string {
  const line = value.trim();
  const number = line.match(/\bIQF\s*[-#]?\s*(\d+)\b/i)?.[1];
  return number ? (IQF_LINE_NAMES[number] ?? line) : line;
}

async function fetchIqfGroups(
  fechaInicial: string,
  fechaFinal: string,
  turno?: string,
): Promise<IqfGroup[]> {
  const rows = await runQuery(IQF_DAILY_RATE_QUERY, dateParams(fechaInicial, fechaFinal));
  return rows
    .filter((row) => !turno || matchesTurno(pickString(row, 'Turno'), turno))
    .map((row) => {
      const libras = pickNumber(row, 'TotalLibras');
      const horas = pickNumber(row, 'TiempoHorasDecimales');
      return {
        turno: pickString(row, 'Turno'),
        dia: pickString(row, 'Dia'),
        linea: normalizeIqfLine(pickString(row, 'Linea')),
        libras,
        horas,
        rate: horas > 0 ? libras / horas : 0,
      };
    })
    .filter((g) => g.dia !== '' && g.linea !== '' && g.horas > 0);
}

/**
 * Consolida los grupos en celdas (período × línea IQF). El valor de cada
 * celda es el promedio simple de los rendimientos por grupo — misma
 * fórmula del reporte "RENDIMIENTOS IQF X HORA" de la planta (verificada
 * contra sus números).
 */
function aggregateCells(
  groups: IqfGroup[],
  periodOf: (dia: string) => string,
): IqfRateRow[] {
  const map = new Map<
    string,
    { periodo: string; linea: string; libras: number; horas: number; rateSum: number; grupos: number }
  >();
  for (const g of groups) {
    const periodo = periodOf(g.dia);
    const key = `${periodo}|${g.linea}`;
    const acc =
      map.get(key) ?? { periodo, linea: g.linea, libras: 0, horas: 0, rateSum: 0, grupos: 0 };
    acc.libras += g.libras;
    acc.horas += g.horas;
    acc.rateSum += g.rate;
    acc.grupos += 1;
    map.set(key, acc);
  }
  return Array.from(map.values())
    .map((c) => ({
      periodo: c.periodo,
      linea: c.linea,
      libras: round2(c.libras),
      horas: round2(c.horas),
      grupos: c.grupos,
      librasPorHora: round2(c.rateSum / c.grupos),
    }))
    .sort((a, b) => a.periodo.localeCompare(b.periodo) || a.linea.localeCompare(b.linea));
}

/** Libras por hora IQF por día y línea, dentro del rango de fechas filtrado. */
export async function getIqfLibrasHoraDia(filters: DashboardFilters): Promise<IqfRateRow[]> {
  const groups = await fetchIqfGroups(filters.fechaInicial, filters.fechaFinal, filters.turno);
  return aggregateCells(groups, (dia) => dia);
}

const formatDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Libras por hora IQF por mes. Usa una ventana de meses calendario que
 * termina hoy (independiente del filtro de fechas, que es para la vista
 * diaria); el turno sí se respeta.
 */
export async function getIqfLibrasHoraMes(
  filters: DashboardFilters,
  meses: number,
): Promise<IqfRateRow[]> {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  const groups = await fetchIqfGroups(formatDate(inicio), formatDate(hoy), filters.turno);
  return aggregateCells(groups, (dia) => dia.slice(0, 7));
}

/* ------------------------------------------------------------------ */
/* Contadores IQF en tiempo real (acumulado del día de producción)     */
/* ------------------------------------------------------------------ */

export async function getIqfTiempoReal(filters?: DashboardFilters): Promise<IqfLiveResponse> {
  const hoy = filters?.fechaFinal ?? formatDate(new Date());
  const turnoFiltro = filters?.turno?.toUpperCase().replace('TURNO ', '') || null;
  const params = [
    { name: 'Fecha', type: sql.Date, value: hoy },
    { name: 'Turno', type: sql.VarChar(20), value: turnoFiltro },
  ];
  const [catalogoRows, rows, gruposRendimiento, shiftRows] = await Promise.all([
    runQuery(IQF_LIVE_LINES_QUERY, params),
    runQuery(IQF_LIVE_QUERY, params),
    fetchIqfGroups(hoy, hoy, filters?.turno),
    runQuery(IQF_SHIFT_TOTALS_QUERY, params),
  ]);
  const rendimientoPorIqf = new Map(
    aggregateCells(gruposRendimiento, (dia) => dia).flatMap((row) => {
      const numero = row.linea.match(/\bIQF\s*[-#]?\s*(\d+)\b/i)?.[1];
      return numero ? [[numero, row.librasPorHora] as const] : [];
    }),
  );
  const dia = pickString(catalogoRows[0] ?? rows[0] ?? {}, 'Dia') || hoy;
  const conDatos = new Map(
    rows.map((row) => {
      const linea = normalizeIqfLine(pickString(row, 'Linea'));
      const numeroIqf = linea.match(/\bIQF\s*[-#]?\s*(\d+)\b/i)?.[1];
      const minutosDesdeUltima = pickNumber(row, 'MinutosDesdeUltima');
      return [
        linea,
        {
          linea,
          libras: round2(pickNumber(row, 'Libras')),
          cajas: 0,
          librasUltimaHora: 0,
          librasPorHora: numeroIqf ? (rendimientoPorIqf.get(numeroIqf) ?? 0) : 0,
          primeraCaja: '',
          ultimaCaja: pickString(row, 'UltimaCaja'),
          minutosDesdeUltima,
          activa: minutosDesdeUltima >= 0 && minutosDesdeUltima <= 15,
        },
      ] as const;
    }),
  );
  // La fuente de catálogo también devuelve alias cortos (IQF 1, IQF 2,
  // IQF 3). La vista solo debe exponer las tres líneas canónicas, ya que
  // los datos de producción fueron normalizados con esos mismos nombres.
  const lineas = Object.values(IQF_LINE_NAMES)
    .map((linea) => {
      const numeroIqf = linea.match(/\bIQF\s*[-#]?\s*(\d+)\b/i)?.[1];
      return conDatos.get(linea) ?? {
        linea,
        libras: 0,
        cajas: 0,
        librasUltimaHora: 0,
        librasPorHora: numeroIqf ? (rendimientoPorIqf.get(numeroIqf) ?? 0) : 0,
        primeraCaja: '',
        ultimaCaja: '',
        minutosDesdeUltima: -1,
        activa: false,
      };
    });

  const turnos = buildIqfShiftComparison(gruposRendimiento, shiftRows, turnoFiltro);
  return { dia, actualizado: new Date().toISOString(), lineas, turnos };
}

/* ------------------------------------------------------------------ */
/* Reporte de pelado: libras por Estilo o por Talla (fuente STB_data,   */
/* vista V_PagosxPeladoIndividualPBI — datos reales de asignación de   */
/* libras, no producción). Un mismo fetch trae ambas dimensiones; cada  */
/* endpoint agrega por la que le corresponde, sumando la otra.          */
/* ------------------------------------------------------------------ */

interface PeladoDimensionGroup {
  turno: string;
  estilo: string;
  talla: string;
  libras: number;
}

async function fetchPeladoDimensionGroups(
  fechaInicial: string,
  fechaFinal: string,
): Promise<PeladoDimensionGroup[]> {
  const rows = await runStbQuery(PELADO_BY_DIMENSION_QUERY, dateParams(fechaInicial, fechaFinal));
  return rows.map((row) => ({
    turno: pickString(row, 'Turno'),
    estilo: pickString(row, 'Estilo'),
    talla: pickString(row, 'Talla'),
    libras: pickNumber(row, 'Libras'),
  }));
}

function aggregateDimensionTotal(
  groups: PeladoDimensionGroup[],
  turno: string | undefined,
  field: 'estilo' | 'talla',
): { valor: string; libras: number; porcentaje: number }[] {
  const porValor = new Map<string, number>();
  for (const g of groups) {
    if (turno && !matchesTurno(g.turno, turno)) continue;
    const valor = g[field];
    if (valor === '') continue;
    porValor.set(valor, (porValor.get(valor) ?? 0) + g.libras);
  }
  const total = Array.from(porValor.values()).reduce((acc, v) => acc + v, 0);
  return Array.from(porValor.entries())
    .map(([valor, libras]) => ({
      valor,
      libras: round2(libras),
      porcentaje: total > 0 ? round2((libras / total) * 100) : 0,
    }))
    .sort((a, b) => b.libras - a.libras);
}

/**
 * Libras peladas por estilo, totalizadas sobre el rango de fechas filtrado.
 * Fuente: asignación real de libras por empleado (`PES_ASIGNACION_LIBRAS_EMPLEADOS`),
 * no la vista `V_PagosxPeladoIndividualPBI` que usan `getPeladoPorTalla` y los
 * reportes por período — esa vista subcuenta libras respecto a las tablas base.
 */
export async function getPeladoPorEstilo(filters: DashboardFilters): Promise<PeladoStyleRow[]> {
  const groups = await fetchPeladoDimensionGroups(filters.fechaInicial, filters.fechaFinal);
  return aggregateDimensionTotal(groups, filters.turno, 'estilo')
    .map(({ valor, libras, porcentaje }) => ({ estilo: valor, libras, porcentaje }));
}

/** Libras peladas por talla, totalizadas sobre el rango de fechas filtrado. */
export async function getPeladoPorTalla(filters: DashboardFilters, minHours: number | null = null): Promise<PeladoTallaRow[]> {
  const rows = await runStbQuery(PELADO_TALLA_PERSONAL_RENDIMIENTO_QUERY, [
    ...dateParams(filters.fechaInicial, filters.fechaFinal),
    { name: 'MinHours', type: sql.Decimal(5, 2), value: minHours },
    { name: 'Turno', type: sql.VarChar(20), value: filters.turno ? `TURNO ${filters.turno.toUpperCase().replace('TURNO ', '')}` : null },
  ]);
  return peelingTallasFromScopeRows(rows);
}

function peelingTallasFromScopeRows(rows: SqlRow[]): PeladoTallaRow[] {
  const aggregate = (source: string) => {
    const grouped = new Map<string, { talla: string; id: number; libras: number; horas: number; sinHoras: number }>();
    for (const row of rows.filter(row => pickString(row, 'Fuente') === source)) {
      const talla = normalizarTalla(pickString(row, 'Talla'));
      const id = pickNumber(row, 'IdEmpleado');
      const key = `${id}|${talla}`;
      const value = grouped.get(key) ?? { talla, id, libras: 0, horas: 0, sinHoras: 0 };
      value.libras += pickNumber(row, 'Libras'); value.horas += pickNumber(row, 'HorasTrabajadas'); value.sinHoras += pickNumber(row, 'SinHoras');
      grouped.set(key, value);
    }
    return grouped;
  };
  const hours = aggregate('PBI');
  return peelingSizePerformance([...aggregate('BASE')].map(([key, record]) => {
    const paid = hours.get(key);
    // No atribuir horas de otra sala a libras incluidas cuando la vista mezcla registros.
    const reconciled = paid && Math.abs(paid.libras - record.libras) < 0.005;
    return { ...record, horas: reconciled ? paid.horas : 0, sinHoras: reconciled ? paid.sinHoras : 1 };
  }));
}

interface PeladoDimensionDailyGroup extends PeladoDimensionGroup {
  dia: string;
}

async function fetchPeladoDimensionDailyGroups(
  fechaInicial: string,
  fechaFinal: string,
): Promise<PeladoDimensionDailyGroup[]> {
  const rows = await runStbQuery(
    PELADO_BY_DIMENSION_DAILY_QUERY,
    dateParams(fechaInicial, fechaFinal),
  );
  return rows
    .map((row) => ({
      dia: pickString(row, 'Dia'),
      turno: pickString(row, 'Turno'),
      estilo: pickString(row, 'Estilo'),
      talla: pickString(row, 'Talla'),
      libras: pickNumber(row, 'Libras'),
    }))
    .filter((g) => g.dia !== '');
}

function aggregateDimensionByPeriod(
  groups: PeladoDimensionDailyGroup[],
  turno: string | undefined,
  field: 'estilo' | 'talla',
  periodOf: (dia: string) => string,
): { periodo: string; valor: string; libras: number }[] {
  const map = new Map<string, { periodo: string; valor: string; libras: number }>();
  for (const g of groups) {
    if (turno && !matchesTurno(g.turno, turno)) continue;
    const valor = g[field];
    if (valor === '') continue;
    const periodo = periodOf(g.dia);
    const key = `${periodo}|${valor}`;
    const acc = map.get(key) ?? { periodo, valor, libras: 0 };
    acc.libras += g.libras;
    map.set(key, acc);
  }
  return Array.from(map.values())
    .map((c) => ({ periodo: c.periodo, valor: c.valor, libras: round2(c.libras) }))
    .sort((a, b) => a.periodo.localeCompare(b.periodo) || a.valor.localeCompare(b.valor));
}

/** Libras peladas por estilo, por día, dentro del rango de fechas filtrado. */
export async function getPeladoPorEstiloDia(
  filters: DashboardFilters, period: ReportPeriod = 'dia',
): Promise<PeladoStylePeriodRow[]> {
  const [groups, horasPorDia, personalGroups] = await Promise.all([
    fetchPeladoDimensionDailyGroups(filters.fechaInicial, filters.fechaFinal),
    getPeladoHorasTrabajadasPorDia(filters),
    fetchPeladoPersonalGroups(filters.fechaInicial, filters.fechaFinal),
  ]);
  const periodOf = (dia: string) => reportPeriodOf(dia, period);
  const personas = new Map(
    aggregatePeladoPersonalByPeriod(personalGroups, filters.turno, periodOf)
      .map((p) => [p.periodo, p.empleados]),
  );
  const diasPorPeriodo = new Map<string, Set<string>>();
  for (const g of groups) {
    if (g.libras <= 0 || g.estilo === '' || (filters.turno && !matchesTurno(g.turno, filters.turno))) continue;
    const key = periodOf(g.dia);
    const dias = diasPorPeriodo.get(key) ?? new Set<string>();
    dias.add(g.dia);
    diasPorPeriodo.set(key, dias);
  }
  const personasPorDia = new Map(aggregatePeladoPersonalByPeriod(
    personalGroups.filter(group => group.libras > 0), filters.turno, dia => dia,
  ).map(row => [row.periodo, row.empleados]));
  const horas = new Map<string, number>();
  const horasPersona = new Map<string, number>();
  const incompletos = new Set<string>();
  for (const [periodo, dias] of diasPorPeriodo) {
    for (const dia of dias) {
      const hours = horasPorDia.get(dia) ?? 0;
      const people = personasPorDia.get(dia) ?? 0;
      // Solo jornadas con libras: pondera cada fecha por su propio personal.
      horas.set(periodo, (horas.get(periodo) ?? 0) + hours);
      if (hours <= 0 || people <= 0) incompletos.add(periodo);
      else horasPersona.set(periodo, (horasPersona.get(periodo) ?? 0) + hours * people);
    }
  }
  const estiloRows = aggregateDimensionByPeriod(groups, filters.turno, 'estilo', periodOf);
  const librasPorPeriodo = new Map<string, number>();
  for (const row of estiloRows) librasPorPeriodo.set(row.periodo, (librasPorPeriodo.get(row.periodo) ?? 0) + row.libras);
  const tallasDominantes = new Map<string, { talla: string; libras: number }>();
  for (const row of aggregateDimensionByPeriod(groups, filters.turno, 'talla', periodOf)) {
    const dominante = tallasDominantes.get(row.periodo);
    if (row.libras > 0 && (!dominante || row.libras > dominante.libras)) {
      tallasDominantes.set(row.periodo, { talla: row.valor, libras: row.libras });
    }
  }
  return estiloRows
    .map(({ periodo, valor, libras }) => ({
      periodo, estilo: valor, libras,
      tallaDominante: tallasDominantes.get(periodo)?.talla ?? null,
      horasTrabajadas: round2(horas.get(periodo) ?? 0),
      personas: personas.get(periodo) ?? 0,
      diasTrabajados: diasPorPeriodo.get(periodo)?.size ?? 0,
      ...(period !== 'dia' ? {
        rendimientoPorPersona: !incompletos.has(periodo) && (horasPersona.get(periodo) ?? 0) > 0
          ? round2((librasPorPeriodo.get(periodo) ?? 0) / horasPersona.get(periodo)!) : null,
      } : {}),
    }));
}

/**
 * Libras peladas por estilo, por mes. Usa una ventana de meses calendario
 * que termina hoy (independiente del filtro de fechas), igual que el
 * resto de los reportes mensuales del dashboard.
 */
export async function getPeladoPorEstiloMes(
  filters: DashboardFilters,
  meses: number,
): Promise<PeladoStylePeriodRow[]> {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  const groups = await fetchPeladoDimensionDailyGroups(formatDate(inicio), formatDate(hoy));
  return aggregateDimensionByPeriod(groups, filters.turno, 'estilo', (dia) => dia.slice(0, 7))
    .map(({ periodo, valor, libras }) => ({ periodo, estilo: valor, libras }));
}

/** Libras peladas por talla, por día, dentro del rango de fechas filtrado. */
export async function getPeladoPorTallaDia(
  filters: DashboardFilters,
): Promise<PeladoTallaPeriodRow[]> {
  const groups = await fetchPeladoDimensionDailyGroups(filters.fechaInicial, filters.fechaFinal);
  return aggregateDimensionByPeriod(groups, filters.turno, 'talla', (dia) => dia)
    .map(({ periodo, valor, libras }) => ({ periodo, talla: valor, libras }));
}

/** Libras peladas por talla, por mes (misma ventana que getPeladoPorEstiloMes). */
export async function getPeladoPorTallaMes(
  filters: DashboardFilters,
  meses: number,
): Promise<PeladoTallaPeriodRow[]> {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  const groups = await fetchPeladoDimensionDailyGroups(formatDate(inicio), formatDate(hoy));
  return aggregateDimensionByPeriod(groups, filters.turno, 'talla', (dia) => dia.slice(0, 7))
    .map(({ periodo, valor, libras }) => ({ periodo, talla: valor, libras }));
}

/* ------------------------------------------------------------------ */
/* Contadores de pelado en tiempo real (acumulado del día de           */
/* producción). No hay conteo real de personal en planta en la base    */
/* de datos (el módulo legado CodigosBin/MovimientosInvProceso está    */
/* vacío); `ordenesActivas` se usa como aproximación indirecta.        */
/* ------------------------------------------------------------------ */

export async function getPeladoTiempoReal(): Promise<PeladoLiveResponse> {
  const [catalogoRows, rows, ordenesRows] = await Promise.all([
    runQuery(PELADO_LIVE_STYLES_QUERY, []),
    runQuery(PELADO_LIVE_QUERY, []),
    runQuery(PELADO_LIVE_ORDENES_ACTIVAS_QUERY, []),
  ]);
  const dia = pickString(catalogoRows[0] ?? rows[0] ?? {}, 'Dia') || formatDate(new Date());
  const conDatos = new Map(
    rows.map((row) => {
      const estilo = pickString(row, 'Estilo');
      const minutosDesdeUltima = pickNumber(row, 'MinutosDesdeUltima');
      return [
        estilo,
        {
          estilo,
          libras: round2(pickNumber(row, 'Libras')),
          ultimaCaja: pickString(row, 'UltimaCaja'),
          minutosDesdeUltima,
          activo: minutosDesdeUltima >= 0 && minutosDesdeUltima <= 15,
        },
      ] as const;
    }),
  );
  const nombres = new Set(
    catalogoRows.map((row) => pickString(row, 'Estilo')).filter(Boolean),
  );
  for (const estilo of conDatos.keys()) {
    if (estilo) nombres.add(estilo);
  }
  const estilos = Array.from(nombres)
    .sort()
    .map((estilo) => conDatos.get(estilo) ?? {
      estilo,
      libras: 0,
      ultimaCaja: '',
      minutosDesdeUltima: -1,
      activo: false,
    });

  const ordenesActivas = pickNumber(ordenesRows[0] ?? {}, 'OrdenesActivas');

  return { dia, actualizado: new Date().toISOString(), estilos, ordenesActivas };
}

/* ------------------------------------------------------------------ */
/* Libras peladas hoy por estilo (fuente STB_data,                     */
/* PES_ASIGNACION_LIBRAS_EMPLEADOS) — siempre día actual, calculado en  */
/* SQL con GETDATE(), independiente de los filtros globales de fecha.   */
/* ------------------------------------------------------------------ */

export async function getPeladoLibrasHoy(): Promise<PeladoLibrasHoyResponse> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [catalogRows, rows, transcurridoRows, ritmoRows, plantHours] = await Promise.all([
    runStbQuery(PELADO_LIBRAS_HOY_ESTILOS_QUERY, []),
    runStbQuery(PELADO_LIBRAS_HOY_QUERY, []),
    runStbQuery(PELADO_MINUTOS_TRANSCURRIDOS_HOY_QUERY, []),
    runStbQuery(PELADO_RITMO_ULTIMA_HORA_QUERY, []),
    getPeladoHorasTrabajadasPorDia({ fechaInicial: today, fechaFinal: today }),
  ]);
  if (catalogRows.length === 0) {
    catalogRows.push(...(await runStbQuery(PELADO_LIBRAS_HOY_ESTILOS_FALLBACK_QUERY, [])));
  }
  const librasPorEstilo = new Map<string, number>();
  for (const row of rows) {
    const estilo = pickString(row, 'Estilo') || 'Sin estilo';
    librasPorEstilo.set(estilo, round2(pickNumber(row, 'Libras')));
  }
  const nombres = new Set(
    catalogRows.map((row) => pickString(row, 'Estilo')).filter(Boolean),
  );
  for (const estilo of librasPorEstilo.keys()) nombres.add(estilo);

  const estilosConLibras = Array.from(nombres)
    .sort()
    .map((estilo) => ({ estilo, libras: librasPorEstilo.get(estilo) ?? 0 }))
    .sort((a, b) => b.libras - a.libras);
  const total = round2(estilosConLibras.reduce((acc, e) => acc + e.libras, 0));
  const minutosTranscurridos = pickNumber(transcurridoRows[0] ?? {}, 'MinutosTranscurridos');
  const horasTranscurridas = minutosTranscurridos > 0 ? minutosTranscurridos / 60 : 0;
  const estilos = estilosConLibras.map((estilo) => ({
    ...estilo,
    librasPorHora: horasTranscurridas > 0 ? round2(estilo.libras / horasTranscurridas) : 0,
  }));
  const librasPorHoraPromedio = horasTranscurridas > 0 ? round2(total / horasTranscurridas) : 0;

  return {
    // Día de Honduras, igual que Actividad por sala y Tallas: la página descarta lecturas con días distintos.
    dia: today,
    actualizado: new Date().toISOString(),
    estilos,
    total,
    librasPorHoraPromedio,
    horasTrabajadas: plantHours.get(today) ?? 0,
    ritmoUltimaHora: {
      libras: round2(pickNumber(ritmoRows[0] ?? {}, 'Libras')),
      desde: pickString(ritmoRows[0] ?? {}, 'Desde'),
      hasta: pickString(ritmoRows[0] ?? {}, 'Hasta'),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Libras peladas hoy por talla (fuente STB_data,                      */
/* PES_ASIGNACION_LIBRAS_EMPLEADOS) — siempre día actual, mismo        */
/* criterio que getPeladoLibrasHoy pero agrupado por talla.            */
/* ------------------------------------------------------------------ */

export async function getPeladoLibrasHoyTalla(): Promise<PeladoLibrasHoyTallaResponse> {
  const rows = await runStbQuery(PELADO_LIBRAS_HOY_TALLA_QUERY, []);
  const tallas = rows
    .map((row) => ({
      talla: pickString(row, 'Talla') || 'Sin talla',
      libras: round2(pickNumber(row, 'Libras')),
    }))
    .sort((a, b) => b.libras - a.libras);
  const total = round2(tallas.reduce((acc, t) => acc + t.libras, 0));

  // Día de Honduras (no el del servidor, que corre en UTC) para coincidir con las otras lecturas de la página.
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return { dia, actualizado: new Date().toISOString(), tallas, total };
}

/* ------------------------------------------------------------------ */
/* Actividad de pelado por sala (fuente STB_data, PES_SALAS +          */
/* DCP_LINEAS + PES_ASIGNACION_LIBRAS_EMPLEADOS) — acumulado del día    */
/* por sala; `personasActivas` es el nº de empleados con pago de       */
/* destajo de pelado hoy en la sala. `librasUltimos30Min` sigue        */
/* usando la ventana de 30 min (solo pelado individual).               */
/* ------------------------------------------------------------------ */

export async function getPeladoPorSala(minHours: number | null = null, turno?: string, area: 'pelado' | 'descabezado' | 'todas' = 'todas'): Promise<PeladoPorSalaResponse> {
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Libras por sala y por talla salen del mismo #PeladoDetalleIncluido congelado en SQL.
  const roomFilter = area === 'descabezado'
    ? PELADO_ROOM_FILTER.replace('NOT LIKE', 'LIKE') : PELADO_ROOM_FILTER;
  const query = area === 'todas' ? PELADO_TALLA_PERSONAL_RENDIMIENTO_QUERY
    : PELADO_TALLA_PERSONAL_RENDIMIENTO_QUERY.replace(
      PELADO_INCLUDED_RECORDS, `${PELADO_INCLUDED_RECORDS} AND ${roomFilter}`,
    );
  const rows = await runStbQuery(query, [
    ...dateParams(dia, dia),
    { name: 'MinHours', type: sql.Decimal(5, 2), value: minHours },
    { name: 'Turno', type: sql.VarChar(20), value: turno ? `TURNO ${turno.toUpperCase().replace('TURNO ', '')}` : null },
  ]);
  const roomRows = rows.filter(row => pickString(row, 'Fuente') === 'SALA');
  const sizeRows = rows.filter(row => pickString(row, 'Fuente') === 'TALLA_SALA');
  const seconds = (time: string) => time.split(':').reduce((sum, value) => sum * 60 + Number(value), 0);
  const first = roomRows.map(row => pickString(row, 'PrimeraHora')).filter(Boolean).sort()[0];
  const captured = pickString(rows[0] ?? {}, 'HoraCaptura');
  const horasTranscurridas = first && captured ? Math.max(0, (seconds(captured) - seconds(first)) / 3600) : 0;
  const salas = roomRows.map(row => {
    const sala = pickString(row, 'Sala');
    const tallas = new Map<string, number>();
    for (const size of sizeRows.filter(size => pickString(size, 'Sala') === sala)) {
      const talla = normalizarTalla(pickString(size, 'Talla'));
      tallas.set(talla, (tallas.get(talla) ?? 0) + pickNumber(size, 'Libras'));
    }
    const tallasHoy = [...tallas].map(([talla, libras]) => ({ talla, libras: round2(libras) }));
    const librasPeladasHoy = round2(pickNumber(row, 'Libras'));
    const personas = pickNumber(row, 'Personas');
    return {
      sala, personasActivas: personas, empleadosRegistrandoHoy: personas,
      tallaMasPelada: tallaMasPelada(tallasHoy), tallasHoy,
      librasPeladasHoy, librasUltimos30Min: round2(pickNumber(row, 'LibrasRecientes')),
      librasPorHora: horasTranscurridas > 0 ? round2(librasPeladasHoy / horasTranscurridas) : 0,
      pagoAcumuladoHoy: round2(pickNumber(row, 'Valor')), horasTrabajadas: round2(pickNumber(row, 'HorasTrabajadas')),
    };
  }).sort((a, b) => a.sala.localeCompare(b.sala, 'es', { numeric: true }));
  return { dia, actualizado: pickString(rows[0] ?? {}, 'Actualizado') || new Date().toISOString(),
    horasTranscurridas: round2(horasTranscurridas), salas, detalleTallas: peelingTallasFromScopeRows(rows) };
}

export async function getPeladoPorSalaDiario(
  filters: DashboardFilters, minHours: number | null, period: ReportPeriod = 'dia',
): Promise<{ fecha: string; personas: number; libras: number; librasPorHoraPromedio: number; horasTrabajadas: number }[]> {
  const turno = filters.turno ? `TURNO ${filters.turno.toUpperCase().replace('TURNO ', '')}` : null;
  const rows = await runStbQuery(period === 'mes' ? PELADO_POR_SALA_MENSUAL_QUERY : PELADO_POR_SALA_DIARIO_QUERY, [
    ...dateParams(filters.fechaInicial, filters.fechaFinal),
    { name: 'Turno', type: sql.VarChar(20), value: turno },
    { name: 'MinHours', type: sql.Decimal(5, 2), value: minHours },
    { name: 'Periodo', type: sql.VarChar(10), value: period },
  ]);
  return rows.map((row) => ({
    fecha: reportPeriodOf(pickString(row, 'Dia').slice(0, 10), period),
    personas: pickNumber(row, 'Personas'),
    libras: round2(pickNumber(row, 'Libras')),
    librasPorHoraPromedio: round2(pickNumber(row, 'LibrasPorHoraPromedio')),
    horasTrabajadas: round2(pickNumber(row, 'Horas')),
  }));
}

/**
 * Horas trabajadas en planta por día, para adjuntar como columna en
 * reportes diarios de pelado que no están desglosados por sala (por
 * ejemplo, libras por estilo). Ver `PELADO_HORAS_TRABAJADAS_DIA_QUERY`.
 */
async function getPeladoHorasTrabajadasPorDia(filters: DashboardFilters): Promise<Map<string, number>> {
  const turno = filters.turno ? `TURNO ${filters.turno.toUpperCase().replace('TURNO ', '')}` : null;
  const rows = await runStbQuery(PELADO_HORAS_TRABAJADAS_DIA_QUERY, [
    ...dateParams(filters.fechaInicial, filters.fechaFinal),
    { name: 'Turno', type: sql.VarChar(20), value: turno },
  ]);
  return new Map(rows.map((row) => [pickString(row, 'Dia').slice(0, 10), round2(pickNumber(row, 'Horas'))]));
}

/* ------------------------------------------------------------------ */
/* Personal de pelado: headcount y pago reales (fuente STB_data,       */
/* vista V_PagosxPeladoIndividualPBI) — distinto de ordenesActivas,    */
/* que es un proxy de actividad sobre PlantaEmpacadora.                */
/* ------------------------------------------------------------------ */

interface PeladoPersonalGroup {
  dia: string;
  turno: string;
  idEmpleado: number;
  libras: number;
  valor: number;
}

async function fetchPeladoPersonalGroups(
  fechaInicial: string,
  fechaFinal: string,
): Promise<PeladoPersonalGroup[]> {
  const rows = await runStbQuery(
    PELADO_PERSONAL_DAILY_QUERY,
    dateParams(fechaInicial, fechaFinal),
  );
  return rows
    .map((row) => ({
      dia: pickString(row, 'Dia'),
      turno: pickString(row, 'Turno'),
      idEmpleado: pickNumber(row, 'IdEmpleado'),
      libras: pickNumber(row, 'Libras'),
      valor: pickNumber(row, 'Valor'),
    }))
    .filter((g) => g.dia !== '' && g.idEmpleado > 0);
}

function aggregatePeladoPersonalByPeriod(
  groups: PeladoPersonalGroup[],
  turno: string | undefined,
  periodOf: (dia: string) => string,
): PeladoPersonalPeriodRow[] {
  const map = new Map<
    string,
    { periodo: string; libras: number; valor: number; empleados: Set<number> }
  >();
  for (const g of groups) {
    if (turno && !matchesTurno(g.turno, turno)) continue;
    const periodo = periodOf(g.dia);
    const acc = map.get(periodo) ?? { periodo, libras: 0, valor: 0, empleados: new Set<number>() };
    acc.libras += g.libras;
    acc.valor += g.valor;
    acc.empleados.add(g.idEmpleado);
    map.set(periodo, acc);
  }
  return Array.from(map.values())
    .map((c) => ({
      periodo: c.periodo,
      empleados: c.empleados.size,
      libras: round2(c.libras),
      valor: round2(c.valor),
    }))
    .sort((a, b) => a.periodo.localeCompare(b.periodo));
}

/**
 * Headcount, libras y pago de pelado, totalizados sobre el rango de fechas
 * filtrado. Devuelve un arreglo de 0 o 1 filas (igual convención `DataRow[]`
 * que el resto de los endpoints de reporte) en vez de un objeto suelto.
 */
export async function getPeladoPersonal(filters: DashboardFilters): Promise<PeladoPersonalRow[]> {
  const groups = await fetchPeladoPersonalGroups(filters.fechaInicial, filters.fechaFinal);
  const filtered = groups.filter((g) => !filters.turno || matchesTurno(g.turno, filters.turno));
  if (filtered.length === 0) return [];
  const empleados = new Set(filtered.map((g) => g.idEmpleado));
  const libras = filtered.reduce((acc, g) => acc + g.libras, 0);
  const valor = filtered.reduce((acc, g) => acc + g.valor, 0);
  return [{ empleados: empleados.size, libras: round2(libras), valor: round2(valor) }];
}

/** Headcount, libras y pago de pelado, por día, dentro del rango de fechas filtrado. */
export async function getPeladoPersonalDia(
  filters: DashboardFilters,
): Promise<PeladoPersonalPeriodRow[]> {
  const groups = await fetchPeladoPersonalGroups(filters.fechaInicial, filters.fechaFinal);
  return aggregatePeladoPersonalByPeriod(groups, filters.turno, (dia) => dia);
}

/**
 * Headcount, libras y pago de pelado, por mes. Usa una ventana de meses
 * calendario que termina hoy (independiente del filtro de fechas), igual
 * que el resto de los reportes mensuales del dashboard.
 */
export async function getPeladoPersonalMes(
  filters: DashboardFilters,
  meses: number,
): Promise<PeladoPersonalPeriodRow[]> {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  const groups = await fetchPeladoPersonalGroups(formatDate(inicio), formatDate(hoy));
  return aggregatePeladoPersonalByPeriod(groups, filters.turno, (dia) => dia.slice(0, 7));
}

export async function getIqfHorasTrabajadas(filters: DashboardFilters): Promise<{ periodo: string; linea: string; horas: number }[]> {
  const rows = await runQuery(IQF_WORKED_HOURS_QUERY, dateParams(filters.fechaInicial, filters.fechaFinal));
  const cells = new Map<string, { periodo: string; linea: string; horas: number }>();
  for (const row of rows) {
    if (filters.turno && !matchesTurno(pickString(row, 'Turno'), filters.turno)) continue;
    const periodo = pickString(row, 'Dia').slice(0, 10);
    const linea = normalizeIqfLine(pickString(row, 'Linea'));
    const key = `${periodo}|${linea}`;
    const cell = cells.get(key) ?? { periodo, linea, horas: 0 };
    cell.horas += pickNumber(row, 'Horas');
    cells.set(key, cell);
  }
  // Mantener precisión para calcular totales y promedios antes de formatearlos.
  return [...cells.values()].sort((a, b) => a.periodo.localeCompare(b.periodo) || a.linea.localeCompare(b.linea));
}

/** Promedio de horas trabajadas por día válido de cada IQF en cada mes. */
export async function getIqfHorasTrabajadasMes(filters: DashboardFilters, meses: number): Promise<{ periodo: string; linea: string; horas: number }[]> {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  const daily = await getIqfHorasTrabajadas({
    ...filters,
    fechaInicial: formatDate(inicio),
    fechaFinal: formatDate(hoy),
  });
  const cells = new Map<string, { periodo: string; linea: string; hoursSum: number; dias: number }>();
  for (const row of daily) {
    const periodo = row.periodo.slice(0, 7);
    const key = `${periodo}|${row.linea}`;
    const cell = cells.get(key) ?? { periodo, linea: row.linea, hoursSum: 0, dias: 0 };
    cell.hoursSum += row.horas;
    cell.dias += 1;
    cells.set(key, cell);
  }
  return [...cells.values()]
    .map((c) => ({ periodo: c.periodo, linea: c.linea, horas: round2(c.hoursSum / c.dias) }))
    .sort((a, b) => a.periodo.localeCompare(b.periodo) || a.linea.localeCompare(b.linea));
}

function buildIqfShiftComparison(gruposRendimiento: IqfGroup[], shiftRows: SqlRow[], turnoFiltro: string | null) {
  return (turnoFiltro ? [turnoFiltro] : ['A', 'B']).map((turno) => {
    const rates = aggregateCells(gruposRendimiento.filter((g) => matchesTurno(g.turno, turno)), (dia) => dia);
    const shiftLines = Object.values(IQF_LINE_NAMES).map((linea) => {
      const registros = shiftRows.filter((row) => matchesTurno(pickString(row, 'Turno'), turno)
        && normalizeIqfLine(pickString(row, 'Linea')) === linea);
      return {
        linea,
        libras: round2(registros.reduce((sum, row) => sum + pickNumber(row, 'Libras'), 0)),
        horas: round2(registros.reduce((sum, row) => sum + pickNumber(row, 'Horas'), 0)),
        librasPorHora: rates.find((row) => row.linea === linea)?.librasPorHora ?? null,
      };
    });
    const activeLines = shiftLines.filter((line) => line.libras > 0);
    const hasRates = activeLines.length > 0 && activeLines.every((line) => line.librasPorHora !== null);
    return {
      turno,
      lineas: shiftLines,
      libras: round2(shiftLines.reduce((sum, line) => sum + line.libras, 0)),
      horasEquipo: round2(shiftLines.reduce((sum, line) => sum + line.horas, 0)),
      sumatoriaLibrasPorHora: hasRates
        ? round2(activeLines.reduce((sum, line) => sum + (line.librasPorHora ?? 0), 0)) : null,
    };
  });
}

export async function getIqfTurnosSemana(filters: DashboardFilters) {
  const fin = filters.fechaFinal;
  const inicioDate = new Date(`${fin}T00:00:00Z`);
  inicioDate.setUTCDate(inicioDate.getUTCDate() - 6);
  const inicio = inicioDate.toISOString().slice(0, 10);
  const turno = filters.turno?.toUpperCase().replace('TURNO ', '') || null;
  const [rows, groups] = await Promise.all([
    runQuery(IQF_SHIFT_RANGE_QUERY, [...dateParams(inicio, fin), { name: 'Turno', type: sql.VarChar(20), value: turno }]),
    fetchIqfGroups(inicio, fin, filters.turno),
  ]);
  const dias = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${inicio}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    const dia = date.toISOString().slice(0, 10);
    return { dia, turnos: buildIqfShiftComparison(groups.filter((g) => g.dia === dia), rows.filter((row) => pickString(row, 'Dia') === dia), turno) };
  });
  return { fechaInicial: inicio, fechaFinal: fin, dias };
}

export async function getPeladoWorkdays(year: number, today: string) {
  const end = Number(today.slice(0, 4)) === year ? today : `${year}-12-31`;
  const groups = await fetchPeladoDimensionDailyGroups(`${year}-01-01`, end);
  return summarizePeelingWorkdays(groups, year, today);
}
