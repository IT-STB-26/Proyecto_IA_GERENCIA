import { Fragment, useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Checkbox, CircularProgress, IconButton, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { convertKilograms, WeightUnit } from '../utils/weightUnits';
import { inventoryAge, todayInHonduras } from '../utils/inventoryAge';
import { PT_CATEGORIES, PT_CATEGORY_LABELS, PtCategory } from '../utils/ptCategories';
import PtClientCategoriesDialog from '../components/PtClientCategoriesDialog';

type InventoryItem = { nombreCliente: string; estiloFinal: string; fechaProduccion: string; pesoKilos: number; cantidadSerial: number };
type AgeRow = { label: string; order: number; values: Map<string, number>; total: number };
type CategoryFilter = 'todos' | PtCategory | 'sin';
type PtResponse = { items: InventoryItem[]; categories: Record<string, PtCategory> };
type ClientGroup = { cliente: string; ages: AgeRow[]; values: Map<string, number>; total: number };

const UNIT_KEY = 'inventory-pt-unit';
const CATEGORY_KEY = 'inventory-pt-category';
const CATEGORY_FILTERS: CategoryFilter[] = ['todos', ...PT_CATEGORIES, 'sin'];
const categoryFilterLabel = (value: CategoryFilter) => value === 'todos' ? 'Todos' : value === 'sin' ? 'Sin categoría' : PT_CATEGORY_LABELS[value];
const INVENTORY_REFRESH_MS = 5 * 60_000;
const formatNumber = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const add = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value);

const BORDER = { borderRight: '1px solid', borderRightColor: 'divider', borderBottom: '1px solid', borderBottomColor: 'divider' } as const;
const HEADER_SX = { fontWeight: 800, bgcolor: '#f1f5f9', whiteSpace: 'nowrap', ...BORDER } as const;
const CLIENT_W = 260;
const AGE_W = 110;

function readUnit(userId: string): WeightUnit {
  try { return localStorage.getItem(`${UNIT_KEY}:${userId}`) === 'lbs' ? 'lbs' : 'kg'; } catch { return 'kg'; }
}

function readCategory(userId: string): CategoryFilter {
  try { const value = localStorage.getItem(`${CATEGORY_KEY}:${userId}`); return CATEGORY_FILTERS.includes(value as CategoryFilter) ? value as CategoryFilter : 'todos'; } catch { return 'todos'; }
}

