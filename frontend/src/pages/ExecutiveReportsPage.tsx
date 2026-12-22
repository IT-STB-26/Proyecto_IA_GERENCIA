import { useMemo, useState } from 'react';
import { mergeRingPendingItems, type RingPendingItem } from '../utils/executiveRingPending';
import ExecutiveRingQuantity from '../components/reports/ExecutiveRingQuantity';
import ColumnValueFilter from '../components/reports/ColumnValueFilter';
import ExecutiveReportDetailDialog, { ExecutiveDetailSelection } from '../components/reports/ExecutiveReportDetailDialog';
import { Alert, Box, Button, Chip, LinearProgress, Paper, Skeleton, Stack, Tab, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { apiClient } from '../api/client';
import ProcessFilters from '../components/filters/ProcessFilters';
import { useFilters } from '../context/FiltersContext';
import { getDateFilterError, isValidIsoDate } from '../utils/dateFilters';
import { formatPeriodo } from '../utils/format';

type View = 'proceso' | 'proceso-cliente' | 'clientes';
type DimensionKey = 'proceso' | 'cliente' | 'tipoCliente';
/** Valores ocultos por columna, por pestaña. */
type ColumnFilters = Record<View, Partial<Record<DimensionKey, string[]>>>;
interface Row {
  arosPendientes?: RingPendingItem[];
  proceso?: string;
  tipoCliente?: string;
  cliente?: string;
  librasTotales: number;
  cantidadAros: number;
  arosSinConversionLb: number;
  reempaque: number;
  reproceso: number;
  librasFinales: number;
}
interface Report { fechaInicial: string; fechaFinal: string; updatedAt: string; rows: Record<View, Row[]>; totals: Row }
const metrics = [
  ['librasTotales', 'Libras totales'], ['cantidadAros', 'Cantidad de aros'], ['reempaque', 'Reempaque'], ['reproceso', 'Reproceso'], ['librasFinales', 'Libras finales'],
] as const;
const dateLabel = (value: string) => isValidIsoDate(value) ? formatPeriodo(value).replace(/-/g, ' ') : '—';
const updatedLabel = (value: string) => {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Tegucigalpa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  return `${dateLabel(day)} ${date.toLocaleTimeString('es-HN', { timeZone: 'America/Tegucigalpa' })}`;
};
const cellValue = (row: Row, key: DimensionKey) => row[key] || '—';
const number = (value: number, digits = 2) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export default function ExecutiveReportsPage({ userId }: { userId: string }) {
  const [selection, setSelection] = useState<ExecutiveDetailSelection | null>(null);
  const [view, setView] = useState<View>('proceso');
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>({ proceso: {}, 'proceso-cliente': {}, clientes: {} });
  const { filters } = useFilters();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const dateError = getDateFilterError(filters);
  const params = { fechaInicial: filters.fechaInicial, fechaFinal: filters.fechaFinal };
  const queryKey = ['reportes-ejecutivos-v4-aros-pendientes-items', userId, params];
  const query = useQuery({
    queryKey,
    queryFn: async () => (await apiClient.get<Report>('/dashboard/reportes-ejecutivos', { params })).data,
    enabled: !dateError,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const refresh = async () => {
    if (dateError || refreshing || query.isFetching) return;
    setRefreshing(true);
    setRefreshError('');
    try {
      await queryClient.fetchQuery({
        queryKey, staleTime: 0,
        queryFn: async () => (await apiClient.get<Report>('/dashboard/reportes-ejecutivos', { params: { ...params, refresh: true } })).data,
      });
    } catch {
      setRefreshError('No se pudo actualizar. Los datos mostrados corresponden a la última consulta correcta.');
    } finally {
      setRefreshing(false);
    }
  };
  const data = query.data;
  // Por clientes se agrupa por tipo de cliente; el orden estable conserva el orden original dentro de cada tipo.
  const allRows = useMemo(() => {
    const source = data?.rows[view] ?? [];
    return view === 'clientes' ? [...source].sort((a, b) => cellValue(a, 'tipoCliente').localeCompare(cellValue(b, 'tipoCliente'), 'es')) : source;
  }, [data, view]);
  const dimensions: { key: DimensionKey; label: string }[] = view === 'clientes'
    ? [{ key: 'tipoCliente', label: 'Tipo de cliente' }, { key: 'cliente', label: 'Cliente' }]
    : [...(view === 'proceso-cliente' ? [{ key: 'tipoCliente' as const, label: 'Tipo de cliente' }] : []), { key: 'proceso', label: 'Proceso' }];
  const hiddenByColumn = columnFilters[view];
  const passes = (row: Row, except?: DimensionKey) => dimensions.every(({ key }) => key === except || !hiddenByColumn[key]?.includes(cellValue(row, key)));
  const rows = allRows.filter(row => passes(row));
  const filtered = rows.length !== allRows.length;
  // Con filtros activos el total es la suma de las filas visibles (redondeo a 4 decimales para evitar ruido de punto flotante).
  const totalKeys = [...metrics.map(([key]) => key), 'arosSinConversionLb'] as const;
  const totals = filtered ? { ...Object.fromEntries(totalKeys.map(key => [key, rows.reduce((sum, row) => sum + Math.round(row[key] * 10_000), 0) / 10_000])) as Record<typeof totalKeys[number], number>, arosPendientes: mergeRingPendingItems(rows) } : data?.totals;
  // Opciones de cada columna: valores de las filas que pasan los filtros de las demás columnas.
  const optionsFor = (key: DimensionKey) => Array.from(new Set(allRows.filter(row => passes(row, key)).map(row => cellValue(row, key)))).sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const setHidden = (key: DimensionKey, hidden: string[]) => setColumnFilters(current => ({ ...current, [view]: { ...current[view], [key]: hidden } }));
  const anyFilter = dimensions.some(({ key }) => hiddenByColumn[key]?.length);
  const openDetail = (row: Row) => {
    if (!data || dateError) return;
    setSelection({
      view, fechaInicial: data.fechaInicial, fechaFinal: data.fechaFinal, totals: { ...row },
      ...(view === 'clientes' ? { cliente: row.cliente } : { proceso: row.proceso }),
      ...(view === 'proceso-cliente' ? { tipoCliente: row.tipoCliente } : {}),
    });
  };
  const viewTitle = { proceso: 'Producción por proceso', 'proceso-cliente': 'Producción por proceso y tipo de cliente', clientes: 'Producción por cliente' }[view];
  const errorMessage = isAxiosError(query.error) && typeof query.error.response?.data?.error === 'string'
    ? query.error.response.data.error : 'No se pudieron cargar los reportes. Intenta actualizar nuevamente.';

  return <Stack spacing={2} sx={{ height: '100%', minHeight: 0, overflow: 'auto', pb: 2, '& > *': { flexShrink: 0 } }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1.5} sx={{ py: .5 }}>
      <Box>
        <Typography component="h1" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, color: 'text.primary' }}>Reportes Ejecutivos</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: .25 }}>{dateLabel(filters.fechaInicial)} — {dateLabel(filters.fechaFinal)}</Typography>
      </Box>
      <Button variant="outlined" startIcon={<RefreshOutlinedIcon />} disabled={!!dateError || query.isFetching || refreshing} onClick={() => void refresh()} sx={{ flexShrink: 0 }}>{query.isFetching || refreshing ? 'Actualizando…' : 'Actualizar'}</Button>
    </Stack>
    <Box sx={{ '& > .MuiPaper-root': { borderRadius: 2.5 } }}><ProcessFilters title="Período del reporte" hideTurno hideChartValues hint="Los tres reportes corresponden al rango seleccionado. Por defecto, desde el día 1 del mes hasta hoy." /></Box>
    {dateError && <Alert severity="warning">{dateError}</Alert>}
    {query.isError && <Alert severity="error">{errorMessage}</Alert>}
    {refreshError && <Alert severity="error">{refreshError}</Alert>}
    <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 3, boxShadow: '0 4px 20px rgba(20,45,80,.03)' }}>
      <Box sx={{ px: { xs: 1, sm: 2 }, pt: 1.5, pb: 1.5, borderBottom: 1, borderColor: 'divider' }}>
        <Tabs value={view} onChange={(_, value: View) => setView(value)} variant="scrollable" scrollButtons="auto" aria-label="Reportes ejecutivos" sx={{ minHeight: 42, '& .MuiTabs-indicator': { display: 'none' }, '& .MuiTabs-flexContainer': { gap: .75 }, '& .MuiTab-root': { minHeight: 42, borderRadius: 1.75, textTransform: 'none', fontSize: 12, fontWeight: 700, color: 'text.secondary', px: 2, '&.Mui-selected': { bgcolor: '#eaf1fa', color: 'primary.main' } } }}>
          <Tab value="proceso" icon={<AccountTreeOutlinedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Por proceso" />
          <Tab value="proceso-cliente" icon={<CategoryOutlinedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Por proceso por tipo de cliente" />
          <Tab value="clientes" icon={<GroupsOutlinedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Por clientes" />
        </Tabs>
      </Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} sx={{ px: { xs: 2, sm: 2.5 }, py: 2 }}>
        <Box><Typography fontWeight={800} sx={{ fontSize: { xs: 14, sm: 16 } }}>{viewTitle}</Typography><Typography variant="caption" color="text.secondary">Haz clic en una fila para ver su detalle · pesos en libras y aros en unidades</Typography></Box>
        {data && !dateError && anyFilter && <Button size="small" onClick={() => setColumnFilters(current => ({ ...current, [view]: {} }))} sx={{ ml: 'auto', flexShrink: 0 }}>Quitar filtros</Button>}
        {data && !dateError && <Chip size="small" label={filtered ? `${rows.length} de ${allRows.length} registros` : `${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}`} sx={{ bgcolor: '#f1f5f9', color: '#64748b', fontSize: 11, fontWeight: 600, flexShrink: 0 }} />}
      </Stack>
      <Box sx={{ height: 2, bgcolor: '#edf2f7' }}>{query.isFetching && <LinearProgress sx={{ height: 2 }} />}</Box>
      <TableContainer sx={{ maxHeight: '60vh' }}><Table stickyHeader sx={{ minWidth: 950, '& th, & td': { px: 2, py: 1.75, borderColor: '#edf1f6' }, '& thead th': { bgcolor: '#f5f8fc', color: '#586b83', fontWeight: 700, fontSize: 11, py: 1.5 }, '& tbody td': { fontSize: 12.5 } }} aria-label="Detalle del reporte ejecutivo">
        <TableHead><TableRow>
          <TableCell>Fecha inicial</TableCell><TableCell>Fecha final</TableCell>
          {dimensions.map(column => <TableCell key={column.key}>{data && !dateError
            ? <ColumnValueFilter label={column.label} options={optionsFor(column.key)} hidden={hiddenByColumn[column.key] ?? []} onChange={hidden => setHidden(column.key, hidden)} />
            : column.label}</TableCell>)}
          {metrics.map(([key, label]) => <TableCell key={key} align="right" sx={key === 'librasFinales' ? { color: '#0f766e !important', bgcolor: '#edf7f3 !important' } : undefined}>{label}</TableCell>)}
        </TableRow></TableHead>
        <TableBody>
          {query.isPending && !dateError && Array.from({ length: 4 }, (_, index) => <TableRow key={index}>{Array.from({ length: 2 + dimensions.length + metrics.length }, (_, column) => <TableCell key={column}><Skeleton /></TableCell>)}</TableRow>)}
          {!dateError && data && rows.map((row, index) => <TableRow key={index} hover tabIndex={0} aria-label={`Ver detalle de ${view === 'clientes' ? row.cliente : [row.proceso, view === 'proceso-cliente' ? row.tipoCliente : null].filter(Boolean).join(' · ')}`} onClick={() => openDetail(row)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(row); } }} sx={{ cursor: 'pointer', '&:focus-visible': { outline: '2px solid #164a8b', outlineOffset: -2 }, bgcolor: index % 2 ? '#fafcfe' : '#fff', '&:hover': { bgcolor: '#f0f6fc !important' } }}>
            <TableCell sx={{ whiteSpace: 'nowrap', color: 'text.secondary', fontSize: '11px !important' }}>{dateLabel(data.fechaInicial)}</TableCell><TableCell sx={{ whiteSpace: 'nowrap', color: 'text.secondary', fontSize: '11px !important' }}>{dateLabel(data.fechaFinal)}</TableCell>
            {dimensions.map(column => <TableCell key={column.key} sx={{ fontWeight: column.key === 'tipoCliente' ? 500 : 700 }}>{column.key === 'tipoCliente' ? <Box component="span" sx={{ display: 'inline-block', px: 1, py: .4, borderRadius: 1, fontSize: 10, fontWeight: 700, bgcolor: row.tipoCliente === 'PROGRAMA' ? '#edf3fc' : row.tipoCliente === 'TERCERO' ? '#fff5e5' : '#f1eef8', color: row.tipoCliente === 'PROGRAMA' ? '#315f9b' : row.tipoCliente === 'TERCERO' ? '#9d6c20' : '#74608e', whiteSpace: 'normal', maxWidth: 240 }}>{cellValue(row, column.key)}</Box> : cellValue(row, column.key)}</TableCell>)}
            {metrics.map(([key]) => <TableCell key={key} align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: key === 'librasFinales' ? 800 : 600, color: key === 'librasFinales' ? '#0f766e' : row[key] === 0 ? '#94a3b8' : 'text.primary', bgcolor: key === 'librasFinales' ? 'rgba(15,118,110,.035)' : undefined }}>{key === 'cantidadAros' ? <ExecutiveRingQuantity value={row.cantidadAros} pendingLb={row.arosSinConversionLb} pendingItems={row.arosPendientes} /> : number(row[key])}</TableCell>)}
          </TableRow>)}
          {!dateError && data && allRows.length > 0 && rows.length === 0 && <TableRow><TableCell colSpan={2 + dimensions.length + metrics.length} align="center" sx={{ py: '4rem !important' }}><Typography fontWeight={700} variant="body2">No hay registros para los filtros seleccionados.</Typography><Button size="small" sx={{ mt: 1 }} onClick={() => setColumnFilters(current => ({ ...current, [view]: {} }))}>Quitar filtros</Button></TableCell></TableRow>}
          {!dateError && data && allRows.length === 0 && <TableRow><TableCell colSpan={2 + dimensions.length + metrics.length} align="center" sx={{ py: '5rem !important' }}><Inventory2OutlinedIcon sx={{ fontSize: 36, color: '#b3c3d7', mb: 1 }} /><Typography fontWeight={700} variant="body2">Sin producción en este período</Typography><Typography variant="caption" color="text.secondary">Selecciona otras fechas en los filtros para consultar más registros.</Typography></TableCell></TableRow>}
          {!dateError && data && rows.length > 0 && <TableRow sx={{ position: 'sticky', bottom: 0, zIndex: 1, '& td': { bgcolor: '#eaf0f8', fontWeight: 800, borderTop: '2px solid #d4dfed', py: 2 } }}>
            <TableCell colSpan={2 + dimensions.length}><Typography sx={{ fontSize: 12, fontWeight: 800, color: '#164a8b' }}>{filtered ? 'TOTAL FILTRADO' : 'TOTAL DEL PERÍODO'}</Typography></TableCell>
            {metrics.map(([key]) => <TableCell key={key} align="right" sx={{ fontVariantNumeric: 'tabular-nums', color: key === 'librasFinales' ? '#0f766e' : '#164a8b' }}>{key === 'cantidadAros' ? <ExecutiveRingQuantity value={totals?.cantidadAros ?? 0} pendingLb={totals?.arosSinConversionLb} pendingItems={totals?.arosPendientes} /> : number(totals?.[key] ?? 0)}</TableCell>)}
          </TableRow>}
        </TableBody>
      </Table></TableContainer>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={1} sx={{ px: { xs: 2, sm: 2.5 }, py: 1.5, bgcolor: '#fafcfe', borderTop: 1, borderColor: 'divider' }}>
        <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Cantidad de aros calculada según la presentación de cada ítem, con la configuración de anillos por máster de Exportaciones.</Typography>
        {data && !dateError && <Stack direction="row" alignItems="center" spacing={.5}><ScheduleOutlinedIcon sx={{ fontSize: 13, color: 'text.secondary' }} /><Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Actualizado: {updatedLabel(data.updatedAt)}</Typography></Stack>}
      </Stack>
    </Paper>
    {selection && <ExecutiveReportDetailDialog selection={selection} userId={userId} onClose={() => setSelection(null)} />}
  </Stack>;
}
