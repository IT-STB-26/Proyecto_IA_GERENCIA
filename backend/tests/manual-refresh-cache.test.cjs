const { test } = require('node:test');
const assert = require('node:assert/strict');
const { env } = require('../dist/config/env');
const redis = require('../dist/config/redis');
// Redis en memoria: nunca conectar a datos reales durante esta prueba.
const values = new Map();
redis.getRedisClient = async () => ({
  get: async key => values.get(key) ?? null,
  set: async (key, value) => { values.set(key, value); return 'OK'; },
  sendCommand: async () => 1,
});
env.CACHE_ENABLED = true;
env.CACHE_REFRESH_AHEAD_MINUTES = 0;
const { withTtlCache } = require('../dist/utils/ttlCache');

test('Actualizar ignora las cachés anidadas, guarda el nombre nuevo y aísla otras peticiones', async () => {
  let name = 'Cliente anterior';
  let reads = 0;
  const inner = () => withTtlCache('manual-refresh:inner', 60_000, async () => {
    reads++;
    return name;
  });
  const report = force => withTtlCache('manual-refresh:outer', 60_000, inner, force);
  assert.equal(await report(false), 'Cliente anterior');
  name = 'Cliente nuevo';
  assert.equal(await report(false), 'Cliente anterior');
  assert.equal(reads, 1);
  assert.equal(await report(true), 'Cliente nuevo');
  assert.equal(reads, 2);
  assert.equal(await report(false), 'Cliente nuevo');
  assert.equal(await inner(), 'Cliente nuevo');
  assert.equal(reads, 2);
  assert.ok([...values.entries()].filter(([key]) => !key.endsWith(':lock')).every(([, value]) => JSON.parse(value).value === 'Cliente nuevo'));
  // La propagación termina al acabar la petición forzada.
  name = 'Otro cambio';
  assert.equal(await inner(), 'Cliente nuevo');
  assert.equal(reads, 2);
});
