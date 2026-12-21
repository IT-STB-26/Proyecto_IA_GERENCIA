const { test } = require('node:test');
const assert = require('node:assert/strict');
const { countLiveChecks } = require('../dist/services/production-live.service');
test('cuenta el último chequeo del día aunque haya pasado la salida y respeta el equipo por línea', () => {
  const result = countLiveChecks([
    { Orden: 1, idActividad: 10, IdLineaProduccion: 100, IQF: 'IQF 2', Corte: '10:00:00', Salida: '' },
    { Orden: 2, idActividad: 11, IdLineaProduccion: 101, IQF: 'IQF 1', Corte: '10:00:00', Salida: '' },
    { Orden: 1, idActividad: 11, IdLineaProduccion: 101, IQF: 'IQF 3', Corte: '10:00:00', Salida: '09:00:00' },
    { Orden: 1, idActividad: 12, IdLineaProduccion: 102, IQF: null, Corte: '10:00:00', Salida: '' },
  ], { 100: 1, 101: 2, 102: 3 }, { 100: 2, 101: 1 });
  assert.deepEqual(result.maquinas.map(m => m.personas), [1, 1, 1]);
  assert.deepEqual(result.iqfs.map(m => m.personas), [1, 1, 0]);
});

test('IQF respeta la asignación manual en lugar del equipo de la línea y omite líneas sin asignar', () => {
  const result = countLiveChecks([
    { Orden: 1, idActividad: 10, IdLineaProduccion: 100, IQF: 'IQF 2', Corte: '10:00:00', Salida: '' },
    { Orden: 1, idActividad: 12, IdLineaProduccion: 102, IQF: 'IQF 1', Corte: '10:00:00', Salida: '' },
  ], {}, { 100: 3 });
  assert.deepEqual(result.iqfs.map(m => m.personas), [0, 0, 1]);
});

test('la misma actividad puede contar en distintos IQF según la línea chequeada', () => {
  const result = countLiveChecks([
    { Orden: 1, idActividad: 10, IdLineaProduccion: 100 },
    { Orden: 1, idActividad: 10, IdLineaProduccion: 101 },
  ], {}, { 100: 1, 101: 3 });
  assert.deepEqual(result.iqfs.map(m => m.personas), [1, 0, 1]);
});

test('Clasificado cuenta la línea de producción sin depender de la actividad', () => {
  const result = countLiveChecks([
    { Orden: 1, idActividad: 10, IdLineaProduccion: 100 },
    { Orden: 1, idActividad: 10, IdLineaProduccion: 101 },
    { Orden: 1, idActividad: 99, IdLineaProduccion: 100 },
    { Orden: 1, idActividad: 100, IdLineaProduccion: 999 },
  ], { 100: 1, 101: 3 });
  assert.deepEqual(result.maquinas.map(m => m.personas), [2, 0, 1]);
});
