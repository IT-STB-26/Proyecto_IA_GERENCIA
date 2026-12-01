import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netProcessClientSizes } from '../src/utils/netProcessClientSizes';

test('cliente por talla suma días y procesos sin mezclar clientes principales', () => {
  const rows = [
    { clientePrincipal: 'FRANCIA DP', talla: '31/40', periodo: '2026-11-01', proceso: 'AROS', libras: 10 },
    { clientePrincipal: 'FRANCIA DP', talla: '31/40', periodo: '2026-11-02', proceso: 'PD', libras: 20 },
    { clientePrincipal: 'LFF UK', talla: '31/40', libras: 5 },
    { clientePrincipal: 'FRANCIA DP', talla: '41/50', libras: 7 },
  ];
  const cells = netProcessClientSizes(rows);
  assert.equal(cells.length, 3);
  assert.deepEqual(cells[0], { clientePrincipal: 'FRANCIA DP', talla: '31/40', libras: 30 });
  assert.equal(cells.reduce((sum, cell) => sum + Number(cell.libras), 0), 42);
});

test('conserva datos sin cliente principal o talla y admite una consulta vacía', () => {
  assert.deepEqual(netProcessClientSizes([]), []);
  assert.deepEqual(netProcessClientSizes([{ libras: 8 }]), [
    { clientePrincipal: 'Sin cliente principal', talla: 'Sin talla', libras: 8 },
  ]);
});
