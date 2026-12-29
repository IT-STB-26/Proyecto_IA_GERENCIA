const { test } = require('node:test');
const assert = require('node:assert/strict');
const calls = [];
const lots = [
  { Fecha: '2026-11-30', CodigoLote: '301126-ANTERIOR', Finca: 'A', Laguna: '1', Clasificadas: 1000 },
  { Fecha: '2026-12-01', CodigoLote: '011226-A', Finca: 'A', Laguna: '1', Talla: '41-50', Clasificadas: 42695, Consumidas: 42600, Saldo: 95, Estado: 'ABIERTO', TipoCierre: null, FechaCierre: null, FechaRegistro: '2026-12-02T08:24:39' },
  { Fecha: '2026-12-04', CodigoLote: '041226-B', Finca: 'B', Laguna: '1', Clasificadas: 41432.72 },
  { Fecha: '2026-12-21', CodigoLote: '211226-C', Finca: 'C', Laguna: '2', Clasificadas: 30824 },
];
const purchases = [
  { Fecha: '2026-12-01', Finca: 'A', Laguna: '1', Ciclo: '526', LoteRemision: 1, Compradas: 42695 },
  { Fecha: '2026-12-04', Finca: 'B', Laguna: '1', Ciclo: '326', LoteRemision: 2, Compradas: 41433 },
];
const ops = [
  { CodigoLote: '301126-ANTERIOR', OrdenProduccion: '0', FechaProduccion: '2026-12-02', Finca: 'A', Laguna: '9', Ciclo: '426', LoteRemision: 9, Empacadas: 500 },
  { CodigoLote: '011226-A', OrdenProduccion: '1', FechaProduccion: '2026-12-05', TipoOP: 'RECEPCION', CodigoItem: 'FFIRSF-61/65', DescripcionItem: 'Producto 1', Finca: 'A', Laguna: '1', Ciclo: '526', LoteRemision: 1, Masteres: 112, EstiloFinal: 'PPV-UK', Empacadas: 34236.4452 },
  { CodigoLote: '041226-B', OrdenProduccion: '2', FechaProduccion: '2026-12-06', Finca: 'B', Laguna: '1', Ciclo: '326', LoteRemision: 2, Masteres: 122, EstiloFinal: 'PD', Empacadas: 35451.7322 },
  { CodigoLote: 'SIN-LOTE', OrdenProduccion: '3', Empacadas: 999999 },
];
const stub = (path, exports) => { require.cache[require.resolve(path)] = { exports }; };
stub('../dist/services/stb.service', { runStbQuery: async (query, params) => { calls.push({ query, params }); return lots; } });
stub('../dist/services/sql.service', { runQuery: async (query, params) => {
  calls.push({ query, params });
  if (query.includes("TipoMateria='IQF'")) return [{ Fecha: '2026-12-01', CompradasIqf: 440.92 }];
  if (query.includes('AV_MateriaPrima')) return purchases;
  if (query.includes('AV_OrdenesProduccion_TotalLibras')) return ops;
  if (query.includes('CierresFechasCompras')) return [{ Desde: '2026-12-04', Hasta: '2026-12-04' }];
  if (query.includes('SobrantesMasteres')) return [{ Fecha: '2026-12-09', Sobrantes: 363.29 }];
  throw new Error('Fuente inesperada');
} });
const { getRendimientosProduccion, packedCategory, yieldTotals } = require('../dist/services/rendimientos.service');
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.000001, `${a} != ${b}`);

test('cuadra los días de la captura y conserva el lote de compra aunque la OP se produzca después', async () => {
  const report = await getRendimientosProduccion('2026-12-01', '2026-12-21');
  const first = report.diario[0];
  assert.equal(first.fecha, '2026-12-01');
  assert.equal(first.clasificadas, 42695);
  close(first.empacadas, 34236.4452);
  close(first.rendimiento, 80.18841831596207);
  close(report.diario.find(row => row.fecha === '2026-12-04').merma, 35451.7322 - 41433);
  close(report.diario.find(row => row.fecha === '2026-12-09').merma, 363.29);
  report.diario.forEach(row => close(row.merma, row.empacadas + row.sobrantes - row.compradas));
  close(report.diario.reduce((sum, row) => sum + row.merma, 0), report.periodo.empacadas + report.periodo.sobrantes - report.periodo.compradas);
  assert.equal(report.diario.find(row => row.fecha === '2026-12-21').rendimiento, 0);
  assert.equal(report.diario.find(row => row.fecha === '2026-12-09').sobrantes, 363.29);
  assert.equal(report.diario.find(row => row.fecha === '2026-12-09').rendimiento, null);
  assert.equal(report.lagunas, 3, 'cuenta lagunas de lotes clasificados, incluso sin compra registrada todavía');
  assert.equal(report.ordenes.length, 2);
  assert.equal(report.ordenes[0].fechaProduccion, '2026-12-05');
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
  assert.equal(report.detalle.length, 3);
  assert.equal(report.lagunas, 2);
  assert.ok(report.diario.every(row => row.fecha >= '2026-12-04'));
  const lastCall = calls.at(-1);
  assert.equal(lastCall.params.find(param => param.name === 'desde').value, '2026-01-01');
  assert.equal(lastCall.params.find(param => param.name === 'hasta').value, '2026-12-21');
});

