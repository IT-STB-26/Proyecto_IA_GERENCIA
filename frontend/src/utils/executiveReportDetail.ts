import { mergeRingPendingItems, type RingPendingItem } from './executiveRingPending';

export interface ExecutiveDetailMetrics { arosPendientes?: RingPendingItem[]; librasTotales: number; cantidadAros: number; arosSinConversionLb: number; reempaque: number; reproceso: number; librasFinales: number }
export interface ExecutiveDetailRow extends ExecutiveDetailMetrics {
  fecha: string;
  ordenProduccion: string;
  proceso: string;
  tipoCliente: string;
  cliente: string;
  talla: string;
  estiloFinal: string;
  registros: number;
}
export function groupExecutiveDetailByClient(rows: ExecutiveDetailRow[]) {
  const groups = new Map<string, { cliente: string; rows: ExecutiveDetailRow[]; totals: ExecutiveDetailMetrics }>();
  const metrics = ['librasTotales', 'cantidadAros', 'arosSinConversionLb', 'reempaque', 'reproceso', 'librasFinales'] as const;
  for (const row of rows) {
    let group = groups.get(row.cliente);
    if (!group) {
      group = { cliente: row.cliente, rows: [], totals: { librasTotales: 0, cantidadAros: 0, arosSinConversionLb: 0, reempaque: 0, reproceso: 0, librasFinales: 0 } };
      groups.set(row.cliente, group);
    }
    group.rows.push(row);
    for (const metric of metrics) group.totals[metric] += Math.round(row[metric] * 10_000);
  }
  return [...groups.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, 'es')).map(group => {
    for (const metric of metrics) group.totals[metric] /= 10_000;
    group.totals.arosPendientes = mergeRingPendingItems(group.rows);
    return group;
  });
}
