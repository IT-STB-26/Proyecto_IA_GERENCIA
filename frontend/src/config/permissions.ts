/**
 * Catálogo de permisos asignables a un usuario. Debe reflejar
 * exactamente `backend/src/types/permissions.ts` (PERMISOS). Un
 * usuario con `esAdministrador = true` tiene acceso a todo sin
 * importar esta lista.
 */
export const PERMISOS = [
  'compra_materia_prima',
  'compra_mp_gerencia',
  'recepcion',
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
  'cargas',
  'ordenes_compra',
  'inventario_fresco',
  'prestamos',
  'rendimientos',
  'resumen_procesos',
  'reportes_ejecutivos',
  'personal',
  'rankings',
  'power_bi',
  'usuarios',
  'asistente_ia',
  'detalles_desarrollador',
] as const;

export type Permiso = (typeof PERMISOS)[number];

export const PERMISO_LABELS: Record<Permiso, string> = {
  compra_materia_prima: 'Compra de materia Prima',
  compra_mp_gerencia: 'Compra MP Gerencial',
  recepcion: 'Recepción',
  descabezado: 'Descabezado',
  clasificado: 'Clasificado',
  ordenar_tallas_clasificado: 'Ordenar tallas de clasificado',
  pelado: 'Pelado',
  definir_meta_pelado: 'Definir metas diaria y mensual de pelado',
  iqf: 'IQF',
  ordenar_clientes_iqf: 'Ordenar clientes de IQF para todos',
  exportaciones: 'Exportaciones',
  inventario: 'Inventario Exportaciones',
  inventario_pt: 'Inventario PT',
  cargas: 'Cargas',
  ordenes_compra: 'Órdenes de Compra',
  inventario_fresco: 'Inventario Fresco',
  prestamos: 'Préstamos',
  rendimientos: 'Rendimientos',
  resumen_procesos: 'Productividad',
  reportes_ejecutivos: 'Reportes Ejecutivos',
  personal: 'Personal',
  rankings: 'Rankings',
  power_bi: 'Power BI',
  usuarios: 'Usuarios',
  asistente_ia: 'Asistente IA',
  detalles_desarrollador: 'Detalles Desarrollador',
};

export function tienePermiso(
  user: { esAdministrador: boolean; permisos: Permiso[] } | null | undefined,
  permiso: Permiso,
): boolean {
  if (!user) return false;
  return user.esAdministrador || user.permisos.includes(permiso);
}
