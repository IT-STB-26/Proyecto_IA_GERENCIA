import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumOrderSummary } from '../src/utils/purchaseOrderSummary';
import type { OrderSummaryAmounts } from '../src/types/purchaseOrderSummary';

test('subtotales suman importes de origen y calculan porcentaje ponderado sobre solicitado', () => {
  const row: OrderSummaryAmounts = { solicitado: 100, producido: 70, pendiente_producir: 31, atrasado: 10, pct_atrasado: 10, libras_hoso: { 'Pequeño': 20, Grande: 5 }, libras_hoso_total: 25, aviso: null };
  const total = sumOrderSummary([row, { ...row, solicitado: 900, atrasado: 0, pct_atrasado: 0 }]);
  assert.equal(total.pct_atrasado, 1);
  assert.equal(total.pendiente_producir, 62);
  assert.equal(total.libras_hoso['Pequeño'], 40);
  assert.equal(total.libras_hoso.Grande, 10);
  assert.equal(total.libras_hoso_total, 50);
  assert.equal(row.libras_hoso.Grande, 5);
  assert.equal(sumOrderSummary([]).pct_atrasado, 0);
});

test('convierte kilos a libras sin redondear importes intermedios', async () => {
  const { summaryWeight } = await import('../src/utils/purchaseOrderSummary');
  assert.equal(summaryWeight(100, 'kg'), 100);
  assert.equal(summaryWeight(0, 'lb'), 0);
  assert.ok(Math.abs(summaryWeight(0.45359237, 'lb') - 1) < 1e-12);
  assert.ok(Math.abs(summaryWeight(100, 'lb') - 220.46226218487757) < 1e-10);
});
