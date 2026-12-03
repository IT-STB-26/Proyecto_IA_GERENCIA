import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupExecutiveDetailByClient, ExecutiveDetailRow } from '../src/utils/executiveReportDetail';
const base: ExecutiveDetailRow = { fecha: '2026-12-01', ordenProduccion: 'OP-1', proceso: 'IQF', tipoCliente: 'PROGRAMA', cliente: 'B', talla: '41/50', estiloFinal: 'PD', registros: 1, librasTotales: 100.0049, reempaque: 20, reproceso: 5, librasFinales: 75.0049 };
test('Agrupa todas las órdenes por cliente y conserva las diferencias de estilo final y tipo de cliente', () => {
  const rows = [base, { ...base, cliente: 'A' }, { ...base, ordenProduccion: 'OP-2', tipoCliente: 'TERCERO', estiloFinal: 'WSO' }];
  const result = groupExecutiveDetailByClient(rows);
  assert.deepEqual(result.map(group => group.cliente), ['A', 'B']);
  assert.equal(result[1].rows.length, 2);
  assert.deepEqual(result[1].rows.map(row => row.estiloFinal), ['PD', 'WSO']);
  assert.equal(result[1].totals.librasTotales, 200.0098);
  assert.equal(result[1].totals.reempaque, 40);
  assert.equal(result[1].totals.reproceso, 10);
  assert.equal(result[1].totals.librasFinales, 150.0098);
  assert.deepEqual(rows.map(row => row.cliente), ['B', 'A', 'B']);
});
test('Subtotales conservan precisión sin sumar filas redondeadas', () => {
  const rows = [{ ...base, librasTotales: .0049, reempaque: 0, reproceso: 0, librasFinales: .0049 }, { ...base, librasTotales: .0049, reempaque: 0, reproceso: 0, librasFinales: .0049 }];
  assert.equal(groupExecutiveDetailByClient(rows)[0].totals.librasTotales, .0098);
  assert.deepEqual(groupExecutiveDetailByClient([]), []);
});