test('diario separa fresco, IQF, programa y rechazo sin cambiar los totales', async () => {
  const { diario } = await getRendimientosProduccion('2026-12-01', '2026-12-21');
  const first = diario[0], fourth = diario.find(row => row.fecha === '2026-12-04');
  close(first.compradasFresco, 42254.08);
  close(first.compradasIqf, 440.92);
  assert.equal(first.compradas, 42695);
  close(first.empacadasPrograma, 34236.4452);
  assert.equal(first.empacadasRechazo, 0);
  assert.equal(fourth.compradasFresco, 41433);
  assert.equal(fourth.empacadasPrograma, 0);
  close(fourth.empacadasRechazo, 35451.7322);
  ['ANILLOS', 'PPV', 'PPV-UK', 'PPV-FR', 'PTO'].forEach(style => assert.equal(packedCategory(style), 'programa'));
  ['PD', 'COOK'].forEach(style => assert.equal(packedCategory(style), 'rechazo'));
  ['WSO', 'PUD', ''].forEach(style => assert.equal(packedCategory(style), null));
});

test('sin clasificadas no inventa un porcentaje y conserva merma negativa', () => {
  assert.equal(yieldTotals(0, 0, 10, 0).rendimiento, null);
  assert.equal(yieldTotals(100, 0, 80, 0).merma, -100);
  assert.equal(yieldTotals(100, 100, 80, 20).rendimiento, 80, 'sobrantes se informan aparte del empaque');
});


test('lotes muestra la talla del catálogo, consumos, saldo y fechas reales sin perder la hora', async () => {
  const report = await getRendimientosProduccion('2026-12-01', '2026-12-21');
  const lot = report.lotes.find(row => row.codigoLote === '011226-A');
  assert.equal(lot.talla, '41-50');
  assert.equal(lot.consumidas, 42600);
  assert.equal(lot.saldo, 95);
  assert.equal(lot.estado, 'ABIERTO');
  assert.equal(lot.tipoCierre, null);
  assert.equal(lot.fechaCierre, null);
  assert.equal(lot.fechaRegistro, '2026-12-02T08:24:39');
  assert.ok(calls.find(call => call.query.includes('t.NOMBRE_TALLA Talla')));
});

test('OP conserva tipo, producto, lote, origen, másteres y número sin multiplicar pesos', async () => {
  const report = await getRendimientosProduccion('2026-12-01', '2026-12-21');
  const op = report.ordenes.find(row => row.orden === '1');
  assert.equal(op.tipoOrden, 'RECEPCION');
  assert.equal(op.item, 'FFIRSF-61/65');
  assert.equal(op.descripcion, 'Producto 1');
  assert.equal(op.codigoLote, '011226-A');
  assert.equal(op.finca, 'A');
  assert.equal(op.laguna, '1');
  assert.equal(op.ciclo, '526');
  assert.equal(op.masteres, 112);
  close(op.empacadas, 34236.4452);
  assert.ok(calls.find(call => call.query.includes('COUNT(DISTINCT s.FkMaster)')));
});

test('detalle separa compra y producción por fecha y remisión y conserva merma negativa', async () => {
  const report = await getRendimientosProduccion('2026-12-01', '2026-12-21');
  const bought = report.detalle.find(row => row.fecha === '2026-12-01' && row.loteRemision === 1);
  assert.equal(bought.compradas, 42695);
  assert.equal(bought.procesadas, 0);
  close(bought.empacadas, 34236.4452);
  assert.equal(bought.merma, 42695);
  assert.equal(bought.estado, 'ABIERTO');
  const processed = report.detalle.find(row => row.fecha === '2026-12-05' && row.loteRemision === 1);
  assert.equal(processed.compradas, 0);
  assert.equal(processed.empacadas, 0);
  close(processed.procesadas, 34236.4452);
  close(processed.merma, -34236.4452);
  const previousLot = report.detalle.find(row => row.fecha === '2026-12-02' && row.loteRemision === 9);
  assert.equal(previousLot.procesadas, 500, 'incluye actividad de un lote comprado antes del período');
  assert.equal(report.detalle.find(row => row.fecha === '2026-12-04').estado, 'CERRADO');
  close(report.detalle.reduce((sum, row) => sum + row.empacadas, 0), report.periodo.empacadas);
  close(report.detalle.reduce((sum, row) => sum + row.merma, 0), report.detalle.reduce((sum, row) => sum + row.compradas - row.procesadas, 0));
});
