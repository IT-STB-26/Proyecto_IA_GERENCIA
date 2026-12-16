import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Alert, Box, Button, LinearProgress, MenuItem, Paper, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableFooter, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import ColumnFilter from '../components/tables/ColumnFilter';
import { columnFilterOptions, matchesColumnFilters, type ColumnFilters } from '../utils/columnFilters';
import { apiClient } from '../api/client';
import type { OrderSummaryAmounts, OrderSummaryLine, OrderSummaryResponse } from '../types/purchaseOrderSummary';
import { sumOrderSummary, summaryWeight, type OrderSummaryUnit } from '../utils/purchaseOrderSummary';

const summaryColumns = ['Cliente', 'Estilo', 'Talla', 'Solicitado (Kilos)', 'Producido (Kilos)', 'Pendiente de producir (Kilos)', 'Atrasado (Kilos)', '% atrasado', 'HOSO Pequeño (lb)', 'HOSO Grande (lb)', 'HOSO total (lb, pendiente)'];
const summaryHeaderLines = [['Cliente'], ['Estilo'], ['Talla'], ['Solicitado', '(Kilos)'], ['Producido', '(Kilos)'], ['Pendiente de', 'producir (Kilos)'], ['Atrasado', '(Kilos)'], ['%', 'atrasado'], ['HOSO Pequeño', '(lb)'], ['HOSO Grande', '(lb)'], ['HOSO total', '(lb, pendiente)']];
function summaryValue(client: string, line: OrderSummaryLine, column: string): string | number {
  return [client, line.estilo, line.talla, line.solicitado, line.producido, line.pendiente_producir, line.atrasado, line.pct_atrasado,
    line.libras_hoso['Pequeño'], line.libras_hoso.Grande, line.libras_hoso_total][Number(column)];
}
const initialPeriods = ['2026-Q3Q4', '2027-Q1Q2'];
const amount = (value: number) => value.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const time = (value: string | null) => value ? new Date(value).toLocaleString('es-HN', { timeZone: 'America/Tegucigalpa' }) : 'No informada';
function AmountCells({ row, unit }: { row: OrderSummaryAmounts; unit: OrderSummaryUnit }) {
  return <>{[row.solicitado, row.producido, row.pendiente_producir, row.atrasado, row.pct_atrasado, row.libras_hoso['Pequeño'], row.libras_hoso.Grande, row.libras_hoso_total].map((value, i) =>
    <TableCell key={i} align="right" sx={{ fontWeight: i === 2 || i === 7 ? 700 : 'inherit' }}><Box component="span" sx={i === 3 && value > 0 ? { color: '#b91c1c', fontWeight: 700 } : undefined}>{amount(i < 4 ? summaryWeight(value, unit) : value)}{i === 4 ? '%' : ''}</Box></TableCell>)}</>;
}

