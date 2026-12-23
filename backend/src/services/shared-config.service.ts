import sql from 'mssql';
import { getAuthPool } from '../config/authDb';
import { getStbPool } from '../config/stbDb';

const CLASSIFIED_SIZE_ORDER = 'clasificado.orden-tallas';

export async function getClassifiedSizes(): Promise<string[]> {
  const result = await (await getStbPool()).request().query<{ talla: string }>(`
    SELECT DISTINCT LTRIM(RTRIM(NOMBRE_TALLA)) AS talla
    FROM dbo.DCP_TALLAS
    WHERE NULLIF(LTRIM(RTRIM(NOMBRE_TALLA)), '') IS NOT NULL
    ORDER BY talla
  `);
  return Array.from(new Set([...result.recordset.map((row) => row.talla), 'Sin talla']));
}

export async function getClassifiedSizeOrder(): Promise<string[]> {
  return getSharedOrder(CLASSIFIED_SIZE_ORDER);
}

export async function getIqfClientOrder(): Promise<string[]> {
  return getSharedOrder('iqf.orden-clientes');
}

async function getSharedOrder(key: string): Promise<string[]> {
  const result = await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), key)
    .query<{ valor: string }>(`
      SELECT valor FROM dbo.dashboard_configuracion_compartida WHERE clave = @key
    `);
  const value: unknown = result.recordset[0]?.valor ? JSON.parse(result.recordset[0].valor) : [];
  return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : [];
}

export async function saveClassifiedSizeOrder(order: string[]): Promise<void> {
  return saveSharedOrder(CLASSIFIED_SIZE_ORDER, order);
}

export async function saveIqfClientOrder(order: string[]): Promise<void> {
  return saveSharedOrder('iqf.orden-clientes', order);
}

async function saveSharedOrder(key: string, order: string[]): Promise<void> {
  await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), key)
    .input('value', sql.NVarChar(sql.MAX), JSON.stringify(order))
    .query(`
      MERGE dbo.dashboard_configuracion_compartida WITH (HOLDLOCK) AS target
      USING (SELECT @key AS clave) AS source ON target.clave = source.clave
      WHEN MATCHED THEN UPDATE SET valor = @value, actualizado_en = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN INSERT (clave, valor) VALUES (@key, @value);
    `);
}

const PEELING_DAILY_GOAL = 'pelado.meta-diaria';
const PEELING_MONTHLY_GOAL = 'pelado.meta-mensual';

export async function getPeelingDailyGoal(): Promise<number | null> {
  return getPeelingGoal(PEELING_DAILY_GOAL);
}

export async function getPeelingMonthlyGoal(): Promise<number | null> {
  return getPeelingGoal(PEELING_MONTHLY_GOAL);
}

async function getPeelingGoal(key: string): Promise<number | null> {
  const result = await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), key)
    .query<{ valor: string }>('SELECT valor FROM dbo.dashboard_configuracion_compartida WHERE clave = @key');
  const value: unknown = result.recordset[0]?.valor ? JSON.parse(result.recordset[0].valor) : null;
  const goal = value !== null && typeof value === 'object' && 'goal' in value ? value.goal : value;
  return typeof goal === 'number' && Number.isFinite(goal) && goal > 0 ? goal : null;
}

export async function savePeelingDailyGoal(goal: number, hoursGoal?: number): Promise<void> {
  return savePeelingGoal(PEELING_DAILY_GOAL, goal, hoursGoal);
}

export async function savePeelingMonthlyGoal(goal: number, hoursGoal?: number): Promise<void> {
  return savePeelingGoal(PEELING_MONTHLY_GOAL, goal, hoursGoal);
}

async function savePeelingGoal(key: string, goal: number, hoursGoal?: number): Promise<void> {
  await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), key)
    .input('value', sql.NVarChar(sql.MAX), JSON.stringify({ goal, ...(hoursGoal !== undefined ? { hoursGoal } : {}) }))
    .query(`
      MERGE dbo.dashboard_configuracion_compartida WITH (HOLDLOCK) AS target
      USING (SELECT @key AS clave) AS source ON target.clave = source.clave
      WHEN MATCHED THEN UPDATE SET valor = @value, actualizado_en = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN INSERT (clave, valor) VALUES (@key, @value);
    `);
}

export const PT_CLIENT_CATEGORIES = ['exportacion', 'terceros', 'rechazo'] as const;
export type PtClientCategory = (typeof PT_CLIENT_CATEGORIES)[number];
const PT_CLIENT_CATEGORIES_KEY = 'inventario-pt.categorias-clientes';

/** Categoría de cada cliente en Inventario PT (cliente → exportacion | terceros | rechazo). */
export async function getPtClientCategories(): Promise<Record<string, PtClientCategory>> {
  const result = await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), PT_CLIENT_CATEGORIES_KEY)
    .query<{ valor: string }>('SELECT valor FROM dbo.dashboard_configuracion_compartida WHERE clave = @key');
  const value: unknown = result.recordset[0]?.valor ? JSON.parse(result.recordset[0].valor) : {};
  const categories: Record<string, PtClientCategory> = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [client, category] of Object.entries(value)) {
      if ((PT_CLIENT_CATEGORIES as readonly unknown[]).includes(category)) categories[client] = category as PtClientCategory;
    }
  }
  return categories;
}

