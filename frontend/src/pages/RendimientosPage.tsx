import { useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Collapse, InputAdornment, Paper, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableFooter, TableHead, TableRow, TableSortLabel, Tabs, TextField, Typography } from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import Chart from 'react-apexcharts';
import type { ApexOptions } from 'apexcharts';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { apiClient } from '../api/client';
import ProcessFilters from '../components/filters/ProcessFilters';
import ColumnFilter from '../components/tables/ColumnFilter';
import { columnFilterOptions, matchesColumnFilters, type ColumnFilters } from '../utils/columnFilters';
import { useFilters } from '../context/FiltersContext';
import { getDateFilterError } from '../utils/dateFilters';

type Totals = { clasificadas: number; compradas: number; empacadas: number; sobrantes: number; rendimiento: number | null; merma: number };
type DataRow = Record<string, string | number | null>;
type Report = { anio: Totals; mes: Totals; periodo: Totals; lagunas: number; diario: DataRow[]; lotes: DataRow[]; ordenes: DataRow[]; detalle: DataRow[]; actualizado: string };
type Column = { key: string; label: string; group?: string; kind?: 'date' | 'datetime' | 'number' | 'classified' | 'percent' | 'integer' };
const views: { label: string; key: 'diario' | 'lotes' | 'ordenes' | 'detalle'; columns: Column[] }[] = [
  { label: 'Rendimiento diario', key: 'diario', columns: [
    { key: 'fecha', label: 'Fecha de compra', kind: 'date' }, { key: 'clasificadas', label: 'Clasificadas', kind: 'classified' },
    { key: 'compradasFresco', label: 'Fresco', group: 'Compradas', kind: 'number' }, { key: 'compradasIqf', label: 'IQF', group: 'Compradas', kind: 'number' },
    { key: 'compradas', label: 'Total', group: 'Compradas', kind: 'number' },
    { key: 'empacadasPrograma', label: 'Programa', group: 'Empacadas', kind: 'number' }, { key: 'empacadasRechazo', label: 'Rechazo', group: 'Empacadas', kind: 'number' },
    { key: 'empacadas', label: 'Total', group: 'Empacadas', kind: 'number' },
    { key: 'sobrantes', label: 'Sobrantes', kind: 'number' }, { key: 'rendimiento', label: 'Rendimiento', kind: 'percent' },
  ] },
  { label: 'Lotes clasificados', key: 'lotes', columns: [
    { key: 'codigoLote', label: 'Código de lote' }, { key: 'fecha', label: 'Fecha', kind: 'date' },
    { key: 'talla', label: 'Talla' }, { key: 'laguna', label: 'Laguna' }, { key: 'finca', label: 'Finca' },
    { key: 'clasificadas', label: 'Lb adquiridas', kind: 'classified' }, { key: 'consumidas', label: 'Lb consumidas', kind: 'classified' },
    { key: 'saldo', label: 'Saldo (lb)', kind: 'classified' }, { key: 'empacadas', label: 'Lb empacadas', kind: 'number' },
    { key: 'estado', label: 'Estado' }, { key: 'rendimiento', label: 'Rendimiento', kind: 'percent' },
    { key: 'tipoCierre', label: 'Tipo de cierre' }, { key: 'fechaCierre', label: 'Fecha de cierre', kind: 'datetime' },
    { key: 'fechaRegistro', label: 'Fecha de registro', kind: 'datetime' },
  ] },
  { label: 'OP empacadas', key: 'ordenes', columns: [
    { key: 'tipoOrden', label: 'Tipo de orden' }, { key: 'item', label: 'Código de ítem' }, { key: 'descripcion', label: 'Producto' },
    { key: 'fechaProduccion', label: 'Fecha OP', kind: 'date' }, { key: 'codigoLote', label: 'Lote de producción' },
    { key: 'finca', label: 'Finca' }, { key: 'laguna', label: 'Laguna' }, { key: 'ciclo', label: 'Ciclo' },
    { key: 'empacadas', label: 'Empacadas (lb)', kind: 'number' }, { key: 'masteres', label: 'Másteres', kind: 'integer' },
    { key: 'orden', label: 'N° OP' },
  ] },
  { label: 'Detalle de OP por lote', key: 'detalle', columns: [
    { key: 'empacadas', label: 'Empacadas (lb)', kind: 'number' }, { key: 'fecha', label: 'Fecha actividad', kind: 'date' },
    { key: 'finca', label: 'Finca' }, { key: 'laguna', label: 'Laguna' }, { key: 'ciclo', label: 'Ciclo' },
    { key: 'compradas', label: 'Compradas (lb)', kind: 'number' }, { key: 'procesadas', label: 'Procesadas (lb)', kind: 'number' },
    { key: 'merma', label: 'Merma (lb)', kind: 'number' }, { key: 'estado', label: 'Estado' }, { key: 'loteRemision', label: 'Lote de remisión' },
  ] },
];
const number = (value: number, digits = 2) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
function display(value: string | number | null | undefined, kind?: Column['kind']) {
  if (value === null || value === undefined || value === '') return '—';
  if (kind === 'datetime') return dayjs(value).format('DD-MMM-YYYY HH:mm');
  if (kind === 'integer') return number(Number(value), 0);
  if (kind === 'date') return dayjs(value).format('DD-MMM-YYYY');
  if (kind === 'percent') return `${number(Number(value))} %`;
  if (kind === 'classified') return number(Number(value), 3);
  if (kind === 'number') return number(Number(value));
  return String(value);
}

