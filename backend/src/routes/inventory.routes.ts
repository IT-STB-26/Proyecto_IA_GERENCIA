import { requirePermission } from '../middleware/sessionAuth';
import { getPtClientCategories, savePtClientCategories, getPtStyleOrder, savePtStyleOrder, PT_CLIENT_CATEGORIES, PtClientCategory } from '../services/shared-config.service';
import { nextShippingCode } from '../utils/shippingCode';
import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { getInventory } from '../services/inventory.service';
import {
  getInventoryPreferences,
  InventoryPreferences,
  saveInventoryPreferences,
} from '../services/inventory-preferences.service';

import { planPreload, LoadLine, ITEM_FIELDS } from '../services/preload-planner';
import { listPreloads, savePreload, getPreload, updatePreload, listLoadEdits, deletePreload, getLatestClientPreload } from '../services/preload.service';

import { buildLoadReport, exportLoadReport } from '../services/load-report';
import { buildPreloadTraceability } from '../services/preload-traceability';

import { editCandidates, additionalEditCandidates, applyLoadEdit, completePreload, syncPreloadLots } from '../services/load-edit';

import { subtractLoad } from '../services/load-remainder';

const router = Router();
router.use('/preloads', requirePermission('cargas'));
const DIMENSIONS = new Set([
  'nombreCliente', 'nombreClientePrincipal', 'noOrdenCompra', 'codigoExterno',
  'fechaProduccion', 'codigoItem', 'estiloFinal', 'nombreItem', 'marca', 'talla',
  'empaque', 'tipoItem', 'disponibilidad',
]);

function parsePreferences(value: unknown): InventoryPreferences | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (!Array.isArray(input.rowFields) || input.rowFields.length === 0) return null;
  if (!input.rowFields.every((field) => typeof field === 'string' && DIMENSIONS.has(field))) return null;
  if (new Set(input.rowFields).size !== input.rowFields.length) return null;
  if (!input.filters || typeof input.filters !== 'object' || Array.isArray(input.filters)) return null;

  const filters: Record<string, string[]> = {};
  for (const [field, values] of Object.entries(input.filters)) {
    if (!DIMENSIONS.has(field) || !Array.isArray(values) || values.length > 500) return null;
    if (!values.every((item) => typeof item === 'string' && item.length <= 500)) return null;
    filters[field] = Array.from(new Set(values));
  }
  if (input.weightUnit !== undefined && input.weightUnit !== 'kg' && input.weightUnit !== 'lbs') return null;
  if (input.filterVersion !== undefined && input.filterVersion !== 2) return null;
  return { rowFields: input.rowFields as string[], filters, weightUnit: input.weightUnit === 'lbs' ? 'lbs' : 'kg',
    ...(input.filterVersion === 2 ? { filterVersion: 2 as const } : {}) };
}

router.get('/', requirePermission('inventario'), asyncHandler(async (_req, res) => {
  res.json({ items: await getInventory() });
}));

// Inventario PT: mismas existencias, sin excluir producciones sin orden de compra.
router.get('/pt', requirePermission('inventario_pt'), asyncHandler(async (_req, res) => {
  const [items, categories, styleOrder] = await Promise.all([getInventory({ includeWithoutOrder: true }), getPtClientCategories(), getPtStyleOrder()]);
  res.json({ items, categories, styleOrder });
}));

router.put('/pt/style-order', requirePermission('ordenar_estilos_inventario'), asyncHandler(async (req, res) => {
  const order: unknown = req.body?.order;
  if (!Array.isArray(order) || order.length > 500 || !order.every(style => typeof style === 'string' && style.trim() && style.length <= 500) || new Set(order).size !== order.length) {
    res.status(400).json({ error: 'El orden de estilos no es válido.' }); return;
  }
  await savePtStyleOrder(order);
  res.json({ order });
}));

router.put('/pt/categories', requirePermission('categorizar_clientes_pt'), asyncHandler(async (req, res) => {
  const input = req.body?.categories;
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 5000) {
    res.status(400).json({ error: 'Las categorías de clientes no son válidas.' }); return;
  }
  const categories: Record<string, PtClientCategory> = {};
  for (const [client, category] of Object.entries(input)) {
    if (!client.trim() || client.length > 500 || !(PT_CLIENT_CATEGORIES as readonly unknown[]).includes(category)) {
      res.status(400).json({ error: 'Las categorías de clientes no son válidas.' }); return;
    }
    categories[client] = category as PtClientCategory;
  }
  await savePtClientCategories(categories);
  res.json({ categories });
}));

router.get('/preferences', requirePermission('inventario'), asyncHandler(async (_req, res) => {
  const preferences = await getInventoryPreferences(res.locals.authUser.id);
  res.json({ preferences });
}));

