import { Box, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { IqfRingUnitsResponse } from '../../types';
import { formatValue } from '../../utils/format';
import { TWO_COLUMN_VALUE_SIZE } from './KpiCards';

interface RingUnitsProps {
  data?: IqfRingUnitsResponse;
  isError: boolean;
}

/** Unidades de aros del rango seleccionado, en la columna junto a las libras. */
export function RingUnitsTotal({ data, isError }: RingUnitsProps) {
  return (
    <Box
      sx={{ minWidth: 0 }}
      title={data && `Unidades del rango: ${dayjs(data.rango.desde).format('DD/MM/YYYY')} – ${dayjs(data.rango.hasta).format('DD/MM/YYYY')}`}
    >
      <Typography sx={{ fontSize: TWO_COLUMN_VALUE_SIZE, fontWeight: 800, color: 'text.primary', lineHeight: 1 }}>
        {data ? formatValue(data.rango.unidades, 'number') : '—'}
      </Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.2, fontSize: 10, lineHeight: 1.75, fontWeight: 500, whiteSpace: 'nowrap', letterSpacing: 0 }}>
        {data ? 'unid. rango' : isError ? 'no disponible' : 'cargando…'}
      </Typography>
    </Box>
  );
}

/** Unidades del día, la semana y el mes en una sola fila al pie de la tarjeta. */
export function RingUnitsPeriods({ data }: Pick<RingUnitsProps, 'data'>) {
  if (!data) return null;
  const periods = [['Día', data.dia], ['Semana', data.semana], ['Mes', data.mes]] as const;
  const pending = Math.max(data.rango.sinConversionLb, ...periods.map(([, period]) => period.sinConversionLb));

  return (
    <Box sx={{ mt: 0.5, pt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 0.5 }}>
        {periods.map(([label, period]) => (
          <Box
            key={label}
            title={`Unidades: ${dayjs(period.desde).format('DD/MM/YYYY')} – ${dayjs(period.hasta).format('DD/MM/YYYY')}`}
            sx={{ lineHeight: 1.25 }}
          >
            <Box sx={{ fontSize: 10, color: 'text.secondary' }}>{label}</Box>
            <Box sx={{ fontSize: 11, fontWeight: 800, color: 'text.primary' }}>{formatValue(period.unidades, 'number')}</Box>
          </Box>
        ))}
      </Box>
      {pending > 0 && (
        <Typography variant="caption" color="warning.dark" sx={{ display: 'block', mt: 0.25, fontSize: 10, lineHeight: 1.2 }}>
          Hasta {formatValue(pending, 'number')} lbs sin conversión a unidades
        </Typography>
      )}
    </Box>
  );
}
