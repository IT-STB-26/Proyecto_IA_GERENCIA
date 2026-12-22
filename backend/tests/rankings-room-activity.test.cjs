const { test } = require('node:test');
const assert = require('node:assert/strict');

test('actividad de salas en Rankings exige rankings y conserva el permiso propio de Pelado', async () => {
  const express = require('express');
  const controller = require('../dist/controllers/dashboard.controller');
  const original = controller.getPeladoPorSala;
  controller.getPeladoPorSala = async (_req, res) => res.json({ dia: '2026-12-22', salas: [] });
  let router;
  try { router = require('../dist/routes/dashboard.routes').default; }
  finally { controller.getPeladoPorSala = original; }
  const app = express();
  app.use((req, res, next) => {
    res.locals.authUser = { esAdministrador: false, permisos: req.headers['x-test-permission'] ? [req.headers['x-test-permission']] : [] };
    next();
  });
  app.use('/api/dashboard', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/dashboard`;
  try {
    assert.equal((await fetch(`${base}/rankings/pelado/salas`)).status, 403);
    assert.equal((await fetch(`${base}/rankings/pelado/salas`, { headers: { 'x-test-permission': 'pelado' } })).status, 403);
    const response = await fetch(`${base}/rankings/pelado/salas`, { headers: { 'x-test-permission': 'rankings' } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { dia: '2026-12-22', salas: [] });
    assert.equal((await fetch(`${base}/pelado-por-sala`, { headers: { 'x-test-permission': 'rankings' } })).status, 403);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
