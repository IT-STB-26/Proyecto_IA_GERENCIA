export interface CompraMpFilters { desde: string; hasta: string; proveedor_id?: string; talla?: string; vista?: 'pedido' | 'fecha' }
export interface CompraMpTotals { lbs_wso: number; lbs_hoso: number; monto_usd: number; lbs_hoso_sin_precio: number }
export interface CompraMpMonthlyRow extends CompraMpTotals {
  mes: string; proveedor_id: string; proveedor: string; gramaje: string; talla: string; codigos: number;
  precio_promedio_usd_lb_hoso: number | null; lbs_hoso_precio_compromiso: number; lbs_hoso_precio_factura: number;
}
export interface CompraMpMonthly { generado: string | null; fetchedAt: string; cantidad: number; totales: CompraMpTotals; filas: CompraMpMonthlyRow[] }
export interface CommitmentSize {
  gramaje: string; lbs_acordadas: number; lbs_entregadas_wso: number; lbs_entregadas_hoso: number;
  lbs_pendientes: number; cumplimiento_pct: number; monto_entregado_usd: number;
}
export interface CommitmentGrade {
  gramaje: string; talla: string; lbs_acordadas: number | null; precio_usd: number | null; monto_acordado_usd: number | null;
  lbs_entregadas_wso: number; lbs_entregadas_hoso: number; monto_entregado_usd: number; lbs_pendientes: number | null; ultima_entrega: string | null;
}
export interface CompraMpCommitment {
  id: number; proveedor_id: string; proveedor: string; periodo: string; fecha_inicio: string; fecha_fin: string;
  tamanos: CommitmentSize[]; tallas: CommitmentGrade[];
}
export interface CompraMpCommitments { generado: string | null; fetchedAt: string; vista: 'pedido' | 'fecha'; cantidad: number; compromisos: CompraMpCommitment[] }
export interface AgreedPrice { compromiso_id: number; periodo: string; fecha_inicio: string; fecha_fin: string; precio_usd: number | null; lbs_acordadas: number | null }
export interface CompraMpPrice {
  proveedor_id?: string; proveedor: string; gramaje: string; talla: string; lbs_hoso: number; monto_usd: number;
  precio_promedio_usd: number | null; precio_min_usd: number | null; precio_max_usd: number | null;
  primera_compra: string | null; ultima_compra: string | null; precios_compromiso: AgreedPrice[];
}
export interface CompraMpPrices { generado: string | null; fetchedAt: string; cantidad: number; filas: CompraMpPrice[] }
