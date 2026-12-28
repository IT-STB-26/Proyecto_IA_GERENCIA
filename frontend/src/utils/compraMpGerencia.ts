import type { CompraMpMonthlyRow } from '../types/compraMpGerencia';
export function compraMpProviders(rows: CompraMpMonthlyRow[]) {
  const groups = new Map<string, { id: string; proveedor: string; wso: number; hoso: number; monto: number; sinPrecio: number }>();
  for (const row of rows) {
    const item = groups.get(row.proveedor_id) ?? { id: row.proveedor_id, proveedor: row.proveedor, wso: 0, hoso: 0, monto: 0, sinPrecio: 0 };
    item.wso += Math.round(row.lbs_wso * 100); item.hoso += Math.round(row.lbs_hoso * 100);
    item.monto += Math.round(row.monto_usd * 100); item.sinPrecio += Math.round(row.lbs_wso_sin_precio * 100);
    groups.set(item.id, item);
  }
  return [...groups.values()].map(row => ({ ...row, wso: row.wso / 100, hoso: row.hoso / 100, monto: row.monto / 100, sinPrecio: row.sinPrecio / 100 })).sort((a, b) => a.proveedor.localeCompare(b.proveedor, 'es'));
}
/**
 * Costo promedio ponderado por libra: monto ÷ libras con precio. Las libras sin
 * precio no tienen monto, así que incluirlas bajaría el costo artificialmente
 * (mismo criterio de `precio_promedio_usd_lb_wso` en la API). `null` si ninguna
 * libra tiene precio.
 */
export function compraMpCostPerPound(rows: CompraMpMonthlyRow[]): { cola: number | null; entero: number | null } {
  let monto = 0; let cola = 0; let entero = 0;
  for (const row of rows) {
    const priced = row.lbs_wso > 0 ? Math.max(0, 1 - row.lbs_wso_sin_precio / row.lbs_wso) : 0;
    monto += row.monto_usd; cola += row.lbs_wso * priced; entero += row.lbs_hoso * priced;
  }
  return { cola: cola > 0 ? monto / cola : null, entero: entero > 0 ? monto / entero : null };
}
export function compraMpChartRows(rows: CompraMpMonthlyRow[], unit: 'WSO' | 'HOSO') {
  const groups = new Map<string, { mes: string; proveedor: string; libras: number }>();
  for (const row of rows) {
    const key = JSON.stringify([row.mes, row.proveedor_id]);
    const item = groups.get(key) ?? { mes: row.mes, proveedor: row.proveedor, libras: 0 };
    item.libras += Math.round((unit === 'WSO' ? row.lbs_wso : row.lbs_hoso) * 100);
    groups.set(key, item);
  }
  return [...groups.values()].map(row => ({ ...row, libras: row.libras / 100 })).sort((a, b) => a.mes.localeCompare(b.mes) || a.proveedor.localeCompare(b.proveedor, 'es'));
}

export function compraMpBusinessPeriods(today: string) {
  const date = new Date(`${today}T00:00:00Z`);
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  const start = `${today.slice(0, 7)}-01`;
  const firstWeekday = (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7;
  return { today, weekStart: monday.toISOString().slice(0, 10), weekEnd: sunday.toISOString().slice(0, 10), monthStart: start, yearStart: `${today.slice(0, 4)}-01-01`, monthWeeks: Math.max(1, Math.ceil((Number(today.slice(8)) + firstWeekday) / 7)) };
}
export function visibleCompraMpTotals(data: import('../types/compraMpGerencia').CompraMpMonthly | undefined, hidden: Set<string>) {
  if (!data) return null;
  const visible = data.filas.filter(row => !hidden.has(row.proveedor));
  if (visible.length === data.filas.length) return data.totales;
  const result = { lbs_wso: 0, lbs_hoso: 0, monto_usd: 0, lbs_wso_sin_precio: 0 };
  for (const row of visible) for (const key of Object.keys(result) as (keyof typeof result)[]) result[key] += Math.round(row[key] * 100);
  for (const key of Object.keys(result) as (keyof typeof result)[]) result[key] /= 100;
  return result;
}

/** Source rows keep costs independently of the chart's displayed unit. */
export function compraMpMonthlyCosts(rows: import('../types').DataRow[], hidden: Set<string>, dimension: 'proveedor' | 'gramaje', year: number) {
  const values: Record<string, number> = Object.create(null);
  let total = 0;
  for (const row of rows) {
    if (hidden.has(String(row.proveedor)) || !String(row.mes).startsWith(`${year}-`)) continue;
    const cents = Math.round(Number(row.costoUsd) * 100);
    if (!Number.isFinite(cents)) continue;
    const key = String(row[dimension]);
    values[key] = (values[key] ?? 0) + cents;
    total += cents;
  }
  for (const key of Object.keys(values)) values[key] /= 100;
  return { values, total: total / 100 };
}
