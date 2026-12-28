import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Checkbox, Divider, FormControlLabel, Popover, Stack, ToggleButton,
  ToggleButtonGroup, Typography,
} from '@mui/material';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import dayjs from 'dayjs';
import { ChartConfig, DataRow } from '../../types';
import { useFilters } from '../../context/FiltersContext';
import { useIqfRingUnits, useWidgetData } from '../../hooks/useDashboardData';
import { apiClient } from '../../api/client';
import ChartWidget from './ChartWidget';
import { RingUnitsPeriods, RingUnitsTotal } from './RingUnitsSummary';
import { netProcessClientSizes } from '../../utils/netProcessClientSizes';
import { withSelectedProcessDays } from '../../utils/netProcessDays';
import { getDateFilterError } from '../../utils/dateFilters';

interface NetProcessWidgetProps {
  height?: number;
  userId: string;
  canOrderClients: boolean;
}

type Granularidad = 'total' | 'dia' | 'semana' | 'mes' | 'cliente-talla';

const BASE_TITLE = 'Libras Congeladas Netas por Tipo de Proceso';
const BASE_SUBTITLE = 'Incluye fresco y reempaque como tipos seleccionables';
const RING_PROCESS = 'AROS';
const STORAGE_KEY = 'iqf-procesos-ocultos:v1';

