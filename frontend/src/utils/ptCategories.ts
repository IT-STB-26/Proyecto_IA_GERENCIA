export const PT_CATEGORIES = ['exportacion', 'terceros', 'rechazo'] as const;
export type PtCategory = (typeof PT_CATEGORIES)[number];
export const PT_CATEGORY_LABELS: Record<PtCategory, string> = { exportacion: 'Exportación', terceros: 'Terceros', rechazo: 'Rechazo' };
