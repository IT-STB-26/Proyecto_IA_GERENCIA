const { test } = require('node:test');
const assert = require('node:assert/strict');
const calls = [];
const lots = [
  { Fecha: '2026-11-30', CodigoLote: '301126-ANTERIOR', Finca: 'A', Laguna: '1', Clasificadas: 1000 },
  { Fecha: '2026-12-01', CodigoLote: '011226-A', Finca: 'A', Laguna: '1', Clasificadas: 42695 },
  { Fecha: '2026-12-04', CodigoLote: '041226-B', Finca: 'B', Laguna: '1', Clasificadas: 41432.72 },
  { Fecha: '2026-12-21', CodigoLote: '211226-C', Finca: 'C', Laguna: '2', Clasificadas: 30824 },
];
const purchases = [
  { Fecha: '2026-12-01', Finca: 'A', Laguna: '1', Compradas: 42695 },
  { Fecha: '2026-12-04', Finca: 'B', Laguna: '1', Compradas: 41433 },
];
const ops = [
  { CodigoLote: '301126-ANTERIOR', OrdenProduccion: '0', Empacadas: 500 },
  { CodigoLote: '011226-A', OrdenProduccion: '1', FechaProduccion: '2026-12-05', Empacadas: 34236.4452 },
  { CodigoLote: '041226-B', OrdenProduccion: '2', FechaProduccion: '2026-12-06', Empacadas: 35451.7322 },
  { CodigoLote: 'SIN-LOTE', OrdenProduccion: '3', Empacadas: 999999 },
];
const stub = (path, exports) => { require.cache[require.resolve(path)] = { exports }; };
stub('../dist/services/stb.service', { runStbQuery: async (query, params) => { calls.push({ query, params }); return lots; } });
stub('../dist/services/sql.service', { runQuery: async (query, params) => {
  calls.push({ query, params });
  if (query.includes('AV_MateriaPrima')) return purchases;
  if (query.includes('AV_OrdenesProduccion_TotalLibras')) return ops;
  if (query.includes('SobrantesMasteres')) return [{ Fecha: '2026-12-09', Sobrantes: 363.29 }];
  throw new Error('Fuente inesperada');
} });
const { getRendimientosProduccion, yieldTotals } = require('../dist/services/rendimientos.service');
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.000001, `${a} != ${b}`);

test('cuadra los días de la captura y conserva el lote de compra aunque la OP se produzca después', async () => {
  const report = await getRendimientosProduccion('2026-12-01', '2026-12-21');
  const first = report.diario[0];
  assert.equal(first.fecha, '2026-12-01');
  assert.equal(first.clasificadas, 42695);
  close(first.empacadas, 34236.4452);
  close(first.rendimiento, 80.18841831596207);
  close(report.diario.find(row => row.fecha === '2026-12-04').merma, 0.28);
  assert.equal(report.diario.find(row => row.fecha === '2026-12-21').rendimiento, 0);
  assert.equal(report.diario.find(row => row.fecha === '2026-12-09').sobrantes, 363.29);
  assert.equal(report.diario.find(row => row.fecha === '2026-12-09').rendimiento, null);
  assert.equal(report.lagunas, 3, 'cuenta lagunas de lotes clasificados, incluso sin compra registrada todavía');
  assert.equal(report.ordenes.length, 2);
  assert.equal(report.detalle[0].fechaProduccion, '2026-12-05');
  close(report.periodo.empacadas, 34236.4452 + 35451.7322);
  close(report.periodo.rendimiento, report.periodo.empacadas / report.periodo.clasificadas * 100);
  close(report.periodo.merma, 0.28 - 30824);
  assert.ok(calls.find(call => call.query.includes("TipoMateria='FRESCO'")));
  assert.ok(calls.find(call => call.query.includes('Anulado=0') && call.query.includes('FechaOrigen')));
});

test('año y mes usan su propio inicio, y las cuatro tablas respetan el período elegido', async () => {
  const report = await getRendimientosProduccion('2026-12-04', '2026-12-21');
  close(report.anio.empacadas, 500 + 34236.4452 + 35451.7322);
  close(report.mes.empacadas, 34236.4452 + 35451.7322);
  close(report.periodo.empacadas, 35451.7322);
  assert.equal(report.lotes.length, 2);
  assert.equal(report.ordenes.length, 1);
  assert.equal(report.detalle.length, 1);
  assert.equal(report.lagunas, 2);
  assert.ok(report.diario.every(row => row.fecha >= '2026-12-04'));
  const lastCall = calls.at(-1);
  assert.equal(lastCall.params.find(param => param.name === 'desde').value, '2026-01-01');
  assert.equal(lastCall.params.find(param => param.name === 'hasta').value, '2026-12-21');
});

test('sin clasificadas no inventa un porcentaje y conserva merma negativa', () => {
  assert.equal(yieldTotals(0, 0, 10, 0).rendimiento, null);
  assert.equal(yieldTotals(100, 0, 80, 0).merma, -100);
  assert.equal(yieldTotals(100, 100, 80, 20).rendimiento, 80, 'sobrantes se informan aparte del empaque');
});
