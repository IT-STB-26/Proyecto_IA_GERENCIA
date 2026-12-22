import { Fragment, useState } from 'react';
import ExecutiveRingQuantity from './ExecutiveRingQuantity';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, Skeleton, Stack, Tab, Tabs, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, Typography } from '@mui/material';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import { groupExecutiveDetailByClient, ExecutiveDetailMetrics as Metrics, ExecutiveDetailRow as DetailRow } from '../../utils/executiveReportDetail';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { apiClient } from '../../api/client';
import { formatPeriodo } from '../../utils/format';

export interface ExecutiveDetailSelection {
  fechaInicial: string;
  fechaFinal: string;
  view: 'proceso' | 'proceso-cliente' | 'clientes';
  proceso?: string;
  tipoCliente?: string;
  cliente?: string;
  totals: Metrics;
}
interface Detail {
  rows: DetailRow[];
  daily: (Metrics & { fecha: string })[];
  totals: Metrics;
  updatedAt: string;
}
const metrics = [
  ['librasTotales', 'Libras totales'], ['cantidadAros', 'Cantidad de aros'], ['reempaque', 'Reempaque'], ['reproceso', 'Reproceso'], ['librasFinales', 'Libras finales'],
] as const;
const number = (value: number, digits = 2) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const dateLabel = (value: string) => formatPeriodo(value).replace(/-/g, ' ');

