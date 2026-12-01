import type { DataRow } from '../types';

/** Consolida días y procesos antes de enviar cada cruce único a la tabla pivote. */
export function netProcessClientSizes(rows: DataRow[]): DataRow[] {
  const cells = new Map<string, DataRow>();
  for (const row of rows) {
    const clientePrincipal = String(row.clientePrincipal ?? '').trim() || 'Sin cliente principal';
    const talla = String(row.talla ?? '').trim() || 'Sin talla';
    const key = JSON.stringify([clientePrincipal, talla]);
    const cell = cells.get(key) ?? { clientePrincipal, talla, libras: 0 };
    const pounds = Number(row.libras ?? 0);
    cell.libras = Number(cell.libras) + (Number.isFinite(pounds) ? pounds : 0);
    cells.set(key, cell);
  }
  return Array.from(cells.values());
}
