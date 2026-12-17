import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, Chip, LinearProgress, Paper, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableFooter, TableHead, TablePagination, TableRow, Typography } from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import ColumnFilter from '../components/tables/ColumnFilter';
import { columnFilterOptions, matchesColumnFilters, type ColumnFilters } from '../utils/columnFilters';
import type { PurchaseOrderLine } from '../types/purchaseOrders';
import { apiClient } from '../api/client';
import type { PurchaseOrdersResponse } from '../types/purchaseOrders';
import { groupPurchaseOrderClients, groupPurchaseOrders } from '../utils/purchaseOrders';

const amount = (value: number) => value.toLocaleString('es-HN', { maximumFractionDigits: 2 });
const time = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('es-HN', { timeZone: 'America/Tegucigalpa' }) : 'No informada';
const activeColumns: { key: keyof PurchaseOrderLine; label: string; numeric?: boolean }[] = [
  { key: 'client', label: 'Cliente' }, { key: 'contractNumber', label: 'Contrato / orden' },
  { key: 'itemCode', label: 'Código de producto' }, { key: 'product', label: 'Producto' },
  { key: 'pendingKg', label: 'Kg pendientes', numeric: true }, { key: 'pendingMasters', label: 'Masters pendientes', numeric: true },
  { key: 'delayWeeks', label: 'Semanas de atraso', numeric: true },
];
const tableSx = { '& th': { bgcolor: '#f1f5f9', fontWeight: 800 }, '& td, & th': { px: 1.5, py: 1.2, fontSize: 12.5 }, '& td': { fontVariantNumeric: 'tabular-nums' }, '& tfoot td': { bgcolor: '#f8fafc', fontWeight: 800 } };

