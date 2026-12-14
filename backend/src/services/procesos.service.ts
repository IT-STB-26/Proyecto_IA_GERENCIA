import { getPeladoPorSala } from './dashboard.service';
/**
 * Servicio de los módulos de proceso (Recepción, Descabezado, Clasificado,
 * Exportaciones y Compra de Materia Prima). Misma arquitectura que
 * `dashboard.service.ts`: el SQL agrega a granularidad mínima y aquí se
 * consolida por período (día / mes) y se filtra por turno.
 */
import sql from 'mssql';
import { ReportPeriod, reportPeriodOf } from '../utils/reportPeriod';
import { runQuery } from './sql.service';
import { runStbQuery } from './stb.service';
import { matchesTurno, pickNumber, pickString } from '../utils/rows';
import { withTtlCache } from '../utils/ttlCache';
import {
  ClasificadoPorMaquinaHoyResponse,
  ClasificadoResumen,
  CompraMpResumen,
  DescabezadoResumen,
  ExportacionesResumen,
  RecepcionResumen,
} from '../types/dashboard.types';
import {
  CLASIFICADO_DETALLE_QUERY,
  CLASIFICADO_HORAS_MAQUINA_QUERY,
  CLASIFICADO_INVENTARIO_QUERY,
  CLASIFICADO_INVENTARIO_DETALLE_QUERY,
  CLASIFICADO_POR_MAQUINA_HOY_QUERY,
  CLASIFICADO_RESUMEN_QUERY,
  COMPRA_MP_POR_ITEM_QUERY,
  COMPRA_MP_POR_TALLA_QUERY,
  COMPRA_MP_POR_PROVEEDOR_QUERY,
  COMPRA_MP_RESUMEN_QUERY,
  DESCABEZADO_POR_DIA_QUERY,
  DESCABEZADO_POR_MES_QUERY,
  DESCABEZADO_RESUMEN_QUERY,
  EXPORTACIONES_CLIENTE_MES_QUERY,
  EXPORTACIONES_CONTENEDOR_DETALLE_QUERY,
  EXPORTACIONES_TRAZABILIDAD_QUERY,
  EXPORTACIONES_CONTENEDORES_QUERY,
  EXPORTACIONES_LIBRAS_QUERY,
  EXPORTACIONES_RESUMEN_QUERY,
  RECEPCION_REMISIONES_QUERY,
  RECEPCION_RESUMEN_QUERY,
} from './procesos.queries';

export interface DashboardFilters {
  fechaInicial: string;
  fechaFinal: string;
  turno?: string;
}
type DataRow = Record<string, unknown>;

const round2 = (n: number): number => Number(n.toFixed(2));
const formatDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Huso horario del negocio (mismo usado en `reportCacheTtl`). Los
 *  resúmenes "Hoy" deben anclarse a este valor y no al reloj del proceso
 *  de Node ni al del servidor de SQL Server, que pueden correr en UTC. */
const BUSINESS_TIMEZONE = 'America/Tegucigalpa';

/** Fecha de "hoy" en el huso horario del negocio, como `YYYY-MM-DD`. */
function businessToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function dateParams(fechaInicial: string, fechaFinal: string) {
  return [
    { name: 'Fecha_Inicial', type: sql.Date, value: fechaInicial },
    { name: 'Fecha_Final', type: sql.Date, value: fechaFinal },
  ];
}

/** Ventana de N meses calendario que termina hoy (los reportes mensuales
 *  son independientes del filtro de fechas, igual que en el dashboard). */
function monthWindow(meses: number): [string, string] {
  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1);
  return [formatDate(inicio), formatDate(hoy)];
}

const turnoNombre = (idTurno: number): string => (idTurno === 2 ? 'Turno B' : 'Turno A');

/** Suma `libras` por (período, dimensión) y ordena. Reutilizado por
 *  todas las tablas pivote de estos módulos. */
function aggregateByPeriod(
  groups: { dia: string; valor: string; libras: number }[],
  periodOf: (dia: string) => string,
): { periodo: string; valor: string; libras: number }[] {
  const map = new Map<string, { periodo: string; valor: string; libras: number }>();
  for (const g of groups) {
    if (!g.dia || !g.valor) continue;
    const periodo = periodOf(g.dia);
    const key = `${periodo}|${g.valor}`;
    const acc = map.get(key) ?? { periodo, valor: g.valor, libras: 0 };
    acc.libras += g.libras;
    map.set(key, acc);
  }
  return Array.from(map.values())
    .map((c) => ({ ...c, libras: round2(c.libras) }))
    .sort((a, b) => a.periodo.localeCompare(b.periodo) || a.valor.localeCompare(b.valor));
}

/** Totaliza `libras` por dimensión sobre todo el rango, con porcentaje. */
function aggregateTotal(
  groups: { valor: string; libras: number }[],
): { valor: string; libras: number; porcentaje: number }[] {
  const map = new Map<string, number>();
  for (const g of groups) {
    if (!g.valor) continue;
    map.set(g.valor, (map.get(g.valor) ?? 0) + g.libras);
  }
  const total = Array.from(map.values()).reduce((a, v) => a + v, 0);
  return Array.from(map.entries())
    .map(([valor, libras]) => ({
      valor,
      libras: round2(libras),
      porcentaje: total > 0 ? round2((libras / total) * 100) : 0,
    }))
    .sort((a, b) => b.libras - a.libras);
}

