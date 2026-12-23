import sql from 'mssql';
import { runStbQuery } from './stb.service';
import { PELADO_INCLUDED_RECORDS, PELADO_SCOPE_JOINS } from './stb.queries';
import { getEmployeeRankings } from './rankings.service';
import { getPeladoPorSala } from './dashboard.service';
import { getPeelingDailyHoursGoal, getRankingsRoomGoals } from './shared-config.service';
import { staffToday } from './production-staff.service';
import { withTtlCache } from '../utils/ttlCache';
import { ApiError } from '../middleware/errorHandler';
import { pickNumber, pickString } from '../utils/rows';

/**
 * Vistas de Rankings por televisor: la general (todas las salas) o la de una sala de PES_SALAS.
 * Columnas: Pelado (top 10), Meta diaria y Salas.
 */
/** Rankings (página y televisores) se actualiza cada 30 segundos. */
export const RANKINGS_REFRESH_MS = 30_000;
export interface RankingsRoomOption { id: number; nombre: string }
export type RankingsView = { tipo: 'general'; sala: null } | { tipo: 'sala'; sala: string };

/** Antes de esta hora (Tegucigalpa) el ranking de una sala muestra a todas las salas: aún no hay datos suficientes. */
export const ROOM_RANKING_FROM_MINUTES = 8 * 60 + 30;
export function minutesNowTegucigalpa(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Tegucigalpa', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value ?? 0);
  return value('hour') * 60 + value('minute');
}

/**
 * Personas por sala en Rankings: solo quienes tienen 2 o más pesas hoy en esa sala; quien pesó una sola
 * vez (por ejemplo, en el arranque antes de pasar a otra sala) no cuenta. Es el divisor de las lbs/h por persona.
 */
export const RANKINGS_MIN_PESAS = 2;
export const RANKINGS_PEOPLE_QUERY = `
SELECT Sala, COUNT(*) AS Personas FROM (
  SELECT COALESCE(s.NOMBRE_SALA, 'Sin sala') AS Sala, k.ID_EMPLEADO
  FROM dbo.PES_ASIGNACION_LIBRAS_EMPLEADOS h
  JOIN dbo.PES_ASIGNACION_LIBRAS_EMPLEADOS_DET d ON d.ID_ASIGNACION_LIBRAS_EMPLEADO = h.ID_ASIGNACION_LIBRAS_EMPLEADO
  ${PELADO_SCOPE_JOINS}
  WHERE h.FECHA = @Dia AND ${PELADO_INCLUDED_RECORDS}
  GROUP BY COALESCE(s.NOMBRE_SALA, 'Sin sala'), k.ID_EMPLEADO
  HAVING COUNT(*) >= @MinPesas
) p
GROUP BY Sala`;
async function getRoomPeople(dia: string): Promise<Map<string, number>> {
  const rows = await runStbQuery(RANKINGS_PEOPLE_QUERY, [
    { name: 'Dia', type: sql.Date, value: dia },
    { name: 'MinPesas', type: sql.Int, value: RANKINGS_MIN_PESAS },
  ]);
  return new Map(rows.map(row => [pickString(row, 'Sala').trim().toUpperCase(), pickNumber(row, 'Personas')]));
}

const sameRoom = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

