import type { DataRow } from './index';
export interface WidgetSource {
  data: DataRow[] | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  dataUpdatedAt?: number;
  totals?: { libras: number; hoso: number; costo: number; costoLbCola?: number | null; costoLbEntero?: number | null };
}
