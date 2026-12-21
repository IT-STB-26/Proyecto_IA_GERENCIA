const { test } = require('node:test');
const assert = require('node:assert/strict');

test('publica los cuatro procesos juntos y usa una sola caché para el conjunto', async () => {
  const stub = (path, exports) => { require.cache[require.resolve(path)] = { exports }; };
  const keys = [];
  let resolveIqf;
  const iqf = new Promise(resolve => { resolveIqf = resolve; });
  stub('../dist/utils/ttlCache', { withTtlCache: async (key, ttl, loader) => { keys.push(key); return loader(); } });
  stub('../dist/services/dashboard.service', {
    getIqfTiempoReal: () => iqf,
    getPeladoLibrasHoy: async () => ({ total: 10 }),
    getPeladoPorSala: async (_minHours, _turno, area) => {
      assert.equal(area, 'todas');
      return { salas: [{ sala: 'SALA DESCABEZADO', personasActivas: 107 }] };
    },
  });
  stub('../dist/services/procesos.service', {
    getDescabezadoResumen: async () => ({ personasDia: 5 }),
    getClasificadoResumen: async () => ({}),
    getClasificadoPorMaquinaHoy: async () => ({ maquinas: [] }),
  });
  stub('../dist/services/shared-config.service', {
    getIqfLineAssignments: async () => ({}), getClassifiedLineMachines: async () => ({}), getPeelingDailyGoal: async () => null,
  });
  stub('../dist/services/stb.service', { runStbQuery: async () => [] });
  const { getProductionLive } = require('../dist/services/production-live.service');
  let published = false;
  const pending = getProductionLive().then(value => { published = true; return value; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(published, false);
  resolveIqf({ lineas: [] });
  const result = await pending;
  assert.ok(['descabezado', 'clasificado', 'pelado', 'iqf'].every(key => result[key].ok));
  assert.ok(Number.isFinite(Date.parse(result.actualizado)));
  assert.deepEqual(result.pelado.data.salas, [{ sala: 'SALA DESCABEZADO', personasActivas: 107 }]);
  assert.deepEqual(keys, ['produccion-tiempo-real:v9:personal-ultimo-chequeo-del-dia']);
});