/* ================================================================== */
/* RECEPCIÓN                                                           */
/* ================================================================== */

export async function getRecepcionResumen(): Promise<RecepcionResumen> {
  const dia = businessToday();
  const rows = await runStbQuery(RECEPCION_RESUMEN_QUERY, [{ name: 'Dia', type: sql.Date, value: dia }]);
  const r = rows[0] ?? {};
  const librasColaHoy = round2(pickNumber(r, 'LibrasColaHoy'));
  const librasCabezaHoy = round2(pickNumber(r, 'LibrasCabezaHoy'));
  const totalCabezaColaHoy = round2(librasColaHoy + librasCabezaHoy);
  return {
    dia,
    actualizado: new Date().toISOString(),
    librasRecibidasHoy: round2(pickNumber(r, 'LibrasRecibidasHoy')),
    librasRecibidasSemana: round2(pickNumber(r, 'LibrasRecibidasSemana')),
    librasRecibidasMes: round2(pickNumber(r, 'LibrasRecibidasMes')),
    librasPendientesProcesar: round2(pickNumber(r, 'LibrasPendientesProcesar')),
    librasRemisionHoy: round2(pickNumber(r, 'LibrasRemisionHoy')),
    librasBasuraHoy: round2(pickNumber(r, 'LibrasBasuraHoy')),
    librasColaHoy,
    librasCabezaHoy,
    totalCabezaColaHoy,
    rendimientoPlantaHoy: totalCabezaColaHoy > 0
      ? round2((librasColaHoy / totalCabezaColaHoy) * 100)
      : 0,
  };
}

/**
 * Detalle de remisiones recibidas (tabla estilo Power BI): una fila por
 * remisión, finca y laguna con libras de remisión, cola, cabeza y basura,
 * más los rendimientos cola/recepción ("finca") y cola/planta. Bins y
 * pesados se agregan por sus claves; Power BI solo aporta el nombre del cliente.
 */
export async function getRecepcionRemisiones(f: DashboardFilters): Promise<DataRow[]> {
  const rows = await runStbQuery(RECEPCION_REMISIONES_QUERY, dateParams(f.fechaInicial, f.fechaFinal));
  return rows
    .map((row) => {
      const librasRemision = pickNumber(row, 'LibrasRemision');
      const librasCola = pickNumber(row, 'LibrasCola');
      const librasCabeza = pickNumber(row, 'LibrasCabeza');
      const totalColaCabeza = librasCola + librasCabeza;
      return {
        fecha: pickString(row, 'Fecha').slice(0, 10),
        remision: pickString(row, 'Remision') || '—',
        cliente: pickString(row, 'Cliente') || 'Sin cliente',
        codigoFinca: pickString(row, 'CodigoFinca') || '—',
        laguna: pickString(row, 'Laguna') || '—',
        librasRemision: round2(librasRemision),
        librasBasura: round2(pickNumber(row, 'LibrasBasura')),
        librasCola: round2(librasCola),
        librasCabeza: round2(librasCabeza),
        totalColaCabeza: round2(totalColaCabeza),
        rendimientoFinca: librasRemision > 0 ? round2((librasCola / librasRemision) * 100) : 0,
        rendimientoPlanta: totalColaCabeza > 0 ? round2((librasCola / totalColaCabeza) * 100) : 0,
      };
    })
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.remision.localeCompare(b.remision));
}

/* ================================================================== */
/* DESCABEZADO                                                         */
/* ================================================================== */

export async function getDescabezadoResumen(): Promise<DescabezadoResumen> {
  const [rows, actividadSala] = await Promise.all([
    runStbQuery(DESCABEZADO_RESUMEN_QUERY, []),
    getPeladoPorSala(null, undefined, 'descabezado'),
  ]);
  const r = rows[0] ?? {};
  return {
    dia: formatDate(new Date()),
    actualizado: new Date().toISOString(),
    salas: actividadSala.salas,
    librasColaDia: round2(pickNumber(r, 'LibrasColaDia')),
    librasEnterasSemana: round2(pickNumber(r, 'LibrasEnterasSemana')),
    librasEnterasMes: round2(pickNumber(r, 'LibrasEnterasMes')),
    personasDia: pickNumber(r, 'PersonasDia'),
    librasPromedioPorHora: round2(pickNumber(r, 'LibrasPromedioPorHora')),
  };
}

async function fetchDescabezadoDia(fechaInicial: string, fechaFinal: string) {
  const rows = await runStbQuery(DESCABEZADO_POR_DIA_QUERY, dateParams(fechaInicial, fechaFinal));
  return rows.map((row) => ({
    fecha: pickString(row, 'Dia').slice(0, 10),
    personas: pickNumber(row, 'Personas'),
    personaIds: pickString(row, 'PersonaIds'),
    cola: round2(pickNumber(row, 'Cola')),
    cabezas: round2(pickNumber(row, 'Cabezas')),
    librasPorHora: round2(pickNumber(row, 'LibrasPorHora')),
    total: round2(pickNumber(row, 'Total')),
    horas: pickNumber(row, 'Horas'),
  }));
}

