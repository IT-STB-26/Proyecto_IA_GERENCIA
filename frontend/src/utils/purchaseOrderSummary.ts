import type { OrderSummaryAmounts } from '../types/purchaseOrderSummary';

export function sumOrderSummary(rows: OrderSummaryAmounts[]): OrderSummaryAmounts {
  const result: OrderSummaryAmounts = { solicitado: 0, producido: 0, pendiente_producir: 0, atrasado: 0, pct_atrasado: 0,
    libras_hoso: { 'Pequeño': 0, Grande: 0 }, libras_hoso_total: 0, aviso: null };
  for (const row of rows) {
    for (const key of ['solicitado', 'producido', 'pendiente_producir', 'atrasado', 'libras_hoso_total'] as const) result[key] += row[key];
    result.libras_hoso['Pequeño'] += row.libras_hoso['Pequeño'];
    result.libras_hoso.Grande += row.libras_hoso.Grande;
  }
  result.pct_atrasado = result.solicitado ? result.atrasado / result.solicitado * 100 : 0;
  return result;
}

export type OrderSummaryUnit = 'kg' | 'lb';
export function summaryWeight(kilos: number, unit: OrderSummaryUnit): number {
  return unit === 'lb' ? kilos / 0.45359237 : kilos;
}