export default function PurchaseOrderSummary({ userId }: { userId: string }) {
  const [unit, setUnit] = useState<OrderSummaryUnit>('kg');
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>({});
  const [periods, setPeriods] = useState(initialPeriods);
  const query = useQuery({ queryKey: ['purchase-order-summary', userId, periods.join(',')],
    queryFn: async ({ signal }) => (await apiClient.get<OrderSummaryResponse>('/purchase-orders/summary', { params: { pedidos: periods.join(',') }, signal })).data,
    staleTime: 30_000, refetchInterval: 60_000, retry: 1 });
  const all = query.data?.clientes ?? [];
  const filtered = Object.values(columnFilters).some(values => values.length);
  const clients = all.map(row => {
    const lineas = row.lineas.filter(line => matchesColumnFilters(columnFilters, key => summaryValue(row.cliente, line, key)));
    return { ...row, lineas, total: filtered ? sumOrderSummary(lineas) : row.total };
  }).filter(row => row.lineas.length);
  const total = !filtered && query.data ? query.data.total_general : sumOrderSummary(clients.map(row => row.total));
  const availablePeriods = [...new Set([...initialPeriods, ...(query.data?.pedidos_disponibles ?? []), ...periods])];
  const error = isAxiosError(query.error) && typeof query.error.response?.data?.error === 'string' ? query.error.response.data.error : 'No se pudo consultar el resumen de órdenes.';
  return <Stack spacing={1.5} useFlexGap sx={{ minWidth: 0, height: '100%', minHeight: 0, overflow: 'hidden', '& > :not(.order-summary-table)': { flexShrink: 0 } }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
      <Stack><Typography variant="h5" fontWeight={800}>Resumen de órdenes de compra</Typography><Typography variant="body2" color="text.secondary">Solicitado, producido y pendiente por cliente, estilo y talla · HOSO del pendiente</Typography></Stack>
      <Button variant="outlined" startIcon={<RefreshOutlinedIcon />} disabled={query.isFetching} onClick={() => void query.refetch()}>Actualizar</Button>
    </Stack>
    <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2.5 }}><Stack direction="row" gap={1.5} useFlexGap flexWrap="wrap">
      <TextField size="small" select label="Períodos de pedidos" value={periods} SelectProps={{ multiple: true }} sx={{ minWidth: 270 }} onChange={event => {
        const value = typeof event.target.value === 'string' ? event.target.value.split(',') : event.target.value as string[];
        if (value.length) setPeriods(value);
      }}>{availablePeriods.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
      <ToggleButtonGroup size="small" exclusive value={unit} aria-label="Unidad de peso" onChange={(_, value: OrderSummaryUnit | null) => { if (value) setUnit(value); }}>
        <ToggleButton value="kg">kg</ToggleButton><ToggleButton value="lb">lbs</ToggleButton>
      </ToggleButtonGroup>
      {filtered && <Button onClick={() => setColumnFilters({})}>Limpiar todos los filtros</Button>}
    </Stack></Paper>
    {query.isError && <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>Reintentar</Button>}>{error}{query.data ? ' Se conserva la última consulta correcta; revisa su fecha.' : ''}</Alert>}
    {query.isLoading && <Skeleton variant="rounded" height={200} />}
    {query.data && <>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 1 }}>
        {[
          { label: 'Solicitado', value: total.solicitado, note: `${clients.length} clientes · ${clients.reduce((count, row) => count + row.lineas.length, 0)} líneas`, color: '#2563eb' },
          { label: 'Producido', value: total.producido, note: 'Producción acumulada', color: '#0f766e' },
          { label: 'Pendiente de producir', value: total.pendiente_producir, note: 'Pendiente de producción', color: '#6366f1' },
          { label: 'Atrasado', value: total.atrasado, note: `${amount(total.pct_atrasado)}% de lo solicitado`, color: '#b91c1c' },
        ].map(metric => <Paper variant="outlined" key={metric.label} sx={{ px: 1.5, py: 1, borderRadius: 2, borderColor: '#e2e8f0', borderTop: `2px solid ${metric.color}`, minWidth: 0 }}>
          <Typography fontSize={11} fontWeight={700} color="text.secondary">{metric.label} ({unit === 'lb' ? 'lbs' : 'kg'})</Typography>
          <Typography fontSize={{ xs: 19, md: 24 }} fontWeight={800} color={metric.color} sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.25, my: 0.25, overflowWrap: 'anywhere' }}>{amount(summaryWeight(metric.value, unit))}</Typography>
          <Typography fontSize={10} color="text.secondary">{metric.note}{filtered ? ' · filtrado' : ''}</Typography>
        </Paper>)}
      </Box>
      <Paper className="order-summary-table" variant="outlined" sx={{ borderRadius: 2.5, overflow: 'hidden', flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {query.isFetching && <LinearProgress sx={{ flexShrink: 0 }} />}
        <TableContainer sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}><Table stickyHeader size="small" aria-label="Resumen de órdenes de compra" sx={{ width: '100%', tableLayout: 'fixed',
          '& th': { bgcolor: '#f5f7fb', fontWeight: 700, verticalAlign: 'middle' },
          '& thead th span': { overflowWrap: 'normal', wordBreak: 'normal' },
          '& td, & th': { px: { xs: 0.5, md: 1 }, py: 1.25, whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.5 },
          '& td': { fontVariantNumeric: 'tabular-nums' } }}>
          <colgroup>{[12, 8, 7, 9, 9, 11, 9, 7, 9, 9, 10].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
          <TableHead><TableRow>{summaryColumns.map((label, i) => <TableCell key={label} align={i > 2 ? 'right' : 'left'}>
            <Stack direction="row" alignItems="center" justifyContent={i > 2 ? 'flex-end' : 'space-between'} gap={0.25} sx={{ '& > span': { minWidth: 0 }, '& button': { p: 0.25, flexShrink: 0 } }}>
              <span>{summaryHeaderLines[i].map((text, index) => <Fragment key={text}>{index > 0 && <br />}{i >= 3 && i <= 6 ? text.replace('Kilos', unit === 'kg' ? 'kg' : 'lbs') : text}</Fragment>)}</span>{i < 3 && <ColumnFilter label={label} selected={columnFilters[String(i)] ?? []}
                options={columnFilterOptions(all.flatMap(row => row.lineas.map(line => summaryValue(row.cliente, line, String(i)))), value => typeof value === 'number' ? `${amount(value)}${i === 7 ? '%' : ''}` : value)}
                onChange={values => setColumnFilters(previous => ({ ...previous, [String(i)]: values }))} />}
            </Stack>
          </TableCell>)}</TableRow></TableHead>
          <TableBody>{clients.map(clientRow => {
            const groups = [...new Set(clientRow.lineas.map(line => line.estilo))].map(estilo => ({ estilo, lines: clientRow.lineas.filter(line => line.estilo === estilo) }));
            return <Fragment key={clientRow.cliente}>{groups.map((group, groupIndex) => <Fragment key={group.estilo}>
              {group.lines.map((line, i) => <Fragment key={line.talla}><TableRow hover>
                <TableCell sx={{ fontWeight: 700 }}>{groupIndex === 0 && i === 0 ? clientRow.cliente : ''}</TableCell><TableCell sx={{ fontWeight: 700 }}>{i === 0 ? group.estilo : ''}</TableCell><TableCell>{line.talla}</TableCell><AmountCells unit={unit} row={line} />
              </TableRow>{line.aviso && <TableRow><TableCell colSpan={11}><Alert severity="warning">{line.aviso}</Alert></TableCell></TableRow>}</Fragment>)}
              {group.lines.length > 1 && <TableRow sx={{ bgcolor: '#f3e8ff', '& td': { fontWeight: 700, borderTop: '1px solid #e9d5ff' } }}><TableCell /><TableCell colSpan={2}>Subtotal {group.estilo}</TableCell><AmountCells unit={unit} row={sumOrderSummary(group.lines)} /></TableRow>}
            </Fragment>)}<TableRow sx={{ bgcolor: '#e0f2fe', '& td': { fontWeight: 700, borderTop: '1px solid #bae6fd' } }}><TableCell colSpan={3}>Subtotal {clientRow.cliente}</TableCell><AmountCells unit={unit} row={clientRow.total} /></TableRow>
            {clientRow.total.aviso && <TableRow><TableCell colSpan={11}><Alert severity="warning">{clientRow.total.aviso}</Alert></TableCell></TableRow>}</Fragment>;
          })}{!clients.length && <TableRow><TableCell colSpan={11} align="center">No hay resultados para los filtros seleccionados.</TableCell></TableRow>}</TableBody>
          <TableFooter sx={{ position: 'sticky', bottom: 0, zIndex: 2, bgcolor: '#eaf3fa', '& td': { fontWeight: 800, color: 'text.primary', borderTop: '1px solid #cbd5e1' } }}><TableRow><TableCell colSpan={3}>{filtered ? 'Total filtrado' : 'Total'}</TableCell><AmountCells unit={unit} row={total} /></TableRow></TableFooter>
        </Table></TableContainer>
      </Paper>
      {total.aviso && <Alert severity="warning">{total.aviso}</Alert>}
      <Typography variant="caption" color="text.secondary">Actualización de origen: {time(query.data.actualizado)} · Consulta: {time(query.data.fetchedAt)} · actualización automática cada minuto</Typography>
    </>}
  </Stack>;
}