export default function PurchaseOrdersPage({ userId }: { userId: string }) {
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>({});
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const query = useQuery({ queryKey: ['purchase-orders', userId], queryFn: async ({ signal }) => (await apiClient.get<PurchaseOrdersResponse>('/purchase-orders', { signal })).data,
    staleTime: 30_000, refetchInterval: 60_000, retry: 1 });
  const all = query.data?.lines ?? [];
  const lines = all.filter(line => matchesColumnFilters(columnFilters, key => line[key as keyof PurchaseOrderLine]));
  const orders = groupPurchaseOrders(lines);
  const clients = groupPurchaseOrderClients(orders);
  const totalKg = lines.reduce((sum, line) => sum + line.pendingKg, 0);
  const totalMasters = lines.reduce((sum, line) => sum + line.pendingMasters, 0);
  const lateOrders = orders.filter(order => order.delayWeeks > 0).length;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(clients.length / rowsPerPage) - 1));
  const resetPage = () => { setPage(0); };
  const clear = () => { setColumnFilters({}); resetPage(); };
  const hasFilters = Object.values(columnFilters).some(values => values.length);
  const error = isAxiosError(query.error) && typeof query.error.response?.data?.error === 'string' ? query.error.response.data.error : 'No se pudieron consultar las órdenes. Intenta actualizar.';
  return <Stack spacing={1} sx={{ pb: 1, minWidth: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} useFlexGap flexWrap="wrap">
      <Stack direction="row" gap={1.25} alignItems="center"><Box sx={{ display: 'flex', p: 1, borderRadius: 2, bgcolor: '#eaf4ff', color: '#2563eb' }}><ReceiptLongOutlinedIcon /></Box><Box><Typography variant="h5" fontWeight={800}>Órdenes de compra activas</Typography><Typography variant="body2" color="text.secondary">Contratos y productos pendientes por cliente</Typography></Box></Stack>
      <Stack direction="row" gap={1}>
        <Button variant="outlined" startIcon={<RefreshOutlinedIcon />} disabled={query.isFetching} onClick={() => void query.refetch()}>{query.isFetching ? 'Actualizando…' : 'Actualizar'}</Button>
      </Stack>
    </Stack>
    {query.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>Reintentar</Button>}>{error}{query.data ? ' Se conserva la última consulta correcta; revisa su fecha de actualización.' : ''}</Alert>}
    {hasFilters && <Box><Button size="small" onClick={clear}>Limpiar todos los filtros</Button></Box>}
    {query.isLoading ? <Skeleton variant="rounded" height={80} /> : query.data && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 1 }}>
      {[
        { label: 'Órdenes pendientes', value: orders.length, unit: `${new Set(lines.map(line => line.client)).size} clientes · ${lines.length} líneas`, color: '#2563eb' },
        { label: 'Kilos pendientes', value: totalKg, unit: 'kg · líneas filtradas', color: '#0f766e' },
        { label: 'Masters pendientes', value: totalMasters, unit: 'masters · líneas filtradas', color: '#6366f1' },
        { label: 'Órdenes con atraso', value: lateOrders, unit: 'Al menos una semana de atraso', color: '#b45309' },
      ].map(metric => <Paper variant="outlined" key={metric.label} sx={{ px: 1.5, py: 1, borderRadius: 2, borderColor: '#e2e8f0', borderTop: `2px solid ${metric.color}` }}><Typography fontSize={11} lineHeight={1.3} fontWeight={700} color="text.secondary">{metric.label}</Typography><Typography fontSize={{ xs: 22, md: 26 }} fontWeight={800} color={metric.color} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.2, my: 0.25 }}>{amount(metric.value)}</Typography><Typography fontSize={10} lineHeight={1.3} color="text.secondary">{metric.unit}</Typography></Paper>)}
    </Box>}
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', borderColor: '#e2e8f0' }}>
      {query.isFetching && <LinearProgress sx={{ height: 2 }} />}
      <TableContainer sx={{ maxHeight: '60vh' }}><Table size="small" stickyHeader aria-label="Órdenes de compra pendientes" sx={{ ...tableSx, minWidth: 1000 }}>
        <TableHead><TableRow>{activeColumns.map(column => <TableCell key={column.key} align={column.numeric ? 'right' : 'left'}>
          <Stack direction="row" alignItems="center" justifyContent={column.numeric ? 'flex-end' : 'space-between'} gap={0.5} sx={{ whiteSpace: 'nowrap' }}>
            <span>{column.label}</span>{!column.numeric && <ColumnFilter label={column.label} selected={columnFilters[column.key] ?? []}
              options={columnFilterOptions(all.map(line => line[column.key]), value => typeof value === 'number' ? amount(value) : value)}
              onChange={values => { setColumnFilters(previous => ({ ...previous, [column.key]: values })); resetPage(); }} />}
          </Stack>
        </TableCell>)}</TableRow></TableHead>
        <TableBody>{clients.slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage).map(client => <Fragment key={client.client}>{client.orders.map((order, orderIndex) => <TableRow hover key={order.key}>
          {orderIndex === 0 && <TableCell rowSpan={client.orders.length} sx={{ verticalAlign: 'top', fontWeight: 700 }}>{client.client}</TableCell>}
          <TableCell sx={{ fontWeight: 800 }}>{order.contractNumber}</TableCell>
          {(['itemCode', 'product', 'pendingKg', 'pendingMasters', 'delayWeeks'] as const).map(column => <TableCell key={column} align={column === 'product' || column === 'itemCode' ? 'left' : 'right'} sx={column === 'delayWeeks' && order.delayWeeks > 0 ? { bgcolor: '#fee2e2', color: '#b91c1c' } : undefined}>
            <Stack spacing={0.5}>{order.lines.map((line, index) => <Box key={index} sx={{ height: 28, display: 'flex', alignItems: 'center', justifyContent: column === 'product' || column === 'itemCode' ? 'flex-start' : 'flex-end', whiteSpace: 'nowrap' }}>
              {column === 'delayWeeks' ? <Chip size="small" label={line.delayWeeks} color={line.delayWeeks > 0 ? 'error' : 'default'} variant="outlined" /> : column === 'pendingKg' || column === 'pendingMasters' ? amount(line[column]) : line[column]}
            </Box>)}</Stack>
          </TableCell>)}
        </TableRow>)}
        <TableRow sx={{ bgcolor: '#e0f2fe', '& td': { fontWeight: 700, borderTop: '1px solid #bae6fd' } }}>
          <TableCell colSpan={4}>Subtotal {client.client}</TableCell>
          <TableCell align="right">{amount(client.pendingKg)}</TableCell>
          <TableCell align="right">{amount(client.pendingMasters)}</TableCell>
          <TableCell align="right"><Chip size="small" label={client.delayWeeks} color={client.delayWeeks > 0 ? 'error' : 'default'} variant="outlined" title="Mayor atraso de las órdenes del cliente" /></TableCell>
        </TableRow></Fragment>)}</TableBody>
        {!!orders.length && <TableFooter><TableRow><TableCell colSpan={4}>Total de líneas filtradas · {lines.length}</TableCell><TableCell align="right">{amount(totalKg)}</TableCell><TableCell align="right">{amount(totalMasters)}</TableCell><TableCell /></TableRow></TableFooter>}
      </Table></TableContainer>
      {!orders.length && !query.isLoading && query.data && <Box sx={{ p: 3, textAlign: 'center' }}><Typography fontWeight={700}>{hasFilters ? 'Sin coincidencias para estos filtros' : 'No hay órdenes pendientes'}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{hasFilters ? 'Prueba otro contrato, producto o cliente.' : 'La fuente no devolvió líneas pendientes en esta consulta.'}</Typography></Box>}
      {!query.data && query.isError && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>No hay datos disponibles. Reintenta la consulta.</Typography>}
      <TablePagination component="div" count={clients.length} page={currentPage} rowsPerPage={rowsPerPage} onPageChange={(_, value) => setPage(value)} onRowsPerPageChange={event => { setRowsPerPage(Number(event.target.value)); setPage(0); }} rowsPerPageOptions={[10, 25, 50]} labelRowsPerPage="Clientes por página" labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`} />
    </Paper>
    {query.data && <Stack direction="row" justifyContent="space-between" gap={1} useFlexGap flexWrap="wrap"><Typography variant="caption" color="text.secondary">Actualización de origen: {time(query.data.updatedAt)} · Consulta: {time(query.data.fetchedAt)}</Typography><Typography variant="caption" color="text.secondary">Origen: órdenes de venta · actualización automática cada minuto</Typography></Stack>}
  </Stack>;
}
