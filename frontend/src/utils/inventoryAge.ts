/** Fecha de hoy (YYYY-MM-DD) en hora de Honduras. */
export function todayInHonduras(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Antigüedad legible a partir de días:
 * menos de 28 días → semanas (1–4), menos de 365 → meses (1–11), luego años.
 * `order` crece con la antigüedad para ordenar las filas.
 */
export function ageFromDays(days: number): { label: string; order: number } {
  const value = Math.max(0, Math.floor(days));
  if (value < 28) {
    const weeks = Math.floor(value / 7) + 1;
    return { label: `${weeks} ${weeks === 1 ? 'semana' : 'semanas'}`, order: weeks };
  }
  if (value < 365) {
    const months = Math.min(11, Math.max(1, Math.floor(value / 30)));
    return { label: `${months} ${months === 1 ? 'mes' : 'meses'}`, order: 10 + months };
  }
  const years = Math.floor(value / 365);
  return { label: `${years} ${years === 1 ? 'año' : 'años'}`, order: 100 + years };
}

/** Días desde la fecha de producción hasta hoy; null si la fecha no es válida. */
export function ageDays(fechaProduccion: string, today: string): number | null {
  const produced = Date.parse(`${fechaProduccion.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(produced)) return null;
  return Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - produced) / 86_400_000));
}

export function inventoryAge(fechaProduccion: string, today: string): { label: string; order: number; days: number | null } {
  const days = ageDays(fechaProduccion, today);
  return days === null ? { label: 'Sin fecha', order: -1, days } : { ...ageFromDays(days), days };
}

/** Ordena estilos según el orden manual; los que no estén van al final en orden alfabético. */
export function sortStyles(styles: Iterable<string>, order: string[]): string[] {
  const position = new Map(order.map((style, index) => [style, index]));
  return Array.from(new Set(styles)).sort((a, b) => (position.get(a) ?? Infinity) - (position.get(b) ?? Infinity) || a.localeCompare(b, 'es'));
}
