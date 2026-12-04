import { compraMpMonthlyCosts } from '../../utils/compraMpGerencia';
import type { WidgetSource } from '../../types/widgetSource';
import { useFilters } from '../../context/FiltersContext';
import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  CircularProgress,
  Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined';
import InsertChartOutlinedIcon from '@mui/icons-material/InsertChartOutlined';
import { formatValue } from '../../utils/format';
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
export default function MateriaPrimaProveedorWidget({ hidden, height, source, costMode = false }: { hidden: Set<string>; height?: number; source?: WidgetSource; costMode?: boolean }) {
  const sqlQuery = useWidgetData('compra-mp-materia-prima', undefined, !source);
  const { data, isLoading, isError, error } = source ?? sqlQuery;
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

  const costTotals = useMemo(() => source && data ? compraMpMonthlyCosts(data, hidden, dimension, new Date().getFullYear()) : null, [source, data, hidden, dimension]);
  const costColumns = costTotals ? Object.keys(costTotals.values).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })) : [];
  const costFooter = costTotals ? { label: 'Total costos USD', values: costTotals.values, total: source?.totals?.costo ?? costTotals.total, format: 'currency' as const } : null;
  const dimensionLabel = dimension === 'proveedor' ? 'Proveedor' : 'Talla';
  const baseConfig: ChartConfig = {
    id: 'compra-mp-materia-prima',
    type: view === 'table' ? 'table' : 'column',
    title: `${costMode ? 'Costo de Materia Prima' : 'Materia Prima'} por ${dimensionLabel} — Mensual`,
    subtitle: `Enero a diciembre ${new Date().getFullYear()} · ${costMode ? 'costos USD' : 'libras WSO'} por mes y ${dimensionLabel.toLowerCase()} · fuente: ${source ? 'API de compras' : 'AV_MateriaPrima'}`,
    endpoint: source ? 'compra-mp-gerencia/mensual' : 'compra-mp-materia-prima',
    xField: 'periodo',
    xLabel: 'Mes',
    stickyFirstColumn: true,
    yField: 'libras',
    seriesField: 'serie',
    totalAggregation: 'sum',
    showShareRow: true,
    valueFormat: costMode ? 'currency' : 'number',
    unitLabel: costMode ? 'USD' : 'lbs WSO',
    // La tarjeta también contiene título y controles: reservarles espacio
    // evita que ApexCharts dibuje el eje X fuera del borde inferior.
    height: height ? Math.max(height - (costFooter && view === 'chart' ? 180 : 100), 240) : undefined,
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
                <PivotTable config={baseConfig} data={chartRows} additionalFooterRows={costFooter ? [costFooter] : undefined} />
              ) : (
                <DynamicChart config={baseConfig} data={chartRows} />
              )}
            </Box>
          </ErrorBoundary>
        )}
        {!isLoading && !isError && chartRows.length > 0 && view === 'chart' && costFooter && <TableContainer sx={{ mt: 1, flexShrink: 0, border: 1, borderColor: 'divider', borderRadius: 1 }}>
          <Table size="small" aria-label="Totales de costos mensuales" sx={{ '& th, & td': { py: .65, px: 1.25, fontSize: 11, whiteSpace: 'nowrap' }, '& th': { bgcolor: '#f1f5f9', fontWeight: 700 }, '& td': { bgcolor: '#eaf0f8', fontWeight: 800 } }}>
            <TableHead><TableRow><TableCell>{dimensionLabel}</TableCell>{costColumns.map(col => <TableCell key={col} align="right">{col}</TableCell>)}<TableCell align="right">Total general</TableCell></TableRow></TableHead>
            <TableBody><TableRow><TableCell>{costFooter.label}</TableCell>{costColumns.map(col => <TableCell key={col} align="right">{formatValue(costFooter.values[col], 'currency')}</TableCell>)}<TableCell align="right">{formatValue(costFooter.total, 'currency')}</TableCell></TableRow></TableBody>
          </Table>
        </TableContainer>}
      </CardContent>
    </Card>
  );
}
