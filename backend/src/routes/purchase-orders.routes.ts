import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { requirePermission } from '../middleware/sessionAuth';
import { getPurchaseOrders } from '../services/purchase-orders.service';

import { getOrderSummary } from '../services/purchase-order-summary.service';
import { ApiError } from '../middleware/errorHandler';

const router = Router();
router.get('/', requirePermission('ordenes_compra'), asyncHandler(async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await getPurchaseOrders());
}));
router.get('/summary', requirePermission('resumen_ordenes_compra'), asyncHandler(async (req, res) => {
  const pedidos = req.query.pedidos ?? '2026-Q3Q4,2027-Q1Q2';
  if (typeof pedidos !== 'string' || pedidos.length > 300 || !/^\d{4}-Q[1-4]Q[1-4](,\d{4}-Q[1-4]Q[1-4])*$/.test(pedidos)) {
    throw new ApiError(400, 'Selecciona al menos un período de pedidos válido.');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json(await getOrderSummary(pedidos));
}));
export default router;
