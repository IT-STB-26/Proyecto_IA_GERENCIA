import { useFilters } from '../../context/FiltersContext';
import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  CircularProgress,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined';
import InsertChartOutlinedIcon from '@mui/icons-material/InsertChartOutlined';
import { ChartConfig, CompraMpMateriaPrimaRow, DataRow } from '../../types';
import { useWidgetData } from '../../hooks/useDashboardData';
import PivotTable from './PivotTable';
import DynamicChart from './DynamicChart';
import ErrorBoundary from '../ErrorBoundary';

type Dimension = 'proveedor' | 'gramaje';
type ViewMode = 'chart' | 'table';

/**
 * Tarjeta única de "Materia Prima por Proveedor/Talla — Mensual": libras
 * recibidas por año/mes/talla/proveedor, con la selección de proveedores
 * compartida con las tarjetas WSO y Entero. Año calendario enero-diciembre (endpoint
 * `compra-mp-materia-prima`, independiente del filtro de fechas). Antes
 * había dos tarjetas separadas (una fija por proveedor + esta); se
 * fusionaron en una sola porque, con el toggle en "Proveedor", mostraban
 * exactamente los mismos datos.
 *
 * A diferencia de los demás widgets, no usa <ChartWidget /> porque necesita
 * filtrar y re-agregar los datos en el navegador antes de graficar (el
 * filtro de proveedores debe aplicar tanto agrupando por proveedor como
 * por talla) — renderiza PivotTable/DynamicChart directamente, igual que
 * hace ChartWidget internamente.
 */
export default function MateriaPrimaProveedorWidget({ hidden, height }: { hidden: Set<string>; height?: number }) {
  const { data, isLoading, isError, error } = useWidgetData('compra-mp-materia-prima');
  const rows = (data ?? []) as CompraMpMateriaPrimaRow[];

  const [dimension, setDimension] = useState<Dimension>('proveedor');
  const { showCharts } = useFilters();
  const [preferredView, setView] = useState<ViewMode>('chart');
  const view = showCharts ? preferredView : 'table';

  /** Filas visibles, re-agregadas a { periodo, serie, libras } — una fila
   *  por (mes, serie) para que PivotTable / DynamicChart puedan pivotear. */
  const chartRows: DataRow[] = useMemo(() => {
    const map = new Map<string, { periodo: string; serie: string; libras: number }>();
    const year = new Date().getFullYear();
    const yearPrefix = `${year}-`;
    for (const r of rows) {
      if (hidden.has(r.proveedor) || !r.mes.startsWith(yearPrefix)) continue;
      const serie = dimension === 'proveedor' ? r.proveedor : r.gramaje;
      const key = `${r.mes}|${serie}`;
      const acc = map.get(key) ?? { periodo: r.mes, serie, libras: 0 };
      acc.libras += r.libras;
      map.set(key, acc);
    }
    const series = Array.from(new Set(Array.from(map.values()).map((row) => row.serie)));
    for (let month = 1; month <= 12; month += 1) {
      const periodo = `${year}-${String(month).padStart(2, '0')}`;
      for (const serie of series) {
        const key = `${periodo}|${serie}`;
        if (!map.has(key)) map.set(key, { periodo, serie, libras: 0 });
      }
    }
    return Array.from(map.values()).map((c) => ({ ...c, libras: Number(c.libras.toFixed(2)) }));
  }, [rows, hidden, dimension]);

  const dimensionLabel = dimension === 'proveedor' ? 'Proveedor' : 'Talla';
  const baseConfig: ChartConfig = {
    id: 'compra-mp-materia-prima',
    type: view === 'table' ? 'table' : 'column',
    title: `Materia Prima por ${dimensionLabel} — Mensual`,
    subtitle: `Enero a diciembre ${new Date().getFullYear()} · libras WSO por mes y ${dimensionLabel.toLowerCase()} · fuente: AV_MateriaPrima`,
    endpoint: 'compra-mp-materia-prima',
    xField: 'periodo',
    xLabel: 'Mes',
    stickyFirstColumn: true,
    yField: 'libras',
    seriesField: 'serie',
    totalAggregation: 'sum',
    showShareRow: true,
    valueFormat: 'number',
    unitLabel: 'lbs WSO',
    // La tarjeta también contiene título y controles: reservarles espacio
    // evita que ApexCharts dibuje el eje X fuera del borde inferior.
    height: height ? Math.max(height - 100, 240) : undefined,
    colorByLabel: true,
    monthAbbreviationAxis: true,
  };

  return (
    <Card sx={{ height: { xs: 'auto', md: '100%' }, minHeight: 0 }}>
      <CardContent sx={{ height: { xs: 'auto', md: '100%' }, display: 'flex', flexDirection: 'column', p: '14px !important' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }} spacing={{ xs: 1, sm: 1.5 }} mb={1}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" fontWeight={800} lineHeight={1.2} sx={{ fontSize: { xs: 15, sm: 14 } }}>
              {baseConfig.title}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3 }}>
              {baseConfig.subtitle}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent={{ xs: 'flex-end', sm: 'initial' }} sx={{ flexShrink: 0, flexWrap: 'wrap', rowGap: 1 }}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={dimension}
              onChange={(_e, next: Dimension | null) => next && setDimension(next)}
              sx={{ '& .MuiToggleButton-root': { px: 1.25, py: 0.5, fontSize: 11, fontWeight: 700, lineHeight: 1 } }}
            >
              <ToggleButton value="proveedor" aria-label="Por proveedor">Proveedor</ToggleButton>
              <ToggleButton value="gramaje" aria-label="Por talla">Talla</ToggleButton>
            </ToggleButtonGroup>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={view}
              onChange={(_e, next: ViewMode | null) => next && setView(next)}
              sx={{ '& .MuiToggleButton-root': { p: 0.75, lineHeight: 1 } }}
            >
              <ToggleButton value="table" aria-label="Vista de tabla">
                <Tooltip title="Tabla"><TableChartOutlinedIcon sx={{ fontSize: 14 }} /></Tooltip>
              </ToggleButton>
              <ToggleButton disabled={!showCharts} value="chart" aria-label="Vista de gráfica">
                <Tooltip title="Gráfica comparativa"><InsertChartOutlinedIcon sx={{ fontSize: 14 }} /></Tooltip>
              </ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Stack>

        {isLoading && (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: height ?? 340 }}>
            <CircularProgress size={32} />
          </Box>
        )}

        {isError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            Error al cargar datos: {error instanceof Error ? error.message : 'desconocido'}
          </Alert>
        )}

        {!isLoading && !isError && chartRows.length === 0 && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {rows.length === 0
              ? `Sin datos de materia prima en ${new Date().getFullYear()}.`
              : 'Ningún proveedor seleccionado — marca al menos uno en “Proveedores” en WSO y Entero.'}
          </Alert>
        )}

        {!isLoading && !isError && chartRows.length > 0 && (
          <ErrorBoundary label="Error al renderizar el widget">
            <Box sx={{ flex: 1, minHeight: 0 }}>
              {view === 'table' ? (
                <PivotTable config={baseConfig} data={chartRows} />
              ) : (
                <DynamicChart config={baseConfig} data={chartRows} />
              )}
            </Box>
          </ErrorBoundary>
        )}
      </CardContent>
    </Card>
  );
}