export async function getDescabezadoPorDia(f: DashboardFilters): Promise<DataRow[]> {
  return fetchDescabezadoDia(f.fechaInicial, f.fechaFinal);
}

export async function getDescabezadoPorDiaMes(_f: DashboardFilters, meses: number): Promise<DataRow[]> {
  const [ini, fin] = monthWindow(meses);
  const rows = await runStbQuery(DESCABEZADO_POR_MES_QUERY, dateParams(ini, fin));
  return rows.map((row) => ({
    fecha: pickString(row, 'Mes'),
    personas: pickNumber(row, 'Personas'),
    cola: round2(pickNumber(row, 'Cola')),
    cabezas: round2(pickNumber(row, 'Cabezas')),
    librasPorHora: round2(pickNumber(row, 'LibrasPorHora')),
    total: round2(pickNumber(row, 'Total')),
    horas: pickNumber(row, 'Horas'),
  }));
}

/* ================================================================== */
/* CLASIFICADO                                                         */
/* ================================================================== */

export async function getClasificadoResumen(): Promise<ClasificadoResumen> {
  const rows = await runStbQuery(CLASIFICADO_RESUMEN_QUERY, []);
  const r = rows[0] ?? {};
  return {
    dia: formatDate(new Date()),
    actualizado: new Date().toISOString(),
    semanaInicio: pickString(r, 'SemanaInicio'),
    semanaFin: pickString(r, 'SemanaFin'),
    librasClasificadasHoy: round2(pickNumber(r, 'LibrasClasificadasHoy')),
    librasClasificadasSemana: round2(pickNumber(r, 'LibrasClasificadasSemana')),
    librasClasificadasMes: round2(pickNumber(r, 'LibrasClasificadasMes')),
    librasClasificadasPorHora: round2(pickNumber(r, 'LibrasClasificadasPorHora')),
  };
}

/**
 * Inventario de clasificado disponible: una fila por talla final con su
 * finca de origen predominante (la de más libras), bins, libras, días que
 * lleva represado el bin más antiguo de esa talla, y porcentaje sobre el
 * total disponible. Snapshot actual — sin filtros de fecha.
 */