export default function ExecutiveReportDetailDialog({ selection, userId, onClose }: { selection: ExecutiveDetailSelection; userId: string; onClose: () => void }) {
  const [tab, setTab] = useState<'daily' | 'orders'>('daily');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const { totals: originalTotals, ...params } = selection;
  const query = useQuery({
    queryKey: ['reportes-ejecutivos-detalle-v5-aros-pendientes-items', userId, params],
    queryFn: async ({ signal }) => (await apiClient.get<Detail>('/dashboard/reportes-ejecutivos/detalle', { params: { ...params, refresh: true }, signal })).data,
    staleTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const data = query.data;
  const title = selection.view === 'clientes' ? selection.cliente : [selection.proceso, selection.tipoCliente].filter(Boolean).join(' · ');
  const different = data && metrics.some(([key]) => Math.abs(data.totals[key] - originalTotals[key]) >= .005);
  const orders = tab === 'orders';
  const rows = (orders ? data?.rows : data?.daily) ?? [];
  const visible = rows.slice(page * pageSize, (page + 1) * pageSize);
  const groups = groupExecutiveDetailByClient(data?.rows ?? []);
  const visibleGroups = groups.slice(page * pageSize, (page + 1) * pageSize);
  const showProcess = selection.view === 'clientes';
  const showClientType = selection.view !== 'proceso-cliente';
  const columns = orders ? ['Cliente', 'Fecha', 'Orden de producción', ...(showClientType ? ['Tipo de cliente'] : []), ...(showProcess ? ['Proceso'] : []), 'Talla', 'Estilo final', 'Registros'] : ['Fecha'];
  const errorMessage = isAxiosError(query.error) && typeof query.error.response?.data?.error === 'string' ? query.error.response.data.error : 'No se pudo cargar el detalle de esta fila.';

  return <Dialog open onClose={onClose} fullWidth maxWidth="xl" aria-labelledby="executive-detail-title" PaperProps={{ sx: { borderRadius: 2 } }}>
    <DialogTitle>
      <Stack direction="row" alignItems="flex-start" gap={1}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="span" display="block" variant="caption" color="text.secondary">Detalle de producción</Typography>
          <Typography component="span" id="executive-detail-title" display="block" sx={{ fontWeight: 700, fontSize: { xs: 18, sm: 22 }, overflowWrap: 'anywhere' }}>{title}</Typography>
          <Typography component="span" display="block" variant="body2" color="text.secondary" sx={{ mt: .5 }}>{dateLabel(selection.fechaInicial)} — {dateLabel(selection.fechaFinal)}</Typography>
        </Box>
        <IconButton onClick={onClose} aria-label="Cerrar detalle" sx={{ flexShrink: 0 }}><CloseOutlinedIcon /></IconButton>
      </Stack>
    </DialogTitle>
    <DialogContent dividers sx={{ p: { xs: 1.5, sm: 2.5 } }}>
      <Stack spacing={2}>
        {query.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>Reintentar</Button>}>{errorMessage}</Alert>}
        {different && <Alert severity="info">Los datos se han actualizado desde que se cargó el resumen. Este detalle muestra la consulta más reciente.</Alert>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(5, minmax(0, 1fr))' }, gap: 1 }}>
          {metrics.map(([key, label]) => <Box key={key} sx={{ p: { xs: 1.25, sm: 1.75 }, border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: key === 'librasFinales' ? '#f4fbf8' : '#fafcfe' }}>
            <Typography variant="caption" color="text.secondary">{label}</Typography>
            {query.isPending ? <Skeleton height={32} /> : <Typography sx={{ fontWeight: 800, fontSize: { xs: 18, sm: 23 }, fontVariantNumeric: 'tabular-nums', color: key === 'librasFinales' ? '#0f766e' : 'text.primary' }}>{data ? key === 'cantidadAros' ? <ExecutiveRingQuantity value={data.totals.cantidadAros} pendingLb={data.totals.arosSinConversionLb} pendingItems={data.totals.arosPendientes} /> : number(data.totals[key]) : '—'} <Box component="span" fontSize={11}>{key === 'cantidadAros' ? 'aros' : 'lb'}</Box></Typography>}
          </Box>)}
        </Box>
        <Tabs value={tab} onChange={(_, value: 'daily' | 'orders') => { setTab(value); setPage(0); }} aria-label="Desglose de producción">
          <Tab value="daily" label="Por día" sx={{ textTransform: 'none' }} />
          <Tab value="orders" label="Órdenes de producción" sx={{ textTransform: 'none' }} />
        </Tabs>
        <Typography variant="caption" color="text.secondary">{orders ? 'Cada cliente ocupa una sola celda que abarca sus órdenes, con un subtotal al final del grupo.' : 'Producción por día: pesos en libras y cantidad de aros en unidades.'}</Typography>
        {query.isFetching && <LinearProgress sx={{ height: 2 }} />}
        <TableContainer sx={{ maxHeight: '48vh', border: 1, borderColor: 'divider', borderRadius: 1 }}>
          <Table stickyHeader size="small" aria-label={orders ? 'Órdenes de producción de la fila seleccionada' : 'Producción diaria de la fila seleccionada'} sx={{ minWidth: orders ? 1250 : 620, '& th': { bgcolor: '#f5f8fc', fontWeight: 700 }, '& th, & td': { py: 1.4, px: 1.5, fontSize: 12 } }}>
            <TableHead><TableRow>{columns.map(label => <TableCell key={label}>{label}</TableCell>)}{metrics.map(([key, label]) => <TableCell key={key} align="right">{label}</TableCell>)}</TableRow></TableHead>
            <TableBody>
              {query.isPending && Array.from({ length: 3 }, (_, i) => <TableRow key={i}><TableCell colSpan={columns.length + metrics.length}><Skeleton /></TableCell></TableRow>)}
              {!orders && visible.map((row, index) => <TableRow key={index} hover>
                <TableCell>{dateLabel(row.fecha)}</TableCell>
                {metrics.map(([key]) => <TableCell key={key} align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: key === 'librasFinales' ? 700 : 400, color: key === 'librasFinales' ? '#0f766e' : 'text.primary' }}>{key === 'cantidadAros' ? <ExecutiveRingQuantity value={row.cantidadAros} pendingLb={row.arosSinConversionLb} pendingItems={row.arosPendientes} /> : number(row[key])}</TableCell>)}
              </TableRow>)}
              {orders && visibleGroups.map(group => <Fragment key={group.cliente}>
                {group.rows.map((detail, index) => <TableRow key={index} hover>
                  {index === 0 && <TableCell component="th" scope="rowgroup" rowSpan={group.rows.length + 1} sx={{ verticalAlign: 'top', minWidth: 145, maxWidth: 200, whiteSpace: 'normal', borderRight: 1, borderRightColor: 'divider', borderTop: 1, borderTopColor: 'divider' }}>
                    <Typography variant="body2" fontWeight={700}>{group.cliente}</Typography>
                    <Typography variant="caption" color="text.secondary">{group.rows.length} {group.rows.length === 1 ? 'detalle' : 'detalles'}</Typography>
                  </TableCell>}
                  <TableCell>{dateLabel(detail.fecha)}</TableCell><TableCell sx={{ fontWeight: 700 }}>{detail.ordenProduccion}</TableCell>
                  {showClientType && <TableCell>{detail.tipoCliente}</TableCell>}{showProcess && <TableCell>{detail.proceso}</TableCell>}
                  <TableCell>{detail.talla}</TableCell><TableCell>{detail.estiloFinal}</TableCell><TableCell align="right">{detail.registros.toLocaleString('en-US')}</TableCell>
                  {metrics.map(([key]) => <TableCell key={key} align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: key === 'librasFinales' ? 700 : 400, color: key === 'librasFinales' ? '#0f766e' : 'text.primary' }}>{key === 'cantidadAros' ? <ExecutiveRingQuantity value={detail.cantidadAros} pendingLb={detail.arosSinConversionLb} pendingItems={detail.arosPendientes} /> : number(detail[key])}</TableCell>)}
                </TableRow>)}
                <TableRow sx={{ '& td': { bgcolor: '#edf3f9', fontWeight: 700, borderBottom: '1px solid #dfe6ef' } }}>
                  <TableCell colSpan={columns.length - 1}>Subtotal del cliente</TableCell>
                  {metrics.map(([key]) => <TableCell key={key} align="right" sx={{ fontVariantNumeric: 'tabular-nums', color: key === 'librasFinales' ? '#0f766e' : 'text.primary' }}>{key === 'cantidadAros' ? <ExecutiveRingQuantity value={group.totals.cantidadAros} pendingLb={group.totals.arosSinConversionLb} pendingItems={group.totals.arosPendientes} /> : number(group.totals[key])}</TableCell>)}
                </TableRow>
              </Fragment>)}
              {data && !rows.length && <TableRow><TableCell colSpan={columns.length + metrics.length} align="center">Sin producción para esta selección.</TableCell></TableRow>}
              {data && rows.length > 0 && <TableRow sx={{ '& td': { bgcolor: '#eaf0f8', fontWeight: 800 } }}><TableCell colSpan={columns.length}>Total del período</TableCell>{metrics.map(([key]) => <TableCell key={key} align="right">{key === 'cantidadAros' ? <ExecutiveRingQuantity value={data.totals.cantidadAros} pendingLb={data.totals.arosSinConversionLb} pendingItems={data.totals.arosPendientes} /> : number(data.totals[key])}</TableCell>)}</TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
        {data && <TablePagination component="div" count={orders ? groups.length : rows.length} page={page} rowsPerPage={pageSize} onPageChange={(_, value) => setPage(value)} onRowsPerPageChange={event => { setPageSize(Number(event.target.value)); setPage(0); }} rowsPerPageOptions={[25, 50, 100]} labelRowsPerPage={orders ? "Clientes:" : "Filas:"} labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} getItemAriaLabel={type => type === 'next' ? 'Página siguiente' : type === 'previous' ? 'Página anterior' : type === 'first' ? 'Primera página' : 'Última página'} sx={{ '& .MuiTablePagination-toolbar': { px: 0, flexWrap: 'wrap' } }} />}
        {data && <Typography variant="caption" color="text.secondary">Pesos a dos decimales y aros en unidades. Totales calculados con la precisión de origen. Consultado: {new Date(data.updatedAt).toLocaleTimeString('es-HN', { timeZone: 'America/Tegucigalpa' })}.</Typography>}
      </Stack>
    </DialogContent>
    <DialogActions><Button onClick={onClose}>Cerrar</Button></DialogActions>
  </Dialog>;
}