export function getRankingsRoomOptions(): Promise<RankingsRoomOption[]> {
  return withTtlCache('rankings:salas-catalogo-v2', 10 * 60_000, async () => {
    const rows = await runStbQuery(`SELECT ID_SALA, LTRIM(RTRIM(NOMBRE_SALA)) AS NOMBRE_SALA FROM dbo.PES_SALAS
      WHERE NULLIF(LTRIM(RTRIM(NOMBRE_SALA)), '') IS NOT NULL`, []);
    return rows.map(row => ({ id: pickNumber(row, 'ID_SALA'), nombre: pickString(row, 'NOMBRE_SALA') }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  });
}

/** Convierte el parámetro recibido en una sala del catálogo; vacío = vista general. */
export async function resolveRankingsRoom(raw: unknown): Promise<RankingsRoomOption | null> {
  if (raw === undefined || raw === null || raw === '') return null;
  const id = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d{1,6}$/.test(raw) ? Number(raw) : NaN;
  const room = Number.isInteger(id) ? (await getRankingsRoomOptions()).find(option => option.id === id) : undefined;
  if (!room) throw new ApiError(400, 'Sala no válida.');
  return room;
}

/** Catálogo de salas con su meta diaria, para la pantalla de configuración. */
export async function getRankingsRoomGoalsView() {
  const [rooms, goals] = await Promise.all([getRankingsRoomOptions(), getRankingsRoomGoals()]);
  return { salas: rooms.map(room => ({ ...room, metaLibras: goals[room.id] ?? null })) };
}

type RankingResult = Awaited<ReturnType<typeof getEmployeeRankings>>;
// Proyección explícita: no identificadores internos, pagos, detalle de empleados ni otros módulos.
const ranking = (value: RankingResult) => ({ updatedAt: value.updatedAt, totalEmployees: value.totalEmployees,
  employees: value.employees.slice(0, 10).map(({ position, name, pounds }) => ({ position, name, pounds })) });

/**
 * Datos de producción (STB) en caché de 30 s, compartida por todos los televisores y usuarios de la misma vista:
 * los televisores piden cada 30 s y STB se consulta como mucho una vez por vista en ese lapso.
 * La meta se lee aparte para que un cambio se vea de inmediato.
 */
function getProductionSnapshot(room: RankingsRoomOption | null, bySala: boolean) {
  const today = staffToday();
  return withTtlCache(`rankings:snapshot-v5:${room?.id ?? 'general'}:${bySala ? 'sala' : 'todas'}:${today}`, RANKINGS_REFRESH_MS, async () => {
    const [pelado, rooms, roomPeople] = await Promise.all([
      getEmployeeRankings('pelado', today, today, bySala ? room!.id : null),
      getPeladoPorSala(null),
      getRoomPeople(today),
    ]);
    return { pelado: ranking(pelado), rooms: { dia: rooms.dia, actualizado: rooms.actualizado, horasTranscurridas: rooms.horasTranscurridas,
      salas: rooms.salas.map(sala => ({ sala: sala.sala, tallaMasPelada: sala.tallaMasPelada,
        tallasHoy: (sala.tallasHoy ?? []).map(({ talla, libras }) => ({ talla, libras })), personasActivas: roomPeople.get(sala.sala.trim().toUpperCase()) ?? 0,
        librasPeladasHoy: sala.librasPeladasHoy, librasPorHora: sala.librasPorHora, horasTrabajadas: sala.horasTrabajadas })) } };
  });
}

export async function getRankingsSnapshot(room: RankingsRoomOption | null = null, now = new Date()) {
  const bySala = room !== null && minutesNowTegucigalpa(now) >= ROOM_RANKING_FROM_MINUTES;
  const [production, goals, horasJornada] = await Promise.all([getProductionSnapshot(room, bySala), getRankingsRoomGoals(), getPeelingDailyHoursGoal()]);
  const salas = production.rooms.salas;
  const scoped = room ? salas.filter(sala => sameRoom(sala.sala, room.nombre)) : salas;
  const goalValues = room ? (goals[room.id] ? [goals[room.id]] : []) : Object.values(goals);
  const view: RankingsView = room ? { tipo: 'sala', sala: room.nombre } : { tipo: 'general', sala: null };
  return { view,
    pelado: { ...production.pelado, alcance: bySala ? 'sala' as const : 'todas' as const },
    meta: { metaLibras: goalValues.length ? goalValues.reduce((sum, value) => sum + value, 0) : null,
      libras: scoped.reduce((sum, sala) => sum + sala.librasPeladasHoy, 0),
      librasPorHora: scoped.reduce((sum, sala) => sum + sala.librasPorHora, 0),
      personas: scoped.reduce((sum, sala) => sum + sala.personasActivas, 0),
      horasTranscurridas: production.rooms.horasTranscurridas, horasJornada },
    rooms: production.rooms };
}
