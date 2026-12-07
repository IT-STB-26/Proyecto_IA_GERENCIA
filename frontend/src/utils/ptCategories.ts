export const PT_CATEGORIES = ['exportacion', 'rechazo', 'terceros'] as const;
export type PtCategory = (typeof PT_CATEGORIES)[number];
export const PT_CATEGORY_LABELS: Record<PtCategory, string> = { exportacion: 'Exportación', terceros: 'Terceros', rechazo: 'Rechazo' };
