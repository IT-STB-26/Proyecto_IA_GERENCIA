import { useMemo, useState } from 'react';
import { Alert, Button, LinearProgress, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import ShoppingCartOutlinedIcon from '@mui/icons-material/ShoppingCartOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { apiClient } from '../api/client';
import ProcessFilters from '../components/filters/ProcessFilters';
import ResumenCards from '../components/live/ResumenCards';
import MateriaPrimaProveedorCombinedCards from '../components/charts/MateriaPrimaProveedorCombinedCards';
import MateriaPrimaProveedorDiarioTable, { proveedorPeriodHeading } from '../components/charts/MateriaPrimaProveedorDiarioTable';
import MateriaPrimaTallaTable from '../components/charts/MateriaPrimaTallaTable';
import { useFilters } from '../context/FiltersContext';
import { useHiddenProveedores } from '../utils/hiddenProveedores';
import { getDateFilterError } from '../utils/dateFilters';
import { formatPeriodo, formatValue } from '../utils/format';
import { manualRefreshMeta } from '../utils/refreshQueries';
import { compraMpProviders, compraMpBusinessPeriods, visibleCompraMpTotals } from '../utils/compraMpGerencia';
import type { CompraMpMonthly } from '../types/compraMpGerencia';
import type { WidgetSource } from '../types/widgetSource';
import type { DataRow } from '../types';

const message = (error: unknown) => isAxiosError(error) && typeof error.response?.data?.error === 'string' ? error.response.data.error : 'No se pudo consultar la API de compra de materia prima.';
function useApi<T>(report: string, params: Record<string, string>, userId: string, enabled: boolean) {
  const load = async (refresh = false, signal?: AbortSignal) => (await apiClient.get<T>(`/dashboard/compra-mp-gerencia/${report}`, { params: { ...params, ...(refresh ? { refresh: true } : {}) }, signal })).data;
  return useQuery({ queryKey: ['compra-mp-gerencia-api-wso-v5', userId, report, params], queryFn: ({ signal }) => load(false, signal), meta: manualRefreshMeta(() => load(true)), enabled, staleTime: 5 * 60_000, refetchInterval: enabled ? 5 * 60_000 : false, refetchOnWindowFocus: false, retry: false });
}
function source(query: { isPending: boolean; isError: boolean; error: unknown; dataUpdatedAt: number }, data: DataRow[] | undefined): WidgetSource {
  return { data, isLoading: query.isPending, isError: query.isError, error: query.error ? new Error(message(query.error)) : null, dataUpdatedAt: query.dataUpdatedAt };
}
type ReportView = 'dia' | 'semana' | 'mes' | 'talla';
type ReportMetric = 'wso' | 'hoso' | 'costos';
interface Periods { rows: { fecha: string; proveedor: string; proveedor_id: string; librasWso: number; librasHoso: number; costoUsd: number; sinPrecio: number }[]; updatedAt: string }

export default function CompraMpGerenciaPage({ userId }: { userId: string }) {
  const [activeView, setActiveView] = useState<ReportView | null>(null);
  const [metrics, setMetrics] = useState<Record<ReportView, ReportMetric>>({ dia: 'wso', semana: 'wso', mes: 'wso', talla: 'wso' });
  const metric = activeView ? metrics[activeView] : 'wso';
  const costMode = metric === 'costos';
  const periodReport = activeView && activeView !== 'talla' ? activeView : null;
  const { filters } = useFilters();
  const selection = useHiddenProveedores(userId, '/dashboard/compra-mp-gerencia/preferencias-proveedores');
  const { hidden, setHidden } = selection;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const periods = compraMpBusinessPeriods(today);
  const enabled = !selection.isLoading;
  const dateError = getDateFilterError(filters);
  const rangeParams = { desde: filters.fechaInicial, hasta: filters.fechaFinal };
  const range = useApi<CompraMpMonthly>('mensual', rangeParams, userId, enabled && !dateError);
  const annual = useApi<CompraMpMonthly>('mensual', { desde: periods.yearStart, hasta: today }, userId, enabled);
  const currentDay = useApi<CompraMpMonthly>('mensual', { desde: today, hasta: today }, userId, enabled);
  const week = useApi<CompraMpMonthly>('mensual', { desde: periods.weekStart, hasta: today }, userId, enabled);
  const month = useApi<CompraMpMonthly>('mensual', { desde: periods.monthStart, hasta: today }, userId, enabled);
  const detail = useApi<Periods>('periodos', { ...rangeParams, periodo: periodReport ?? 'dia' }, userId, enabled && !dateError && !!periodReport);
  const providers = useMemo(() => range.data ? compraMpProviders(range.data.filas).map(row => ({ proveedor: row.proveedor, libras: row.wso, librasHoso: row.hoso, costoUsd: row.monto })) : undefined, [range.data]);
  const annualRows = useMemo(() => annual.data?.filas.map(row => ({ mes: row.mes, proveedor: row.proveedor, gramaje: row.talla, costoUsd: row.monto_usd, libras: row.lbs_wso })), [annual.data]);
  const tallaRows = useMemo(() => range.data?.filas.map(row => ({ proveedor: row.proveedor, talla: row.talla, total: metric === 'wso' ? row.lbs_wso : metric === 'hoso' ? row.lbs_hoso : row.monto_usd })), [range.data, metric]);
  const totals = { day: visibleCompraMpTotals(currentDay.data, hidden), week: visibleCompraMpTotals(week.data, hidden), month: visibleCompraMpTotals(month.data, hidden), range: visibleCompraMpTotals(range.data, hidden) };
  const summaryError = [currentDay, week, month].find(query => query.isError);
  if (selection.isLoading) return selection.error ? <Alert severity="error" action={<Button onClick={selection.retry}>Reintentar</Button>}>{selection.error}</Alert> : <LinearProgress aria-label="Cargando selección de proveedores" />;
  // El título del reporte activo reemplaza al de la tarjeta para no repetir otra fila.
  const reportHeading = periodReport
    ? proveedorPeriodHeading({ period: periodReport, costMode, unit: metric === 'wso' ? 'WSO' : 'HOSO', hasSource: true })
    : activeView === 'talla' ? { title: costMode ? 'Costos de Materia Prima por Talla' : 'Materia Prima por Talla', subtitle: costMode ? 'Costos USD por proveedor y talla' : `Libras ${metric === 'wso' ? 'WSO' : 'HOSO'} por proveedor y talla` } : null;
  return <Stack spacing={1.5} sx={{ height: '100%', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', pb: 1.5 }}>
    <ProcessFilters title="Filtros de compra de materia prima" hideTurno hint="Mismo reporte con datos de la API. Los contadores usan HOSO de origen; los costos corresponden al precio por talla y proveedor/cliente. El desglose de proveedores responde al rango de fechas." />
    {selection.error && <Alert severity="error">{selection.error}</Alert>}
    {dateError && <Alert severity="warning">{dateError}</Alert>}
    <ResumenCards title="Materia Prima HOSO — Día, semana y mes" icon={<ShoppingCartOutlinedIcon color="primary" sx={{ fontSize: 16 }} />} liveBadge={false} isLoading={currentDay.isPending || week.isPending || month.isPending} isError={!!summaryError} errorText={summaryError ? message(summaryError.error) : undefined} updatedAt={Math.min(currentDay.dataUpdatedAt, week.dataUpdatedAt, month.dataUpdatedAt)} periodoLabel={`Semana ${formatPeriodo(periods.weekStart)} → ${formatPeriodo(periods.weekEnd)}`} showWhenAllZero detailPlacement="below" metrics={[
      { label: 'Libras — hoy', value: totals.day?.lbs_hoso ?? 0, unit: 'lbs', detail: totals.day ? `Costo: ${formatValue(totals.day.monto_usd, 'currency')}` : undefined },
      { label: 'Libras — semana', value: totals.week?.lbs_hoso ?? 0, unit: 'lbs', detail: totals.week ? `Costo: ${formatValue(totals.week.monto_usd, 'currency')}` : undefined },
      { label: 'Libras — mes', value: totals.month?.lbs_hoso ?? 0, unit: 'lbs', detail: totals.month ? `Costo: ${formatValue(totals.month.monto_usd, 'currency')}` : undefined },
      { label: 'Promedio por semana', value: (totals.month?.lbs_hoso ?? 0) / periods.monthWeeks, unit: 'lbs/semana', detail: totals.month ? `Costo/semana: ${formatValue(totals.month.monto_usd / periods.monthWeeks, 'currency')}` : undefined },
    ]} />
    {!dateError && <>
    <MateriaPrimaProveedorCombinedCards title={reportHeading?.title} subtitle={reportHeading?.subtitle} hidden={hidden} setHidden={setHidden} source={{ ...source(range, providers), ...(totals.range ? { totals: { libras: totals.range.lbs_wso, hoso: totals.range.lbs_hoso, costo: totals.range.monto_usd } } : {}) }} monthlySource={source(annual, annualRows)} actions={[
      ...(['dia', 'semana', 'mes', 'talla'] as const).map((view, i) => <ToggleButton key={view} value={view} selected={activeView === view} aria-label={`Ver reporte ${['diario', 'semanal', 'mensual', 'por talla'][i]}`} onClick={() => setActiveView(current => current === view ? null : view)}>{view === 'talla' ? <Inventory2OutlinedIcon sx={{ fontSize: 14, mr: .5 }} /> : <CalendarMonthOutlinedIcon sx={{ fontSize: 14, mr: .5 }} />}{['Diario', 'Semanal', 'Mensual', 'Por talla'][i]}</ToggleButton>),
    ]} extraActions={activeView && <ToggleButtonGroup exclusive size="small" value={metric} onChange={(_, value: ReportMetric | null) => { if (value) setMetrics(current => ({ ...current, [activeView]: value })); }} aria-label={`Unidad del reporte ${activeView}`} sx={{ ml: { sm: 1 }, '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, fontSize: 11, minHeight: 44, px: 1.25, whiteSpace: 'nowrap' } }}>
      <ToggleButton value="wso">Libras WSO</ToggleButton><ToggleButton value="hoso">Libras HOSO</ToggleButton><ToggleButton value="costos">Ver costos</ToggleButton>
    </ToggleButtonGroup>}>
      {activeView ? <Stack spacing={1.25}>
        {periodReport && <MateriaPrimaProveedorDiarioTable hiddenProviders={hidden} period={periodReport} monthOrder="asc" showWeekNumber hideHeader unit={metric === 'wso' ? 'WSO' : 'HOSO'} costMode={costMode} source={source(detail, detail.data?.rows.map(row => ({ ...row, librasHoso: metric === 'wso' ? row.librasWso : metric === 'hoso' ? row.librasHoso : row.costoUsd })))} />}
        {activeView === 'talla' && <MateriaPrimaTallaTable hideHeader title={costMode ? 'Costos de Materia Prima por Talla' : 'Materia Prima por Talla'} icon={<Inventory2OutlinedIcon color="primary" sx={{ fontSize: 16 }} />} subtitle={costMode ? 'Costos USD por proveedor y talla' : `Libras ${metric === 'wso' ? 'WSO' : 'HOSO'} por proveedor y talla`} hiddenProviders={hidden} source={source(range, tallaRows)} valueFormat={costMode ? 'currency' : 'number'} />}
      </Stack> : undefined}
    </MateriaPrimaProveedorCombinedCards>
    {!!totals.range?.lbs_wso_sin_precio && <Alert severity="warning">{formatValue(totals.range.lbs_wso_sin_precio, 'decimal')} lb WSO no tienen precio. Están incluidas en las libras, pero no en el costo.</Alert>}
    <Typography variant="caption" color="text.secondary">Los montos y precios se conservan como los entrega la API. La suma por días, tallas o proveedores puede diferir por centavos debido al redondeo de origen.</Typography>
    </>}
  </Stack>;
}
