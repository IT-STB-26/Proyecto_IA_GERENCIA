import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageFromDays, inventoryAge, sortStyles } from '../src/utils/inventoryAge';

test('antigüedad en semanas, meses y años', () => {
  assert.equal(inventoryAge('2026-12-07', '2026-12-07').label, '1 semana');
  assert.equal(inventoryAge('2026-11-10', '2026-12-07').label, '4 semanas');
  assert.equal(inventoryAge('2026-11-09', '2026-12-07').label, '1 mes');
  assert.equal(inventoryAge('2025-12-07', '2026-12-07').label, '1 año');
  assert.equal(inventoryAge('Sin fecha', '2026-12-07').days, null);
  assert.equal(ageFromDays(75.6).label, '2 meses');
});

test('orden manual de estilos con los nuevos al final en orden alfabético', () => {
  assert.deepEqual(sortStyles(['PD', 'COOK', 'ANILLOS', 'WSO', 'PD'], ['WSO', 'PD']), ['WSO', 'PD', 'ANILLOS', 'COOK']);
  assert.deepEqual(sortStyles(['B', 'A'], []), ['A', 'B']);
});
