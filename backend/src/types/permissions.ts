/**
 * Catálogo de permisos asignables a un usuario (independientes del bit
 * `es_administrador`, que sigue siendo un superusuario implícito con
 * acceso a todo y no se otorga desde la UI). Cada vista nueva del
 * dashboard debe agregar su clave aquí para poder gatearse.
 */
export const PERMISOS = [
  'compra_materia_prima',
  'compra_mp_gerencia',
  'recepcion',
  'produccion_tiempo_real',
  'asignar_lineas_produccion',
  'generar_codigos_produccion',
  'descabezado',
  'clasificado',
  'ordenar_tallas_clasificado',
  'pelado',
  'definir_meta_pelado',
  'iqf',
  'ordenar_clientes_iqf',
  'exportaciones',
  'inventario',
  'inventario_pt',
  'categorizar_clientes_pt',
  'ordenar_estilos_inventario',
  'cargas',
  'ordenes_compra',
  'resumen_ordenes_compra',
  'inventario_fresco',
  'prestamos',
  'enfermeria',
  'rendimientos',
  'resumen_procesos',
  'reportes_ejecutivos',
  'personal',
  'rankings',
  'generar_codigos_rankings',
  'definir_metas_rankings',
  'power_bi',
  'usuarios',
  'asistente_ia',
  'detalles_desarrollador',
] as const;

export type Permiso = (typeof PERMISOS)[number];

export function esPermisoValido(valor: unknown): valor is Permiso {
  return typeof valor === 'string' && (PERMISOS as readonly string[]).includes(valor);
}
