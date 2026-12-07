import { useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, ButtonBase, Checkbox, CircularProgress, IconButton, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import SwapVertOutlinedIcon from '@mui/icons-material/SwapVertOutlined';
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { convertKilograms, WeightUnit } from '../utils/weightUnits';
import { ageFromDays, inventoryAge, sortStyles, todayInHonduras } from '../utils/inventoryAge';
import { PT_CATEGORIES, PT_CATEGORY_COLORS, PT_CATEGORY_LABELS, PtCategory } from '../utils/ptCategories';
import PtClientCategoriesDialog from '../components/PtClientCategoriesDialog';
import PtStyleOrderDialog from '../components/PtStyleOrderDialog';

type InventoryItem = { nombreCliente: string; estiloFinal: string; fechaProduccion: string; pesoKilos: number; cantidadSerial: number };
type PtResponse = { items: InventoryItem[]; categories: Record<string, PtCategory>; styleOrder?: string[] };
/** Columna del resumen y card: una categoría o los clientes sin categoría. */
type Bucket = PtCategory | 'sin';
/** Detalle abierto desde una card; null muestra el resumen por estilo. */
type Detail = Bucket | 'todos' | null;
/** Promedio de antigüedad ponderado por peso. */
type AgeAverage = { weightedDays: number; weight: number };
type AgeRow = { label: string; order: number; values: Map<string, number>; total: number };
type ClientGroup = { cliente: string; ages: AgeRow[]; values: Map<string, number>; total: number; age: AgeAverage };

const UNIT_KEY = 'inventory-pt-unit';
const INVENTORY_REFRESH_MS = 5 * 60_000;
const bucketLabel = (bucket: Bucket) => bucket === 'sin' ? 'Sin categoría' : PT_CATEGORY_LABELS[bucket];
const detailLabel = (detail: Exclude<Detail, null>) => detail === 'todos' ? 'Todos los clientes' : bucketLabel(detail);
const formatNumber = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const add = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value);
const averageLabel = (age: AgeAverage) => age.weight > 0 ? `Prom. ${ageFromDays(age.weightedDays / age.weight).label}` : '';
const averageDays = (age: AgeAverage) => age.weight > 0 ? Math.round(age.weightedDays / age.weight) : null;

const BORDER = { borderRight: '1px solid', borderRightColor: 'divider', borderBottom: '1px solid', borderBottomColor: 'divider' } as const;
const HEADER_SX = { fontWeight: 800, bgcolor: '#f1f5f9', whiteSpace: 'nowrap', ...BORDER } as const;
const TOTAL_ROW_SX = { position: 'sticky', bottom: 0, zIndex: 3, '& td': { bgcolor: 'primary.main', color: 'primary.contrastText', fontWeight: 800 } } as const;
const STYLE_W = 170;
/** Alto fijo de la primera fila del encabezado del detalle, para fijar la segunda debajo. */
const HEAD_ROW_H = 58;

function readUnit(userId: string): WeightUnit {
  try { return localStorage.getItem(`${UNIT_KEY}:${userId}`) === 'kg' ? 'kg' : 'lbs'; } catch { return 'lbs'; }
}

