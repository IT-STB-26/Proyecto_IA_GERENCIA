import axios from 'axios';
import { env } from '../config/env';
import { ApiError } from '../middleware/errorHandler';

export interface OrderSummaryAmounts {
  solicitado: number; producido: number; pendiente_producir: number; atrasado: number; pct_atrasado: number;
  libras_hoso: { 'Pequeño': number; Grande: number }; libras_hoso_total: number; aviso: string | null;
}
export interface OrderSummaryLine extends OrderSummaryAmounts { estilo: string; talla: string }
export interface OrderSummaryResponse {
  generado: string | null; actualizado: string | null; fetchedAt: string; pedidos_disponibles: string[]; pedidos: string[];
  clientes: { cliente: string; lineas: OrderSummaryLine[]; total: OrderSummaryAmounts }[]; total_general: OrderSummaryAmounts;
}

export function normalizeOrderSummary(payload: unknown): OrderSummaryResponse {
  const invalid = () => new ApiError(502, 'La API de resumen de órdenes devolvió datos con un formato no válido.');
  const record = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
    return value as Record<string, unknown>;
  };
  const text = (value: unknown): string => { if (typeof value !== 'string' || !value.trim()) throw invalid(); return value.trim(); };
  const number = (value: unknown): number => { if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw invalid(); return value; };
  const strings = (value: unknown): string[] => { if (!Array.isArray(value)) throw invalid(); return value.map(text); };
  const amounts = (value: unknown): OrderSummaryAmounts => {
    const row = record(value), hoso = record(row.libras_hoso);
    return { solicitado: number(row.solicitado), producido: number(row.producido), pendiente_producir: number(row.pendiente_producir),
      atrasado: number(row.atrasado), pct_atrasado: number(row.pct_atrasado),
      libras_hoso: { 'Pequeño': number(hoso['Pequeño']), Grande: number(hoso.Grande) }, libras_hoso_total: number(row.libras_hoso_total),
      aviso: row.aviso == null ? null : text(row.aviso) };
  };
  const body = record(payload);
  if (body.unidad !== 'kilos' || body.libras_hoso_de !== 'pendiente' || !Array.isArray(body.clientes)) throw invalid();
  const timestamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
  return { generado: timestamp(body.generado), actualizado: timestamp(body.actualizado), fetchedAt: new Date().toISOString(),
    pedidos_disponibles: strings(body.pedidos_disponibles), pedidos: strings(body.pedidos),
    clientes: body.clientes.map(value => {
      const client = record(value);
      if (!Array.isArray(client.lineas)) throw invalid();
      return { cliente: text(client.cliente), total: amounts(client.total), lineas: client.lineas.map(value => {
        const row = record(value); return { ...amounts(row), estilo: text(row.estilo), talla: text(row.talla) };
      }) };
    }), total_general: amounts(body.total_general) };
}

export async function getOrderSummary(pedidos: string): Promise<OrderSummaryResponse> {
  if (!env.PURCHASE_ORDERS_API_URL || !env.PURCHASE_ORDERS_API_KEY) throw new ApiError(503, 'La conexión con la API de órdenes no está configurada.');
  const url = new URL('/api/externo/resumen-pedido', env.PURCHASE_ORDERS_API_URL);
  let payload: unknown;
  try {
    const response = await axios.get<unknown>(url.toString(), { params: { pedidos, unidad: 'kg', hoso: 'pendiente' },
      headers: { 'x-api-key': env.PURCHASE_ORDERS_API_KEY, Accept: 'application/json' }, timeout: 15000, maxRedirects: 0, maxContentLength: 5 * 1024 * 1024 });
    payload = response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0)) throw new ApiError(502, 'La API de resumen rechazó la autenticación. Revisa la configuración de la conexión.');
    if (axios.isAxiosError(error) && ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? '')) throw new ApiError(504, 'La API de resumen tardó demasiado en responder. Intenta actualizar.');
    throw new ApiError(502, 'No se pudo consultar el resumen de órdenes. Verifica que el servicio esté disponible e intenta actualizar.');
  }
  return normalizeOrderSummary(payload);
}
