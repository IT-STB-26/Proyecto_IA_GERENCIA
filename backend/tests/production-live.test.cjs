const { test } = require('node:test');
const assert = require('node:assert/strict');
const { countLiveChecks } = require('../dist/services/production-live.service');
test('cuenta únicamente el último chequeo vigente y el IQF configurado por actividad', () => {
  const result = countLiveChecks([
    { Orden: 1, idActividad: 10, IQF: 'IQF 2', Corte: '10:00:00', Salida: '' },
    { Orden: 2, idActividad: 11, IQF: 'IQF 1', Corte: '10:00:00', Salida: '' },
    { Orden: 1, idActividad: 11, IQF: 'IQF 3', Corte: '10:00:00', Salida: '09:00:00' },
    { Orden: 1, idActividad: 12, IQF: null, Corte: '10:00:00', Salida: '' },
  ], { 10: 1, 11: 2, 12: 3 }, { 10: 2, 11: 1 });
  assert.deepEqual(result.maquinas.map(m => m.personas), [1, 0, 1]);
  assert.deepEqual(result.iqfs.map(m => m.personas), [0, 1, 0]);
});

test('IQF respeta la asignación manual en lugar del equipo de la línea y omite actividades sin asignar', () => {
  const result = countLiveChecks([
    { Orden: 1, idActividad: 10, IQF: 'IQF 2', Corte: '10:00:00', Salida: '' },
    { Orden: 1, idActividad: 12, IQF: 'IQF 1', Corte: '10:00:00', Salida: '' },
  ], {}, { 10: 3 });
  assert.deepEqual(result.iqfs.map(m => m.personas), [0, 0, 1]);
});