function readHiddenProcesses(userId: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(`${STORAGE_KEY}:${userId}`) ?? '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Cards y tabla por proceso con selector Total / Día / Semana / Mes. */
export default function NetProcessWidget({ height, userId, canOrderClients }: NetProcessWidgetProps) {
  const [orderSaving, setOrderSaving] = useState(false);
  const [orderError, setOrderError] = useState('');
  const queryClient = useQueryClient();
  const orderKey = ['iqf', 'orden-clientes'];
  const { data: sharedOrder, isError: orderFailed } = useQuery({
    queryKey: orderKey,
    queryFn: async () => (await apiClient.get<{ order: string[] }>('/dashboard/iqf-orden-clientes')).data.order,
    refetchInterval: 60_000,
    staleTime: 0,
  });
  const [granularidad, setGranularidad] = useState<Granularidad>('total');
  const [hiddenProcesses, setHiddenProcesses] = useState<Set<string>>(() => readHiddenProcesses(userId));
  const [processAnchor, setProcessAnchor] = useState<HTMLElement | null>(null);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const { filters } = useFilters();
  const showComparison = granularidad === 'total' && !getDateFilterError(filters);
  const previousStart = dayjs(filters.fechaInicial).subtract(1, 'month');
  const previousEnd = dayjs(filters.fechaFinal).subtract(1, 'month');
  const reportYear = filters.fechaFinal.slice(0, 4);
  const queryParams = {
    detalle: 'true',
    clienteVersion: 'principal-v2',
    periodo: granularidad === 'total' || granularidad === 'cliente-talla' ? 'dia' : granularidad,
    ...(granularidad === 'mes' ? { fechaInicial: `${reportYear}-01-01`, fechaFinal: `${reportYear}-12-31` } : {}),
  };

  const config: ChartConfig = useMemo(() => ({
    id: 'libras-netas-proceso-dia',
    type: granularidad === 'total' ? 'cards' : 'table',
    title: BASE_TITLE,
    subtitle: granularidad === 'cliente-talla'
      ? 'Libras netas por cliente principal y talla · rango de fechas, turno y procesos seleccionados'
      : granularidad === 'total'
      ? 'Total acumulado · fechas, turno y filtros seleccionados'
      : `${BASE_SUBTITLE} · día y semana: rango seleccionado · mes: año seleccionado`,
    endpoint: 'libras-netas-proceso-dia',
    xField: granularidad === 'cliente-talla' ? 'clientePrincipal' : granularidad === 'total' ? 'proceso' : 'periodo',
    xLabel: granularidad === 'cliente-talla' ? 'Cliente principal' : granularidad === 'dia' ? 'Fecha' : granularidad === 'semana' ? 'Semana' : 'Mes',
    stickyFirstColumn: granularidad !== 'total',
    yField: 'libras',
    seriesField: granularidad === 'cliente-talla' ? 'talla' : granularidad === 'total' ? undefined : 'proceso',
    totalAggregation: 'sum',
    valueFormat: 'number',
    sort: granularidad === 'total' ? { field: 'libras', direction: 'desc' } : undefined,
    showTotalCard: granularidad === 'total',
    showAverageRow: granularidad !== 'total' && granularidad !== 'cliente-talla',
    averageLabel: granularidad === 'dia' ? 'Promedio por día' : granularidad === 'semana' ? 'Promedio por semana' : 'Promedio por mes',
    averageActivePeriodsOnly: granularidad === 'mes',
    ...(granularidad === 'mes' ? {
      dailyAverageColumn: { daysField: 'diasTrabajados', label: 'Promedio por día', unit: 'lbs / días trabajados' },
    } : {}),
    height,
  }), [granularidad, height]);

  const { data: processRows } = useWidgetData(config.endpoint, queryParams);
  const previousPeriod = useWidgetData(config.endpoint, {
    ...queryParams,
    fechaInicial: previousStart.format('YYYY-MM-DD'),
    fechaFinal: previousEnd.format('YYYY-MM-DD'),
  }, showComparison);
  const ringUnits = useIqfRingUnits(granularidad === 'total' && !hiddenProcesses.has(RING_PROCESS));
  const previousRows = showComparison ? previousPeriod.data : undefined;
  const processes = useMemo(() => Array.from(new Set([
    ...[...(processRows ?? []), ...(previousRows ?? [])].map((row) => String(row.proceso ?? '')).filter(Boolean),
    ...hiddenProcesses,
  ])).sort((a, b) => a.localeCompare(b)), [hiddenProcesses, processRows, previousRows]);
  const sizeOrder = useMemo(() => Array.from(new Set((processRows ?? [])
    .map(row => String(row.talla ?? 'Sin talla'))))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [processRows]);
  const visibleProcesses = processes.filter((process) => !hiddenProcesses.has(process)).length;

  useEffect(() => {
    let active = true;
    setPreferencesReady(false);
    apiClient.get<{ hiddenProcesses: string[] | null }>('/dashboard/iqf-preferencias-procesos')
      .then(({ data }) => {
        if (!active) return;
        setHiddenProcesses(Array.isArray(data.hiddenProcesses)
          ? new Set(data.hiddenProcesses)
          : readHiddenProcesses(userId));
      })
      .catch(() => {
        if (active) setHiddenProcesses(readHiddenProcesses(userId));
      })
      .finally(() => { if (active) setPreferencesReady(true); });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_KEY}:${userId}`, JSON.stringify(Array.from(hiddenProcesses)));
    } catch {
      // La selección sigue funcionando durante la sesión.
    }
  }, [hiddenProcesses, userId]);

  useEffect(() => {
    if (!preferencesReady) return;
    const timeout = window.setTimeout(() => {
      void apiClient.put('/dashboard/iqf-preferencias-procesos', {
        hiddenProcesses: Array.from(hiddenProcesses),
      }).catch(() => undefined);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [hiddenProcesses, preferencesReady]);

  const toggleProcess = (process: string) => setHiddenProcesses((current) => {
    const next = new Set(current);
    if (next.has(process)) next.delete(process); else next.add(process);
    return next;
  });

  const visibleRows = (rows: DataRow[]): DataRow[] => {
    const filtered = rows.filter(row => !hiddenProcesses.has(String(row.proceso ?? '')));
    if (granularidad === 'cliente-talla') return netProcessClientSizes(filtered);
    const grouped = new Map<string, DataRow>();
    for (const row of filtered) {
      const proceso = String(row.proceso);
      const key = JSON.stringify([row.periodo, proceso]);
      const current = grouped.get(key) ?? { periodo: row.periodo, proceso, libras: 0, fechasTrabajadas: [] };
      current.libras = Number(current.libras) + Number(row.libras ?? 0);
      current.fechasTrabajadas = Array.from(new Set([
        ...(Array.isArray(current.fechasTrabajadas) ? current.fechasTrabajadas : []),
        ...(Array.isArray(row.fechasTrabajadas) ? row.fechasTrabajadas : []),
      ]));
      grouped.set(key, current);
    }
    const visible = withSelectedProcessDays(Array.from(grouped.values()));
    if (granularidad === 'total') {
      const totals = new Map<string, number>();
      for (const row of visible) {
        const proceso = String(row.proceso ?? 'Sin proceso');
        const libras = Number(row.libras ?? 0);
        totals.set(proceso, (totals.get(proceso) ?? 0) + (Number.isFinite(libras) ? libras : 0));
      }
      const total = Array.from(totals.values()).reduce((sum, libras) => sum + libras, 0);
      return Array.from(totals, ([proceso, libras]) => ({
        proceso,
        libras,
        porcentaje: total > 0 ? Math.round((libras / total) * 10000) / 100 : 0,
      }));
    }
    if (granularidad !== 'mes' || visible.length === 0) return visible;
    const processes = Array.from(new Set(visible.map((row) => String(row.proceso))));
    const present = new Set(visible.map((row) => `${row.periodo}|${row.proceso}`));
    const empty: DataRow[] = [];
    for (let month = 1; month <= 12; month += 1) {
      const periodo = `${reportYear}-${String(month).padStart(2, '0')}`;
      for (const proceso of processes) {
        if (!present.has(`${periodo}|${proceso}`)) empty.push({ periodo, proceso, libras: 0, diasTrabajados: 0 });
      }
    }
    return withSelectedProcessDays([...visible, ...empty]);
  };

  const reorderClient = async (source: string, target: string) => {
    if (!canOrderClients || orderSaving || !sharedOrder) return;
    const visibleClients = netProcessClientSizes((processRows ?? []).filter(row => !hiddenProcesses.has(String(row.proceso ?? ''))))
      .map(row => String(row.clientePrincipal));
    const next = [...new Set([...sharedOrder, ...visibleClients.filter(client => !sharedOrder.includes(client)).sort((a, b) => a.localeCompare(b))])];
    if (!next.includes(source) || !next.includes(target) || source === target) return;
    const targetIndex = next.indexOf(target);
    next.splice(next.indexOf(source), 1);
    next.splice(targetIndex, 0, source);
    setOrderSaving(true);
    setOrderError('');
    await queryClient.cancelQueries({ queryKey: orderKey });
    queryClient.setQueryData(orderKey, next);
    try {
      const response = await apiClient.put<{ order: string[] }>('/dashboard/iqf-orden-clientes', { order: next });
      queryClient.setQueryData(orderKey, response.data.order);
    } catch {
      queryClient.setQueryData(orderKey, sharedOrder);
      setOrderError('No se pudo guardar el orden de clientes. Intenta nuevamente.');
    } finally { setOrderSaving(false); }
  };

  const comparison = showComparison ? {
    label: 'Total mes anterior',
    period: `${previousStart.format('DD/MM/YYYY')} – ${previousEnd.format('DD/MM/YYYY')}`,
    value: previousRows
      ? visibleRows(previousRows).reduce((sum, row) => sum + Number(row.libras), 0)
      : previousPeriod.isError ? 'No se pudo cargar' : 'Cargando…',
  } : undefined;

  return (
    <>
    {granularidad === 'cliente-talla' && (orderError || orderFailed) && <Alert severity="error" onClose={() => setOrderError('')}>
      {orderError || 'No se pudo cargar el orden compartido de clientes.'}
    </Alert>}
    {granularidad === 'cliente-talla' && canOrderClients && <Typography role="status" variant="caption" color="text.secondary">
      {orderSaving ? 'Guardando orden…' : 'Arrastra el nombre del cliente para ordenar para todos.'}
    </Typography>}
    <ChartWidget
      config={config}
      onRowReorder={granularidad === 'cliente-talla' && canOrderClients && !orderSaving && !orderFailed && sharedOrder ? (source, target) => void reorderClient(source, target) : undefined}
      rowOrder={granularidad === 'cliente-talla' ? sharedOrder : undefined}
      columnOrder={granularidad === 'cliente-talla' ? sizeOrder : undefined}
      queryParams={queryParams}
      transform={visibleRows}
      comparison={comparison}
      cardExtras={{ [RING_PROCESS]: {
        aside: <RingUnitsTotal data={ringUnits.data} isError={ringUnits.isError} />,
        footer: <RingUnitsPeriods data={ringUnits.data} />,
      } }}
      actions={
        <>
          <Button
            size="small"
            variant="outlined"
            startIcon={<FilterAltOutlinedIcon sx={{ fontSize: 16 }} />}
            onClick={(event) => setProcessAnchor(event.currentTarget)}
            sx={{ fontSize: 11, fontWeight: 700, py: .4, whiteSpace: 'nowrap' }}
          >
            Procesos ({visibleProcesses}/{processes.length})
          </Button>
          <Popover
            open={Boolean(processAnchor)}
            anchorEl={processAnchor}
            onClose={() => setProcessAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          >
            <Box sx={{ p: 2, width: 320, maxWidth: 'calc(100vw - 32px)', maxHeight: '70vh', overflowY: 'auto' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={.5}>
                <Typography variant="caption" fontWeight={800} color="text.secondary">TIPOS DE PROCESO ({visibleProcesses}/{processes.length})</Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" sx={{ fontSize: 11, minWidth: 0, p: 0 }} onClick={() => setHiddenProcesses(new Set())}>Todos</Button>
                  <Button size="small" sx={{ fontSize: 11, minWidth: 0, p: 0 }} onClick={() => setHiddenProcesses(new Set(processes))}>Ninguno</Button>
                </Stack>
              </Stack>
              <Divider sx={{ mb: .5 }} />
              <Stack spacing={0}>
                {processes.map((process) => (
                  <FormControlLabel
                    key={process}
                    sx={{ '& .MuiFormControlLabel-label': { fontSize: 13 }, ml: 0 }}
                    control={<Checkbox size="small" checked={!hiddenProcesses.has(process)} onChange={() => toggleProcess(process)} />}
                    label={process}
                  />
                ))}
              </Stack>
            </Box>
          </Popover>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={granularidad}
            onChange={(_e, next: Granularidad | null) => next && setGranularidad(next)}
            sx={{ '& .MuiToggleButton-root': { px: 1.25, py: 0.5, fontSize: 11, fontWeight: 700, lineHeight: 1 } }}
          >
            <ToggleButton value="total" aria-label="Vista de cards acumuladas">Total</ToggleButton>
            <ToggleButton value="dia" aria-label="Vista por día">Día</ToggleButton>
            <ToggleButton value="semana" aria-label="Vista por semana">Semana</ToggleButton>
            <ToggleButton value="mes" aria-label="Vista por mes">Mes</ToggleButton>
            <ToggleButton value="cliente-talla" aria-label="Vista de cliente principal por talla">Cliente × talla</ToggleButton>
          </ToggleButtonGroup>
        </>
      }
    />
    </>
  );
}