export async function getClasificadoInventario(): Promise<DataRow[]> {
  const rows = await runStbQuery(CLASIFICADO_INVENTARIO_QUERY, []);
  const hoy = formatDate(new Date());
  const porTalla = new Map<
    string,
    { talla: string; bins: number; libras: number; fincas: Map<string, number>; fechaMasAntigua: string }
  >();
  for (const row of rows) {
    const talla = pickString(row, 'Talla') || 'Sin talla';
    const finca = pickString(row, 'Finca') || 'Sin finca';
    const bins = pickNumber(row, 'Bins');
    const libras = pickNumber(row, 'Libras');
    const fecha = pickString(row, 'FechaMasAntigua');
    const acc = porTalla.get(talla) ?? { talla, bins: 0, libras: 0, fincas: new Map(), fechaMasAntigua: fecha };
    acc.bins += bins;
    acc.libras += libras;
    acc.fincas.set(finca, (acc.fincas.get(finca) ?? 0) + libras);
    if (fecha && (!acc.fechaMasAntigua || fecha < acc.fechaMasAntigua)) acc.fechaMasAntigua = fecha;
    porTalla.set(talla, acc);
  }
  const total = Array.from(porTalla.values()).reduce((s, t) => s + t.libras, 0);
  return Array.from(porTalla.values())
    .map((t) => ({
      talla: t.talla,
      finca: Array.from(t.fincas.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—',
      bins: t.bins,
      libras: round2(t.libras),
      diasEnInventario: t.fechaMasAntigua
        ? Math.max(0, Math.round((Date.parse(hoy) - Date.parse(t.fechaMasAntigua)) / 86400000))
        : 0,
      porcentaje: total > 0 ? round2((t.libras / total) * 100) : 0,
    }))
    .sort((a, b) => b.libras - a.libras);
}

export async function getClasificadoInventarioDetalle(): Promise<DataRow[]> {
  const rows = await runQuery(CLASIFICADO_INVENTARIO_DETALLE_QUERY, []);
  return rows.map((row) => ({
    finca: pickString(row, 'Finca') || 'Sin finca',
    lagunaCiclo: pickString(row, 'LagunaCiclo') || 'Sin laguna/ciclo',
    remision: pickString(row, 'Remision') || 'Sin remisión',
    lote: pickString(row, 'Lote') || 'Sin lote',
    tallaInicio: pickString(row, 'TallaInicio') || 'Sin talla',
    destino: pickString(row, 'Destino') || 'Sin destino',
    libras: round2(pickNumber(row, 'Libras')),
  }));
}

interface ClasificadoGroup {
  dia: string;
  turno: string;
  maquina: string;
  talla: string;
  libras: number;
}

async function fetchClasificado(fechaInicial: string, fechaFinal: string, turno?: string): Promise<ClasificadoGroup[]> {
  const rows = await runStbQuery(CLASIFICADO_DETALLE_QUERY, dateParams(fechaInicial, fechaFinal));
  return rows
    .map((row) => ({
      dia: pickString(row, 'Dia'),
      turno: turnoNombre(pickNumber(row, 'IdTurno')),
      maquina: pickString(row, 'Maquina') || 'Sin máquina asignada',
      talla: pickString(row, 'Talla') || 'Sin talla',
      libras: pickNumber(row, 'Libras'),
    }))
    .filter((g) => !turno || matchesTurno(g.turno, turno));
}

/** Horas trabajadas por máquina en el rango filtrado: suma de tramos
 *  (día, turno) desde el primer `HORA_INICIO` hasta el último `HORA_FINAL`. */
async function fetchClasificadoHorasPorMaquina(
  fechaInicial: string, fechaFinal: string, turno?: string,
): Promise<Map<string, number>> {
  const rows = await runStbQuery(CLASIFICADO_HORAS_MAQUINA_QUERY, dateParams(fechaInicial, fechaFinal));
  const totales = new Map<string, number>();
  for (const row of rows) {
    const grupoTurno = turnoNombre(pickNumber(row, 'IdTurno'));
    if (turno && !matchesTurno(grupoTurno, turno)) continue;
    const maquina = pickString(row, 'Maquina') || 'Sin máquina asignada';
    totales.set(maquina, (totales.get(maquina) ?? 0) + pickNumber(row, 'Horas'));
  }
  return totales;
}

export async function getClasificadoPorMaquina(f: DashboardFilters): Promise<DataRow[]> {
  const [groups, horasPorMaquina] = await Promise.all([
    fetchClasificado(f.fechaInicial, f.fechaFinal, f.turno),
    fetchClasificadoHorasPorMaquina(f.fechaInicial, f.fechaFinal, f.turno),
  ]);
  return aggregateTotal(groups.map((g) => ({ valor: g.maquina, libras: g.libras })))
    .map(({ valor, libras, porcentaje }) => {
      const horas = round2(horasPorMaquina.get(valor) ?? 0);
      return {
        maquina: valor,
        libras,
        porcentaje,
        horas,
        librasPorHora: horas > 0 ? round2(libras / horas) : 0,
      };
    });
}

/** Libras clasificadas hoy por máquina, en vivo, con libras/hora — mismo
 *  criterio de "hoy" que `getClasificadoResumen` (GETDATE() directo). */
export async function getClasificadoPorMaquinaHoy(): Promise<ClasificadoPorMaquinaHoyResponse> {
  const rows = await runStbQuery(CLASIFICADO_POR_MAQUINA_HOY_QUERY, []);
  const maquinas = rows
    .map((row) => {
      const libras = round2(pickNumber(row, 'Libras'));
      const horas = round2(pickNumber(row, 'Horas'));
      return {
        maquina: pickString(row, 'Maquina') || 'Sin máquina asignada',
        libras,
        horas,
        librasPorHora: horas > 0 ? round2(libras / horas) : 0,
      };
    })
    .sort((a, b) => b.libras - a.libras);
  return {
    dia: formatDate(new Date()),
    actualizado: new Date().toISOString(),
    maquinas,
  };
}

export async function getClasificadoPorTalla(f: DashboardFilters): Promise<DataRow[]> {
  const groups = await fetchClasificado(f.fechaInicial, f.fechaFinal, f.turno);
  return aggregateTotal(groups.map((g) => ({ valor: g.talla, libras: g.libras })))
    .map(({ valor, libras, porcentaje }) => ({ talla: valor, libras, porcentaje }));
}

function clasificadoPeriod(
  groups: ClasificadoGroup[],
  field: 'maquina' | 'talla',
  periodOf: (d: string) => string,
  key: string,
) {
  return aggregateByPeriod(groups.map((g) => ({ dia: g.dia, valor: g[field], libras: g.libras })), periodOf)
    .map(({ periodo, valor, libras }) => ({ periodo, [key]: valor, libras }));
}

export async function getClasificadoPorTallaDia(f: DashboardFilters): Promise<DataRow[]> {
  return clasificadoPeriod(await fetchClasificado(f.fechaInicial, f.fechaFinal, f.turno), 'talla', (d) => d, 'talla');
}
export async function getClasificadoPorTallaMes(f: DashboardFilters, meses: number): Promise<DataRow[]> {
  const [ini, fin] = monthWindow(meses);
  return clasificadoPeriod(await fetchClasificado(ini, fin, f.turno), 'talla', (d) => d.slice(0, 7), 'talla');
}

/* ================================================================== */
/* EXPORTACIONES                                                       */
/* ================================================================== */

export async function getExportacionesResumen(excludedClients: string[] = []): Promise<ExportacionesResumen> {
  const rows = await runQuery(EXPORTACIONES_RESUMEN_QUERY, []);
  const excluded = new Set(excludedClients);
  const visible = rows.filter((row) => !excluded.has(pickString(row, 'Cliente')));
  const pounds = (matcher: (group: string) => boolean) => round2(visible.reduce((sum, row) => {
    const group = pickString(row, 'NombreGrupo').toUpperCase();
    return sum + (matcher(group) ? pickNumber(row, 'Libras') : 0);
  }, 0));
  const isFrance = (group: string) => group.includes('FRANCIA');
  const isUk = (group: string) => group.includes('LFF') || group.includes('UK');
  const isAcHolding = (group: string) => group.includes('AC HOLDING');
  const containers = (matcher: (group: string) => boolean) => new Set(visible
    .filter(row => matcher(pickString(row, 'NombreGrupo').toUpperCase()))
    .map(row => pickString(row, 'Ship').trim())
    .filter(Boolean)).size;
  const r = rows[0] ?? {};
  return {
    semanaInicio: pickString(r, 'SemanaInicio'),
    semanaFin: pickString(r, 'SemanaFin'),
    actualizado: new Date().toISOString(),
    librasFrancia: pounds(isFrance),
    contenedoresFrancia: containers(isFrance),
    contenedoresUK: containers(isUk),
    librasUK: pounds(isUk),
    librasACHolding: pounds(isAcHolding),
    librasTerceros: pounds((group) => !isFrance(group) && !isUk(group) && !isAcHolding(group)),
    librasTotal: round2(visible.reduce((sum, row) => sum + pickNumber(row, 'Libras'), 0)),
  };
}

interface ExportGroup {
  dia: string;
  contenedor: string;
  referencia: string;
  codigoEmbarque: string;
  cliente: string;
  estilo: string;
  masteres: number;
  anillos: number;
  libras: number;
  unidades: number;
}

const EXPORT_GROUPS_CACHE_MS = 15 * 60 * 1000;

/** Varios widgets de Exportaciones comparten el mismo rango de fechas del
 *  filtro; se cachea por rango para no repetir el escaneo de `AV_Envios`
 *  (vista de ~19M filas) una vez por widget. */
async function fetchExportGroups(fechaInicial: string, fechaFinal: string, todosLosDespachos = false): Promise<ExportGroup[]> {
  return withTtlCache(`exportGroups:ships-exportacion-v4:${todosLosDespachos}:${fechaInicial}:${fechaFinal}`, EXPORT_GROUPS_CACHE_MS, async () => {
    const rows = await runQuery(todosLosDespachos ? EXPORTACIONES_LIBRAS_QUERY : EXPORTACIONES_CONTENEDORES_QUERY, dateParams(fechaInicial, fechaFinal));
    return rows.map((row) => ({
      dia: pickString(row, 'Dia'),
      contenedor: pickString(row, 'Contenedor'),
      referencia: pickString(row, 'Referencia'),
      codigoEmbarque: pickString(row, 'CodigoEmbarque'),
      cliente: pickString(row, 'Cliente') || 'Sin cliente',
      estilo: pickString(row, 'Estilo') || 'Sin estilo',
      masteres: pickNumber(row, 'Masteres'),
      anillos: pickNumber(row, 'Anillos'),
      libras: pickNumber(row, 'Libras'),
      unidades: pickNumber(row, 'Unidades'),
    }));
  });
}

export async function getExportacionesPorEstilo(
  f: DashboardFilters, excludedClients: string[] = [], periodo?: ReportPeriod | 'total',
): Promise<DataRow[]> {
  const excluded = new Set(excludedClients);
  const year = f.fechaFinal.slice(0, 4);
  const fechaFinal = periodo === 'mes' ? `${year}-12-31` : f.fechaFinal;
  const fechaInicial = periodo === 'mes' ? `${year}-01-01` : f.fechaInicial;
  const inicioMensual = new Date(`${year}-01-01T00:00:00Z`);
  const groups = (await fetchExportGroups(fechaInicial, fechaFinal, true)).filter((group) => !excluded.has(group.cliente));
  // Mantener la respuesta anterior para los consumidores sin selector de período.
  if (!periodo) {
    return aggregateTotal(groups.map((g) => ({ valor: g.estilo, libras: g.libras })))
      .map(({ valor, libras, porcentaje }) => ({ estilo: valor, libras, porcentaje }));
  }
  const cells = new Map<string, { periodo: string; estilo: string; cliente: string; libras: number; ships: Set<string> }>();
  for (const group of groups) {
    const period = periodo === 'total' ? 'Total' : reportPeriodOf(group.dia, periodo);
    const key = JSON.stringify([period, group.estilo, group.cliente]);
    const cell = cells.get(key);
    if (cell) {
      cell.libras += group.libras;
      if (group.referencia.trim()) cell.ships.add(group.referencia.trim());
    } else cells.set(key, { periodo: period, estilo: group.estilo, cliente: group.cliente, libras: group.libras,
      ships: new Set(group.referencia.trim() ? [group.referencia.trim()] : []) });
  }
  if (periodo === 'mes') {
    const pairs = new Map(groups.map(group => [JSON.stringify([group.estilo, group.cliente]), group]));
    for (let offset = 0; offset < 12; offset += 1) {
      const date = new Date(inicioMensual);
      date.setUTCMonth(date.getUTCMonth() + offset);
      const month = date.toISOString().slice(0, 7);
      for (const { estilo, cliente } of pairs.values()) {
        const key = JSON.stringify([month, estilo, cliente]);
        if (!cells.has(key)) cells.set(key, { periodo: month, estilo, cliente, libras: 0, ships: new Set<string>() });
      }
    }
  }
  return [...cells.values()].map(({ ships, ...cell }) => ({ ...cell, __exportShips: JSON.stringify([...ships]) })).sort((a, b) => a.periodo.localeCompare(b.periodo)
    || a.estilo.localeCompare(b.estilo) || a.cliente.localeCompare(b.cliente));
}

/** Una fila resumen por contenedor. `detalle` conserva el desglose anterior
 *  por estilo y cliente para abrirlo bajo demanda en la interfaz. */
export async function getExportacionesContenedores(f: DashboardFilters, excludedClients: string[] = []): Promise<DataRow[]> {
  const excluded = new Set(excludedClients);
  const groups = (await fetchExportGroups(f.fechaInicial, f.fechaFinal)).filter((group) => !excluded.has(group.cliente));
  const map = new Map<string, {
    fecha: string; contenedor: string; referencia: string; codigosEmbarque: Set<string>; clientes: Set<string>;
    estilos: Set<string>; masteres: number; anillos: number; unidades: number; libras: number; detalle: DataRow[];
  }>();
  for (const g of groups) {
    const fecha = g.dia.slice(0, 10);
    const key = `${fecha}|${g.contenedor}|${g.referencia}`;
    const acc = map.get(key) ?? {
      fecha, contenedor: g.contenedor, referencia: g.referencia, codigosEmbarque: new Set<string>(), clientes: new Set<string>(),
      estilos: new Set<string>(), masteres: 0, anillos: 0, unidades: 0, libras: 0, detalle: [],
    };
    acc.clientes.add(g.cliente);
    if (g.codigoEmbarque.trim()) acc.codigosEmbarque.add(g.codigoEmbarque.trim());
    acc.estilos.add(g.estilo);
    acc.masteres += g.masteres;
    acc.anillos += g.anillos;
    acc.unidades += g.unidades;
    acc.libras += g.libras;
    acc.detalle.push({
      fecha: g.dia.slice(0, 10),
      contenedor: g.contenedor,
      referencia: g.referencia,
      cliente: g.cliente,
      estilo: g.estilo,
      masteres: g.masteres,
      anillos: g.anillos,
      libras: round2(g.libras),
    });
    map.set(key, acc);
  }
  return Array.from(map.values())
    .map((c) => ({
      fecha: c.fecha,
      contenedor: c.contenedor,
      referencia: c.referencia,
      codigoEmbarque: Array.from(c.codigosEmbarque).sort().join(', '),
      cliente: Array.from(c.clientes).sort().join(', '),
      estilos: c.estilos.size,
      masteres: c.masteres,
      anillos: c.anillos,
      libras: round2(c.libras),
      detalle: c.detalle.sort((a, b) => String(a.estilo).localeCompare(String(b.estilo))),
    }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.contenedor.localeCompare(b.contenedor));
}

export async function getExportacionesContenedorDetalle(
  fecha: string, contenedor: string, referencia: string,
): Promise<DataRow[]> {
  const rows = await runQuery(EXPORTACIONES_CONTENEDOR_DETALLE_QUERY, [
    { name: 'Fecha', type: sql.Date, value: fecha },
    { name: 'Contenedor', type: sql.NVarChar(100), value: contenedor },
    { name: 'Referencia', type: sql.NVarChar(200), value: referencia },
  ]);
  return rows.map((row) => ({
    fecha: pickString(row, 'Dia').slice(0, 10),
    referencia: pickString(row, 'Referencia'),
    codigoEmbarque: pickString(row, 'CodigoEmbarque'),
    cliente: pickString(row, 'Cliente'),
    ordenCompra: pickString(row, 'OrdenCompra'),
    item: pickString(row, 'Item'),
    anillosPorMaster: pickNumber(row, 'AnillosPorMaster'),
    anillos: pickNumber(row, 'Anillos'),
    libras: round2(pickNumber(row, 'Libras')),
    cantidadSerial: pickNumber(row, 'CantidadSerial'),
  }));
}

export async function getExportacionesTrazabilidad(fecha: string, contenedor: string, referencia: string): Promise<DataRow[]> {
  const rows = await runQuery(EXPORTACIONES_TRAZABILIDAD_QUERY, [
    { name: 'Fecha', type: sql.Date, value: fecha },
    { name: 'Contenedor', type: sql.NVarChar(100), value: contenedor },
    { name: 'Referencia', type: sql.NVarChar(200), value: referencia },
  ]);
  return rows.map((row) => ({
    shipment: pickString(row, 'Shipment'), codigoEmbarque: pickString(row, 'CodigoEmbarque'),
    contenedor: pickString(row, 'Contenedor'),
    po: pickString(row, 'PO'), cliente: pickString(row, 'Cliente'),
    item: pickString(row, 'Item'), codigoItem: pickString(row, 'CodigoItem'),
    finca: pickString(row, 'Finca'), laguna: pickString(row, 'Laguna'),
    fechaProduccion: pickString(row, 'FechaProduccion').slice(0, 10),
    codigoProduccion: pickString(row, 'CodigoProduccion'), master: pickNumber(row, 'Master'),
    libras: pickNumber(row, 'Libras'), color: pickString(row, 'Color'), loteBandejas: pickString(row, 'LoteBandejas'),
  }));
}

export async function getExportacionesPorClienteMes(
  _f: DashboardFilters,
  meses: number,
  excludedClients: string[] = [],
): Promise<DataRow[]> {
  const [ini, fin] = monthWindow(meses);
  const rows = await withTtlCache(`exportClientMonth:ships-exportacion-v2:${ini}:${fin}`, EXPORT_GROUPS_CACHE_MS, async () => {
    const rows = await runQuery(EXPORTACIONES_CLIENTE_MES_QUERY, dateParams(ini, fin));
    return rows.map((row) => ({
      periodo: pickString(row, 'Mes'),
      cliente: pickString(row, 'Cliente') || 'Sin cliente',
      contenedores: pickNumber(row, 'Contenedores'),
    }));
  });
  const excluded = new Set(excludedClients);
  return rows.filter((row) => !excluded.has(String(row.cliente)));
}

/* ================================================================== */
/* COMPRA DE MATERIA PRIMA                                             */
/* ================================================================== */

/** Nº de semanas lunes-domingo que toca el mes en curso desde el día 1
 *  hasta hoy (para el promedio "libras por semana" del mes actual). Si se
 *  quiere contar solo semanas completas, cambiar el `Math.ceil` por lógica
 *  de semanas cerradas. */
function semanasDelMesActual(hoy = new Date()): number {
  const primerDiaSemana = (new Date(hoy.getFullYear(), hoy.getMonth(), 1).getDay() + 6) % 7; // 0 = lunes
  return Math.max(1, Math.ceil((hoy.getDate() + primerDiaSemana) / 7));
}

/**
 * Contadores superiores de Compra de Materia Prima, con los proveedores en
 * `excludedProveedores` restados de día/semana/mes (mismo criterio que el
 * filtro de proveedores de las tarjetas/tabla de abajo, para que ocultar un
 * proveedor ahí también se refleje en estos contadores). Se resta con el
 * detalle diario de `COMPRA_MP_POR_PROVEEDOR_QUERY` sobre la ventana más
 * amplia que cubre semana y mes en curso, agregado por (día, proveedor).
 */
export async function getCompraMpResumen(excludedProveedores: string[] = []): Promise<CompraMpResumen> {
  const hoy = businessToday();
  const rows = await runQuery(COMPRA_MP_RESUMEN_QUERY, [
    { name: 'FechaHoy', type: sql.Date, value: hoy },
  ]);
  const r = rows[0] ?? {};
  const semanaInicio = pickString(r, 'SemanaInicio');
  const semanaFin = pickString(r, 'SemanaFin');
  const hoyEfectivo = pickString(r, 'HoyEfectivo');
  let librasRecibidasHoy = round2(pickNumber(r, 'LibrasRecibidasHoy'));
  let librasRecibidasSemana = round2(pickNumber(r, 'LibrasRecibidasSemana'));
  let librasRecibidasMes = round2(pickNumber(r, 'LibrasRecibidasMes'));
  const anchor = hoyEfectivo ? new Date(`${hoyEfectivo}T00:00:00`) : new Date();

  if (excludedProveedores.length > 0 && hoyEfectivo) {
    const primerDiaMes = formatDate(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    const desde = semanaInicio && semanaInicio < primerDiaMes ? semanaInicio : primerDiaMes;
    const excluidos = new Set(excludedProveedores);
    const detalle = await fetchCompraProveedor(desde, hoyEfectivo);
    for (const g of detalle) {
      if (!excluidos.has(g.valor)) continue;
      if (g.dia === hoyEfectivo) librasRecibidasHoy -= g.libras;
      if (g.dia >= semanaInicio && g.dia <= semanaFin) librasRecibidasSemana -= g.libras;
      if (g.dia >= primerDiaMes && g.dia <= hoyEfectivo) librasRecibidasMes -= g.libras;
    }
    librasRecibidasHoy = round2(Math.max(librasRecibidasHoy, 0));
    librasRecibidasSemana = round2(Math.max(librasRecibidasSemana, 0));
    librasRecibidasMes = round2(Math.max(librasRecibidasMes, 0));
  }

  return {
    actualizado: new Date().toISOString(),
    semanaInicio,
    semanaFin,
    librasRecibidasHoy,
    librasRecibidasSemana,
    librasRecibidasMes,
    librasPromedioSemana: round2(librasRecibidasMes / semanasDelMesActual(anchor)),
  };
}


interface CompraProveedorGroup {
  dia: string;
  anio: number;
  mes: string;
  gramaje: string;
  valor: string;
  libras: number;
}

async function fetchCompraProveedor(fechaInicial: string, fechaFinal: string): Promise<CompraProveedorGroup[]> {
  const rows = await runQuery(COMPRA_MP_POR_PROVEEDOR_QUERY, dateParams(fechaInicial, fechaFinal));
  return rows.map((row) => ({
    dia: pickString(row, 'Dia'),
    anio: pickNumber(row, 'Anio'),
    mes: pickString(row, 'Mes'),
    gramaje: pickString(row, 'Gramaje') || 'Sin gramaje',
    valor: pickString(row, 'Proveedor') || 'Sin proveedor',
    libras: pickNumber(row, 'Libras'),
  }));
}

export async function getCompraMpPorProveedor(f: DashboardFilters): Promise<DataRow[]> {
  const groups = await fetchCompraProveedor(f.fechaInicial, f.fechaFinal);
  return aggregateTotal(groups).map(({ valor, libras, porcentaje }) => ({ proveedor: valor, libras, porcentaje }));
}

/** Matriz diaria de materia prima por proveedor. La fuente almacena WSO;
 *  el reporte diario entrega su equivalente HOSO (WSO / 0.65). */
export async function getCompraMpPorProveedorDia(f: DashboardFilters): Promise<DataRow[]> {
  const groups = await fetchCompraProveedor(f.fechaInicial, f.fechaFinal);
  const totals = new Map<string, { fecha: string; proveedor: string; librasHoso: number }>();
  for (const group of groups) {
    const key = `${group.dia}|${group.valor}`;
    const current = totals.get(key) ?? { fecha: group.dia, proveedor: group.valor, librasHoso: 0 };
    current.librasHoso += group.libras / 0.65;
    totals.set(key, current);
  }
  return Array.from(totals.values())
    .map((row) => ({ ...row, librasHoso: round2(row.librasHoso) }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.proveedor.localeCompare(b.proveedor));
}

/** Materia prima por tipo, proveedor e item (rango de fechas del filtro):
 *  una fila por combinación, para la tabla agrupada tipo/proveedor/item. */
export async function getCompraMpPorItem(f: DashboardFilters): Promise<DataRow[]> {
  const rows = await runQuery(COMPRA_MP_POR_ITEM_QUERY, dateParams(f.fechaInicial, f.fechaFinal));
  return rows
    .map((row) => ({
      tipo: pickString(row, 'Tipo') || 'Sin tipo',
      proveedor: pickString(row, 'Proveedor') || 'Sin proveedor',
      item: pickString(row, 'Item') || 'Sin item',
      pesoLibras: round2(pickNumber(row, 'PesoLibras')),
      cantidadSerial: pickNumber(row, 'CantidadSerial'),
    }))
    .sort(
      (a, b) =>
        a.tipo.localeCompare(b.tipo) ||
        a.proveedor.localeCompare(b.proveedor) ||
        a.item.localeCompare(b.item),
    );
}

/** Detalle de libras de materia prima por proveedor y talla. */
export async function getCompraMpPorTalla(f: DashboardFilters): Promise<DataRow[]> {
  const rows = await runQuery(COMPRA_MP_POR_TALLA_QUERY, dateParams(f.fechaInicial, f.fechaFinal));
  return rows
    .map((row) => ({
      proveedor: pickString(row, 'Proveedor') || 'Sin proveedor',
      talla: pickString(row, 'Talla') || 'Sin talla',
      total: round2(pickNumber(row, 'Total')),
    }))
    .sort((a, b) => a.proveedor.localeCompare(b.proveedor) || a.talla.localeCompare(b.talla));
}

/** Libras de materia prima del año calendario actual, de enero a diciembre,
 * agrupadas por mes, talla y proveedor. Los meses sin filas se completan
 * con cero en la interfaz. */
export async function getCompraMpMateriaPrima(): Promise<DataRow[]> {
  const anio = Number(businessToday().slice(0, 4));
  const ini = `${anio}-01-01`;
  const fin = `${anio}-12-31`;
  const groups = await fetchCompraProveedor(ini, fin);
  const map = new Map<string, { anio: number; mes: string; gramaje: string; proveedor: string; libras: number }>();
  for (const g of groups) {
    if (!g.mes || !g.valor) continue;
    const key = `${g.mes}|${g.gramaje}|${g.valor}`;
    const acc = map.get(key) ?? { anio: g.anio, mes: g.mes, gramaje: g.gramaje, proveedor: g.valor, libras: 0 };
    acc.libras += g.libras;
    map.set(key, acc);
  }
  return Array.from(map.values())
    .map((c) => ({ ...c, libras: round2(c.libras) }))
    .sort(
      (a, b) =>
        a.mes.localeCompare(b.mes) ||
        a.proveedor.localeCompare(b.proveedor) ||
        a.gramaje.localeCompare(b.gramaje),
    );
}
