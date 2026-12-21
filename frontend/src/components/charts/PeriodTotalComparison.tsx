import { Alert, Box, LinearProgress, Typography } from '@mui/material';
import { ChartConfig, DashboardEndpoint } from '../../types';
import { useFilters } from '../../context/FiltersContext';
import { useWidgetData } from '../../hooks/useDashboardData';
import { usePreviousMonthComparison } from '../../hooks/usePreviousMonthComparison';
import { getDateFilterError } from '../../utils/dateFilters';
import { formatPeriodo } from '../../utils/format';
import KpiCards from './KpiCards';

export default function PeriodTotalComparison({ endpoint, valueField = 'libras', unitLabel = 'lbs' }: {
  endpoint: DashboardEndpoint; valueField?: string; unitLabel?: string;
}) {
  const { filters } = useFilters();
  const current = useWidgetData(endpoint);
  const comparison = usePreviousMonthComparison(endpoint, valueField);
  const dateError = getDateFilterError(filters);
  const total = (current.data ?? []).reduce((sum, row) => {
    const value = Number(row[valueField] ?? 0);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
  const config: ChartConfig = {
    id: `${endpoint}-comparacion`, type: 'cards', title: 'Comparación mensual', endpoint,
    xField: 'concepto', yField: 'libras', showTotalCard: true, unitLabel, valueFormat: 'number',
  };
  return <Box sx={{ mt: 1, mb: 1 }}>
    <Typography variant="caption" color="text.secondary" display="block" mb={0.75}>
      Comparación del rango seleccionado: {formatPeriodo(filters.fechaInicial)} – {formatPeriodo(filters.fechaFinal)}
    </Typography>
    {dateError ? <Alert severity="warning">{dateError}</Alert>
      : current.isLoading ? <LinearProgress />
      : current.isError ? <Alert severity="error">No se pudo cargar el total del rango seleccionado.</Alert>
      : <KpiCards config={config} data={[{ concepto: 'Acumulado', libras: total }]}
          hiddenLabels={['Acumulado']} comparison={comparison} />}
  </Box>;
}
