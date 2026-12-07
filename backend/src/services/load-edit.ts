import { hasPurchaseOrder } from '../utils/purchaseOrder';
import { InventoryItem } from './inventory.service';
import { PlannedItem, itemKey } from './preload-planner';
import { ApiError } from '../middleware/errorHandler';

export const lotKey = (item: InventoryItem) => JSON.stringify([itemKey(item), item.noOrdenCompra, item.fechaProduccion, item.codigoExterno, item.nombreFinca ?? '', item.laguna ?? '', item.color ?? '', item.codigoProduccion ?? '']);
export interface EditLine { key: string; requested: number; excludedLots?: string[]; allocations: { key: string; quantity: number }[] }
export interface EditableLot { key: string; item: InventoryItem; current: number; assigned: number; maximum: number }
function grouped(items: InventoryItem[]) {
  const result = new Map<string, InventoryItem>();
  for (const item of items) {
    const key = lotKey(item); const old = result.get(key);
    result.set(key, old ? { ...old, cantidadSerial: old.cantidadSerial + item.cantidadSerial, pesoKilos: old.pesoKilos + item.pesoKilos } : { ...item });
  }
  return result;
}
export function editCandidates(saved: PlannedItem[], inventory: InventoryItem[]) {
  const live = grouped(inventory.filter(item => hasPurchaseOrder(item) && item.cantidadSerial > 0 && Number.isFinite(item.pesoKilos) && item.pesoKilos >= 0));
  return saved.map(group => {
    const stock = inventory.filter(item => hasPurchaseOrder(item) && itemKey(item) === group.key && item.cantidadSerial > 0);
    const inventoryTotal = stock.reduce((sum, item) => sum + item.cantidadSerial, 0);
    const previous = grouped(group.allocations.filter(hasPurchaseOrder));
    const keys = new Set([...previous.keys(), ...[...live].filter(([, item]) => itemKey(item) === group.key).map(([key]) => key)]);
    const lots: EditableLot[] = [...keys].map(key => {
      const current = live.get(key); const old = previous.get(key);
      return { key, item: current ?? old!, current: current?.cantidadSerial ?? 0, assigned: old?.cantidadSerial ?? 0, maximum: Math.max(current?.cantidadSerial ?? 0, old?.cantidadSerial ?? 0) };
    }).sort((a, b) => Number(!!a.item.parcial) - Number(!!b.item.parcial) || a.item.fechaProduccion.localeCompare(b.item.fechaProduccion) || a.item.noOrdenCompra.localeCompare(b.item.noOrdenCompra));
    return { key: group.key, item: group.item, inventoryTotal, requested: group.requested, excludedLots: group.excludedLots ?? [], lots };
  });
}
/** Nuevos ítems con existencia y orden, conservando el cliente de la carga. */
export function additionalEditCandidates(saved: PlannedItem[], inventory: InventoryItem[]) {
  const clients = new Set(saved.map(group => JSON.stringify([group.item.nombreClientePrincipal, group.item.nombreCliente])));
  const known = new Set(saved.map(group => group.key));
  const seeds = new Map<string, PlannedItem>();
  for (const item of inventory) {
    const key = itemKey(item);
    if (known.has(key) || seeds.has(key) || !clients.has(JSON.stringify([item.nombreClientePrincipal, item.nombreCliente]))
      || !hasPurchaseOrder(item) || item.cantidadSerial <= 0 || !Number.isFinite(item.pesoKilos) || item.pesoKilos < 0) continue;
    seeds.set(key, { key, item, requested: 0, assigned: 0, missing: 0, pesoKilos: 0, allocations: [] });
  }
  return editCandidates([...seeds.values()], inventory)
    .sort((a,b) => a.item.nombreItem.localeCompare(b.item.nombreItem, 'es') || a.item.codigoItem.localeCompare(b.item.codigoItem));
}
export function applyLoadEdit(saved: PlannedItem[], inventory: InventoryItem[], lines: EditLine[]): PlannedItem[] {
  if (!Array.isArray(lines) || lines.length < saved.length || lines.length > Math.max(500, saved.length) || new Set(lines.map(line => line?.key)).size !== lines.length || saved.some(group => !lines.some(line => line?.key === group.key))) throw new ApiError(400, 'Revisa los ítems de la carga.');
  const savedKeys = new Set(saved.map(group => group.key));
  const newKeys = lines.filter(line => !savedKeys.has(line?.key));
  const available = new Map((newKeys.length ? additionalEditCandidates(saved, inventory) : []).map(group => [group.key, group]));
  const additions: PlannedItem[] = newKeys.map(line => {
    const candidate = available.get(line?.key);
    if (!candidate) throw new ApiError(409, 'El ítem nuevo ya no tiene existencia disponible o no corresponde al cliente de la carga. Actualiza las existencias.');
    if (!Number.isSafeInteger(line.requested) || line.requested <= 0) throw new ApiError(400, 'Los ítems nuevos deben tener una cantidad solicitada entera mayor que cero.');
    return { key: candidate.key, item: candidate.item, requested: 0, assigned: 0, missing: 0, pesoKilos: 0, allocations: [] };
  });
  const allGroups = [...saved, ...additions];
  const candidates = editCandidates(allGroups, inventory);
  return allGroups.map(group => {
    const line = lines.find(entry => entry?.key === group.key);
    if (!line || !Number.isSafeInteger(line.requested) || line.requested < 0 || !Array.isArray(line.allocations) || line.allocations.length > 5000 || new Set(line.allocations.map(entry => entry?.key)).size !== line.allocations.length) throw new ApiError(400, 'Revisa las cantidades solicitadas y las producciones.');
    const excluded = line.excludedLots ?? [];
    if (!Array.isArray(excluded) || excluded.length > 5000 || excluded.some(key => typeof key !== 'string' || key.length > 10000)) throw new ApiError(400, 'Las producciones excluidas no son válidas.');
    const lots = new Map(candidates.find(entry => entry.key === group.key)!.lots.map(lot => [lot.key, lot]));
    const previous = grouped(group.allocations.filter(hasPurchaseOrder));
    const allocations: InventoryItem[] = [];
    for (const choice of line.allocations) {
      if (!choice || typeof choice.key !== 'string' || !Number.isSafeInteger(choice.quantity) || choice.quantity < 0) throw new ApiError(400, 'Las cantidades deben ser enteros positivos o cero.');
      if (!choice.quantity) continue;
      const lot = lots.get(choice.key);
      if (!lot || choice.quantity > lot.maximum) throw new ApiError(409, 'La existencia de una producción cambió. Actualiza las existencias y revisa la carga.');
      const old = previous.get(choice.key);
      const kept = Math.min(choice.quantity, old?.cantidadSerial ?? 0);
      const added = choice.quantity - kept;
      const weight = (old && old.cantidadSerial ? old.pesoKilos * kept / old.cantidadSerial : 0) + (added ? lot.item.pesoKilos * added / lot.item.cantidadSerial : 0);
      allocations.push({ ...lot.item, availableSerial: Math.max(choice.quantity, old?.availableSerial ?? lot.current), cantidadSerial: choice.quantity, pesoKilos: weight });
    }
    const assigned = allocations.reduce((sum, item) => sum + item.cantidadSerial, 0);
    if (assigned > line.requested) throw new ApiError(400, `La cantidad asignada supera lo solicitado para ${group.item.nombreItem}.`);
    allocations.sort((a, b) => a.fechaProduccion.localeCompare(b.fechaProduccion) || a.noOrdenCompra.localeCompare(b.noOrdenCompra));
    return { ...group, initialStock: [...lots.values()].map(lot => {
      const original = group.initialStock?.filter(item => lotKey(item) === lot.key).reduce((sum, item) => sum + item.cantidadSerial, 0);
      return { ...lot.item, cantidadSerial: Math.max(original ?? 0, lot.current, previous.get(lot.key)?.availableSerial ?? 0) };
    }), excludedLots: [...new Set(excluded)], requested: line.requested, assigned, missing: line.requested - assigned, pesoKilos: allocations.reduce((sum, item) => sum + item.pesoKilos, 0), allocations };
  });
}

