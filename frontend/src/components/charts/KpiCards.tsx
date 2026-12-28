import { ReactNode, useMemo } from 'react';
import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { ChartConfig, DataRow } from '../../types';
import { formatValue } from '../../utils/format';
import { CHART_COLORS } from '../../theme';
import { categoryColor } from '../../utils/categoryColors';

export interface KpiComparison {
  label: string;
  period: string;
  value: number | string;
}

/** Tamaño del valor cuando la tarjeta muestra dos columnas: en `lg` todas van en una fila y son más angostas. */
export const TWO_COLUMN_VALUE_SIZE = { xs: '1rem', lg: '0.875rem', xl: '1rem' };

export interface KpiCardExtra {
  /** Segunda columna, junto al valor principal. */
  aside?: ReactNode;
  /** Contenido al pie de la tarjeta. */
  footer?: ReactNode;
}

interface KpiCardsProps {
  config: ChartConfig;
  data: DataRow[];
  comparison?: KpiComparison;
  compact?: boolean;
  /** Etiquetas cuya tarjeta no se dibuja, aunque sí cuentan en la tarjeta de total. */
  hiddenLabels?: string[];
  /** Contenido adicional de una tarjeta, por etiqueta. */
  extras?: Record<string, KpiCardExtra>;
}

function applySort(data: DataRow[], sort?: ChartConfig['sort']): DataRow[] {
  if (!sort) return data;
  const dir = sort.direction === 'asc' ? 1 : -1;
  return [...data].sort((a, b) => (Number(a[sort.field] ?? 0) - Number(b[sort.field] ?? 0)) * dir);
}

