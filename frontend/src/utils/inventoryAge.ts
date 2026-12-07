/** Fecha de hoy (YYYY-MM-DD) en hora de Honduras. */
export function todayInHonduras(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Antigüedad legible desde la fecha de producción:
 * menos de 28 días → semanas (1–4), menos de 365 → meses (1–11), luego años.
 * `order` crece con la antigüedad para ordenar las filas.
 */
export function inventoryAge(fechaProduccion: string, today: string): { label: string; order: number } {
  const produced = Date.parse(`${fechaProduccion.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(produced)) return { label: 'Sin fecha', order: -1 };
  const days = Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - produced) / 86_400_000));
  if (days < 28) {
    const weeks = Math.floor(days / 7) + 1;
    return { label: `${weeks} ${weeks === 1 ? 'semana' : 'semanas'}`, order: weeks };
  }
  if (days < 365) {
    const months = Math.min(11, Math.max(1, Math.floor(days / 30)));
    return { label: `${months} ${months === 1 ? 'mes' : 'meses'}`, order: 10 + months };
  }
  const years = Math.floor(days / 365);
  return { label: `${years} ${years === 1 ? 'año' : 'años'}`, order: 100 + years };
}