/** Keep saved allocations and fill only the outstanding target with current stock. */
export function completePreload(saved: PlannedItem[], inventory: InventoryItem[]): PlannedItem[] {
  const lines = editCandidates(saved, inventory).map(group => {
    let remaining = Math.max(0, group.requested - group.lots.reduce((sum, lot) => sum + lot.assigned, 0));
    const allocations = group.lots.map(lot => {
      const added = group.excludedLots.includes(lot.key) ? 0 : Math.min(remaining, Math.max(0, lot.current - lot.assigned));
      remaining -= added;
      return { key: lot.key, quantity: lot.assigned + added };
    }).filter(lot => lot.quantity > 0);
    return { key: group.key, requested: group.requested, excludedLots: group.excludedLots, allocations };
  });
  return applyLoadEdit(saved, inventory, lines);
}

/** Datos de la producción que pueden cambiar en origen sin cambiar la producción (OrdenProduccion). */
const SYNC_FIELDS = ['noOrdenCompra', 'codigoExterno', 'fechaProduccion', 'nombreFinca', 'laguna', 'color', 'disponibilidad'] as const;
const productionKey = (item: InventoryItem) => item.codigoProduccion?.trim() ? JSON.stringify([itemKey(item), item.codigoProduccion.trim()]) : null;

