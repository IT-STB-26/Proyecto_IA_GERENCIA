import dayjs from 'dayjs';
import { DashboardEndpoint, DataRow } from '../types';
import { useFilters } from '../context/FiltersContext';
import { getDateFilterError } from '../utils/dateFilters';
import { useWidgetData } from './useDashboardData';
import type { KpiComparison } from '../components/charts/KpiCards';

/** Mismo rango seleccionado, desplazado un mes calendario hacia atrás, como IQF. */
export function usePreviousMonthComparison(
  endpoint: DashboardEndpoint,
  valueField = 'libras',
  include: (row: DataRow) => boolean = () => true,
): KpiComparison | undefined {
  const { filters } = useFilters();
  const valid = !getDateFilterError(filters);
  const start = dayjs(filters.fechaInicial).subtract(1, 'month');
  const end = dayjs(filters.fechaFinal).subtract(1, 'month');
  const previous = useWidgetData(endpoint, {
    fechaInicial: start.format('YYYY-MM-DD'), fechaFinal: end.format('YYYY-MM-DD'),
  }, valid);
  if (!valid) return undefined;
  return {
    label: 'Total mes anterior',
    period: `${start.format('DD/MM/YYYY')} – ${end.format('DD/MM/YYYY')}`,
    value: previous.data ? previous.data.filter(include).reduce((sum, row) => {
      const value = Number(row[valueField] ?? 0);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0) : previous.isError ? 'No se pudo cargar' : 'Cargando…',
  };
}