export async function savePtClientCategories(categories: Record<string, PtClientCategory>): Promise<void> {
  await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), PT_CLIENT_CATEGORIES_KEY)
    .input('value', sql.NVarChar(sql.MAX), JSON.stringify(categories))
    .query(`
      MERGE dbo.dashboard_configuracion_compartida WITH (HOLDLOCK) AS target
      USING (SELECT @key AS clave) AS source ON target.clave = source.clave
      WHEN MATCHED THEN UPDATE SET valor = @value, actualizado_en = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN INSERT (clave, valor) VALUES (@key, @value);
    `);
}

const PT_STYLE_ORDER_KEY = 'inventario-pt.orden-estilos';

/** Orden manual de estilos en Inventario (los que no estén van después, en orden alfabético). */
export async function getPtStyleOrder(): Promise<string[]> {
  return getSharedOrder(PT_STYLE_ORDER_KEY);
}

export async function savePtStyleOrder(order: string[]): Promise<void> {
  return saveSharedOrder(PT_STYLE_ORDER_KEY, order);
}

export async function getPeelingDailyHoursGoal(): Promise<number> {
  return getPeelingHoursGoal(PEELING_DAILY_GOAL, 8);
}

export async function getPeelingMonthlyHoursGoal(): Promise<number> {
  return getPeelingHoursGoal(PEELING_MONTHLY_GOAL, 232);
}

async function getPeelingHoursGoal(key: string, defaultGoal: number): Promise<number> {
  const result = await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), key)
    .query<{ valor: string }>('SELECT valor FROM dbo.dashboard_configuracion_compartida WHERE clave = @key');
  const value = result.recordset[0]?.valor ? JSON.parse(result.recordset[0].valor) : null;
  return typeof value?.hoursGoal === 'number' && Number.isFinite(value.hoursGoal) && value.hoursGoal > 0 ? value.hoursGoal : defaultGoal;
}

/** Líneas de producción asignadas a las tres máquinas de Clasificado. */
export async function getClassifiedLineMachines(): Promise<Record<string, number>> {
  const entries = await getSharedOrder('clasificado.lineas-maquinas');
  return Object.fromEntries(entries.map(entry => entry.split(':')).filter(([id, machine]) => /^\d+$/.test(id) && ['1', '2', '3'].includes(machine)).map(([id, machine]) => [id, Number(machine)]));
}
export async function saveClassifiedLineMachines(mapping: Record<string, number>): Promise<void> {
  await saveSharedOrder('clasificado.lineas-maquinas', Object.entries(mapping).map(([id, machine]) => `${id}:${machine}`));
}

export async function getIqfLineAssignments(): Promise<Record<string, number>> {
  const entries = await getSharedOrder('iqf.lineas-equipos');
  return Object.fromEntries(entries.map(entry => entry.split(':')).filter(([id, equipment]) => /^\d+$/.test(id) && ['1', '2', '3'].includes(equipment)).map(([id, equipment]) => [id, Number(equipment)]));
}
export async function saveIqfLineAssignments(mapping: Record<string, number>): Promise<void> {
  await saveSharedOrder('iqf.lineas-equipos', Object.entries(mapping).map(([id, equipment]) => `${id}:${equipment}`));
}

const RANKINGS_ROOM_GOALS = 'rankings.metas-salas';

/** Meta diaria de libras peladas por sala (PES_SALAS.ID_SALA → libras). Vale todos los días hasta que se cambie. */
export async function getRankingsRoomGoals(): Promise<Record<number, number>> {
  const result = await (await getAuthPool()).request()
    .input('key', sql.NVarChar(80), RANKINGS_ROOM_GOALS)
    .query<{ valor: string }>('SELECT valor FROM dbo.dashboard_configuracion_compartida WHERE clave = @key');
  const value: unknown = result.recordset[0]?.valor ? JSON.parse(result.recordset[0].valor) : {};
  const goals: Record<number, number> = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, goal] of Object.entries(value)) {
      if (/^\d+$/.test(id) && typeof goal === 'number' && Number.isFinite(goal) && goal > 0) goals[Number(id)] = goal;
    }
  }
  return goals;
}

/** Cambia solo la meta de una sala (null la quita); bloquea la fila para no pisar cambios simultáneos de otras salas. */
export async function saveRankingsRoomGoal(salaId: number, goal: number | null): Promise<void> {
  if (!Number.isInteger(salaId) || salaId <= 0) throw new Error('Sala no válida.');
  const pool = await getAuthPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const current = await new sql.Request(tx).input('key', sql.NVarChar(80), RANKINGS_ROOM_GOALS)
      .query<{ valor: string }>('SELECT valor FROM dbo.dashboard_configuracion_compartida WITH (UPDLOCK, HOLDLOCK) WHERE clave = @key');
    const parsed: unknown = current.recordset[0]?.valor ? JSON.parse(current.recordset[0].valor) : {};
    const goals: Record<string, number> = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed as Record<string, number> } : {};
    if (goal === null) delete goals[String(salaId)]; else goals[String(salaId)] = goal;
    await new sql.Request(tx).input('key', sql.NVarChar(80), RANKINGS_ROOM_GOALS)
      .input('value', sql.NVarChar(sql.MAX), JSON.stringify(goals)).query(`
        UPDATE dbo.dashboard_configuracion_compartida SET valor = @value, actualizado_en = SYSUTCDATETIME() WHERE clave = @key;
        IF @@ROWCOUNT = 0 INSERT dbo.dashboard_configuracion_compartida (clave, valor) VALUES (@key, @value);`);
    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  }
}
