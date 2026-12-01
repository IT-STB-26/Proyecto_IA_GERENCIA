const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const config = require('../dist/services/shared-config.service');
let order = [], writes = 0;
config.getIqfClientOrder = async () => order;
config.saveIqfClientOrder = async next => { order = next; writes++; };
const router = require('../dist/routes/dashboard.routes').default;

test('orden de clientes compartido: lectura IQF, escritura con permiso y validación', async () => {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    res.locals.authUser = { id: req.headers.user || 'reader', esAdministrador: req.headers.admin === 'true', permisos: (req.headers.permissions || '').split(',') };
    next();
  });
  app.use(router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/iqf-orden-clientes`;
  const put = (value, permissions = 'iqf,ordenar_clientes_iqf', admin = false) => fetch(url, {
    method: 'PUT', headers: { 'content-type': 'application/json', permissions, admin: String(admin) }, body: JSON.stringify({ order: value }),
  });
  try {
    assert.equal((await fetch(url)).status, 403);
    assert.equal((await put(['FRANCIA DP'], 'iqf')).status, 403);
    assert.equal((await put(['FRANCIA DP'], 'ordenar_clientes_iqf')).status, 403);
    assert.equal(writes, 0);
    for (const invalid of [null, 'FRANCIA DP', [''], ['  '], [42], ['A', 'A'], ['a'.repeat(201)], Array(501).fill('A')]) {
      assert.equal((await put(invalid)).status, 400);
    }
    const expected = ['FRANCIA DP', 'LFF UK', 'AC HOLDING'];
    assert.equal((await put(expected)).status, 200);
    const other = await fetch(url, { headers: { permissions: 'iqf', user: 'another-user' } });
    assert.deepEqual(await other.json(), { order: expected });
    assert.equal((await put(['LFF UK', 'FRANCIA DP'], '', true)).status, 200);
    assert.deepEqual(order, ['LFF UK', 'FRANCIA DP']);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
