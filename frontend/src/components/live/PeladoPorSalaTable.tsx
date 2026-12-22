import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableFooter,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  Tooltip,
} from '@mui/material';
import MeetingRoomOutlinedIcon from '@mui/icons-material/MeetingRoomOutlined';
import StraightenOutlinedIcon from '@mui/icons-material/StraightenOutlined';
import CloseIcon from '@mui/icons-material/Close';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import { apiClient } from '../../api/client';
import { useFilters } from '../../context/FiltersContext';
import type { PeladoLiveQuery } from '../../hooks/useDashboardData';
import { PeladoPorSalaResponse, PeladoSalaRow } from '../../types';
import PeladoTallaWidget from '../charts/PeladoTallaWidget';
import { formatPeriodo, formatValue } from '../../utils/format';

const NUM_SX = { fontVariantNumeric: 'tabular-nums' } as const;

const HEAD_CELL_SX = {
  fontWeight: 700,
  fontSize: 10.5,
  letterSpacing: 0.4,
  textTransform: 'uppercase',
  color: '#64748b',
  bgcolor: '#fff',
  borderBottom: '2px solid #e2e8f0',
  lineHeight: 1.4,
  whiteSpace: 'normal',
  overflowWrap: 'break-word',
  verticalAlign: 'middle',
  py: 1.25,
} as const;

const BODY_NUM_SX = { fontSize: 12.5, color: '#1e293b', borderColor: '#eef2f7', ...NUM_SX } as const;

const FOOT_CELL_SX = {
  fontWeight: 800,
  fontSize: 12.5,
  color: '#0f172a',
  bgcolor: '#f8fafc',
  borderTop: '2px solid #cbd5e1',
  borderBottom: 'none',
  ...NUM_SX,
} as const;

const ROW_SX = {
  '&:nth-of-type(even) td': { bgcolor: '#fbfcfe' },
  '&:hover td': { bgcolor: '#eef4fb' },
  '& td': { transition: 'background-color 120ms ease' },
} as const;

function HeadCell({ label, unit, align = 'right' }: { label: string; unit?: string; align?: 'left' | 'right' }) {
  return (
    <TableCell align={align} sx={HEAD_CELL_SX}>
      <Box sx={{ whiteSpace: 'pre-line' }}>{label}</Box>
      {unit && (
        <Box sx={{ fontSize: 9, fontWeight: 600, letterSpacing: 0, color: '#64748b', textTransform: 'none', whiteSpace: 'normal', mt: 0.4 }}>
          {unit}
        </Box>
      )}
    </TableCell>
  );
}

const rendimiento = (sala: PeladoSalaRow) => sala.personasActivas > 0 ? sala.librasPorHora / sala.personasActivas : 0;
const CAR_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2'];

function RaceCar({ color }: { color: string }) {
  return <Box component="svg" viewBox="0 0 48 28" aria-hidden="true" sx={{ width: 38, height: 24, display: 'block', color }}>
    <rect x="8" y="1" width="9" height="7" rx="2" fill="#1e293b" />
    <rect x="8" y="20" width="9" height="7" rx="2" fill="#1e293b" />
    <rect x="31" y="2" width="8" height="6" rx="2" fill="#1e293b" />
    <rect x="31" y="20" width="8" height="6" rx="2" fill="#1e293b" />
    <path d="M7 8H27L43 12V16L27 20H7Z" fill="currentColor" />
    <rect x="4" y="5" width="5" height="18" rx="1" fill="currentColor" />
    <rect x="39" y="7" width="4" height="14" rx="1" fill="currentColor" />
    <rect x="18" y="10" width="10" height="8" rx="4" fill="#0f172a" />
    <path d="M30 14H38" stroke="white" strokeWidth="2" />
  </Box>;
}

const salaNum = (nombre: string) => Number(nombre.replace(/\D/g, '')) || 0;
const HOURS_STORAGE_KEY = 'pelado-salas-horas-minimas:v1';
type SalaDailyRow = { fecha: string; personas: number; libras: number; librasPorHoraPromedio: number; horasTrabajadas: number };

function readStoredHours(userId: string): string {
  try {
    const stored = localStorage.getItem(`${HOURS_STORAGE_KEY}:${userId}`);
    return stored && Number.isFinite(Number(stored)) && Number(stored) >= 0 && Number(stored) <= 24 ? stored : '';
  } catch {
    return '';
  }
}

