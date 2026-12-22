export interface RingPendingItem { codigoItem: string; item: string; libras: number }

export function mergeRingPendingItems(rows: { arosPendientes?: RingPendingItem[] }[]): RingPendingItem[] {
  const items = new Map<string, RingPendingItem>();
  for (const row of rows) for (const item of row.arosPendientes ?? []) {
    const key = JSON.stringify([item.codigoItem, item.item]);
    items.set(key, { ...item, libras: (items.get(key)?.libras ?? 0) + Math.round(item.libras * 10_000) });
  }
  return [...items.values()].map(item => ({ ...item, libras: item.libras / 10_000 }));
}
