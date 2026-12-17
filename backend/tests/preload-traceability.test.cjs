const { test } = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const sqlService = require('../dist/services/sql.service');
const { buildPreloadTraceability } = require('../dist/services/preload-traceability');

test('carga parcial usa cantidades guardadas y formato del cliente con origen de la OP', async () => {
  const original = sqlService.runQuery;
  try {
    sqlService.runQuery = async (_query, params) => {
      assert.ok(!_query.includes('OPENJSON'));
      assert.ok(_query.includes('IN (@Code0)'));
      assert.deepEqual(params.map(param => param.value), ['3127499']);
      return [{ codigoProduccion: '3127499', finca: 'INMAR', laguna: '03', loteBandejas: 'TRAY-1', color: 'A2' }];
    };
    for (const client of ['FRANCIA DP', 'UK']) {
      const allocation = { nombreCliente: client, nombreItem: 'Producto', codigoItem: 'ITEM', noOrdenCompra: 'PO-1',
        codigoProduccion: '3127499', codigoExterno: 'EXT', fechaProduccion: '2026-12-01',
        nombreFinca: 'Anterior', laguna: '1', pesoKilos: 10, cantidadSerial: 2, availableSerial: 100 };
      const bytes = await buildPreloadTraceability([{ requested: 8, allocations: [allocation],
        initialStock: [{ ...allocation, cantidadSerial: 100 }] }], 'SHIP-11');
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(bytes);
      const sheet = book.worksheets[0];
      assert.equal(sheet.getCell('B4').value, 'INMAR');
      assert.equal(sheet.getCell('C4').value, '03');
      assert.equal(sheet.getCell('F4').value, 2);
      assert.equal(sheet.getCell('G4').value, 22.046);
      assert.equal(sheet.getCell('H4').value, 10);
      assert.equal(sheet.getCell('I4').value, 'ITEMPO-1');
      assert.equal(sheet.getCell('J3').value, client === 'UK' ? 'Colour' : 'Lot Bandejas');
      assert.equal(sheet.getCell('J4').value, client === 'UK' ? 'A2' : 'TRAY-1');
      assert.equal(sheet.getCell('F6').value, 2);
      assert.ok(sheet.getCell('A2').value.includes('SHIP-11'));
    }
  } finally { sqlService.runQuery = original; }
});

test('carga sin asignaciones no genera archivo', async () => {
  assert.equal(await buildPreloadTraceability([{ allocations: [] }], 'SHIP'), null);
});
