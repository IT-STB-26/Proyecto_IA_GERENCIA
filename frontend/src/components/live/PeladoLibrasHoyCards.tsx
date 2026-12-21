import { Box } from '@mui/material';
import PeladoMetaMensual from './PeladoMetaMensual';
import PeladoMetaDiaria from './PeladoMetaDiaria';
import PeladoLibrasPorHora from './PeladoLibrasPorHora';
import type { PeladoLiveQuery } from '../../hooks/useDashboardData';
import { usePreviousMonthComparison } from '../../hooks/usePreviousMonthComparison';
import { useFilters } from '../../context/FiltersContext';
import { ChartConfig, DataRow } from '../../types';
import { formatPeriodo } from '../../utils/format';
import ChartWidget from '../charts/ChartWidget';

/** Acumula cada estilo en todo el rango; el total se calcula una sola vez en KpiCards. */
function totalsByStyle(rows: DataRow[]): DataRow[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const style = String(row.estilo ?? 'Sin estilo');
    const pounds = Number(row.libras ?? 0);
    if (Number.isFinite(pounds)) totals.set(style, (totals.get(style) ?? 0) + pounds);
  }
  const total = Array.from(totals.values()).reduce((sum, pounds) => sum + pounds, 0);
  return Array.from(totals, ([estilo, libras]) => ({
    estilo, libras, porcentaje: total > 0 ? Math.round(libras / total * 10000) / 100 : 0,
  }));
}

export default function PeladoLibrasHoyCards({ canEditGoal, live }: { canEditGoal: boolean; live: PeladoLiveQuery }) {
  const { isLoading, isError } = live;
  const data = live.data?.hoy;
  const { filters } = useFilters();
  const comparison = usePreviousMonthComparison('pelado-por-estilo-dia');
  const config: ChartConfig = {
    id: 'pelado-estilos-rango',
    type: 'cards',
    title: 'Libras Peladas por Estilo',
    subtitle: `Total acumulado · ${formatPeriodo(filters.fechaInicial)} – ${formatPeriodo(filters.fechaFinal)} · turno del filtro`,
    endpoint: 'pelado-por-estilo-dia',
    xField: 'estilo',
    yField: 'libras',
    sort: { field: 'libras', direction: 'desc' },
    showTotalCard: true,
    valueFormat: 'number',
    unitLabel: 'lbs',
  };

  return (
    <Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, gap: 1, mb: 1.5 }}>
        <PeladoMetaMensual canEdit={canEditGoal} />
        <PeladoMetaDiaria hours={data?.horasTrabajadas} canEdit={canEditGoal} total={data?.total ?? 0} loading={isLoading} unavailable={isError || !data} />
      </Box>
      <PeladoLibrasPorHora hoy={isError ? null : data?.librasPorHoraPromedio} hoyLoading={isLoading} />
      <ChartWidget config={config} transform={totalsByStyle} comparison={comparison} />
    </Box>
  );
}
