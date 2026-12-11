import { ReactNode } from 'react';
import { keyframes } from '@emotion/react';
import { Alert, Box, Chip, LinearProgress, Paper, Skeleton, Stack, Typography } from '@mui/material';
import SetMealOutlinedIcon from '@mui/icons-material/SetMealOutlined';
import SortOutlinedIcon from '@mui/icons-material/SortOutlined';
import ContentCutOutlinedIcon from '@mui/icons-material/ContentCutOutlined';
import AcUnitOutlinedIcon from '@mui/icons-material/AcUnitOutlined';
import MonitorHeartOutlinedIcon from '@mui/icons-material/MonitorHeartOutlined';
import { PRODUCTION_LIVE_INTERVAL_MS, useProduccionTiempoReal } from '../hooks/useDashboardData';
import { LiveSection, ValueFormat } from '../types';
import { formatPeriodo, formatValue } from '../utils/format';
import { selectIqfLines } from '../utils/iqfLiveLines';

/** Si la última lectura correcta tiene más de 30 s, se avisa que los datos pueden estar detenidos. */
const STALE_AFTER_MS = 30_000;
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
        fontSize: size === 'lg' ? { xs: 30, md: 36 } : 18,
        lineHeight: 1.1,
      }}
    >
      {text}
    </Box>
  );
}

function Stat({ label, value, unit, format, hint }: { label: string; value: number; unit?: string; format?: ValueFormat; hint?: string }) {
  return (
    <Box title={hint} sx={{ minWidth: 0, p: 1, borderRadius: 1, bgcolor: 'rgba(22, 74, 139, 0.04)' }}>
      <Typography noWrap sx={{ fontSize: 10.5, fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.35 }}>
        {label}
      </Typography>
      <Typography component="div" sx={{ color: '#164a8b', whiteSpace: 'nowrap' }}>
        <LiveNumber value={value} format={format} />
        {unit && <Typography component="span" variant="caption" color="text.secondary" ml={0.5}>{unit}</Typography>}
      </Typography>
    </Box>
  );
}

interface ProcessPanelProps<T> {
  title: string;
  icon: ReactNode;
  color: string;
  section: LiveSection<T> | undefined;
  loading: boolean;
  updatedAt: (data: T) => string | undefined;
  hero: (data: T) => { label: string; value: number; unit: string; format?: ValueFormat };
  children: (data: T) => ReactNode;
}