/**
 * Actualiza en la carga guardada los datos de cada producción (orden de compra, código externo,
 * fecha, finca, laguna, color y disponibilidad) con los valores actuales del inventario.
 * La producción se reconoce por ítem + código de producción; las cantidades y pesos se conservan.
 */
export function syncPreloadLots(saved: PlannedItem[], inventory: InventoryItem[]): { items: PlannedItem[]; changed: number } {
  const live = new Map<string, InventoryItem | null>();
  for (const item of inventory) {
    const key = productionKey(item);
    if (!key || !hasPurchaseOrder(item)) continue;
    const old = live.get(key);
    // Si la misma producción aparece con datos distintos no se puede elegir con seguridad.
    live.set(key, old === undefined || (old && lotKey(old) === lotKey(item) && old.disponibilidad === item.disponibilidad) ? item : null);
  }
  const changedLots = new Set<string>();
  const renamed = new Map<string, string>();
  const sync = (item: InventoryItem): InventoryItem => {
    const key = productionKey(item);
    const current = key ? live.get(key) : undefined;
    if (!current || SYNC_FIELDS.every(field => (item[field] ?? '') === (current[field] ?? ''))) return item;
    const next = { ...item };
    for (const field of SYNC_FIELDS) next[field] = current[field] as string;
    changedLots.add(key!);
    renamed.set(lotKey(item), lotKey(next));
    return next;
  };
  const merge = (rows: InventoryItem[], combine: (a: InventoryItem, b: InventoryItem) => InventoryItem) => {
    const result = new Map<string, InventoryItem>();
    for (const row of rows) { const key = lotKey(row); const old = result.get(key); result.set(key, old ? combine(old, row) : row); }
    return [...result.values()];
  };
  const items = saved.map(group => {
    const allocations = merge(group.allocations.map(sync), (a, b) => ({ ...a, cantidadSerial: a.cantidadSerial + b.cantidadSerial, pesoKilos: a.pesoKilos + b.pesoKilos,
      availableSerial: a.availableSerial === undefined && b.availableSerial === undefined ? undefined : Math.max(a.availableSerial ?? 0, b.availableSerial ?? 0) }))
      .sort((a, b) => a.fechaProduccion.localeCompare(b.fechaProduccion) || a.noOrdenCompra.localeCompare(b.noOrdenCompra));
    const initialStock = group.initialStock && merge(group.initialStock.map(sync), (a, b) => ({ ...a, cantidadSerial: Math.max(a.cantidadSerial, b.cantidadSerial), pesoKilos: Math.max(a.pesoKilos, b.pesoKilos) }));
    const excludedLots = group.excludedLots && [...new Set(group.excludedLots.map(key => renamed.get(key) ?? key))];
    return { ...group, item: sync(group.item), allocations, ...(initialStock ? { initialStock } : {}), ...(excludedLots ? { excludedLots } : {}) };
  });
  return { items, changed: changedLots.size };
}
