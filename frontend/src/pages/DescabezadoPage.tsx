import PeriodTotalComparison from '../components/charts/PeriodTotalComparison';
import { Box, Stack, Paper, Typography } from '@mui/material';
import SetMealOutlinedIcon from '@mui/icons-material/SetMealOutlined';
import ProcessFilters from '../components/filters/ProcessFilters';
import ResumenCards from '../components/live/ResumenCards';
import WidgetDataTable from '../components/charts/WidgetDataTable';
import { useProcesoResumen } from '../hooks/useDashboardData';
import { DescabezadoResumen } from '../types';
import { formatPeriodo, formatValue } from '../utils/format';
const TABLE_H = 440;

export default function DescabezadoPage() {
  const { data, isLoading, isError, error, dataUpdatedAt } =
    useProcesoResumen<DescabezadoResumen>('descabezado-resumen');

  return (
    <Stack
      spacing={1.5}
      sx={{ height: '100%', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', pb: 1.5 }}
    >
      <ProcessFilters
        title="Filtros de descabezado"
        hint="Los contadores muestran el día, semana y mes en curso; la tabla cambia entre día, semana y mes, como en recepción."
        hideTurno
      />

      <ResumenCards
        title="Descabezado — Hoy"
        icon={<SetMealOutlinedIcon color="primary" sx={{ fontSize: 16 }} />}
        isLoading={isLoading}
        isError={isError}
        errorText={error instanceof Error ? error.message : undefined}
        periodoLabel={data ? formatPeriodo(data.dia) : undefined}
        updatedAt={dataUpdatedAt}
        emptyText="Sin descabezado registrado hoy."
        metrics={[
          {
            label: 'Personas descabezando hoy',
            value: data?.personasDia ?? 0,
            unit: 'personas',
          },
          {
            label: 'Libras descabezadas hoy',
            value: data?.librasColaDia ?? 0,
            unit: 'lbs WSO',
            tone: 'good',
          },
          {
            label: 'Libras descabezadas semana',
            value: data?.librasEnterasSemana ?? 0,
            unit: 'lbs HOSO',
          },
          {
            label: 'Libras descabezadas mes',
            value: data?.librasEnterasMes ?? 0,
            unit: 'lbs HOSO',
          },
          {
            label: 'Libras promedio por hora',
            value: data?.librasPromedioPorHora ?? 0,
            unit: 'lbs/h',
            format: 'decimal',
          },
        ]}
      />

      {data?.salas.map(sala => (
        <Paper key={sala.sala} variant="outlined" sx={{ p: 2 }}>
          <Typography fontWeight={800} mb={1}>{sala.sala} · Hoy</Typography>
          <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
            <Typography>{formatValue(sala.personasActivas)} personas</Typography>
            <Typography>{formatValue(sala.librasPeladasHoy)} lbs registradas</Typography>
            <Typography>{formatValue(sala.librasPorHora)} lbs/h</Typography>
            <Typography>{formatValue(sala.horasTrabajadas, 'decimal')} horas trabajadas</Typography>
          </Stack>
        </Paper>
      ))}

      <Box sx={{ flexShrink: 0 }}>
        <Typography variant="subtitle2" fontWeight={800}>Libras Descabezadas — Comparación mensual</Typography>
        <PeriodTotalComparison endpoint="descabezado-por-dia" valueField="total" unitLabel="lbs HOSO" />
        <WidgetDataTable
          title="Libras Descabezadas"
          subtitle="Día y semana: rango seleccionado · mes: año seleccionado · personas sin repetir por período"
          icon={<SetMealOutlinedIcon color="primary" sx={{ fontSize: 16 }} />}
          endpoint="descabezado-por-dia"
          periodGrouping
          stickyFirstColumn
          groupByKey="fecha"
          defaultSortKey="fecha"
          maxHeight={TABLE_H}
          stickySummary
          columns={[
            { key: 'fecha', label: 'Fecha', format: 'periodo' },
            { key: 'personas', label: 'Personas', align: 'center', format: 'number', distinctByKey: 'personaIds', total: 'sum', average: true },
            { key: 'cola', label: 'Cola', align: 'center', format: 'number', total: 'sum', average: true },
            { key: 'cabezas', label: 'Cabezas', align: 'center', format: 'number', total: 'sum', average: true },
            { key: 'librasPorHora', label: 'Libras por hora', align: 'center', format: 'decimal', total: { ratio: ['cabezas', 'horas'] }, average: true },
            { key: 'total', label: 'Total', align: 'center', format: 'number', total: 'sum', average: true },
          ]}
        />
      </Box>
    </Stack>
  );
}
