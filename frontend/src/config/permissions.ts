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

export const PERMISO_LABELS: Record<Permiso, string> = {
  compra_materia_prima: 'Compra de materia Prima',
  compra_mp_gerencia: 'Compra MP Gerencial',
  recepcion: 'Recepción',
  produccion_tiempo_real: 'Producción en tiempo real',
  asignar_lineas_produccion: 'Asignar líneas a Clasificado e IQF',
  generar_codigos_produccion: 'Generar códigos de acceso a Producción en tiempo real',
  descabezado: 'Descabezado',
  clasificado: 'Clasificado',
  ordenar_tallas_clasificado: 'Ordenar tallas de clasificado',
  pelado: 'Pelado',
  definir_meta_pelado: 'Definir metas diaria y mensual de pelado',
  iqf: 'IQF',
  ordenar_clientes_iqf: 'Ordenar clientes de IQF para todos',
  exportaciones: 'Exportaciones',
  inventario: 'Inventario Exportaciones',
  inventario_pt: 'Inventario',
  categorizar_clientes_pt: 'Categorizar clientes de Inventario',
  ordenar_estilos_inventario: 'Ordenar estilos de Inventario',
  cargas: 'Cargas',
  ordenes_compra: 'Órdenes de compra activas',
  resumen_ordenes_compra: 'Resumen de órdenes de compra',
  inventario_fresco: 'Inventario Fresco',
  prestamos: 'Préstamos',
  enfermeria: 'Enfermería',
  rendimientos: 'Rendimientos',
  resumen_procesos: 'Productividad',
  reportes_ejecutivos: 'Reportes Ejecutivos',
  personal: 'Personal',
  rankings: 'Rankings',
  generar_codigos_rankings: 'Generar códigos de acceso a Rankings',
  definir_metas_rankings: 'Definir metas diarias por sala en Rankings',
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

/** Permiso de una página y los permisos internos que solo tienen sentido dentro de ella. */
export interface PermisoPagina { permiso: Permiso; internos?: { permiso: Permiso; label: string }[] }
export interface PermisoArea { id: string; label: string; paginas: PermisoPagina[] }

/**
 * Organización de permisos en Usuarios, por área (igual que el menú lateral).
 * Cada permiso de PERMISOS debe aparecer exactamente una vez.
 */
export const PERMISO_AREAS: PermisoArea[] = [
  { id: 'resumen', label: 'Resumen gerencial', paginas: [
    { permiso: 'produccion_tiempo_real', internos: [{ permiso: 'asignar_lineas_produccion', label: 'Asignar líneas a Clasificado e IQF' }, { permiso: 'generar_codigos_produccion', label: 'Generar códigos de acceso para televisor (24 horas)' }] }, { permiso: 'reportes_ejecutivos' }, { permiso: 'resumen_procesos' }, { permiso: 'personal' },
    { permiso: 'rankings', internos: [{ permiso: 'generar_codigos_rankings', label: 'Generar códigos de acceso (24 horas)' }, { permiso: 'definir_metas_rankings', label: 'Definir metas diarias por sala' }] }, { permiso: 'rendimientos' }, { permiso: 'power_bi' },
  ] },
  { id: 'produccion', label: 'Producción', paginas: [
    { permiso: 'compra_materia_prima' }, { permiso: 'compra_mp_gerencia' }, { permiso: 'recepcion' }, { permiso: 'inventario_fresco' },
    { permiso: 'descabezado' },
    { permiso: 'clasificado', internos: [{ permiso: 'ordenar_tallas_clasificado', label: 'Ordenar tallas' }] },
    { permiso: 'pelado', internos: [{ permiso: 'definir_meta_pelado', label: 'Definir metas diaria y mensual' }] },
    { permiso: 'iqf', internos: [{ permiso: 'ordenar_clientes_iqf', label: 'Ordenar clientes para todos' }] },
  ] },
  { id: 'exportaciones', label: 'Exportaciones', paginas: [
    { permiso: 'inventario' },
    { permiso: 'inventario_pt', internos: [{ permiso: 'categorizar_clientes_pt', label: 'Categorizar clientes' }, { permiso: 'ordenar_estilos_inventario', label: 'Ordenar estilos' }] },
    { permiso: 'ordenes_compra' }, { permiso: 'resumen_ordenes_compra' }, { permiso: 'cargas' }, { permiso: 'exportaciones' },
  ] },
  { id: 'administracion', label: 'Administración', paginas: [{ permiso: 'prestamos' }, { permiso: 'enfermeria' }] },
  { id: 'cuenta', label: 'Cuenta', paginas: [{ permiso: 'usuarios' }] },
  { id: 'herramientas', label: 'Herramientas', paginas: [{ permiso: 'asistente_ia' }, { permiso: 'detalles_desarrollador' }] },
];

/** Página a la que pertenece cada permiso interno. */
export const PERMISO_PADRE: Partial<Record<Permiso, Permiso>> = Object.fromEntries(
  PERMISO_AREAS.flatMap(area => area.paginas.flatMap(pagina => (pagina.internos ?? []).map(interno => [interno.permiso, pagina.permiso]))),
);
