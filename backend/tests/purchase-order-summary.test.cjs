const { test } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios').default;
const express = require('express');
const { env } = require('../dist/config/env');
const service = require('../dist/services/purchase-order-summary.service');
const router = require('../dist/routes/purchase-orders.routes').default;
const amounts = { solicitado: 100, producido: 45, pendiente_producir: 56, atrasado: 10, pct_atrasado: 10, libras_hoso: { 'Pequeño': 200, Grande: 20 }, libras_hoso_total: 220, aviso: null };
const payload = { unidad: 'kilos', libras_hoso_de: 'pendiente', pedidos: ['2026-Q3Q4'], pedidos_disponibles: ['2026-Q3Q4', '2027-Q1Q2'], clientes: [{ cliente: 'Cliente', lineas: [{ ...amounts, estilo: 'PPV', talla: '61/70' }], total: amounts }], total_general: amounts };

test('conserva cifras de origen aunque pendiente difiera de solicitado menos producido', () => {
  const result = service.normalizeOrderSummary(payload);
  assert.equal(result.clientes[0].lineas[0].pendiente_producir, 56);
  assert.deepEqual(result.total_general, amounts);
  assert.deepEqual(result.pedidos_disponibles, payload.pedidos_disponibles);
  for (const invalid of [null, {}, { ...payload, unidad: 'libras' }, { ...payload, clientes: [{}] }, { ...payload, total_general: { ...amounts, atrasado: '10' } }]) {
    assert.throws(() => service.normalizeOrderSummary(invalid), e => e.statusCode === 502);
  }
});

test('consulta HTTPS con períodos, kilos, HOSO pendiente y clave privada; protege errores', async () => {
  const original = axios.get, url = env.PURCHASE_ORDERS_API_URL, key = env.PURCHASE_ORDERS_API_KEY;
  env.PURCHASE_ORDERS_API_URL = 'https://erp.esfseafood.com/api/externo/ordenes-venta';
  env.PURCHASE_ORDERS_API_KEY = 'private-test-key';
  try {
    axios.get = async (url, options) => {
      assert.equal(url, 'https://erp.esfseafood.com/api/externo/resumen-pedido');
      assert.deepEqual(options.params, { pedidos: '2026-Q3Q4', unidad: 'kg', hoso: 'pendiente' });
      assert.equal(options.headers['x-api-key'], 'private-test-key');
      assert.equal(options.maxRedirects, 0);
      return { data: payload };
    };
    assert.ok(!JSON.stringify(await service.getOrderSummary('2026-Q3Q4')).includes('private-test-key'));
    for (const [code, status, expected] of [['ECONNABORTED', 0, 504], ['ERR_BAD_RESPONSE', 401, 502], ['ECONNREFUSED', 0, 502]]) {
      axios.get = async () => { throw { isAxiosError: true, code, response: { status }, message: 'private-test-key' }; };
      await assert.rejects(service.getOrderSummary('2026-Q3Q4'), e => e.statusCode === expected && !e.message.includes('private-test-key'));
    }
  } finally { axios.get = original; env.PURCHASE_ORDERS_API_URL = url; env.PURCHASE_ORDERS_API_KEY = key; }
});

test('resumen exige permiso y valida períodos antes de consultar el servicio', async () => {
  const original = service.getOrderSummary;
  let calls = 0;
  service.getOrderSummary = async pedidos => { calls++; assert.equal(pedidos, '2026-Q3Q4'); return service.normalizeOrderSummary(payload); };
  const app = express();
  app.use((req, res, next) => { res.locals.authUser = { permisos: [req.headers.permission], esAdministrador: false }; next(); });
  app.use(router);
  app.use((err, req, res, next) => res.status(err.statusCode || 500).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/summary`;
  try {
    assert.equal((await fetch(base, { headers: { permission: 'inventario' } })).status, 403);
    for (const query of ['?pedidos=', '?pedidos=invalid', '?pedidos=a&pedidos=b']) assert.equal((await fetch(base + query, { headers: { permission: 'resumen_ordenes_compra' } })).status, 400);
    assert.equal((await fetch(base, { headers: { permission: 'ordenes_compra' } })).status, 403);
    assert.equal(calls, 0);
    const response = await fetch(base + '?pedidos=2026-Q3Q4', { headers: { permission: 'resumen_ordenes_compra' } });
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).total_general.pendiente_producir, 56);
    assert.equal(calls, 1);
  } finally { service.getOrderSummary = original; await new Promise(resolve => server.close(resolve)); }
});
