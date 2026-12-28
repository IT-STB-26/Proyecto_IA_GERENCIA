const { test } = require('node:test');
const assert = require('node:assert/strict');
const sqlService = require('../dist/services/sql.service');
let rows = [], params;
sqlService.runQuery = async (_query, received) => { params = received; return rows; };
const { getIqfArosUnidades } = require('../dist/services/dashboard.service');

const row = (Dia, Unidades, Turno = 'A', SinConversionLb = 0) => ({ Dia, Unidades, Turno, SinConversionLb });

test('unidades de aros por rango, día, semana desde el lunes y mes', async () => {
  rows = [row('2026-12-01', 1), row('2026-12-20', 10), row('2026-12-21', 100), row('2026-12-26', 1000), row('2026-12-26', 5000, 'B', 25)];
  const all = await getIqfArosUnidades({ fechaInicial: '2026-12-20', fechaFinal: '2026-12-26' }, '2026-12-28');
  assert.deepEqual(params.map(p => p.value), ['2026-12-01', '2026-12-26']);
  assert.equal(all.rango.unidades, 6110);
  assert.equal(all.dia.unidades, 6000);
  assert.deepEqual(all.semana, { desde: '2026-12-21', hasta: '2026-12-26', unidades: 6100, sinConversionLb: 25 });
  assert.equal(all.mes.unidades, 6111);
  const shift = await getIqfArosUnidades({ fechaInicial: '2026-12-20', fechaFinal: '2026-12-26', turno: 'A' }, '2026-12-28');
  assert.equal(shift.dia.unidades, 1000);
});

test('la semana puede empezar en el mes anterior y una fecha final futura usa hoy', async () => {
  rows = [row('2026-11-30', 7), row('2026-12-02', 3)];
  const result = await getIqfArosUnidades({ fechaInicial: '2026-12-01', fechaFinal: '2026-12-31' }, '2026-12-02');
  assert.equal(params[0].value, '2026-11-30');
  assert.equal(result.dia.desde, '2026-12-02');
  assert.equal(result.semana.unidades, 10);
  assert.equal(result.mes.unidades, 3);
});