type RoomActivityQuery = Pick<PeladoLiveQuery, 'isLoading' | 'isError' | 'error' | 'dataUpdatedAt'> & { data?: { salas: PeladoPorSalaResponse } };

export default function PeladoPorSalaTable({ userId, onMinHoursChange, live, compact = false, hideThirtyMinutes = false }: { live: RoomActivityQuery; userId: string; onMinHoursChange?: (value: number | null) => void; compact?: boolean; hideThirtyMinutes?: boolean }) {
  const { filters } = useFilters();
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const previousPositions = useRef(new Map<string, number>());
  const [tallaOpen, setTallaOpen] = useState(false);
  const [vista, setVista] = useState<'salas' | 'dia' | 'semana' | 'mes'>('salas');
  const reportYear = filters.fechaFinal.slice(0, 4);
  const reportFilters = vista === 'mes'
    ? { ...filters, fechaInicial: `${reportYear}-01-01`, fechaFinal: `${reportYear}-12-31` }
    : filters;
  const [minHours, setMinHours] = useState(() => compact ? '' : readStoredHours(userId));
  const [preferencesUserId, setPreferencesUserId] = useState<string | null>(null);
  const [preferenceError, setPreferenceError] = useState('');

  const parsedHours = Number(minHours);
  const hoursThreshold = minHours !== '' && Number.isFinite(parsedHours) && parsedHours >= 0 && parsedHours <= 24 ? parsedHours : null;
  useEffect(() => { onMinHoursChange?.(hoursThreshold); }, [hoursThreshold, onMinHoursChange]);
  const { isLoading, isError, error, dataUpdatedAt } = live;
  const data = live.data?.salas;
  const validHours = minHours === '' || (Number.isFinite(parsedHours) && parsedHours >= 0 && parsedHours <= 24);
  const dailyQuery = useQuery<SalaDailyRow[]>({
    queryKey: [vista === 'mes' ? 'pelado-por-sala-diario:mensual-scope-v5-todas' : 'pelado-por-sala-diario:periodos-scope-v4-todas', vista, reportFilters, hoursThreshold],
    queryFn: async ({ signal }) => (await apiClient.get<SalaDailyRow[]>('/dashboard/pelado-por-sala-diario', {
      params: { ...reportFilters, periodo: vista === 'salas' ? 'dia' : vista, minHours: hoursThreshold ?? undefined },
      signal,
    })).data,
    enabled: vista !== 'salas' && validHours,
    // Evita repetir automáticamente una consulta anual que acaba de fallar.
    retry: vista === 'mes' ? false : 1,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (compact) return;
    let active = true;
    setPreferencesUserId(null);
    apiClient.get<{ minHours: number | null }>('/dashboard/pelado-preferencia-horas-sala')
      .then(({ data }) => {
        if (!active) return;
        setMinHours(typeof data.minHours === 'number' && data.minHours >= 0 && data.minHours <= 24
          ? String(data.minHours) : readStoredHours(userId));
        setPreferencesUserId(userId);
      })
      .catch(() => {
        if (active) setPreferenceError('No se pudo cargar el filtro de horas guardado.');
      });
    return () => { active = false; };
  }, [userId, compact]);

  useEffect(() => {
    if (compact) return;
    try {
      if (minHours === '') localStorage.removeItem(`${HOURS_STORAGE_KEY}:${userId}`);
      else localStorage.setItem(`${HOURS_STORAGE_KEY}:${userId}`, minHours);
    } catch {
      // El filtro sigue activo durante la sesión.
    }
  }, [minHours, userId, compact]);

  useEffect(() => {
    if (compact || preferencesUserId !== userId || !validHours) return;
    const timeout = window.setTimeout(() => {
      void apiClient.put('/dashboard/pelado-preferencia-horas-sala', {
        minHours: minHours === '' ? null : Number(minHours),
      }).then(() => setPreferenceError(''))
        .catch(() => setPreferenceError('No se pudo guardar el filtro de horas.'));
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [minHours, preferencesUserId, userId, validHours, compact]);
  const salasPelado = (data?.salas ?? []);
  const salas = [...salasPelado]
    .filter((sala) => hoursThreshold === null || sala.horasTrabajadas > hoursThreshold)
    .sort((a, b) => rendimiento(b) - rendimiento(a) || salaNum(a.sala) - salaNum(b.sala) || a.sala.localeCompare(b.sala));
  const rankingKey = JSON.stringify(salas.map((sala) => sala.sala));
  useLayoutEffect(() => {
    const nextPositions = new Map<string, number>();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rowRefs.current.forEach((row, name) => {
      const top = row.offsetTop;
      nextPositions.set(name, top);
      const previousTop = previousPositions.current.get(name);
      if (!reducedMotion && previousTop !== undefined && previousTop !== top) {
        row.getAnimations().forEach((animation) => animation.cancel());
        row.animate([{ transform: `translateY(${previousTop - top}px)` }, { transform: 'translateY(0)' }], { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      }
    });
    previousPositions.current = nextPositions;
  }, [rankingKey, vista, isLoading, isError]);
  const maxRendimiento = Math.max(0, ...salas.map(rendimiento));
  const maxLibrasHoy = salas.reduce((m, s) => Math.max(m, s.librasPeladasHoy), 0);
  const totales = salas.reduce(
    (acc, s) => ({
      personasActivas: acc.personasActivas + s.personasActivas,
      librasUltimos30Min: acc.librasUltimos30Min + s.librasUltimos30Min,
      librasPeladasHoy: acc.librasPeladasHoy + s.librasPeladasHoy,
      librasPorHora: acc.librasPorHora + s.librasPorHora,
    }),
    {
      personasActivas: 0,
      librasUltimos30Min: 0,
      librasPeladasHoy: 0,
      librasPorHora: 0,
    },
  );

  const librasPorTalla = new Map<string, number>();
  for (const sala of salas) {
    for (const { talla, libras } of sala.tallasHoy ?? []) {
      const rango = talla.trim().replace(/(\d)\s*[-–—/]\s*(?=\d)/g, '$1/');
      const nombre = /^61\/70(?:\s+(?:ALTO|NORMAL|BAJO))?$/i.test(rango) ? '61/70' : rango;
      if (!nombre || /^sin\s*talla$/i.test(nombre) || !Number.isFinite(libras) || libras <= 0) continue;
      librasPorTalla.set(nombre, (librasPorTalla.get(nombre) ?? 0) + libras);
    }
  }
  const maxLibrasTalla = Math.max(0, ...librasPorTalla.values());
  const tallaMasPelada = [...librasPorTalla].filter(([, libras]) => libras === maxLibrasTalla)
    .map(([talla]) => talla).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).join(' · ');

  const dailyRows = [...(dailyQuery.data ?? [])];
  if (vista === 'mes' && dailyRows.length > 0) {
    const present = new Set(dailyRows.map((row) => row.fecha));
    for (let month = 1; month <= 12; month += 1) {
      const fecha = `${reportYear}-${String(month).padStart(2, '0')}`;
      if (!present.has(fecha)) dailyRows.push({ fecha, personas: 0, libras: 0, librasPorHoraPromedio: 0, horasTrabajadas: 0 });
    }
    dailyRows.sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  const dailyDays = dailyRows.length;
  const dailyTotales = dailyRows.reduce(
    (acc, r) => ({
      personas: acc.personas + r.personas,
      libras: acc.libras + r.libras,
      librasPorHoraPromedio: acc.librasPorHoraPromedio + r.librasPorHoraPromedio,
      horasTrabajadas: acc.horasTrabajadas + r.horasTrabajadas,
    }),
    { personas: 0, libras: 0, librasPorHoraPromedio: 0, horasTrabajadas: 0 },
  );
  const dailyPromedios = dailyDays > 0 ? {
    personas: dailyTotales.personas / dailyDays,
    libras: dailyTotales.libras / dailyDays,
    librasPorHoraPromedio: dailyTotales.librasPorHoraPromedio / dailyDays,
    horasTrabajadas: dailyTotales.horasTrabajadas / dailyDays,
  } : null;

  return (
    <Card sx={{ flexShrink: 0, borderRadius: 2, ...(compact && { boxShadow:'0 6px 20px rgba(15,36,62,.06)',border:'1px solid #dce5ef',height: '100%', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', containerType: 'size', overflow: 'hidden' }) }}>
      <CardContent sx={{ p: compact ? '8px !important' : '14px !important', ...(compact && { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }) }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'nowrap',
            gap: 1,
            mb: 1.25,
            overflowX: compact ? 'hidden' : 'auto',
            flexShrink: 0,
            whiteSpace: 'nowrap',
            py: 0.25,
          }}
        >
          <Stack
            direction="row"
            alignItems="center"
            spacing={0.75}
            sx={{ flexShrink: compact ? 1 : 0, minWidth: 0 }}
          >
            <Box
              sx={{
                width: 26,
                height: 26,
                display: 'grid',
                placeItems: 'center',
                borderRadius: 1,
                bgcolor: 'rgba(22, 74, 139, 0.08)',
                color: 'primary.main',
              }}
            >
              <MeetingRoomOutlinedIcon sx={{ fontSize: 16 }} />
            </Box>
            <Typography variant="subtitle2" fontWeight={800} sx={{ fontSize: compact ? 17 : 14, lineHeight: 1.2, ...(compact && { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }) }}>
              Actividad de Pelado por Sala
            </Typography>
            {!compact && vista === 'salas' && data && data.dia !== '' && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontSize: 11 }}
              >
                {formatPeriodo(data.dia)} · actualizado {new Date(dataUpdatedAt).toLocaleTimeString()}
                {data.horasTranscurridas > 0 &&
                  ` · libras/hora sobre ${formatValue(data.horasTranscurridas, 'decimal')} h del día`}
              </Typography>
            )}
          </Stack>
          {!compact && <>
          <Box sx={{ height: 24, borderLeft: '1px solid', borderColor: 'divider', ml: 'auto', mr: 0.5, flexShrink: 0 }} />
          <FilterAltOutlinedIcon color="primary" sx={{ fontSize: 18, flexShrink: 0 }} />
          <Typography variant="body2" fontWeight={700} sx={{ flexShrink: 0 }}>Mostrar salas con más de</Typography>
          <TextField size="small" type="number" value={minHours}
            onChange={(event) => setMinHours(event.target.value)}
            error={!validHours}
            inputProps={{ min: 0, max: 24, step: 0.25, 'aria-label': 'Horas trabajadas mínimas por sala' }}
            InputProps={{ endAdornment: <InputAdornment position="end">h</InputAdornment> }}
            sx={{ width: 110, flexShrink: 0, '& .MuiInputBase-input': { py: 0.7 } }} />
          <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>{vista === 'salas' ? 'trabajadas hoy' : 'trabajadas por día'}</Typography>
          {minHours !== '' && <Button size="small" sx={{ flexShrink: 0 }} onClick={() => setMinHours('')}>Quitar filtro</Button>}
          <Typography variant="caption" color="text.secondary" sx={{ ml: 1, flexShrink: 0 }}>
            {vista === 'salas' ? `${salas.length} de ${salasPelado.length} salas visibles` : 'Personas únicas por período'}
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={vista}
            onChange={(_e, next: 'salas' | 'dia' | 'semana' | 'mes' | null) => next && setVista(next)}
            disabled={!validHours}
            sx={{ flexShrink: 0, '& .MuiToggleButton-root': { px: 1.25, py: 0.4, fontSize: 12, fontWeight: 700, lineHeight: 1, textTransform: 'none' } }}
          >
            <ToggleButton value="dia" aria-label="Vista por día">Día</ToggleButton>
            <ToggleButton value="semana" aria-label="Vista por semana">Semana</ToggleButton>
            <ToggleButton value="mes" aria-label="Vista por mes">Mes</ToggleButton>
          </ToggleButtonGroup>
          <Button size="small" variant={vista === 'salas' ? 'contained' : 'outlined'}
            onClick={() => setVista('salas')} disabled={!validHours}
            sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>Salas · hoy</Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={<StraightenOutlinedIcon sx={{ fontSize: 16 }} />}
            onClick={() => setTallaOpen(true)}
            sx={{ flexShrink: 0, textTransform: 'none', fontWeight: 700, fontSize: 12, py: 0.4 }}
          >
            Por talla · hoy
          </Button>
          </>}
          {compact && data && <Typography noWrap variant="caption" color="text.secondary" sx={{ ml: 'auto', fontSize: 10 }}>Hoy · {salas.length} salas · {new Date(dataUpdatedAt).toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' })}</Typography>}
        </Box>
        {!validHours && <Alert severity="warning" sx={{ mb: 1 }}>Ingresa un valor entre 0 y 24 horas.</Alert>}
        {preferenceError && <Alert severity="error" onClose={() => setPreferenceError('')} sx={{ mb: 1 }}>{preferenceError}</Alert>}

        {!compact && vista === 'salas' && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          🏁 Carrera de salas · Mayor a menor lbs/hora/persona · Posiciones actualizadas con cada refresco.
        </Typography>}

        {vista === 'salas' && isLoading && <Skeleton variant="rounded" height={compact ? '100%' : 240} sx={compact ? { flex: 1, minHeight: 0 } : undefined} />}

        {vista === 'salas' && isError && (
          <Alert severity="error" sx={{ py: 0.5 }}>
            Error al cargar actividad por sala: {error instanceof Error ? error.message : 'desconocido'}
          </Alert>
        )}

        {vista === 'salas' && !isLoading && !isError && data && data.salas.length === 0 && (
          <Alert severity="info" sx={{ py: 0.5 }}>
            Sin salas registradas.
          </Alert>
        )}

        {vista === 'salas' && !isLoading && !isError && data && data.salas.length > 0 && salas.length === 0 && (
          <Alert severity="info" sx={{ py: 0.5 }}>Ninguna sala supera el límite de horas indicado.</Alert>
        )}

        {!compact && vista === 'salas' && !isLoading && !isError && data && salas.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'block', sm: 'none' }, mb: 0.75 }}>
          Desliza para ver más columnas ↔ · La sala queda fija.
        </Typography>}
        {vista === 'salas' && !isLoading && !isError && data && salas.length > 0 && (
          <TableContainer
            sx={{
              borderRadius: 1.5,
              border: '1px solid #e6ebf2',
              // En pantallas angostas la tabla desborda su ancho y se
              // desplaza en horizontal dentro de este contenedor, sin
              // empujar el layout de la página.
              overflowX: 'auto',
              WebkitOverflowScrolling: 'touch',
              ...(compact && { flex: 1, minHeight: 0, overflow: 'hidden' }),
            }}
          >
            <Table size="small" stickyHeader sx={{
              tableLayout: 'fixed', width: { xs: 878, sm: 1140 }, minWidth: '100%',
              '& th, & td': { px: { xs: 0.5, sm: 1.5 }, overflowWrap: 'anywhere' },
              '& th': { fontSize: { xs: 10, sm: 11 }, letterSpacing: 0, textTransform: 'none', color: '#334155', bgcolor: '#f1f5f9' },
              '& td': { fontSize: { xs: 11, sm: 12.5 } },
              '& th:first-of-type, & td:first-of-type': {
                position: 'sticky', left: 0, zIndex: 2, bgcolor: '#fff',
                boxShadow: '2px 0 4px rgba(15, 23, 42, 0.10)',
              },
              '& thead th:first-of-type': { zIndex: 4, bgcolor: '#f1f5f9' },
              '& tfoot td:first-of-type': { bgcolor: '#f8fafc', whiteSpace: 'normal' },
              '& tbody tr:nth-of-type(even) td:first-of-type': { bgcolor: '#fbfcfe' },
              '& tbody tr:hover td:first-of-type': { bgcolor: '#eef4fb' },
              ...(compact && {
                width: '100%', minWidth: 0, height: '100%', display: 'flex', flexDirection: 'column',
                '& colgroup': { display: 'none' },
                '& tr': { display: 'grid', gridTemplateColumns: hideThirtyMinutes ? '1.4fr 1fr 1fr 1.15fr .8fr 1.1fr 1fr' : '1.4fr 1fr 1fr 1.15fr .8fr 1fr 1.1fr 1fr', minHeight: 0 },
                '& th, & td': { px: .75, py: .25, fontSize: 'clamp(12px, 3.8cqh, 15px)', minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', overflowWrap: 'anywhere', lineHeight: 1.2 },
                '& th:first-of-type, & td:first-of-type': { alignItems: 'flex-start', position: 'static', boxShadow: 'none' },
                '& thead': { display: 'block', flexShrink: 0 },
                '& thead tr': { minHeight: 44 },
                '& thead th': { fontSize: 'clamp(11px, 3.3cqh, 13px)' },
                '& thead th > :nth-of-type(2)': { display: 'none' },
                '& tbody': { flex: 1, minHeight: 0, display: 'grid', gridTemplateRows: `repeat(${salas.length}, minmax(0, 1fr))` },
                '& tfoot': { display: 'block', flexShrink: 0 },
                '& tfoot tr': { minHeight: 30 },
                '& td .MuiTypography-root, & td .MuiBox-root': { fontSize: 'inherit' },
              }),
            }}>
              <colgroup>
                {[{ xs: 108, sm: 220 }, { xs: 78, sm: 130 }, { xs: 82, sm: 130 },
                  { xs: 110, sm: 120 }, { xs: 90, sm: 100 }, { xs: 100, sm: 110 },
                  { xs: 100, sm: 110 }, { xs: 110, sm: 120 }].filter((_, index) => !hideThirtyMinutes || index !== 5).map((width, index) => <Box component="col" key={index} sx={{ width }} />)}
              </colgroup>
              <TableHead>
                <TableRow>
                  <HeadCell label={'Posición /\nSala'} align="left" />
                  <HeadCell label={'Lbs / hora\npor persona ↓'} unit="Rendimiento" />
                  <HeadCell label={'Lbs / persona\npor día'} unit="Acumulado hoy" />
                  <HeadCell label="Talla más pelada" unit="rango con más lbs hoy" />
                  <HeadCell label={'Personas\nactivas'} unit="Pelando hoy" />
                  {!hideThirtyMinutes && <HeadCell label="Libras 30 min" unit="lbs · en vivo" />}
                  <HeadCell label="Libras hoy" unit="lbs · acumulado" />
                  <HeadCell label="Horas trabajadas" unit="h · primer a último registro" />
                </TableRow>
              </TableHead>
              <TableBody>
                {salas.map((sala, index) => (
                  <TableRow key={sala.sala} ref={(row: HTMLTableRowElement | null) => { if (row) rowRefs.current.set(sala.sala, row); else rowRefs.current.delete(sala.sala); }} sx={ROW_SX}>
                    <TableCell sx={{ py: 0.9, borderColor: '#eef2f7' }}>
                      <Stack direction={compact ? 'row' : { xs: 'column', sm: 'row' }} alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={{ xs: 0.25, sm: 1 }}>
                        <Box
                          sx={{
                            width: { xs: 22, sm: 24 },
                            height: { xs: 19, sm: 24 },
                            borderRadius: 1,
                            display: 'grid',
                            placeItems: 'center',
                            bgcolor: 'rgba(22, 74, 139, 0.09)',
                            color: 'primary.main',
                            fontSize: 12,
                            fontWeight: 800,
                          }}
                        >
                          {index + 1}°
                        </Box>
                        <Box sx={{ minWidth: 0, width: compact ? 'auto' : { xs: 96, sm: 132 } }}>
                          <Typography sx={{ fontSize: { xs: 11, sm: 12.5 }, fontWeight: 700, color: '#0f172a' }}>
                            {sala.sala}{index === 0 && maxRendimiento > 0 ? ' 🏆' : ''}
                          </Typography>
                          <Box sx={{ display: compact ? 'none' : 'block', position: 'relative', height: 26, width: '100%', borderBottom: '2px dashed #cbd5e1' }}>
                            <Box sx={{ position: 'absolute', left: `calc((100% - 40px) * ${maxRendimiento > 0 ? rendimiento(sala) / maxRendimiento : 0})`, transition: 'left 700ms ease', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }}>
                              <RaceCar color={CAR_COLORS[salaNum(sala.sala) % CAR_COLORS.length]} />
                            </Box>
                          </Box>
                        </Box>
                      </Stack>
                    </TableCell>
                  <TableCell align="right" sx={{ ...BODY_NUM_SX, fontWeight: 700, color: 'primary.main' }}>
                      <Tooltip title="Libras por hora de la sala ÷ personas registradas hoy. Las horas transcurridas del día son comunes a todas las salas.">
                        <span>{sala.personasActivas > 0 ? formatValue(rendimiento(sala), 'decimal') : '—'}</span>
                      </Tooltip>
                    </TableCell>
                  <TableCell align="right" sx={BODY_NUM_SX}>
                      {sala.personasActivas > 0 ? formatValue(sala.librasPeladasHoy / sala.personasActivas, 'decimal') : '—'}
                    </TableCell>
                  <TableCell align="right" sx={BODY_NUM_SX}>
                      <Tooltip title="Talla con más libras peladas hoy en esta sala. Si hay empate, se muestran ambas tallas.">
                        <span>{sala.tallaMasPelada?.replace(/(\d)\s*[-–—/]\s*(?=\d)/g, '$1/') || '—'}</span>
                      </Tooltip>
                    </TableCell>
                  <TableCell align="right" sx={BODY_NUM_SX}>
                      {sala.personasActivas > 0 ? (
                        <Box
                          component="span"
                          sx={{
                            display: 'inline-block',
                            minWidth: 26,
                            px: 0.9,
                            py: 0.15,
                            borderRadius: 1,
                            bgcolor: 'rgba(46, 125, 50, 0.12)',
                            color: '#2e7d32',
                            fontWeight: 800,
                            fontSize: 12,
                          }}
                        >
                          {formatValue(sala.personasActivas)}
                        </Box>
                      ) : (
                        <Box component="span" sx={{ color: '#94a3b8' }}>
                          0
                        </Box>
                      )}
                    </TableCell>
                  {!hideThirtyMinutes && <TableCell align="right" sx={BODY_NUM_SX}>
                      {formatValue(sala.librasUltimos30Min)}
                    </TableCell>}
                  <TableCell align="right" sx={BODY_NUM_SX}>
                      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5 }}>
                        <span>{formatValue(sala.librasPeladasHoy, 'decimal')}</span>
                        <Box sx={{ width: 72, height: 3, borderRadius: 2, bgcolor: '#e9eef5', overflow: 'hidden' }}>
                          <Box
                            sx={{
                              height: '100%',
                              borderRadius: 2,
                              bgcolor: 'primary.main',
                              width: `${maxLibrasHoy > 0 ? Math.max((sala.librasPeladasHoy / maxLibrasHoy) * 100, sala.librasPeladasHoy > 0 ? 4 : 0) : 0}%`,
                            }}
                          />
                        </Box>
                      </Box>
                    </TableCell>
                  <TableCell align="right" sx={BODY_NUM_SX}>
                      {formatValue(sala.horasTrabajadas, 'decimal')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell sx={{ ...FOOT_CELL_SX, fontSize: 11, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748b' }}>
                    {hoursThreshold === null ? 'Total planta' : 'Total visible'}
                  </TableCell>
                  <TableCell align="right" sx={{ ...FOOT_CELL_SX, color: 'primary.main' }}>
                    {totales.personasActivas > 0 ? formatValue(totales.librasPorHora / totales.personasActivas, 'decimal') : '—'}
                  </TableCell>
                  <TableCell align="right" sx={FOOT_CELL_SX}>{totales.personasActivas > 0 ? formatValue(totales.librasPeladasHoy / totales.personasActivas, 'decimal') : '—'}</TableCell>
                  <TableCell align="right" sx={FOOT_CELL_SX}>{tallaMasPelada || '—'}</TableCell>
                  <TableCell align="right" sx={FOOT_CELL_SX}>{formatValue(totales.personasActivas)}</TableCell>
                  {!hideThirtyMinutes && <TableCell align="right" sx={FOOT_CELL_SX}>{formatValue(totales.librasUltimos30Min)}</TableCell>}
                  <TableCell align="right" sx={FOOT_CELL_SX}>{formatValue(totales.librasPeladasHoy, 'decimal')}</TableCell>
                  <TableCell align="right" sx={FOOT_CELL_SX}>{formatValue(data?.horasTranscurridas ?? 0, 'decimal')}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </TableContainer>
        )}

        {vista !== 'salas' && (
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
              {formatPeriodo(reportFilters.fechaInicial)} a {formatPeriodo(reportFilters.fechaFinal)}
              {filters.turno ? ` · ${filters.turno}` : ' · todos los turnos'}
              {hoursThreshold !== null ? ` · salas con más de ${hoursThreshold} h por día` : ' · todas las salas'}
            </Typography>
            {dailyQuery.isLoading && <Skeleton variant="rounded" height={220} />}
            {dailyQuery.isError && <Alert severity="error">No se pudo cargar la actividad del período por sala.</Alert>}
            {!dailyQuery.isLoading && !dailyQuery.isError && dailyQuery.data?.length === 0 &&
              <Alert severity="info">Sin actividad para el período y límite de horas seleccionados.</Alert>}
            {!dailyQuery.isLoading && !dailyQuery.isError && Boolean(dailyQuery.data?.length) &&
              <TableContainer sx={{ maxHeight: 360, maxWidth: '100%', overflowX: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                <Table size="small" stickyHeader sx={{
                  '& tr > :first-child': {
                    position: 'sticky',
                    left: 0,
                    zIndex: 1,
                    whiteSpace: 'nowrap',
                    boxShadow: '2px 0 0 #e2e8f0',
                  },
                  '& thead tr > :first-child': { zIndex: 4 },
                  '& tbody tr > :first-child': { bgcolor: 'background.paper' },
                  '& tfoot tr > :first-child': { zIndex: 3 },
                }}>
                  <TableHead><TableRow>
                    <HeadCell label={vista === 'dia' ? 'Fecha' : vista === 'semana' ? 'Semana' : 'Mes'} align="left" />
                    <HeadCell label="Personas" />
                    <HeadCell label="Total libras" unit="lbs" />
                    <HeadCell label="lbs/h promedio" unit="libras / horas del período" />
                    <HeadCell label="Horas trabajadas" unit="h · suma de jornadas" />
                  </TableRow></TableHead>
                  <TableBody>{dailyRows.map((row) =>
                    <TableRow key={row.fecha} hover>
                      <TableCell>{formatPeriodo(row.fecha)}</TableCell>
                      <TableCell align="right" sx={BODY_NUM_SX}>{formatValue(row.personas)}</TableCell>
                      <TableCell align="right" sx={BODY_NUM_SX}>{formatValue(row.libras, 'decimal')}</TableCell>
                      <TableCell align="right" sx={BODY_NUM_SX}>{formatValue(row.librasPorHoraPromedio, 'decimal')}</TableCell>
                      <TableCell align="right" sx={BODY_NUM_SX}>{formatValue(row.horasTrabajadas, 'decimal')}</TableCell>
                    </TableRow>)}</TableBody>
                  <TableFooter sx={{ position: 'sticky', bottom: 0, zIndex: 2 }}>
                    <TableRow>
                      <TableCell sx={{ ...FOOT_CELL_SX, fontSize: 11, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748b' }}>
                        Total
                      </TableCell>
                      <TableCell align="right" sx={FOOT_CELL_SX}>{formatValue(dailyTotales.personas)}</TableCell>
                      <TableCell align="right" sx={FOOT_CELL_SX}>{formatValue(dailyTotales.libras, 'decimal')}</TableCell>
                      <TableCell align="right" sx={{ ...FOOT_CELL_SX, color: 'primary.main' }}>{formatValue(dailyTotales.horasTrabajadas > 0 ? dailyTotales.libras / dailyTotales.horasTrabajadas : 0, 'decimal')}</TableCell>
                      <TableCell align="right" sx={FOOT_CELL_SX}>{formatValue(dailyTotales.horasTrabajadas, 'decimal')}</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, letterSpacing: 0.4, textTransform: 'uppercase', color: '#64748b', bgcolor: '#f3f6fb', borderTop: '1px solid #dbe3ee' }}>
                        Promedio
                      </TableCell>
                      <TableCell align="right" sx={{ ...BODY_NUM_SX, fontWeight: 700, bgcolor: '#f3f6fb', borderTop: '1px solid #dbe3ee' }}>{formatValue(dailyPromedios?.personas ?? 0, 'decimal')}</TableCell>
                      <TableCell align="right" sx={{ ...BODY_NUM_SX, fontWeight: 700, bgcolor: '#f3f6fb', borderTop: '1px solid #dbe3ee' }}>{formatValue(dailyPromedios?.libras ?? 0, 'decimal')}</TableCell>
                      <TableCell align="right" sx={{ ...BODY_NUM_SX, fontWeight: 700, color: 'primary.main', bgcolor: '#f3f6fb', borderTop: '1px solid #dbe3ee' }}>{formatValue(dailyPromedios?.librasPorHoraPromedio ?? 0, 'decimal')}</TableCell>
                      <TableCell align="right" sx={{ ...BODY_NUM_SX, fontWeight: 700, bgcolor: '#f3f6fb', borderTop: '1px solid #dbe3ee' }}>{formatValue(dailyPromedios?.horasTrabajadas ?? 0, 'decimal')}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </TableContainer>}
          </Box>
        )}
      </CardContent>

      <PeladoTallaHoyDialog open={tallaOpen} onClose={() => setTallaOpen(false)} minHours={hoursThreshold} />
    </Card>
  );
}

/** Mismas columnas que "Ver por talla", siempre con el día en curso y el filtro de horas de la tabla. */
function PeladoTallaHoyDialog({ open, onClose, minHours }: { open: boolean; onClose: () => void; minHours: number | null }) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ p: 1.75, pb: 1.25 }}>
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
          <Typography sx={{ fontSize: 14, fontWeight: 800, lineHeight: 1.2 }}>Libras Peladas por Talla — Hoy</Typography>
          <IconButton size="small" onClick={onClose} aria-label="Cerrar" sx={{ mt: -0.5, mr: -0.5 }}>
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 1.5 }}>
        {open && <PeladoTallaWidget scope="today" minHours={minHours} />}
      </DialogContent>
    </Dialog>
  );
}