export default function InventoryPtPage({ userId, canCategorize, canOrderStyles }: { userId: string; canCategorize: boolean; canOrderStyles: boolean }) {
  const cache = useQueryClient();
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(() => readUnit(userId));
  // Al entrar siempre se muestra el resumen por estilo.
  const [detail, setDetail] = useState<Detail>(null);
  const [categorizing, setCategorizing] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [clientFilter, setClientFilter] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Consulta propia: incluye producciones sin orden de compra; no comparte caché con Inventario Exportaciones.
  const queryKey = ['inventory-pt', userId];
  const inventoryQuery = useQuery<PtResponse>({
    queryKey,
    queryFn: async ({ signal }) => (await apiClient.get<PtResponse>('/inventory/pt', { signal })).data,
    staleTime: 0,
    refetchInterval: INVENTORY_REFRESH_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  const items = useMemo(() => inventoryQuery.data?.items ?? [], [inventoryQuery.data]);
  const categories = useMemo(() => inventoryQuery.data?.categories ?? {}, [inventoryQuery.data]);
  const styleOrder = useMemo(() => inventoryQuery.data?.styleOrder ?? [], [inventoryQuery.data]);
  const bucketOf = (cliente: string): Bucket => categories[cliente] ?? 'sin';
  const inDetail = (cliente: string, view: Detail) => view === 'todos' || bucketOf(cliente) === view;
  const allClients = useMemo(() => Array.from(new Set(items.map(item => item.nombreCliente))).sort((a, b) => a.localeCompare(b, 'es')), [items]);
  const allStyles = useMemo(() => sortStyles(items.map(item => item.estiloFinal), styleOrder), [items, styleOrder]);

  /** Resumen: estilos en filas y categorías en columnas, más los totales de las cards. */
  const summary = useMemo(() => {
    const byStyle = new Map<string, Map<Bucket, number>>();
    const totals = new Map<Bucket, number>();
    const clientsPerBucket = new Map<Bucket, Set<string>>();
    let grandTotal = 0;
    for (const item of items) {
      const value = convertKilograms(item.pesoKilos, weightUnit);
      const bucket = categories[item.nombreCliente] ?? 'sin';
      const row = byStyle.get(item.estiloFinal) ?? new Map<Bucket, number>();
      add(row as Map<string, number>, bucket, value);
      byStyle.set(item.estiloFinal, row);
      add(totals as Map<string, number>, bucket, value);
      clientsPerBucket.set(bucket, (clientsPerBucket.get(bucket) ?? new Set()).add(item.nombreCliente));
      grandTotal += value;
    }
    const buckets: Bucket[] = [...PT_CATEGORIES, ...(totals.has('sin') ? ['sin' as const] : [])];
    const rows = allStyles.map(estilo => {
      const values = byStyle.get(estilo) ?? new Map<Bucket, number>();
      return { estilo, values, total: Array.from(values.values()).reduce((sum, value) => sum + value, 0) };
    });
    return { buckets, rows, totals, grandTotal, clientCounts: new Map(Array.from(clientsPerBucket.entries()).map(([bucket, set]) => [bucket, set.size])) };
  }, [items, categories, weightUnit, allStyles]);

  /** Detalle por cliente y antigüedad de la card seleccionada. */
  const report = useMemo(() => {
    const today = todayInHonduras();
    const visible = detail === null ? [] : items.filter(item => (detail === 'todos' || (categories[item.nombreCliente] ?? 'sin') === detail)
      && (!clientFilter.length || clientFilter.includes(item.nombreCliente)));
    const estilos = sortStyles(visible.map(item => item.estiloFinal), styleOrder);
    const groups = new Map<string, { ages: Map<string, AgeRow>; values: Map<string, number>; total: number; age: AgeAverage }>();
    const totals = new Map<string, number>();
    const totalAge: AgeAverage = { weightedDays: 0, weight: 0 };
    let grandTotal = 0;
    for (const item of visible) {
      const value = convertKilograms(item.pesoKilos, weightUnit);
      const age = inventoryAge(item.fechaProduccion, today);
      const group = groups.get(item.nombreCliente) ?? { ages: new Map(), values: new Map(), total: 0, age: { weightedDays: 0, weight: 0 } };
      const row = group.ages.get(age.label) ?? { label: age.label, order: age.order, values: new Map(), total: 0 };
      add(row.values, item.estiloFinal, value); row.total += value;
      add(group.values, item.estiloFinal, value); group.total += value;
      add(totals, item.estiloFinal, value); grandTotal += value;
      if (age.days !== null && item.pesoKilos > 0) {
        group.age.weightedDays += age.days * item.pesoKilos; group.age.weight += item.pesoKilos;
        totalAge.weightedDays += age.days * item.pesoKilos; totalAge.weight += item.pesoKilos;
      }
      group.ages.set(age.label, row);
      groups.set(item.nombreCliente, group);
    }
    const clientGroups: ClientGroup[] = Array.from(groups.entries())
      .map(([cliente, group]) => ({ cliente, values: group.values, total: group.total, age: group.age, ages: Array.from(group.ages.values()).sort((a, b) => b.order - a.order) }))
      .sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'));
    return { estilos, clientGroups, totals, grandTotal, totalAge };
  }, [items, clientFilter, weightUnit, categories, detail, styleOrder]);

  const changeUnit = (next: WeightUnit) => {
    setWeightUnit(next);
    try { localStorage.setItem(`${UNIT_KEY}:${userId}`, next); } catch { /* Solo preferencia visual. */ }
  };
  const openDetail = (next: Detail) => {
    const view = next === detail ? null : next;
    setDetail(view);
    setClientFilter(current => current.filter(cliente => inDetail(cliente, view)));
  };
  const toggleClient = (cliente: string) => setCollapsed(current => {
    const next = new Set(current);
    if (next.has(cliente)) next.delete(cliente); else next.add(cliente);
    return next;
  });
  const allCollapsed = report.clientGroups.length > 0 && report.clientGroups.every(group => collapsed.has(group.cliente));
  const cell = (value: number | undefined) => value ? formatNumber(value) : '';
  const unitLabel = weightUnit === 'lbs' ? 'lb' : 'kg';
  const error = inventoryQuery.isError
    ? inventoryQuery.data ? 'No se pudo actualizar el inventario. Se muestran los últimos datos cargados.' : 'No se pudo cargar el inventario. Intenta nuevamente.'
    : '';
  const cards: { id: Exclude<Detail, null>; label: string; value: number; clients: number }[] = [
    ...summary.buckets.map(bucket => ({ id: bucket, label: bucketLabel(bucket), value: summary.totals.get(bucket) ?? 0, clients: summary.clientCounts.get(bucket) ?? 0 })),
    { id: 'todos', label: 'Total', value: summary.grandTotal, clients: allClients.length },
  ];
  const ageCell = (age: AgeAverage) => {
    const days = averageDays(age);
    return days === null ? '' : <Tooltip title={`Promedio ponderado por peso: ${days.toLocaleString('en-US')} días`}><span>{averageLabel(age)}</span></Tooltip>;
  };

  return (
    <Stack sx={{ height: '100%', minHeight: 0, py: 1 }} spacing={1.25}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
        <Box><Typography variant="h5" fontWeight={800}>Inventario</Typography><Typography color="text.secondary">Producto disponible por categoría, estilo, cliente y antigüedad.</Typography></Box>
        <Stack direction="row" gap={1} flexWrap="wrap">
          {canOrderStyles && <Button variant="outlined" startIcon={<SwapVertOutlinedIcon />} disabled={!inventoryQuery.data || !allStyles.length} onClick={() => setOrdering(true)}>Ordenar estilos</Button>}
          {canCategorize && <Button variant="contained" startIcon={<CategoryOutlinedIcon />} disabled={!inventoryQuery.data} onClick={() => setCategorizing(true)}>Categorizar clientes</Button>}
          <Button variant="outlined" startIcon={<RefreshOutlinedIcon />} onClick={() => void inventoryQuery.refetch()} disabled={inventoryQuery.isFetching}>{inventoryQuery.isFetching ? 'Actualizando…' : 'Actualizar'}</Button>
        </Stack>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Todos los clientes, incluidas las producciones sin orden de compra · Da clic en una tarjeta para ver el detalle por cliente · Actualización automática cada 5 min{inventoryQuery.dataUpdatedAt > 0 ? ` · Última actualización: ${new Date(inventoryQuery.dataUpdatedAt).toLocaleTimeString('es-HN')}` : ''}
      </Typography>

      {categorizing && <PtClientCategoriesDialog clients={allClients} categories={categories} onClose={() => setCategorizing(false)}
        onSaved={saved => { cache.setQueryData<PtResponse>(queryKey, current => current ? { ...current, categories: saved } : current); setCategorizing(false); }} />}
      {ordering && <PtStyleOrderDialog styles={allStyles} savedOrder={styleOrder} onClose={() => setOrdering(false)}
        onSaved={saved => { cache.setQueryData<PtResponse>(queryKey, current => current ? { ...current, styleOrder: saved } : current); setOrdering(false); }} />}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: `repeat(${cards.length}, minmax(0, 1fr))` }, gap: 1 }}>
        {cards.map(card => {
          const active = detail === card.id;
          const color = card.id === 'todos' ? null : PT_CATEGORY_COLORS[card.id];
          return <ButtonBase key={card.id} onClick={() => openDetail(card.id)} disabled={!inventoryQuery.data} aria-pressed={active} aria-label={`${active ? 'Volver al resumen' : 'Ver detalle'} de ${card.label}`}
            sx={{ display: 'block', textAlign: 'left', borderRadius: 1.5, border: '1px solid', borderLeft: '5px solid', borderColor: color?.border ?? 'divider', borderLeftColor: color?.border ?? 'primary.light', bgcolor: color?.bg ?? '#f8fafc',
              boxShadow: active ? `0 0 0 2px ${color?.text ?? '#164a8b'}` : 'none', px: 1.5, py: 1.1, transition: 'box-shadow .15s, filter .15s', '&:hover': { filter: 'brightness(0.97)' } }}>
            <Typography variant="caption" fontWeight={800} sx={{ color: color?.text ?? 'text.secondary', textTransform: 'uppercase', letterSpacing: .3 }}>{card.label}{active ? ' · viendo detalle' : ''}</Typography>
            <Typography variant="h6" fontWeight={800} color="text.primary" sx={{ lineHeight: 1.3 }}>{inventoryQuery.isLoading ? '—' : formatNumber(card.value)} <Typography component="span" variant="caption" color="text.secondary">{unitLabel}</Typography></Typography>
            <Typography variant="caption" color="text.secondary">{card.clients} {card.clients === 1 ? 'cliente' : 'clientes'}</Typography>
          </ButtonBase>;
        })}
      </Box>

      <Stack direction="row" alignItems="center" gap={1.5} flexWrap="wrap">
        {detail !== null && <Button size="small" startIcon={<ArrowBackOutlinedIcon />} onClick={() => openDetail(null)} sx={{ whiteSpace: 'nowrap' }}>Resumen por estilo</Button>}
        <Typography variant="subtitle2" fontWeight={800}>{detail === null ? 'Resumen por estilo' : `Detalle — ${detailLabel(detail)}`}</Typography>
        <ToggleButtonGroup size="small" exclusive value={weightUnit} aria-label="Unidad de peso" onChange={(_event, next: WeightUnit | null) => { if (next) changeUnit(next); }}>
          <ToggleButton value="lbs">Peso libras</ToggleButton>
          <ToggleButton value="kg">Peso kilos</ToggleButton>
        </ToggleButtonGroup>
        {detail !== null && <>
          <Autocomplete multiple disableCloseOnSelect size="small" options={allClients.filter(cliente => inDetail(cliente, detail))} value={clientFilter} onChange={(_event, value) => setClientFilter(value)} limitTags={2}
            renderOption={(props, option, { selected }) => <li {...props}><Checkbox size="small" checked={selected} sx={{ mr: 1, p: .25 }} />{option}</li>}
            renderInput={params => <TextField {...params} placeholder={clientFilter.length ? '' : 'Todos los clientes'} label="Nombre cliente" />} sx={{ minWidth: 220, flex: '1 1 260px', maxWidth: 420 }} />
          <Button size="small" sx={{ whiteSpace: 'nowrap' }} disabled={!report.clientGroups.length} onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(report.clientGroups.map(group => group.cliente)))}>{allCollapsed ? 'Expandir todo' : 'Contraer todo'}</Button>
        </>}
      </Stack>

      {error && <Alert severity="error" action={<Button color="inherit" onClick={() => void inventoryQuery.refetch()}>Reintentar</Button>}>{error}</Alert>}

      <TableContainer component={Paper} elevation={0} sx={{ border: 1, borderColor: 'divider', flex: 1, minHeight: 0 }}>
        {inventoryQuery.isLoading ? <Box sx={{ minHeight: 280, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>
          : detail === null ? (summary.rows.length === 0
            ? <Stack sx={{ minHeight: 280 }} alignItems="center" justifyContent="center" spacing={1} color="text.secondary"><Inventory2OutlinedIcon sx={{ fontSize: 42 }} /><Typography>No hay inventario para mostrar.</Typography></Stack>
            : <Table stickyHeader size="small" sx={{ borderCollapse: 'separate', borderSpacing: 0, '& td': BORDER }}>
              <TableHead><TableRow>
                <TableCell align="center" sx={{ ...HEADER_SX, width: 48 }}>#</TableCell>
                <TableCell sx={{ ...HEADER_SX, minWidth: 160 }}>Estilo</TableCell>
                {summary.buckets.map(bucket => <TableCell key={bucket} align="right" sx={{ ...HEADER_SX, minWidth: 140, bgcolor: PT_CATEGORY_COLORS[bucket].bg, color: PT_CATEGORY_COLORS[bucket].text, borderTop: `3px solid ${PT_CATEGORY_COLORS[bucket].border}` }}>{bucketLabel(bucket)}</TableCell>)}
                <TableCell align="right" sx={{ ...HEADER_SX, minWidth: 140 }}>Total</TableCell>
              </TableRow></TableHead>
              <TableBody>
                {summary.rows.map((row, index) => <TableRow key={row.estilo} hover>
                  <TableCell align="center" sx={{ color: 'text.secondary' }}>{index + 1}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{row.estilo}</TableCell>
                  {summary.buckets.map(bucket => <TableCell key={bucket} align="right" sx={{ bgcolor: PT_CATEGORY_COLORS[bucket].soft }}>{cell(row.values.get(bucket))}</TableCell>)}
                  <TableCell align="right" sx={{ fontWeight: 800 }}>{cell(row.total)}</TableCell>
                </TableRow>)}
                <TableRow sx={TOTAL_ROW_SX}>
                  <TableCell colSpan={2}>Total</TableCell>
                  {summary.buckets.map(bucket => <TableCell key={bucket} align="right">{cell(summary.totals.get(bucket))}</TableCell>)}
                  <TableCell align="right">{cell(summary.grandTotal)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>)
          : report.clientGroups.length === 0 ? <Stack sx={{ minHeight: 280 }} alignItems="center" justifyContent="center" spacing={1} color="text.secondary"><Inventory2OutlinedIcon sx={{ fontSize: 42 }} /><Typography>{`No hay clientes con inventario en ${detailLabel(detail)}.`}</Typography></Stack>
          : <Table size="small" sx={{ borderCollapse: 'separate', borderSpacing: 0, '& td, & th': BORDER }}>
            {/* Detalle transpuesto: estilos en filas; clientes y su antigüedad en columnas. */}
            <TableHead>
              <TableRow>
                <TableCell sx={{ ...HEADER_SX, position: 'sticky', top: 0, left: 0, zIndex: 5, minWidth: STYLE_W, height: HEAD_ROW_H, boxSizing: 'border-box' }}>Nombre cliente</TableCell>
                {report.clientGroups.map(group => {
                  const isCollapsed = collapsed.has(group.cliente);
                  const color = PT_CATEGORY_COLORS[bucketOf(group.cliente)];
                  return <TableCell key={group.cliente} colSpan={isCollapsed ? 1 : group.ages.length + 1}
                    sx={{ ...HEADER_SX, position: 'sticky', top: 0, zIndex: 3, height: HEAD_ROW_H, boxSizing: 'border-box', bgcolor: color.bg, borderTop: `3px solid ${color.border}`, verticalAlign: 'top', whiteSpace: 'nowrap', minWidth: 150 }}>
                    <Stack direction="row" alignItems="flex-start" spacing={.25}>
                      <IconButton size="small" sx={{ p: 0, mt: '-1px' }} aria-label={isCollapsed ? `Expandir ${group.cliente}` : `Contraer ${group.cliente}`} onClick={() => toggleClient(group.cliente)}>{isCollapsed ? <ChevronRightIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}</IconButton>
                      <Box component="span">{group.cliente}{detail === 'todos' && <Typography component="span" variant="caption" sx={{ display: 'block', fontWeight: 600, color: color.text }}>{bucketLabel(bucketOf(group.cliente))}</Typography>}</Box>
                    </Stack>
                  </TableCell>;
                })}
                <TableCell align="right" rowSpan={2} sx={{ ...HEADER_SX, position: 'sticky', top: 0, zIndex: 3, minWidth: 130, verticalAlign: 'bottom' }}>Gran total<Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 700 }}>{averageLabel(report.totalAge)}</Typography></TableCell>
              </TableRow>
              <TableRow>
                <TableCell sx={{ ...HEADER_SX, position: 'sticky', top: HEAD_ROW_H, left: 0, zIndex: 5 }}>Estilo \ Antigüedad</TableCell>
                {report.clientGroups.flatMap(group => {
                  const color = PT_CATEGORY_COLORS[bucketOf(group.cliente)];
                  const sx = { ...HEADER_SX, position: 'sticky', top: HEAD_ROW_H, zIndex: 3 } as const;
                  const total = <TableCell key={`${group.cliente}-total`} align="right" sx={{ ...sx, bgcolor: color.bg, minWidth: 120 }}>
                    {collapsed.has(group.cliente) ? ageCell(group.age) : <>Total<Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 700 }}>{ageCell(group.age)}</Typography></>}
                  </TableCell>;
                  return collapsed.has(group.cliente) ? [total] : [
                    ...group.ages.map(age => <TableCell key={`${group.cliente}-${age.label}`} align="right" sx={{ ...sx, bgcolor: color.soft, fontWeight: 700, minWidth: 100 }}>{age.label}</TableCell>),
                    total,
                  ];
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              {report.estilos.map(estilo => <TableRow key={estilo} hover>
                <TableCell sx={{ position: 'sticky', left: 0, zIndex: 1, bgcolor: 'background.paper', fontWeight: 700, whiteSpace: 'nowrap' }}>{estilo}</TableCell>
                {report.clientGroups.flatMap(group => {
                  const color = PT_CATEGORY_COLORS[bucketOf(group.cliente)];
                  const total = <TableCell key={`${group.cliente}-total`} align="right" sx={{ fontWeight: 800, bgcolor: color.soft }}>{cell(group.values.get(estilo))}</TableCell>;
                  return collapsed.has(group.cliente) ? [total] : [
                    ...group.ages.map(age => <TableCell key={`${group.cliente}-${age.label}`} align="right">{cell(age.values.get(estilo))}</TableCell>),
                    total,
                  ];
                })}
                <TableCell align="right" sx={{ fontWeight: 800 }}>{cell(report.totals.get(estilo))}</TableCell>
              </TableRow>)}
              <TableRow sx={TOTAL_ROW_SX}>
                <TableCell sx={{ position: 'sticky', left: 0, zIndex: 4 }}>Total</TableCell>
                {report.clientGroups.flatMap(group => {
                  const total = <TableCell key={`${group.cliente}-total`} align="right">{cell(group.total)}</TableCell>;
                  return collapsed.has(group.cliente) ? [total] : [
                    ...group.ages.map(age => <TableCell key={`${group.cliente}-${age.label}`} align="right">{cell(age.total)}</TableCell>),
                    total,
                  ];
                })}
                <TableCell align="right">{cell(report.grandTotal)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>}
      </TableContainer>
    </Stack>
  );
}
