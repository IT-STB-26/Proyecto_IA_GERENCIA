import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compraMpProviders, compraMpChartRows } from '../src/utils/compraMpGerencia';
import type { CompraMpMonthlyRow } from '../src/types/compraMpGerencia';
const row: CompraMpMonthlyRow = { mes: '2026-11', proveedor_id: 'A', proveedor: 'Proveedor A', gramaje: 'Pequeño', talla: '41/50', codigos: 1, lbs_wso: 65, lbs_hoso: 100, monto_usd: 202.5, lbs_hoso_sin_precio: 25, precio_promedio_usd_lb_hoso: 2.7, lbs_hoso_precio_compromiso: 50, lbs_hoso_precio_factura: 25 };
test('Agrupa por identidad de proveedor conservando WSO/HOSO y montos sin convertirlos', () => {
  const rows = [row, { ...row, talla: '51/60' }, { ...row, proveedor_id: 'B', proveedor: 'Proveedor B' }];
  const result = compraMpProviders(rows);assert.equal(result.length, 2);
  assert.equal(result[0].wso, 130);assert.equal(result[0].hoso, 200);assert.equal(result[0].monto, 405);assert.equal(result[0].sinPrecio, 50);
  assert.equal(rows[0].lbs_hoso, 100);
});
test('Gráfico mensual acumula tallas sin mezclar meses ni proveedores y respeta la unidad', () => {
  const rows = [row, { ...row, talla: '51/60' }, { ...row, mes: '2026-12' }];
  assert.deepEqual(compraMpChartRows(rows, 'WSO').map(row => row.libras), [130, 65]);
  assert.deepEqual(compraMpChartRows(rows, 'HOSO').map(row => row.libras), [200, 100]);
  assert.deepEqual(compraMpProviders([]), []);assert.deepEqual(compraMpChartRows([], 'WSO'), []);
});

import { compraMpBusinessPeriods, visibleCompraMpTotals } from '../src/utils/compraMpGerencia';
test('Resumen respeta semanas lunes-domingo y promedio de las semanas tocadas por el mes', () => {
  const period=compraMpBusinessPeriods('2026-12-04');
  assert.equal(period.weekStart,'2026-11-30');assert.equal(period.weekEnd,'2026-12-06');assert.equal(period.monthWeeks,1);
  const january=compraMpBusinessPeriods('2027-01-01');assert.equal(january.weekStart,'2026-12-28');
  assert.equal(compraMpBusinessPeriods('2026-12-31').monthWeeks,5);
});
test('Ocultar proveedores filtra costos y HOSO; sin exclusiones conserva el total preciso de origen', () => {
  const source={generado:null,fetchedAt:'2026-12-04T00:00:00Z',cantidad:2,totales:{lbs_wso:130,lbs_hoso:200,monto_usd:405.01,lbs_hoso_sin_precio:50},filas:[row,{...row,proveedor:'Proveedor B',proveedor_id:'B'}]};
  assert.equal(visibleCompraMpTotals(source,new Set())?.monto_usd,405.01);
  assert.equal(visibleCompraMpTotals(source,new Set(['Proveedor B']))?.monto_usd,202.5);
  assert.equal(visibleCompraMpTotals(source,new Set(['Proveedor A','Proveedor B']))?.lbs_hoso,0);
  assert.equal(visibleCompraMpTotals(undefined,new Set()),null);
});

import { compraMpMonthlyCosts } from '../src/utils/compraMpGerencia';
test('Totales de costos mensuales conservan dólares en vista de libras, filtran proveedores/año y agrupan por talla', () => {
  const rows = [{ mes: '2026-01', proveedor: 'A', gramaje: '41/50', libras: 999, costoUsd: 10.01 }, { mes: '2026-02', proveedor: 'A', gramaje: '41/50', libras: 1000, costoUsd: 20.02 }, { mes: '2026-01', proveedor: 'B', gramaje: '51/60', libras: 200, costoUsd: 40.04 }, { mes: '2025-12', proveedor: 'A', gramaje: '41/50', libras: 50, costoUsd: 500 }];
  const byProvider = compraMpMonthlyCosts(rows, new Set(), 'proveedor', 2026);
  assert.equal(byProvider.values.A, 30.03);assert.equal(byProvider.values.B, 40.04);assert.equal(byProvider.total, 70.07);
  const byGrade = compraMpMonthlyCosts(rows, new Set(['B']), 'gramaje', 2026);
  assert.equal(byGrade.values['41/50'],30.03);assert.equal(byGrade.values['51/60'],undefined);assert.equal(byGrade.total,30.03);
  assert.equal(compraMpMonthlyCosts(rows,new Set(['A','B']),'proveedor',2026).total,0);
});