export default function InventoryPtPage({ userId, canCategorize }: { userId: string; canCategorize: boolean }) {
  const cache = useQueryClient();
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(() => readUnit(userId));
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>(() => readCategory(userId));
  const [categorizing, setCategorizing] = useState(false);
  const [clientFilter, setClientFilter] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // Consulta propia: incluye producciones sin orden de compra; no comparte caché con Inventario Exportaciones.
  const inventoryQuery = useQuery<PtResponse>({
    queryKey: ['inventory-pt', userId],
    queryFn: async ({ signal }) => (await apiClient.get<PtResponse>('/inventory/pt', { signal })).data,
    staleTime: 0,
    refetchInterval: INVENTORY_REFRESH_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  const items = useMemo(() => inventoryQuery.data?.items ?? [], [inventoryQuery.data]);
  const categories = useMemo(() => inventoryQuery.data?.categories ?? {}, [inventoryQuery.data]);
  const allClients = useMemo(() => Array.from(new Set(items.map(item => item.nombreCliente))).sort((a, b) => a.localeCompare(b, 'es')), [items]);
  const inCategory = (cliente: string, filter: CategoryFilter) => filter === 'todos' || (filter === 'sin' ? !categories[cliente] : categories[cliente] === filter);
  const clients = allClients.filter(cliente => inCategory(cliente, categoryFilter));
  const categoryCounts = Object.fromEntries(CATEGORY_FILTERS.map(filter => [filter, allClients.filter(cliente => inCategory(cliente, filter)).length])) as Record<CategoryFilter, number>;

  const report = useMemo(() => {
    const today = todayInHonduras();
    const visible = items.filter(item => (categoryFilter === 'todos' || (categoryFilter === 'sin' ? !categories[item.nombreCliente] : categories[item.nombreCliente] === categoryFilter))
      && (!clientFilter.length || clientFilter.includes(item.nombreCliente)));
    const estilos = Array.from(new Set(visible.map(item => item.estiloFinal))).sort((a, b) => a.localeCompare(b, 'es'));
    const groups = new Map<string, { ages: Map<string, AgeRow>; values: Map<string, number>; total: number }>();
    const totals = new Map<string, number>();
    let grandTotal = 0;
    for (const item of visible) {
      const value = convertKilograms(item.pesoKilos, weightUnit);
      const age = inventoryAge(item.fechaProduccion, today);
      const group = groups.get(item.nombreCliente) ?? { ages: new Map(), values: new Map(), total: 0 };
      const row = group.ages.get(age.label) ?? { label: age.label, order: age.order, values: new Map(), total: 0 };
      add(row.values, item.estiloFinal, value); row.total += value;
      add(group.values, item.estiloFinal, value); group.total += value;
      add(totals, item.estiloFinal, value); grandTotal += value;
      group.ages.set(age.label, row);
      groups.set(item.nombreCliente, group);
    }
    const clientGroups: ClientGroup[] = Array.from(groups.entries())
      .map(([cliente, group]) => ({ cliente, values: group.values, total: group.total, ages: Array.from(group.ages.values()).sort((a, b) => b.order - a.order) }))
      .sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'));
    return { estilos, clientGroups, totals, grandTotal };
  }, [items, clientFilter, weightUnit, categories, categoryFilter]);

  const changeUnit = (next: WeightUnit) => {
    setWeightUnit(next);
    try { localStorage.setItem(`${UNIT_KEY}:${userId}`, next); } catch { /* Solo preferencia visual. */ }
  };
  const changeCategory = (next: CategoryFilter) => {
    setCategoryFilter(next);
    setClientFilter(current => current.filter(cliente => inCategory(cliente, next)));
    try { localStorage.setItem(`${CATEGORY_KEY}:${userId}`, next); } catch { /* Solo preferencia visual. */ }
  };
  const toggleClient = (cliente: string) => setCollapsed(current => {
    const next = new Set(current);
    if (next.has(cliente)) next.delete(cliente); else next.add(cliente);
    return next;
  });
  const allCollapsed = report.clientGroups.length > 0 && report.clientGroups.every(group => collapsed.has(group.cliente));
  const cell = (value: number | undefined) => value ? formatNumber(value) : '';
  const error = inventoryQuery.isError
    ? inventoryQuery.data ? 'No se pudo actualizar el inventario. Se muestran los últimos datos cargados.' : 'No se pudo cargar el inventario. Intenta nuevamente.'
    : '';

  return (
    <Stack sx={{ height: '100%', minHeight: 0, py: 1 }} spacing={1.25}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
        <Box><Typography variant="h5" fontWeight={800}>Inventario</Typography><Typography color="text.secondary">Producto disponible por cliente, antigüedad y estilo.</Typography></Box>
        <Stack direction="row" gap={1}>
          {canCategorize && <Button variant="contained" startIcon={<CategoryOutlinedIcon />} disabled={!inventoryQuery.data} onClick={() => setCategorizing(true)}>Categorizar clientes</Button>}
          <Button variant="outlined" startIcon={<RefreshOutlinedIcon />} onClick={() => void inventoryQuery.refetch()} disabled={inventoryQuery.isFetching}>{inventoryQuery.isFetching ? 'Actualizando…' : 'Actualizar'}</Button>
        </Stack>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Todos los clientes, incluidas las producciones sin orden de compra · Antigüedad según la fecha de producción · Actualización automática cada 5 min{inventoryQuery.dataUpdatedAt > 0 ? ` · Última actualización: ${new Date(inventoryQuery.dataUpdatedAt).toLocaleTimeString('es-HN')}` : ''}
      </Typography>

      {categorizing && <PtClientCategoriesDialog clients={allClients} categories={categories} onClose={() => setCategorizing(false)}
        onSaved={saved => { cache.setQueryData<PtResponse>(['inventory-pt', userId], current => current ? { ...current, categories: saved } : current); setCategorizing(false); }} />}

      <Stack direction="row" alignItems="center" gap={1.5} flexWrap="wrap">
        <Typography variant="caption" fontWeight={800} color="text.secondary">CATEGORÍA</Typography>
        <ToggleButtonGroup size="small" exclusive value={categoryFilter} aria-label="Categoría de clientes" onChange={(_event, next: CategoryFilter | null) => { if (next) changeCategory(next); }}
          sx={{ '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700 } }}>
          {CATEGORY_FILTERS.filter(filter => filter !== 'sin' || categoryCounts.sin > 0 || categoryFilter === 'sin').map(filter => <ToggleButton key={filter} value={filter}>{categoryFilterLabel(filter)} ({categoryCounts[filter]})</ToggleButton>)}
        </ToggleButtonGroup>
        <ToggleButtonGroup size="small" exclusive value={weightUnit} aria-label="Unidad de peso" onChange={(_event, next: WeightUnit | null) => { if (next) changeUnit(next); }}>
          <ToggleButton value="kg">Peso kilos</ToggleButton>
          <ToggleButton value="lbs">Peso libras</ToggleButton>
        </ToggleButtonGroup>
        <Autocomplete multiple disableCloseOnSelect size="small" options={clients} value={clientFilter} onChange={(_event, value) => setClientFilter(value)} limitTags={2}
          renderOption={(props, option, { selected }) => <li {...props}><Checkbox size="small" checked={selected} sx={{ mr: 1, p: .25 }} />{option}</li>}
          renderInput={params => <TextField {...params} placeholder={clientFilter.length ? '' : 'Todos los clientes'} label="Nombre cliente" />} sx={{ minWidth: 220, flex: '1 1 260px', maxWidth: 420 }} />
        <Button size="small" sx={{ whiteSpace: 'nowrap' }} disabled={!report.clientGroups.length} onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(report.clientGroups.map(group => group.cliente)))}>{allCollapsed ? 'Expandir todo' : 'Contraer todo'}</Button>
      </Stack>

      {error && <Alert severity="error" action={<Button color="inherit" onClick={() => void inventoryQuery.refetch()}>Reintentar</Button>}>{error}</Alert>}

      <TableContainer component={Paper} elevation={0} sx={{ border: 1, borderColor: 'divider', flex: 1, minHeight: 0 }}>
        {inventoryQuery.isLoading ? <Box sx={{ minHeight: 280, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>
          : report.clientGroups.length === 0 ? <Stack sx={{ minHeight: 280 }} alignItems="center" justifyContent="center" spacing={1} color="text.secondary"><Inventory2OutlinedIcon sx={{ fontSize: 42 }} /><Typography>{categoryFilter === 'todos' ? 'No hay inventario para mostrar.' : `No hay clientes con inventario en ${categoryFilterLabel(categoryFilter)}.`}</Typography></Stack>
          : <Table stickyHeader size="small" sx={{ borderCollapse: 'separate', borderSpacing: 0, '& td': BORDER }}>
            <TableHead><TableRow>
              <TableCell sx={{ ...HEADER_SX, position: 'sticky', left: 0, zIndex: 4, minWidth: CLIENT_W, maxWidth: CLIENT_W }}>Nombre cliente</TableCell>
              <TableCell sx={{ ...HEADER_SX, position: 'sticky', left: CLIENT_W, zIndex: 4, minWidth: AGE_W }}>Antigüedad</TableCell>
              {report.estilos.map(estilo => <TableCell key={estilo} align="right" sx={{ ...HEADER_SX, minWidth: 110 }}>{estilo}</TableCell>)}
              <TableCell align="right" sx={{ ...HEADER_SX, minWidth: 120 }}>Gran total</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {report.clientGroups.map(group => {
                const isCollapsed = collapsed.has(group.cliente);
                const clientCell = (rowSpan: number) => <TableCell rowSpan={rowSpan} sx={{ position: 'sticky', left: 0, zIndex: 1, bgcolor: 'background.paper', verticalAlign: 'top', fontWeight: 700, minWidth: CLIENT_W, maxWidth: CLIENT_W }}>
                  <Stack direction="row" alignItems="flex-start" spacing={.25}>
                    <IconButton size="small" sx={{ p: 0, mt: '-1px' }} aria-label={isCollapsed ? `Expandir ${group.cliente}` : `Contraer ${group.cliente}`} onClick={() => toggleClient(group.cliente)}>{isCollapsed ? <ChevronRightIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}</IconButton>
                    <Box component="span">{group.cliente}{categoryFilter === 'todos' && <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>{categories[group.cliente] ? PT_CATEGORY_LABELS[categories[group.cliente]] : 'Sin categoría'}</Typography>}</Box>
                  </Stack>
                </TableCell>;
                return <Fragment key={group.cliente}>
                  {!isCollapsed && group.ages.map((age, index) => <TableRow key={age.label} hover>
                    {index === 0 && clientCell(group.ages.length)}
                    <TableCell sx={{ position: 'sticky', left: CLIENT_W, zIndex: 1, bgcolor: 'background.paper', whiteSpace: 'nowrap' }}>{age.label}</TableCell>
                    {report.estilos.map(estilo => <TableCell key={estilo} align="right">{cell(age.values.get(estilo))}</TableCell>)}
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{cell(age.total)}</TableCell>
                  </TableRow>)}
                  <TableRow sx={{ bgcolor: 'rgba(22, 74, 139, 0.07)', '& td': { fontWeight: 800 } }}>
                    {isCollapsed ? clientCell(1) : <TableCell sx={{ position: 'sticky', left: 0, zIndex: 1, bgcolor: '#eef2f8', minWidth: CLIENT_W, maxWidth: CLIENT_W }}>{group.cliente} Total</TableCell>}
                    <TableCell sx={{ position: 'sticky', left: CLIENT_W, zIndex: 1, bgcolor: '#eef2f8' }}>{isCollapsed ? 'Total' : ''}</TableCell>
                    {report.estilos.map(estilo => <TableCell key={estilo} align="right">{cell(group.values.get(estilo))}</TableCell>)}
                    <TableCell align="right">{cell(group.total)}</TableCell>
                  </TableRow>
                </Fragment>;
              })}
              <TableRow sx={{ position: 'sticky', bottom: 0, zIndex: 3, '& td': { bgcolor: 'primary.main', color: 'primary.contrastText', fontWeight: 800 } }}>
                <TableCell colSpan={2} sx={{ position: 'sticky', left: 0, zIndex: 4 }}>Gran total</TableCell>
                {report.estilos.map(estilo => <TableCell key={estilo} align="right">{cell(report.totals.get(estilo))}</TableCell>)}
                <TableCell align="right">{cell(report.grandTotal)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>}
      </TableContainer>
    </Stack>
  );
}