router.put('/preferences', requirePermission('inventario'), asyncHandler(async (req, res) => {
  const preferences = parsePreferences(req.body);
  if (!preferences) {
    res.status(400).json({ error: 'Las preferencias de inventario no son válidas.' });
    return;
  }
  await saveInventoryPreferences(res.locals.authUser.id, preferences);
  res.json({ message: 'Preferencias de inventario guardadas.', preferences });
}));

function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function validItemKey(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 5000) return false;
  try {
    const fields = JSON.parse(value);
    return Array.isArray(fields) && fields.length === ITEM_FIELDS.length && fields.every(field => typeof field === 'string' && field.length <= 500);
  } catch { return false; }
}

router.get('/preloads', asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  if ((from !== undefined && !validDate(from)) || (to !== undefined && !validDate(to)) || (typeof from === 'string' && typeof to === 'string' && from > to)) {
    res.status(400).json({ error: 'El rango de fechas de las cargas no es válido.' });
    return;
  }
  res.json({ requests: await listPreloads(from as string | undefined, to as string | undefined) });
}));

router.get('/preloads/next-shipping-code', asyncHandler(async (req, res) => {
  const client = req.query.client;
  if (typeof client !== 'string' || !client.trim() || client.length > 500) {
    res.status(400).json({ error: 'Selecciona un cliente válido.' }); return;
  }
  const load = await getLatestClientPreload(client);
  if (!load || typeof load.notes !== 'string' || !load.notes.trim()) {
    res.status(404).json({ error: 'Este cliente no tiene un Código Embarque anterior. Ingresa el código manualmente.' }); return;
  }
  const code = nextShippingCode(load.notes);
  if (!code) {
    res.status(422).json({ error: 'El último Código Embarque no tiene un correlativo numérico válido. Ingresa el código manualmente.' }); return;
  }
  res.json({ previous: load.notes.trim(), code });
}));

router.get('/preloads/latest-client', asyncHandler(async (req, res) => {
  const client = req.query.client;
  if (typeof client !== 'string' || !client.trim() || client.length > 500) {
    res.status(400).json({ error: 'Selecciona un cliente válido.' }); return;
  }
  const load = await getLatestClientPreload(client);
  if (!load) { res.status(404).json({ error: 'Este cliente no tiene cargas guardadas.' }); return; }
  res.json({ load: { id: load.id, revision: load.revision }, items: subtractLoad(await getInventory(), load.items, client) });
}));

router.get('/preloads/:id/edit', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) { res.status(400).json({ error: 'Carga no válida.' }); return; }
  const load = await getPreload(id);
  if (!load) { res.status(404).json({ error: 'Carga no encontrada.' }); return; }
  const inventory = await getInventory();
  res.json({ revision: load.revision, groups: editCandidates(load.items, inventory), additionalGroups: additionalEditCandidates(load.items, inventory), edits: await listLoadEdits(id) });
}));

router.post('/preloads/:id/refresh', asyncHandler(async (req, res) => {
  const id = Number(req.params.id), revision = req.body?.revision;
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !Number.isSafeInteger(revision) || revision <= 0) {
    res.status(400).json({ error: 'La precarga o su revisión no es válida.' }); return;
  }
  const load = await getPreload(id);
  if (!load) { res.status(404).json({ error: 'Precarga no encontrada.' }); return; }
  if (load.revision !== revision) { res.status(409).json({ error: 'La precarga cambió. Actualiza el historial y vuelve a intentarlo.' }); return; }
  const inventory = await getInventory();
  const synced = syncPreloadLots(load.items, inventory);
  const items = completePreload(synced.items, inventory);
  const before = load.items.reduce((sum: number, item: import('../services/preload-planner').PlannedItem) => sum + item.allocations.reduce((total, lot) => total + lot.cantidadSerial, 0), 0);
  const added = items.reduce((sum, item) => sum + item.assigned, 0) - before;
  const updated = synced.changed;
  if (!added && !updated) { res.json({ added: 0, updated: 0, revision }); return; }
  const reason = ['Actualizar precarga:', updated ? `datos actualizados en ${updated} producción(es)` : '', updated && added ? 'y' : '', added ? 'completar faltantes con inventario disponible' : ''].filter(Boolean).join(' ');
  const next = await updatePreload(id, revision, res.locals.authUser.id, reason, { notes: load.notes, filters: load.filters, items });
  if (!next) { res.status(409).json({ error: 'La precarga cambió. Actualiza el historial y vuelve a intentarlo.' }); return; }
  res.json({ added, updated, revision: next });
}));