export default function KpiCards({ config, data, comparison, compact = false, hiddenLabels, extras }: KpiCardsProps) {
  const yField = Array.isArray(config.yField) ? config.yField[0] : config.yField;
  const rateField = config.rateField;
  const rows = useMemo(() => {
    const sortedRows = applySort(data, config.sort);
    const visible = (list: DataRow[]) =>
      hiddenLabels?.length ? list.filter((row) => !hiddenLabels.includes(String(row[config.xField] ?? ''))) : list;
    if (!config.showTotalCard) return visible(sortedRows);

    const total = sortedRows.reduce((sum, row) => {
      const value = Number(row[yField] ?? 0);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0);

    const totalRow: DataRow = {
      [config.xField]: 'TOTAL',
      [yField]: total,
      __isTotalCard: true,
    };

    if (sortedRows.length > 0 && sortedRows.every(row => row.__exportShips !== undefined)) {
      totalRow.__exportShips = JSON.stringify([...new Set(sortedRows.flatMap(row =>
        JSON.parse(String(row.__exportShips ?? '[]')) as string[]))]);
    }

    if (rateField) {
      if (config.rateWeightField) {
        const totalWeight = sortedRows.reduce((sum, row) => sum + Number(row[config.rateWeightField!] ?? 0), 0);
        totalRow[rateField] = totalWeight > 0 ? total / totalWeight : 0;
      } else {
        const rates = sortedRows.map((row) => Number(row[rateField] ?? 0)).filter((v) => Number.isFinite(v));
        totalRow[rateField] = rates.length > 0 ? rates.reduce((sum, v) => sum + v, 0) / rates.length : 0;
      }
    }

    return [...visible(sortedRows), totalRow];
  }, [data, hiddenLabels, config.sort, config.showTotalCard, config.xField, yField, rateField, config.rateWeightField]);
  const format = config.valueFormat ?? 'number';
  const colors = config.colors ?? CHART_COLORS;

  // En escritorio todos los procesos ocupan una sola fila. En anchos
  // menores se conserva la fila y se permite desplazamiento horizontal
  // para que las tarjetas no pierdan legibilidad.
  const pairedComparison = config.showTotalCard ? comparison : undefined;
  const currentTotal = Number(rows[rows.length - 1]?.[yField] ?? 0);
  const previousTotal = pairedComparison?.value;
  const difference = typeof previousTotal === 'number' ? currentTotal - previousTotal : undefined;
  const percentChange = difference !== undefined && typeof previousTotal === 'number' && previousTotal !== 0
    ? Math.abs(difference / previousTotal) * 100
    : undefined;
  const formattedChange = percentChange === undefined ? undefined
    : percentChange > 0 && percentChange < 0.01 ? '<0.01%' : formatValue(percentChange, 'percent');
  const changeLabel = difference === undefined ? undefined
    : difference === 0 ? '0% de diferencia'
    : formattedChange === undefined ? 'Mes anterior en 0'
    : `${formattedChange} ${difference < 0 ? 'menos' : 'más'} que el mes anterior`;
  const changeColor = formattedChange && difference
    ? (difference < 0 ? 'error.dark' : 'success.dark')
    : 'text.secondary';
  const cols = Math.max(rows.length + Number(Boolean(pairedComparison)), 1);

  // Con una tarjeta más alta que las demás, todas se alinean arriba.
  const hasExtras = rows.some((row) => Boolean(extras?.[String(row[config.xField] ?? '')]));
  const cards: DataRow[] = pairedComparison ? [...rows, { __isTotalCard: true }] : rows;

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'repeat(2, minmax(0, 1fr))',
          sm: `repeat(${Math.min(cols, 3)}, minmax(0, 1fr))`,
          lg: `repeat(${cols}, minmax(0, 1fr))`,
        },
        gap: 1,
        pt: compact ? 0 : 0.25,
        pb: compact ? 0 : 0.25,
        overflow: 'visible',
      }}
    >
      {cards.map((row, index) => {
        const compared = index === rows.length ? pairedComparison : undefined;
        const isCurrentTotal = Boolean(pairedComparison) && index === rows.length - 1;
        const label = compared?.label ?? String(row[config.xField] ?? '');
        const value = typeof compared?.value === 'number' ? compared.value : Number(row[yField] ?? 0);
        const status = typeof compared?.value === 'string' ? compared.value : undefined;
        const porcentaje = typeof row.porcentaje === 'number' ? (row.porcentaje as number) : null;
        const isTotal = row.__isTotalCard === true;
        const containerCount = row.__exportShips === undefined ? null : (JSON.parse(String(row.__exportShips)) as string[]).length;
        const color = isTotal ? '#164a8b' : config.colorByLabel ? categoryColor(label, colors) : colors[index % colors.length];
        const extra = isTotal ? undefined : extras?.[label];
        const rateValue = rateField && !compared ? Number(row[rateField] ?? 0) : null;

        return (
          <Box
            key={`${label}-${index}`}
            sx={{
              // Deja espacio para ambas tarjetas si el total caería al final de la fila.
              gridColumnStart: isCurrentTotal ? {
                xs: index % 2 === 1 ? 1 : 'auto',
                sm: cols >= 3 && index % 3 === 2 ? 1 : 'auto',
                lg: 'auto',
              } : undefined,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: hasExtras ? 'flex-start' : 'center',
              minWidth: 0,
              px: { xs: 1.25, xl: 1.5 },
              py: compact ? 0.75 : 1,
              borderRadius: 1.5,
              border: '1px solid',
              borderColor: isTotal ? 'primary.main' : 'divider',
              borderTop: `3px solid ${color}`,
              bgcolor: isTotal ? 'rgba(22, 74, 139, 0.06)' : 'background.paper',
              transition: 'box-shadow 0.15s ease',
              minHeight: compact ? 64 : { xs: 118, sm: 104 },
              '&:hover': {
                boxShadow: '0 6px 20px rgba(17,24,39,0.10)',
              },
            }}
          >
            <Typography
              variant="caption"
              fontWeight={700}
              sx={{
                color: 'text.secondary',
                textTransform: 'uppercase',
                letterSpacing: 0.35,
                fontSize: 10.5,
                lineHeight: 1.2,
                mb: compact ? 0.35 : 0.65,
                display: 'block',
              }}
              noWrap={!compared}
              title={label}
            >
              {label}
            </Typography>

            {rateValue !== null ? (
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
                <Typography
                  sx={{
                    fontSize: { xs: '1.05rem', xl: '1.2rem' },
                    fontWeight: 800,
                    color: 'text.primary',
                    lineHeight: 1,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatValue(value, format)}
                  <Typography component="span" variant="caption" color="text.secondary" ml={0.4}>
                    {config.unitLabel ?? 'lbs'}
                  </Typography>
                </Typography>
                <Typography
                  sx={{
                    fontSize: { xs: 14, xl: 15 },
                    fontWeight: 900,
                    color: '#000',
                    lineHeight: 1.25,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatValue(rateValue, 'number')} {config.rateUnit ?? 'lbs/h'}
                </Typography>
              </Stack>
            ) : (
              <Box sx={extra?.aside ? { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 0.75, rowGap: 0.5 } : undefined}>
                <Box sx={{ minWidth: 0 }}>
                <Typography
                  sx={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: 1,
                    fontSize: extra?.aside ? TWO_COLUMN_VALUE_SIZE : { xs: '1.15rem', xl: '1.3rem' },
                    fontWeight: 800,
                    color: 'text.primary',
                    lineHeight: 1,
                  }}
                >
                  {status ? '—' : formatValue(value, format)}
                  {containerCount !== null && <Typography component="span" variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                    {containerCount} Cont.
                  </Typography>}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    color: 'text.secondary',
                    mt: 0.2,
                    display: 'block',
                    fontSize: 10.5,
                    fontWeight: 500,
                  }}
                >
                  {status ?? (isTotal ? `${config.unitLabel ?? 'lbs netas'} en total` : config.unitLabel ?? 'lbs netas')}
                </Typography>
                </Box>
                {extra?.aside}
              </Box>
            )}

            {porcentaje !== null && (
              <Box mt={0.75}>
                <LinearProgress
                  variant="determinate"
                  value={porcentaje}
                  sx={{
                    height: 4,
                    borderRadius: 3,
                    bgcolor: `${color}20`,
                    mb: 0.25,
                    '& .MuiLinearProgress-bar': { bgcolor: color, borderRadius: 3 },
                  }}
                />
                <Typography
                  variant="caption"
                  fontWeight={700}
                  sx={{ color, fontSize: 10.5, lineHeight: 1.2 }}
                >
                  {porcentaje.toFixed(1)}% del total
                </Typography>
              </Box>
            )}

            {extra?.footer}

            {compared && (
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.35, fontSize: 10.5, lineHeight: 1.2 }}>
                {compared.period}
              </Typography>
            )}
            {isCurrentTotal && changeLabel && (
              <Typography variant="caption" color={changeColor} fontWeight={800} sx={{ mt: 0.5, fontSize: 11, lineHeight: 1.25 }}>
                {changeLabel}
                {difference !== undefined && ` (${formatValue(Math.abs(difference), format)} ${config.unitLabel ?? 'lbs netas'} de diferencia)`}
              </Typography>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