function ProcessPanel<T>({ title, icon, color, section, loading, updatedAt, hero, children }: ProcessPanelProps<T>) {
  const data = section?.ok ? section.data : undefined;
  const main = data ? hero(data) : undefined;
  return (
    <Paper elevation={0} sx={{ border: 1, borderColor: 'divider', borderTop: `4px solid ${color}`, p: { xs: 1.5, md: 2 }, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      <Stack direction="row" alignItems="center" spacing={1}>
        <Box sx={{ width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: 1, bgcolor: `${color}14`, color }}>{icon}</Box>
        <Typography variant="subtitle1" fontWeight={800} sx={{ flex: 1, minWidth: 0 }} noWrap>{title}</Typography>
        {data && (
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            lectura {hora(updatedAt(data))}
          </Typography>
        )}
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
          <Box>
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

const statsGrid = { display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: 1 } as const;

function DetailRow({ label, children, muted }: { label: string; children: ReactNode; muted?: boolean }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1} sx={{ py: 0.5, borderTop: 1, borderColor: 'divider', opacity: muted ? 0.6 : 1 }}>
      <Typography variant="body2" fontWeight={700} noWrap sx={{ flex: 1, minWidth: 0 }} title={label}>{label}</Typography>
      {children}
    </Stack>
  );
}

export default function ProduccionTiempoRealPage() {
  const { data, isLoading, isError, error, dataUpdatedAt, isFetching } = useProduccionTiempoReal();
  const stale = Boolean(dataUpdatedAt) && Date.now() - dataUpdatedAt > STALE_AFTER_MS && isError;
  const dia = data?.descabezado.ok ? data.descabezado.data.dia : undefined;

  return (
    <Stack spacing={1.5} sx={{ height: '100%', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', pb: 1.5 }}>
      <Paper elevation={0} sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25, border: 1, borderColor: 'divider', flexShrink: 0 }}>
        <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap>
          <MonitorHeartOutlinedIcon color="primary" />
          <Typography variant="h6" fontWeight={800} sx={{ fontSize: 17 }}>Producción en tiempo real</Typography>
          <Chip size="small" color="success" variant="outlined" label="EN VIVO"
            icon={<Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'success.main', ml: '6px !important', animation: isFetching ? `${pulse} 1s ease-out` : 'none' }} />}
            sx={{ fontWeight: 700, height: 20, '& .MuiChip-label': { fontSize: 10, px: 0.75 } }} />
          <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
            {dia ? `${formatPeriodo(dia)} · ` : ''}actualiza cada {PRODUCTION_LIVE_INTERVAL_MS / 1000} s
            {dataUpdatedAt ? ` · última consulta ${hora(dataUpdatedAt)}` : ''}
          </Typography>
        </Stack>
      </Paper>

      {isError && !data && (
        <Alert severity="error">No se pudo cargar la producción en tiempo real: {error instanceof Error ? error.message : 'error desconocido'}</Alert>
      )}
      {stale && (
        <Alert severity="warning">Sin conexión con el servidor. Se muestran los datos de las {hora(dataUpdatedAt)}; se reintentará automáticamente.</Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 1.5 }}>
        <ProcessPanel
          title="Descabezado"
          icon={<SetMealOutlinedIcon fontSize="small" />}
          color="#164a8b"
          section={data?.descabezado}
          loading={isLoading}
          updatedAt={(d) => d.actualizado}
          hero={(d) => ({ label: 'Libras de cola hoy', value: d.librasColaDia, unit: 'lbs WSO' })}
        >
          {(d) => (
            <Box sx={statsGrid}>
              <Stat label="Personas hoy" value={d.personasDia} unit="pers." />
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
          updatedAt={(d) => d.resumen.actualizado}
          hero={(d) => ({ label: 'Libras clasificadas hoy', value: d.resumen.librasClasificadasHoy, unit: 'lbs' })}
        >
          {(d) => {
            const maquinas = d.maquinas.filter((m) => m.maquina !== SIN_MAQUINA && m.libras > 0);
            return (
              <>
                <Box sx={statsGrid}>
                  <Stat label="Lbs por hora" value={d.resumen.librasClasificadasPorHora} unit="lbs/h" />
                  <Stat label="Máquinas con prod." value={maquinas.length} />
                  <Stat label="Semana" value={d.resumen.librasClasificadasSemana} unit="lbs" />
                  <Stat label="Mes" value={d.resumen.librasClasificadasMes} unit="lbs" />
                </Box>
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
          updatedAt={(d) => d.hoy.actualizado}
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
          updatedAt={(d) => d.actualizado}
          hero={(d) => ({ label: 'Libras IQF hoy', value: selectIqfLines(d.lineas).reduce((t, l) => t + l.libras, 0), unit: 'lbs' })}
        >
          {(d) => {
            const lineas = selectIqfLines(d.lineas);
            const activas = lineas.filter((l) => l.activa).length;
            const sumatoria = lineas.reduce((t, l) => t + l.librasPorHora, 0);
            const conProduccion = lineas.filter((l) => l.libras > 0);
            return (
              <>
                <Box sx={statsGrid}>
                  <Stat label="Sumatoria lbs/h" value={sumatoria} unit="lbs/h" hint="Suma de libras por hora de las líneas IQF" />
                  <Stat label="Promedio por IQF" value={conProduccion.length ? conProduccion.reduce((t, l) => t + l.librasPorHora, 0) / conProduccion.length : 0} unit="lbs/h" hint="Promedio de libras por hora de las líneas con producción" />
                  <Stat label="Líneas activas" value={activas} unit={`de ${lineas.length}`} hint="Con una caja registrada en los últimos 15 minutos" />
                  <Stat label="Líneas con prod." value={conProduccion.length} unit={`de ${lineas.length}`} />
                </Box>
                <Box>
                  {lineas.map((l) => (
                    <DetailRow key={l.linea} label={l.linea} muted={l.libras === 0}>
                      <Chip size="small" label={l.activa ? 'ACTIVA' : 'DETENIDA'} color={l.activa ? 'success' : 'default'} variant="outlined"
                        sx={{ height: 18, fontWeight: 700, '& .MuiChip-label': { fontSize: 9.5, px: 0.75 } }} />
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
  );
}