router.put('/preloads/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { revision, lines, reason, notes } = req.body ?? {};
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !Number.isSafeInteger(revision) || revision <= 0 || typeof reason !== 'string' || !reason.trim() || reason.length > 2000 || typeof notes !== 'string' || !notes.trim() || notes.length > 2000) {
    res.status(400).json({ error: 'Revisa el motivo, el Código Embarque obligatorio y los datos de la carga.' }); return;
  }
  const load = await getPreload(id);
  if (!load) { res.status(404).json({ error: 'Carga no encontrada.' }); return; }
  if (load.revision !== revision) { res.status(409).json({ error: 'Otra persona modificó esta carga. Cierra y vuelve a abrir la edición.' }); return; }
  const items = applyLoadEdit(load.items, await getInventory(), lines);
  const next = await updatePreload(id, revision, res.locals.authUser.id, reason.trim(), { notes: notes.trim(), filters: load.filters, items });
  if (!next) { res.status(409).json({ error: 'Otra persona modificó esta carga. Cierra y vuelve a abrir la edición.' }); return; }
  res.json({ revision: next });
}));

router.delete('/preloads/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id), revision = req.body?.revision;
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !Number.isSafeInteger(revision) || revision <= 0) {
    res.status(400).json({ error: 'La carga o su revisión no es válida.' }); return;
  }
  if (!await getPreload(id)) { res.status(404).json({ error: 'Carga no encontrada.' }); return; }
  if (!await deletePreload(id, revision, res.locals.authUser.id)) {
    res.status(409).json({ error: 'La carga cambió. Actualiza el historial antes de eliminarla.' }); return;
  }
  res.json({ message: 'Carga eliminada. El registro y su historial se conservan.' });
}));

router.get('/preloads/:id/traceability', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) {
    res.status(400).json({ error: 'Carga no válida.' }); return;
  }
  const load = await getPreload(id);
  if (!load) { res.status(404).json({ error: 'Carga no encontrada.' }); return; }
  const buffer = await buildPreloadTraceability(load.items, load.notes);
  if (!buffer) { res.status(404).json({ error: 'La carga no tiene producto asignado para generar trazabilidad.' }); return; }
  const filename = `Trazabilidad_Carga_${id}_${String(load.notes ?? '').replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}));

router.get('/preloads/:id/report', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || (req.query.unit !== undefined && req.query.unit !== 'lbs' && req.query.unit !== 'kg') || (req.query.format !== undefined && req.query.format !== 'pdf')) {
    res.status(400).json({ error: 'La carga o el formato no es válido.' }); return;
  }
  const load = await getPreload(id);
  if (!load) { res.status(404).json({ error: 'Carga no encontrada.' }); return; }
  const report = buildLoadReport(load.items, req.query.unit === 'kg' ? 'kg' : 'lbs');
  if (req.query.format === 'pdf') {
    const buffer = await exportLoadReport(report, id, load.createdAt, load.notes);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="PRECARGA.pdf"; filename*=UTF-8''${encodeURIComponent('PRECARGA' + (load.notes?.trim() ? ' ' + load.notes.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') : '') + '.pdf')}`);
    res.send(Buffer.from(buffer)); return;
  }
  res.json(report);
}));

router.post('/preloads', asyncHandler(async (req, res) => {
  const { lines, filters, notes = '', subtractLoad: deduction } = req.body ?? {};
  if (!Array.isArray(lines) || !lines.length || lines.length > 500
    || lines.some(line => !line || !validItemKey(line.key) || !Number.isSafeInteger(line.quantity) || line.quantity <= 0)
    || new Set(lines.map(line => line.key)).size !== lines.length
    || typeof notes !== 'string' || !notes.trim() || notes.length > 2000
    || !filters || typeof filters !== 'object' || Array.isArray(filters)
    || Object.entries(filters).some(([key, values]) => !DIMENSIONS.has(key) || !Array.isArray(values) || values.length > 500 || values.some(value => typeof value !== 'string' || value.length > 500))) {
    res.status(400).json({ error: 'Revisa el Código Embarque obligatorio, los ítems, cantidades y filtros de la solicitud.' });
    return;
  }
  let inventory = await getInventory();
  if (deduction !== undefined) {
    const client = filters.nombreCliente?.length === 1 ? filters.nombreCliente[0] : null;
    if (!client || !deduction || !Number.isSafeInteger(deduction.id) || !Number.isSafeInteger(deduction.revision)) {
      res.status(400).json({ error: 'La carga a rebajar no es válida.' }); return;
    }
    const latest = await getLatestClientPreload(client);
    if (!latest || latest.id !== deduction.id || latest.revision !== deduction.revision) {
      res.status(409).json({ error: 'La última carga del cliente cambió. Vuelve a aplicar la rebaja.' }); return;
    }
    inventory = subtractLoad(inventory, latest.items, client);
  }
  const items = planPreload(inventory, filters, lines as LoadLine[]);
  res.status(201).json({ request: await savePreload(res.locals.authUser.id, { notes: notes.trim(), filters, items }) });
}));

export default router;
