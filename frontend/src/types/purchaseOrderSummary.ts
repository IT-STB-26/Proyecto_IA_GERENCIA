export interface OrderSummaryAmounts {
  solicitado: number; producido: number; pendiente_producir: number; atrasado: number; pct_atrasado: number;
  libras_hoso: { 'Pequeño': number; Grande: number }; libras_hoso_total: number; aviso: string | null;
}
export interface OrderSummaryLine extends OrderSummaryAmounts { estilo: string; talla: string }
export interface OrderSummaryResponse {
  generado: string | null; actualizado: string | null; fetchedAt: string; pedidos_disponibles: string[]; pedidos: string[];
  clientes: { cliente: string; lineas: OrderSummaryLine[]; total: OrderSummaryAmounts }[]; total_general: OrderSummaryAmounts;
}

