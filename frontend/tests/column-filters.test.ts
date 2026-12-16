import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columnFilterOptions, matchesColumnFilters } from '../src/utils/columnFilters';

test('combina columnas y admite varios valores por columna, conservando cero numérico', () => {
  const row: Record<string, string | number> = { client: 'FRANCIA DP', product: 'PPV', kg: 0 };
  const matches = (filters: Record<string, string[]>) => matchesColumnFilters(filters, key => row[key]);
  assert.equal(matches({ client: ['FRANCIA DP', 'LFF UK'], product: ['PPV'], kg: ['0'] }), true);
  assert.equal(matches({ client: ['LFF UK'], product: ['PPV'] }), false);
  assert.equal(matches({ kg: ['10'] }), false);
  assert.equal(matches({ kg: [], client: [] }), true);
});

test('opciones eliminan duplicados sin confundir formato visible con valor numérico', () => {
  const options = columnFilterOptions([1000, 0, 1000, 20], value => Number(value).toLocaleString('en-US'));
  assert.deepEqual(options, [{ value: '0', label: '0' }, { value: '20', label: '20' }, { value: '1000', label: '1,000' }]);
});
