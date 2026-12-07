import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERMISOS, PERMISO_AREAS, PERMISO_PADRE } from '../src/config/permissions';

test('cada permiso aparece exactamente una vez en las áreas de Usuarios', () => {
  const listed = PERMISO_AREAS.flatMap(area => area.paginas.flatMap(pagina => [pagina.permiso, ...(pagina.internos ?? []).map(interno => interno.permiso)]));
  assert.equal(new Set(listed).size, listed.length);
  assert.deepEqual([...listed].sort(), [...PERMISOS].sort());
});

test('los permisos internos apuntan a su página', () => {
  assert.equal(PERMISO_PADRE.categorizar_clientes_pt, 'inventario_pt');
  assert.equal(PERMISO_PADRE.ordenar_tallas_clasificado, 'clasificado');
  assert.equal(PERMISO_PADRE.inventario_pt, undefined);
});
