import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { fetchProduccionTiempoReal } from '../api/dashboard.api';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { keyframes } from '@emotion/react';
import { useMediaQuery, useTheme } from '@mui/material';
import { Alert, Autocomplete, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Box, Chip, LinearProgress, Paper, Skeleton, Stack, Typography } from '@mui/material';
import SetMealOutlinedIcon from '@mui/icons-material/SetMealOutlined';
import SortOutlinedIcon from '@mui/icons-material/SortOutlined';
import ContentCutOutlinedIcon from '@mui/icons-material/ContentCutOutlined';
import AcUnitOutlinedIcon from '@mui/icons-material/AcUnitOutlined';
import MonitorHeartOutlinedIcon from '@mui/icons-material/MonitorHeartOutlined';
import { PRODUCTION_LIVE_INTERVAL_MS, useProduccionTiempoReal } from '../hooks/useDashboardData';
import { LiveSection, ProduccionTiempoRealResponse, ValueFormat } from '../types';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import RankingsShareDialog from '../components/reports/RankingsShareDialog';
import { formatPeriodo, formatValue } from '../utils/format';
import { selectIqfLines } from '../utils/iqfLiveLines';

/** Si la última lectura correcta tiene más de 60 s, se avisa que los datos pueden estar detenidos. */
const STALE_AFTER_MS = 60_000;
const SIN_MAQUINA = 'Sin máquina asignada';

const flash = keyframes`
  from { background-color: rgba(46, 125, 50, 0.18); }
  to { background-color: transparent; }
`;
const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(46, 125, 50, 0.55); }
  70% { box-shadow: 0 0 0 6px rgba(46, 125, 50, 0); }
  100% { box-shadow: 0 0 0 0 rgba(46, 125, 50, 0); }
