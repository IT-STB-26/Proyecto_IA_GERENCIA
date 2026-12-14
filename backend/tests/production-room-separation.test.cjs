const { test } = require('node:test');
const assert = require('node:assert/strict');
const stb = require('../dist/services/stb.service');
const queries = [];
stb.runStbQuery = async query => {
  queries.push(query);
  const sala = query.includes("NOT LIKE '%DESCABEZADO%'") ? 'SALA #1' : 'SALA DESCABEZADO';
  return [{ Fuente: 'SALA', Sala: sala, Personas: 7, Libras: 100, PrimeraHora: '07:00:00', HoraCaptura: '08:00:00' }];
};
const { getPeladoPorSala } = require('../dist/services/dashboard.service');
test('Pelado excluye Descabezado y Descabezado consulta exclusivamente su sala', async () => {
  const pelado = await getPeladoPorSala(null, undefined, 'pelado');
  const descabezado = await getPeladoPorSala(null, undefined, 'descabezado');
  assert.equal(pelado.salas[0].sala, 'SALA #1');
  assert.equal(descabezado.salas[0].sala, 'SALA DESCABEZADO');
  assert.equal(descabezado.salas[0].personasActivas, 7);
  assert.match(queries[0], /NOT LIKE '%DESCABEZADO%'/);
  assert.match(queries[1], /LIKE '%DESCABEZADO%'/);
  assert.doesNotMatch(queries[1], /NOT LIKE '%DESCABEZADO%'/);
});

test('Actividad por Sala incluye Descabezado por defecto', async () => {
  const activity = await getPeladoPorSala();
  assert.equal(activity.salas[0].sala, 'SALA DESCABEZADO');
  assert.equal(activity.salas[0].librasPeladasHoy, 100);
  assert.doesNotMatch(queries.at(-1), /NOT LIKE '%DESCABEZADO%'/);
});