/** Alto de la fila de grupos; la segunda fila de encabezados queda fija justo debajo. */
const GROUP_ROW_HEIGHT = 32;
const isNumeric = (column: Column) => Boolean(column.kind && !['date', 'datetime'].includes(column.kind));

export default function RendimientosPage(_props: { userId: string }) {
  const { filters, showChartValues } = useFilters();
  const [chartOpen, setChartOpen] = useState(false);
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>({});
  const [sort, setSort] = useState({ key: 'fecha', direction: 'asc' as 'asc' | 'desc' });
  const dateError = getDateFilterError(filters);
  const forceRefresh = useRef(false);
  const params = { fechaInicial: filters.fechaInicial, fechaFinal: filters.fechaFinal };
  const query = useQuery({
    queryKey: ['rendimientos-compra-empaque', params],
    queryFn: async ({ signal }) => {
      const refresh = forceRefresh.current;
      forceRefresh.current = false;
      return (await apiClient.get<Report>('/rendimientos', { params: { ...params, refresh }, signal })).data;
    },
    enabled: !dateError,
  });
  const data = dateError ? undefined : query.data;
  const view = views[tab];
  const source = data?.[view.key] ?? [];
  const rows = source.filter(row => view.columns.some(column => display(row[column.key], column.kind).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    && matchesColumnFilters(columnFilters, key => display(row[key], view.columns.find(column => column.key === key)?.kind)))
    .sort((a, b) => {
      const left = a[sort.key], right = b[sort.key];
      const comparison = typeof left === 'number' && typeof right === 'number' ? left - right : String(left ?? '').localeCompare(String(right ?? ''));
      return sort.direction === 'asc' ? comparison : -comparison;
    });
  const sums = (key: string) => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);
  const classified = sums('clasificadas'), packed = sums('empacadas');
  const rate = classified > 0 ? packed / classified * 100 : null;
  const totals: DataRow = { clasificadas: classified, compradas: sums('compradas'), empacadas: packed, sobrantes: sums('sobrantes'),
    compradasFresco: sums('compradasFresco'), compradasIqf: sums('compradasIqf'),
    empacadasPrograma: sums('empacadasPrograma'), empacadasRechazo: sums('empacadasRechazo'),
    consumidas: sums('consumidas'), saldo: sums('saldo'), masteres: sums('masteres'),
    merma: sums('merma'), procesadas: sums('procesadas'), rendimiento: rate };
  const otherPacked = view.key === 'diario' ? packed - sums('empacadasPrograma') - sums('empacadasRechazo') : 0;
  const grouped = view.columns.some(column => column.group);
  const headerCell = (column: Column, rowSpan = 1) => {
    const fullLabel = column.group ? `${column.group} ${column.label.toLowerCase()}` : column.label;
    return <TableCell key={column.key} rowSpan={rowSpan} align={isNumeric(column) ? 'right' : 'left'} sx={{ fontWeight: 800, whiteSpace: 'nowrap', ...(column.group && { top: GROUP_ROW_HEIGHT }) }}>
      <Stack direction="row" alignItems="center" justifyContent={isNumeric(column) ? 'flex-end' : 'flex-start'} spacing={.25}>
        <TableSortLabel active={sort.key === column.key} direction={sort.key === column.key ? sort.direction : 'asc'} onClick={() => setSort({ key: column.key, direction: sort.key === column.key && sort.direction === 'asc' ? 'desc' : 'asc' })}>{column.label}</TableSortLabel>
        <ColumnFilter key={`${view.key}-${column.key}`} label={fullLabel} options={columnFilterOptions(source.map(row => display(row[column.key], column.kind)))} selected={columnFilters[column.key] ?? []} onChange={values => setColumnFilters(current => ({ ...current, [column.key]: values }))} />
      </Stack>
    </TableCell>;
  };
  const cards = [
    { label: 'Rendimiento del año', value: data?.anio.rendimiento, percent: true, detail: `Empacadas / clasificadas · ${filters.fechaFinal.slice(0, 4)}` },
    { label: 'Rendimiento del mes', value: data?.mes.rendimiento, percent: true, detail: `Empacadas / clasificadas · ${dayjs(filters.fechaFinal).format('MMMM YYYY')}` },
    { label: 'Rendimiento del período', value: data?.periodo.rendimiento, percent: true, detail: 'Empacadas / clasificadas' },
    { label: 'Libras compradas', value: data?.periodo.compradas, detail: `${data?.lagunas ?? '—'} lagunas en el período` },
    { label: 'Libras clasificadas', value: data?.periodo.clasificadas, digits: 3, detail: `Merma: ${data ? number(data.periodo.merma) : '—'} lb` },
  ];
  const chartOptions: ApexOptions = {
    chart: { type: 'line', toolbar: { show: false }, fontFamily: 'inherit' }, colors: ['#2879cb'], stroke: { width: 3, curve: 'straight' },
    markers: { size: 4 }, dataLabels: { enabled: showChartValues, formatter: value => `${number(Number(value))} %` },
    xaxis: { categories: (data?.diario ?? []).filter(row => row.rendimiento !== null).map(row => dayjs(String(row.fecha)).format('DD-MMM-YYYY')) },
    yaxis: { min: 0, labels: { formatter: value => `${number(value, 0)} %` } },
    tooltip: { y: { formatter: value => `${number(value)} %` } },
    annotations: { yaxis: data?.anio.rendimiento == null ? [] : [{ y: data.anio.rendimiento, borderColor: '#6b7d90', strokeDashArray: 4, label: { text: `Año ${number(data.anio.rendimiento, 1)} %` } }] },
    noData: { text: 'Sin datos para el período seleccionado' },
  };
  return <Stack spacing={1.5} sx={{ py: 1, minHeight: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
      <Box><Typography variant="h5" fontWeight={800}>Rendimientos</Typography><Typography color="text.secondary">Seguimiento de compras, clasificación y empaque por fecha de compra.</Typography></Box>
      <Button variant="outlined" startIcon={<RefreshOutlinedIcon />} disabled={query.isFetching || Boolean(dateError)} onClick={() => { forceRefresh.current = true; void query.refetch(); }}>Actualizar</Button>
    </Stack>
    <ProcessFilters title="Filtros del reporte" subtitle="Ajusta el rango de fechas de compra" hideTurno hint="El año y el mes se calculan hasta la fecha final seleccionada. Las órdenes se relacionan con su lote de compra." />
    {dateError && <Alert severity="warning">{dateError}</Alert>}
    {query.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>Reintentar</Button>}>No se pudo cargar el reporte de rendimientos.</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(5, minmax(0, 1fr))' }, gap: 1.25 }}>
      {cards.map(card => <Paper key={card.label} elevation={0} sx={{ p: 1.75, border: 1, borderColor: 'divider', minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary" fontWeight={700}>{card.label}</Typography>
        <Typography variant="h5" color="primary.main" fontWeight={800} sx={{ my: .5 }}>{card.value == null ? '—' : `${number(card.value, card.percent ? 1 : card.digits ?? 2)}${card.percent ? ' %' : ''}`}</Typography>
        <Typography variant="caption" color="text.secondary">{card.detail}</Typography>
      </Paper>)}
    </Box>
    <Paper elevation={0} sx={{ border: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ pr: 1.25, borderBottom: 1, borderColor: 'divider' }}>
        <Tabs value={tab} onChange={(_, value: number) => { setTab(value); setSearch(''); setColumnFilters({}); setSort({ key: value === 2 ? 'fechaProduccion' : value === 1 ? 'codigoLote' : 'fecha', direction: 'asc' }); }} variant="scrollable" scrollButtons="auto" sx={{ flex: 1, minWidth: 0 }}>{views.map(item => <Tab key={item.key} label={item.label} />)}</Tabs>
        <TextField size="small" placeholder="Buscar en esta tabla" value={search} onChange={event => setSearch(event.target.value)} sx={{ width: { xs: 160, sm: 240 }, flexShrink: 0, '& input': { py: .75 } }} inputProps={{ 'aria-label': 'Buscar en esta tabla' }} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
        <Button size="small" variant="outlined" endIcon={chartOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />} onClick={() => setChartOpen(open => !open)} aria-expanded={chartOpen} aria-controls="rendimientos-grafica" sx={{ flexShrink: 0, whiteSpace: 'nowrap', textTransform: 'none' }}>{chartOpen ? 'Ocultar gráfica' : 'Mostrar gráfica'}</Button>
      </Stack>
      <Collapse id="rendimientos-grafica" in={chartOpen} unmountOnExit>
        <Box sx={{ p: 1.5, borderBottom: 1, borderColor: 'divider' }}>
          <Typography variant="subtitle2" fontWeight={800}>Rendimiento diario · Empacadas / clasificadas (%)</Typography>
          <Chart type="line" height={280} options={chartOptions} series={[{ name: 'Rendimiento', data: (data?.diario ?? []).filter(row => row.rendimiento !== null).map(row => Number(row.rendimiento)) }]} />
        </Box>
      </Collapse>
      {query.isPending && !dateError ? <Box sx={{ p: 5, textAlign: 'center' }}><CircularProgress /></Box> : <TableContainer sx={{ maxHeight: 560 }}>
        <Table stickyHeader size="small" sx={{ minWidth: grouped ? 0 : 1050, '& td': { fontVariantNumeric: 'tabular-nums' },
          ...(grouped && { '& th, & td': { px: 1 }, '& th': { borderRight: 1, borderRightColor: 'divider' }, '& th .MuiTableSortLabel-icon': { mx: 0, fontSize: 14 },
            '& th .MuiTableSortLabel-root:not(.Mui-active) .MuiTableSortLabel-icon': { display: 'none' }, '& th .MuiIconButton-root': { p: .25 }, '& th .MuiIconButton-root svg': { fontSize: 16 } }) }}>
          <TableHead>
            <TableRow>{view.columns.map((column, index) => {
              if (!column.group) return headerCell(column, grouped ? 2 : 1);
              if (view.columns[index - 1]?.group === column.group) return null;
              return <TableCell key={column.group} colSpan={view.columns.filter(item => item.group === column.group).length} align="center" sx={{ fontWeight: 800, height: GROUP_ROW_HEIGHT, boxSizing: 'border-box', py: 0 }}>{column.group}</TableCell>;
            })}</TableRow>
            {grouped && <TableRow>{view.columns.filter(column => column.group).map(column => headerCell(column))}</TableRow>}
          </TableHead>
          <TableBody>{rows.length === 0 ? <TableRow><TableCell colSpan={view.columns.length} align="center" sx={{ py: 5 }}>No hay datos para el rango y los filtros seleccionados.</TableCell></TableRow> : rows.map((row, index) => <TableRow key={`${view.key}-${index}`} hover>{view.columns.map(column => <TableCell key={column.key} align={isNumeric(column) ? 'right' : 'left'} sx={{ whiteSpace: column.key === 'descripcion' ? 'normal' : 'nowrap' }}>{display(row[column.key], column.kind)}</TableCell>)}</TableRow>)}
          </TableBody>
          <TableFooter>
            <TableRow sx={{ '& td': { position: 'sticky', bottom: 0, zIndex: 2, bgcolor: 'primary.main', color: 'primary.contrastText', fontWeight: 800, borderTop: '2px solid', borderTopColor: 'primary.dark', whiteSpace: 'nowrap' } }}>{view.columns.map((column, index) => <TableCell key={column.key} align={isNumeric(column) ? 'right' : 'left'}>{isNumeric(column) ? display(totals[column.key], column.kind) : index === (view.key === 'detalle' ? 1 : 0) ? 'Gran total' : column.key === 'orden' ? `OP: ${new Set(rows.map(row => row.orden)).size}` : ''}</TableCell>)}</TableRow>
          </TableFooter>
        </Table>
      </TableContainer>}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', p: 1.5 }}>{rows.length} filas de {source.length} · {grouped ? 'Pesos en libras · ' : ''}{data ? `Actualizado ${dayjs(data.actualizado).format('DD-MMM-YYYY HH:mm')}` : 'Sin actualizar'}{otherPacked > 0.005 ? ` · Total empacadas incluye ${number(otherPacked)} lb de otros estilos (como WSO), fuera de programa y rechazo` : ''}</Typography>
    </Paper>
  </Stack>;
}
