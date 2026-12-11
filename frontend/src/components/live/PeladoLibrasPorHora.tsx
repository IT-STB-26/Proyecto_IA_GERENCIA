import { Box, Card, CardContent, Skeleton, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { REFRESH_INTERVAL_MS } from '../../hooks/useDashboardData';
import { manualRefreshMeta } from '../../utils/refreshQueries';
import { formatPeriodo, formatValue } from '../../utils/format';

type Rate = { periodo: string; libras: number; horas: number; librasPorHora: number | null };
type Response = { dia: string; anio: Rate; mesAnterior: Rate; mes: Rate };

const fetchRates = async (refresh = false) =>
  (await apiClient.get<Response>('/dashboard/pelado-libras-por-hora', refresh ? { params: { refresh: true } } : undefined)).data;

function RateBox({ label, detail, value, title, loading, highlight }: {
  label: string; detail: string; value: number | null | undefined; title: string; loading: boolean; highlight?: boolean;
}) {
  const color = highlight ? '#164a8b' : '#2e7d32';
  return (
    <Card title={title} sx={{ borderTop: `3px solid ${color}`, bgcolor: highlight ? 'rgba(22,74,139,0.06)' : 'rgba(46,125,50,0.03)', minWidth: 0 }}>
      <CardContent sx={{ py: 0.75, px: 1.25, '&:last-child': { pb: 0.75 } }}>
        <Typography variant="caption" fontWeight={700} color="text.secondary" noWrap display="block" sx={{ fontSize: 11 }}>
          {label} <Box component="span" sx={{ fontWeight: 500 }}>· {detail}</Box>
        </Typography>
        {loading ? <Skeleton width="70%" height={24} /> : (
          <Typography fontWeight={800} sx={{ fontSize: 16, lineHeight: 1.3, color: '#000', whiteSpace: 'nowrap' }}>
            {value === null || value === undefined ? '—' : formatValue(value)}
            <Typography component="span" variant="caption" color="text.secondary" ml={0.5}>Lbs/h</Typography>
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

/** Lbs/h del año, mes anterior, mes y hoy en casillas pequeñas. */
export default function PeladoLibrasPorHora({ hoy, hoyLoading }: { hoy: number | null | undefined; hoyLoading: boolean }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['pelado', 'libras-por-hora'],
    queryFn: () => fetchRates(),
    meta: manualRefreshMeta(() => fetchRates(true)),
    refetchInterval: REFRESH_INTERVAL_MS,
  });
  const loading = isLoading && !isError;
  const hours = (rate?: Rate) => rate ? `Libras ÷ horas trabajadas de planta: ${formatValue(rate.libras, 'decimal')} lbs ÷ ${formatValue(rate.horas, 'decimal')} h` : '';
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 1, mb: 1.5 }}>
      <RateBox label="Lbs/h año" detail={data?.anio.periodo ?? '—'} value={isError ? null : data?.anio.librasPorHora} title={hours(data?.anio)} loading={loading} />
      <RateBox label="Lbs/h mes anterior" detail={data ? formatPeriodo(data.mesAnterior.periodo) : '—'} value={isError ? null : data?.mesAnterior.librasPorHora} title={hours(data?.mesAnterior)} loading={loading} />
      <RateBox label="Lbs/h mes" detail={data ? formatPeriodo(data.mes.periodo) : '—'} value={isError ? null : data?.mes.librasPorHora} title={hours(data?.mes)} loading={loading} />
      <RateBox label="Lbs/h hoy" detail="acumulado" highlight value={hoy} title="Promedio acumulado: libras del día ÷ horas transcurridas desde el inicio del pelado" loading={hoyLoading} />
    </Box>
  );
}