`;

const hora = (iso?: string | number) => (iso ? new Date(iso).toLocaleTimeString() : '');

/** Número que resalta brevemente cuando cambia su valor. */
function LiveNumber({ value, format = 'number', size = 'md' }: { value: number; format?: ValueFormat; size?: 'lg' | 'md' }) {
  const text = formatValue(value, format);
  return (
    <Box
      key={text}
      component="span"
      sx={{
        animation: `${flash} 1.2s ease-out`,
        borderRadius: 0.75,
        px: 0.25,
        mx: -0.25,
        fontWeight: 800,
        fontVariantNumeric: 'tabular-nums',
        fontSize: size === 'lg' ? { xs: 28, md: 32 } : 18,
        lineHeight: 1.1,
      }}
    >
      {text}
    </Box>
  );
}

function Stat({ label, value, unit, format, hint }: { label: string; value: number; unit?: string; format?: ValueFormat; hint?: string }) {
  return (
    <Box title={hint} sx={{ minWidth: 0, p: 1, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #edf1f5' }}>
      <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.35 }}>
        {label}
      </Typography>
      <Typography component="div" sx={{ color: '#164a8b', whiteSpace: 'nowrap' }}>
        <LiveNumber value={value} format={format} />
        {unit && <Typography component="span" variant="caption" color="text.secondary" ml={0.5}>{unit}</Typography>}
      </Typography>
    </Box>
  );
}

function StaffStat({ label, value }: { label: string; value: number }) {
  return <Box sx={{ p: 1, borderRadius: 2, border: '1px solid #e2e8f0', minWidth: 0 }}>
    <Stack direction="row" spacing={0.75} alignItems="center" mb={0.75}>
      <GroupsOutlinedIcon sx={{ fontSize: 17, color: 'var(--process-color)' }} />
      <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary' }}>{label}</Typography>
    </Stack>
    <LiveNumber value={value} /><Typography component="span" variant="caption" color="text.secondary" ml={0.5}>personas</Typography>
  </Box>;
}

interface ProcessPanelProps<T> {
  title: string;
  icon: ReactNode;
  color: string;
  section: LiveSection<T> | undefined;
  loading: boolean;
  hero: (data: T) => { label: string; value: number; unit: string; format?: ValueFormat };
  children: (data: T) => ReactNode;
}

function ProcessPanel<T>({ title, icon, color, section, loading, hero, children }: ProcessPanelProps<T>) {
  const data = section?.ok ? section.data : undefined;
  const main = data ? hero(data) : undefined;
  return (
    <Paper elevation={0} sx={{ border: '1px solid #e5eaf1', borderRadius: 3, boxShadow: '0 4px 20px rgba(15, 23, 42, 0.035)', p: 1.5, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1, '--process-color': color }}>
      <Stack direction="row" alignItems="center" spacing={1}>
        <Box sx={{ width: 38, height: 38, display: 'grid', placeItems: 'center', borderRadius: 2, bgcolor: `${color}14`, color }}>{icon}</Box>
        <Typography variant="subtitle1" fontWeight={800} sx={{ flex: 1, minWidth: 0 }} noWrap>{title}</Typography>
      </Stack>

      {loading && !section && (
        <Stack spacing={1}>
          <Skeleton variant="rounded" height={56} />
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1 }}>
            {[1, 2, 3, 4].map((i) => <Skeleton key={i} variant="rounded" height={52} />)}
          </Box>
        </Stack>
      )}

      {section && !section.ok && <Alert severity="error" sx={{ py: 0.5 }}>{section.error}</Alert>}

      {data && main && (
        <>
          <Box sx={{ px: 1.5, py: 1, borderRadius: 2, background: `linear-gradient(110deg, ${color}0d, ${color}03)`, borderLeft: `3px solid ${color}` }}>
            <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.35 }}>
              {main.label}
            </Typography>
            <Typography component="div" sx={{ color }}>
              <LiveNumber value={main.value} format={main.format} size="lg" />
              <Typography component="span" variant="body2" color="text.secondary" ml={0.75}>{main.unit}</Typography>
            </Typography>
          </Box>
          {children(data)}
        </>
      )}
    </Paper>
  );
}

const statsGrid = { display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(auto-fit, minmax(110px, 1fr))' }, gap: 1 } as const;

function DetailRow({ label, children, muted }: { label: string; children: ReactNode; muted?: boolean }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 0.5, px: 0.5, borderTop: 1, borderColor: '#edf1f5', opacity: muted ? 0.6 : 1 }}>
      <Typography variant="body2" fontWeight={700} noWrap sx={{ flex: 1, minWidth: 0 }} title={label}>{label}</Typography>
      {children}
    </Stack>
  );
}

function ProductionLineSettings({ area = 'clasificado' }: { area?: 'clasificado' | 'iqf' }) {
  const isIqf = area === 'iqf';
  const [selectedArea, setSelectedArea] = useState(area.toUpperCase());
  const endpoint = `/dashboard/produccion-tiempo-real/${isIqf ? 'lineas-iqf' : 'lineas-clasificado'}`;
  const [open, setOpen] = useState(false);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const client = useQueryClient();
  type Assignments = { activities: { id: number; nombre: string; area: string }[]; mapping: Record<string, number> };
  const [query, setQuery] = useState<{ data?: Assignments; isError: boolean; isFetching: boolean }>({ isError: false, isFetching: false });
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setMapping({}); setError(''); setSelectedArea(area.toUpperCase());
    setQuery({ isError: false, isFetching: true });
    apiClient.get<Assignments>(endpoint, { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setMapping({ ...data.mapping });
      setQuery({ data, isError: false, isFetching: false });
    }).catch(() => {
      if (!controller.signal.aborted) setQuery({ isError: true, isFetching: false });
    });
    return () => controller.abort();
  }, [open, endpoint, area]);
  const close = () => {
    if (saving) return;
    setOpen(false); setMapping({}); setError('');
    setQuery({ isError: false, isFetching: false });
  };
  const availableAreas = [...new Set((query.data?.activities ?? []).map(line => line.area))].sort();
  const save = async () => {
    setSaving(true); setError('');
    try {
      await apiClient.put(endpoint, { mapping });
      setOpen(false); setMapping({});
      setQuery({ isError: false, isFetching: false });
      // Saving is complete. Refresh independently so slow production reads do not
      // block this dialog or turn a successful write into an apparent failure.
      void client.cancelQueries({ queryKey: ['dashboard', 'produccion-tiempo-real'], exact: true })
        .then(() => client.fetchQuery({
          queryKey: ['dashboard', 'produccion-tiempo-real'],
          queryFn: () => fetchProduccionTiempoReal(true), staleTime: 0,
        })).catch(() => { /* The live query reports refresh errors and retries on its normal interval. */ });
    } catch { setError('No se pudo guardar la asignación. Intenta de nuevo.'); }
    finally { setSaving(false); }
  };
  return <>
    <Button size="small" variant="text" sx={{ alignSelf: 'flex-start', textTransform: 'none', fontWeight: 700 }} onClick={() => setOpen(true)}>{isIqf ? 'Asignar líneas a IQF' : 'Asignar líneas a Clasificado'}</Button>
    <Dialog open={open} onClose={close} fullWidth maxWidth="md">
      <DialogTitle>{isIqf ? 'Líneas de producción por IQF' : 'Líneas de producción por máquina · Clasificado'}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" mb={2}>Selecciona {isIqf ? 'las líneas de producción de cada IQF' : 'las líneas de producción de cada máquina'}. Al asignar una opción, desaparece de las listas de los otros dos equipos. Si la quitas, vuelve a estar disponible. La asignación se comparte con todos los usuarios. Las personas se cuentan por su último chequeo de hoy, aunque ya haya pasado su hora de salida.</Typography>
        {query.isError && <Alert severity="error">No se pudieron cargar las líneas de producción.</Alert>}
        <TextField select fullWidth size="small" label="Área / proceso" value={selectedArea}
          disabled={!query.data || saving} onChange={event => setSelectedArea(event.target.value)}>
          <MenuItem value="">Todas las áreas</MenuItem>
          {[...new Set([selectedArea, ...availableAreas])].filter(Boolean).map(name => <MenuItem key={name} value={name}>{name}</MenuItem>)}
        </TextField>
        <Typography variant="caption" color="text.secondary">El filtro cambia las líneas disponibles; conserva las asignaciones de todas las áreas.</Typography>
        {[1, 2, 3].map(numero => <Box key={numero} sx={{ mt: 2, p: 1.5, border: '1px solid #e2e8f0', borderRadius: 2 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
            <Typography fontWeight={700}>{isIqf ? 'IQF' : 'Máquina'} {numero}</Typography>
            <Button size="small" disabled={!query.data || saving} onClick={() => setMapping(current => ({ ...current,
              ...Object.fromEntries((query.data?.activities ?? []).filter(line => (!selectedArea || line.area === selectedArea) && !current[line.id]).map(line => [line.id, numero]))
            }))}>Marcar todas del área</Button>
          </Stack>
          <Autocomplete multiple disableCloseOnSelect limitTags={2} size="small"
          loading={query.isFetching} disabled={!query.data || saving}
          options={(query.data?.activities ?? []).filter(a => mapping[a.id] === numero || (!mapping[a.id] && (!selectedArea || a.area === selectedArea)))}
          value={(query.data?.activities ?? []).filter(a => mapping[a.id] === numero)}
          renderOption={(props, option, { selected }) => <li {...props} key={option.id}>
            <Checkbox checked={selected} size="small" sx={{ mr: 1 }} />
            <Box><Typography variant="body2">{option.nombre}</Typography><Typography variant="caption" color="text.secondary">{option.area}</Typography></Box>
          </li>}
          noOptionsText="No hay líneas disponibles en esta área"
          getOptionLabel={a => a.nombre} isOptionEqualToValue={(a, b) => a.id === b.id}
          onChange={(_, activities) => setMapping(current => ({ ...Object.fromEntries(Object.entries(current).filter(([, machine]) => machine !== numero)), ...Object.fromEntries(activities.map(a => [a.id, numero])) }))}
          renderInput={params => <TextField {...params} label="Seleccionar líneas" />} />
        </Box>)}
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions><Button disabled={saving} onClick={close}>Cancelar</Button><Button disabled={!query.data || saving} onClick={save}>{saving ? 'Guardando…' : 'Guardar'}</Button></DialogActions>
    </Dialog>
  </>;
}

/**
 * Ajusta el tablero completo al espacio disponible sin recortar indicadores.
 * Con `designWidth` (pantallas anchas y televisor) dibuja a ese ancho, amplía todo lo que quepa
 * y estira las columnas hasta el fondo para ocupar la página completa.
 */
function FitProductionViewport({ children, designWidth }: { children: ReactNode; designWidth?: number }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ width: 1000, scale: 1 });
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;
    const fit = () => {
      let width = designWidth ?? Math.max(800, viewport.clientWidth);
      // Alto natural (sin estirar): se mide quitando el alto fijo en la misma pasada, sin parpadeo.
      content.style.height = '';
      content.style.width = `${width}px`;
      if (designWidth) {
        // En pantallas más anchas que el tablero, se ensancha el diseño (hasta 1.5×) para llenar también a lo ancho.
        const matching = viewport.clientWidth * content.offsetHeight / Math.max(1, viewport.clientHeight);
        if (matching > width) { width = Math.round(Math.min(designWidth * 1.5, matching)); content.style.width = `${width}px`; }
      }
      const fitHeight = viewport.clientHeight / Math.max(1, content.offsetHeight);
      const scale = designWidth ? Math.min(viewport.clientWidth / width, fitHeight) : Math.min(1, viewport.clientWidth / width, fitHeight);
      // Lo que sobra de alto se reparte estirando las columnas (ver `fill` en el tablero).
      if (designWidth) content.style.height = `${viewport.clientHeight / scale}px`;
      setLayout(previous => previous.width === width && Math.abs(previous.scale - scale) < 0.001 ? previous : { width, scale });
    };
    // El alto del contenido queda fijo al estirarlo, así que su tamaño ya no avisa cuando cambian los datos:
    // también se recalcula al cambiar el contenido (datos que llegan, números nuevos) y al cargar las fuentes.
    let frame = 0;
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    const observer = new ResizeObserver(schedule);
    observer.observe(viewport);
    observer.observe(content);
    const mutations = new MutationObserver(schedule);
    mutations.observe(content, { childList: true, subtree: true, characterData: true });
    void document.fonts?.ready.then(schedule);
    fit();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); mutations.disconnect(); };
  }, [designWidth]);
  return <Box ref={viewportRef} sx={{ height: '100%', width: '100%', position: 'relative', overflow: 'hidden' }}>
    <Box ref={contentRef} sx={{ position: 'absolute', top: 0, left: '50%', width: layout.width,
      transform: `translateX(-50%) scale(${layout.scale})`, transformOrigin: 'top center' }}>
      {children}
    </Box>
  </Box>;
}

export default function ProduccionTiempoRealPage({ canAssignLines = false, canShare = false, userId = '' }: { canAssignLines?: boolean; canShare?: boolean; userId?: string }) {
  const { data, isLoading, isError, error, dataUpdatedAt, isFetching } = useProduccionTiempoReal();
  const [shareOpen, setShareOpen] = useState(false);
  return <>
    <ProductionLiveBoard data={data} isLoading={isLoading} isError={isError} error={error} dataUpdatedAt={dataUpdatedAt} isFetching={isFetching} canAssignLines={canAssignLines}
      actions={canShare && <Button size="small" variant="outlined" startIcon={<ShareOutlinedIcon />} onClick={() => setShareOpen(true)} sx={{ textTransform: 'none', fontWeight: 700, py: 0.25 }}>Compartir pantalla</Button>} />
    {canShare && <RankingsShareDialog screen="produccion" open={shareOpen} onClose={() => setShareOpen(false)} userId={userId} />}
  </>;
}

interface ProductionLiveBoardProps {
  data?: ProduccionTiempoRealResponse;
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  dataUpdatedAt: number;
  isFetching: boolean;
  canAssignLines?: boolean;
  /** Botones al final de la barra superior (Compartir pantalla, bloquear televisor). */
  actions?: ReactNode;
  /** Pantalla completa de televisor: ocupa todo el alto y amplía el tablero. */
  tv?: boolean;
}

/** Tablero de Producción en tiempo real; lo usan la página del dashboard y el enlace de televisor. */
export function ProductionLiveBoard({ data, isLoading, isError, error, dataUpdatedAt, isFetching, canAssignLines = false, actions, tv = false }: ProductionLiveBoardProps) {
  const stale = Boolean(dataUpdatedAt) && Date.now() - dataUpdatedAt > STALE_AFTER_MS && isError;
  const dia = data?.descabezado.ok ? data.descabezado.data.dia : undefined;

  // En pantallas anchas (4 columnas) y en el televisor se dibuja a 1200 px y se amplía hasta llenar el espacio.
  const wide = useMediaQuery(useTheme().breakpoints.up('lg'));
  const board = (
    <FitProductionViewport designWidth={tv || wide ? 1200 : undefined}>
    <Stack spacing={1} sx={{ pb: 0.5, height: '100%' }}>
      <Paper elevation={0} sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25, border: 1, borderColor: 'divider', flexShrink: 0 }}>
        <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap>
          <MonitorHeartOutlinedIcon color="primary" />
          <Typography variant="h6" fontWeight={800} sx={{ fontSize: 17 }}>Producción en tiempo real</Typography>
          <Chip size="small" color="success" variant="outlined" label="EN VIVO"
            icon={<Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'success.main', ml: '6px !important', animation: isFetching ? `${pulse} 1s ease-out` : 'none' }} />}
            sx={{ fontWeight: 700, height: 20, '& .MuiChip-label': { fontSize: 10, px: 0.75 } }} />
          <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
            {dia ? `${formatPeriodo(dia)} · ` : ''}actualiza cada {PRODUCTION_LIVE_INTERVAL_MS / 1000} s
            {data?.actualizado ? ` · última actualización ${hora(data.actualizado)}` : ''}
          </Typography>
          {actions}
        </Stack>
      </Paper>

      {isError && !data && (
        <Alert severity="error">No se pudo cargar la producción en tiempo real: {error instanceof Error ? error.message : 'error desconocido'}</Alert>
      )}
      {stale && (
        <Alert severity="warning">Sin conexión con el servidor. Se muestran los datos de las {hora(dataUpdatedAt)}; se reintentará automáticamente.</Alert>
      )}

      {/* Cuatro columnas verticales (como Rankings) en pantallas anchas y televisores; 2 × 2 en pantallas angostas. */}
      <Box sx={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 1.25 }}>
        <ProcessPanel
          title="Descabezado"
          icon={<SetMealOutlinedIcon fontSize="small" />}
          color="#164a8b"
          section={data?.descabezado}
          loading={isLoading}
          hero={(d) => ({ label: 'Libras de cola hoy', value: d.librasColaDia, unit: 'lbs WSO' })}
        >
          {(d) => (
            <Box sx={statsGrid}>
              {d.salas.map(sala => <StaffStat key={sala.sala} label={sala.sala} value={sala.personasActivas} />)}
              <Stat label="Lbs por hora" value={d.librasPromedioPorHora} unit="lbs/h" format="decimal" hint="Total entero procesado hoy / horas desde el primer al último registro" />
              <Stat label="Semana" value={d.librasEnterasSemana} unit="lbs HOSO" />
              <Stat label="Mes" value={d.librasEnterasMes} unit="lbs HOSO" />
            </Box>
          )}
        </ProcessPanel>

        <ProcessPanel
          title="Clasificado"
          icon={<SortOutlinedIcon fontSize="small" />}
          color="#6d28d9"
          section={data?.clasificado}
          loading={isLoading}
          hero={(d) => ({ label: 'Libras clasificadas hoy', value: d.resumen.librasClasificadasHoy, unit: 'lbs' })}
        >
          {(d) => {
            const maquinas = d.maquinas.filter((m) => m.maquina !== SIN_MAQUINA && m.libras > 0);
            return (
              <>
                <Box sx={statsGrid}>
                  <Stat label="Lbs por hora" value={d.resumen.librasClasificadasPorHora} unit="lbs/h" />
                  <Stat label="Semana" value={d.resumen.librasClasificadasSemana} unit="lbs" />
                  <Stat label="Mes" value={d.resumen.librasClasificadasMes} unit="lbs" />
                </Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
                  {d.personasPorMaquina.map(m => <StaffStat key={m.numero} label={`Máquina ${m.numero}`} value={m.personas} />)}
                </Box>
                {canAssignLines && <ProductionLineSettings />}
                {maquinas.length > 0 && (
                  <Box>
                    {maquinas.slice(0, 4).map((m) => (
                      <DetailRow key={m.maquina} label={m.maquina}>
                        <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatValue(m.libras)} lbs</Typography>
                        <Typography variant="body2" fontWeight={800} sx={{ minWidth: 86, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatValue(m.librasPorHora)} lbs/h</Typography>
                      </DetailRow>
                    ))}
                  </Box>
                )}
              </>
            );
          }}
        </ProcessPanel>

        <ProcessPanel
          title="Pelado"
          icon={<ContentCutOutlinedIcon fontSize="small" />}
          color="#2e7d32"
          section={data?.pelado}
          loading={isLoading}
          hero={(d) => ({ label: 'Libras peladas hoy', value: d.hoy.total, unit: 'lbs' })}
        >
          {(d) => {
            const meta = d.metaDiaria;
            const avance = meta ? (d.hoy.total / meta) * 100 : 0;
            const estilos = [...d.hoy.estilos].filter((e) => e.libras > 0).sort((a, b) => b.libras - a.libras).slice(0, 3);
            return (
              <>
                <Box sx={statsGrid}>
                  <Stat label="Lbs por hora" value={d.hoy.librasPorHoraPromedio} unit="lbs/h" hint="Promedio acumulado del día" />
                  <Stat label="Última hora" value={d.hoy.ritmoUltimaHora.libras} unit="lbs" hint="Producción de todo el equipo en los últimos 60 minutos" />
                  <Stat label="Horas trabajadas" value={d.hoy.horasTrabajadas} unit="h" format="decimal" />
                  <Stat label="Meta diaria" value={avance} format="percent" hint={meta ? `Meta: ${formatValue(meta)} lbs` : 'Meta pendiente de definir'} />
                </Box>
                <Box sx={statsGrid}>
                  {d.salas.map(sala => <StaffStat key={sala.sala} label={sala.sala} value={sala.personasActivas} />)}
                </Box>
                {meta ? (
                  <Box>
                    <Stack direction="row" justifyContent="space-between" mb={0.5}>
                      <Typography variant="caption" fontWeight={700}>Meta diaria · {formatValue(meta)} lbs</Typography>
                      <Typography variant="caption" color={avance >= 100 ? 'success.main' : 'text.secondary'} fontWeight={700}>
                        {avance >= 100 ? '¡Meta alcanzada!' : `Faltan ${formatValue(Math.max(0, meta - d.hoy.total))} lbs`}
                      </Typography>
                    </Stack>
                    <LinearProgress variant="determinate" value={Math.min(100, avance)} color="success" sx={{ height: 8, borderRadius: 4 }} />
                  </Box>
                ) : (
                  <Typography variant="caption" color="text.secondary">Meta diaria pendiente de definir en la página de Pelado.</Typography>
                )}
                {estilos.length > 0 && (
                  <Box>
                    {estilos.map((e) => (
                      <DetailRow key={e.estilo} label={e.estilo}>
                        <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatValue(e.libras)} lbs</Typography>
                        <Typography variant="body2" fontWeight={800} sx={{ minWidth: 86, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatValue(e.librasPorHora)} lbs/h</Typography>
                      </DetailRow>
                    ))}
                  </Box>
                )}
              </>
            );
          }}
        </ProcessPanel>

        <ProcessPanel
          title="IQF"
          icon={<AcUnitOutlinedIcon fontSize="small" />}
          color="#0284c7"
          section={data?.iqf}
          loading={isLoading}
          hero={(d) => ({ label: 'Libras IQF hoy', value: selectIqfLines(d.lineas).reduce((t, l) => t + l.libras, 0), unit: 'lbs' })}
        >
          {(d) => {
            const lineas = selectIqfLines(d.lineas);
            const sumatoria = lineas.reduce((t, l) => t + l.librasPorHora, 0);
            const conProduccion = lineas.filter((l) => l.libras > 0);
            return (
              <>
                <Box sx={statsGrid}>
                  <Stat label="Sumatoria lbs/h" value={sumatoria} unit="lbs/h" hint="Suma de libras por hora de las líneas IQF" />
                  <Stat label="Promedio por IQF" value={conProduccion.length ? conProduccion.reduce((t, l) => t + l.librasPorHora, 0) / conProduccion.length : 0} unit="lbs/h" hint="Promedio de libras por hora de las líneas con producción" />
                </Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
                  {d.personasPorIqf.map(iqf => <StaffStat key={iqf.numero} label={`IQF ${iqf.numero}`} value={iqf.personas} />)}
                </Box>
                {canAssignLines && <ProductionLineSettings area="iqf" />}
                <Box>
                  {lineas.map((l) => (
                    <DetailRow key={l.linea} label={l.linea} muted={l.libras === 0}>
                      <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatValue(l.libras)} lbs</Typography>
                      <Typography variant="body2" fontWeight={800} sx={{ minWidth: 86, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formatValue(l.librasPorHora)} lbs/h</Typography>
                    </DetailRow>
                  ))}
                </Box>
              </>
            );
          }}
        </ProcessPanel>
      </Box>
    </Stack>
    </FitProductionViewport>
  );
  return tv ? <Box sx={{ height: '100dvh', width: '100vw', p: 1.5, boxSizing: 'border-box', bgcolor: '#f3f6fa', overflow: 'hidden' }}>{board}</Box> : board;
}
