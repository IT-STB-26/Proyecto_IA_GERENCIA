export const PT_CATEGORIES = ['exportacion', 'rechazo', 'terceros'] as const;
export type PtCategory = (typeof PT_CATEGORIES)[number];
export const PT_CATEGORY_LABELS: Record<PtCategory, string> = { exportacion: 'Exportación', terceros: 'Terceros', rechazo: 'Rechazo' };

/** Colores pastel por categoría: fondo de encabezado/tarjeta, fondo suave de celdas, borde y texto. */
export const PT_CATEGORY_COLORS: Record<PtCategory | 'sin', { bg: string; soft: string; border: string; text: string }> = {
  exportacion: { bg: '#DCFCE7', soft: '#F3FDF6', border: '#86EFAC', text: '#166534' },
  rechazo: { bg: '#FEF9C3', soft: '#FFFDEB', border: '#FDE047', text: '#854D0E' },
  terceros: { bg: '#DBEAFE', soft: '#F3F8FF', border: '#93C5FD', text: '#1E40AF' },
  sin: { bg: '#F1F5F9', soft: '#F8FAFC', border: '#CBD5E1', text: '#475569' },
};
