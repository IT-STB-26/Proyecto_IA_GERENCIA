import type { WidgetSource } from '../../types/widgetSource';
import type { ValueFormat } from '../../types';
import { useMemo } from 'react';
import dayjs from 'dayjs';
import {
  Alert,
  Box,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useWidgetData } from '../../hooks/useDashboardData';
import { formatPeriodo, formatValue } from '../../utils/format';

interface SourceRow {
  fecha: string;
  proveedor: string;
  librasHoso: number;
}

type Period = 'dia' | 'semana' | 'mes';

function startOfIsoWeek(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - day + 1);
  return date.toISOString().slice(0, 10);
}

function endOfIsoWeek(value: string): string {
  const date = new Date(`${startOfIsoWeek(value)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 6);
  return date.toISOString().slice(0, 10);
}

function isoWeekNumber(value: string): number {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
}

const HEADER_SX = { fontWeight: 800, bgcolor: '#f1f5f9', color: '#172033', whiteSpace: 'nowrap' } as const;
const TOTAL_SX = {
  position: 'sticky',
  bottom: 0,
  zIndex: 2,
  fontWeight: 800,
  bgcolor: '#f8fafc',
  whiteSpace: 'nowrap',
  borderTop: '2px solid',
  borderTopColor: 'divider',
} as const;

/** Título y descripción del reporte por periodo; la página puede mostrarlos en su propio encabezado. */
export function proveedorPeriodHeading({ period = 'dia', costMode = false, unit = 'HOSO', hasSource = false }: { period?: Period; costMode?: boolean; unit?: 'WSO' | 'HOSO'; hasSource?: boolean }) {
  const periodLabel = period === 'mes' ? 'Mensual' : period === 'semana' ? 'Semanal' : 'Diario';
  return {
    title: `${costMode ? 'Costo de Materia Prima' : 'Materia Prima'} por Proveedor — ${periodLabel}`,
    subtitle: `${period === 'mes' ? 'Meses del año en curso (enero a la fecha)' : period === 'semana' ? 'Últimas 12 semanas (lunes a domingo)' : 'Fechas del rango seleccionado'} · ${costMode ? 'costos en USD por proveedor y talla' : hasSource ? `valores en lbs ${unit} de la API` : 'valores en lbs HOSO (WSO ÷ 0.65)'}`,
  };
}

export default function MateriaPrimaProveedorDiarioTable({ hiddenProviders, period = 'dia', source, costMode = false, unit = 'HOSO', monthOrder = 'desc', showWeekNumber = false, hideHeader = false }: { hiddenProviders: Set<string>; period?: Period; source?: WidgetSource; costMode?: boolean; unit?: 'WSO' | 'HOSO'; monthOrder?: 'asc' | 'desc'; showWeekNumber?: boolean; hideHeader?: boolean }) {
  const weeklyRange = useMemo(() => {
    const end = dayjs();
    const mondayOffset = (end.day() + 6) % 7;
    const currentMonday = end.subtract(mondayOffset, 'day');
    return {
      fechaInicial: currentMonday.subtract(11, 'week').format('YYYY-MM-DD'),
      fechaFinal: end.format('YYYY-MM-DD'),
    };
  }, []);
  const monthlyRange = useMemo(() => {
    const end = dayjs();
    return {
      fechaInicial: end.startOf('year').format('YYYY-MM-DD'),
      fechaFinal: end.format('YYYY-MM-DD'),
    };
  }, []);
  const sqlQuery = useWidgetData(
    'compra-mp-por-proveedor-dia',
    period === 'semana' ? weeklyRange : period === 'mes' ? monthlyRange : undefined,
    !source,
  );
  const { data, isLoading, isError, error } = source ?? sqlQuery;
  const valueFormat: ValueFormat = costMode ? 'currency' : 'number';
  const rows = useMemo(
    () => ((data ?? []) as unknown as SourceRow[]).filter((row) => !hiddenProviders.has(row.proveedor)),
    [data, hiddenProviders],
  );
  const report = useMemo(() => {
    const proveedores = Array.from(new Set(rows.map((row) => row.proveedor))).sort((a, b) => a.localeCompare(b));
    const periodos = new Map<string, Map<string, number>>();
    if (period === 'semana') {
      const currentMonday = startOfIsoWeek(weeklyRange.fechaFinal);
      const anchor = new Date(`${currentMonday}T00:00:00Z`);
      for (let offset = 11; offset >= 0; offset -= 1) {
        const monday = new Date(anchor);
        monday.setUTCDate(monday.getUTCDate() - offset * 7);
        periodos.set(monday.toISOString().slice(0, 10), new Map());
      }
    } else if (period === 'mes') {
      const lastMonth = Number(monthlyRange.fechaFinal.slice(5, 7));
      const year = monthlyRange.fechaFinal.slice(0, 4);
      for (let month = 1; month <= lastMonth; month += 1) {
        periodos.set(`${year}-${String(month).padStart(2, '0')}`, new Map());
      }
    }
    const totalesProveedor = new Map<string, number>();
    for (const row of rows) {
      const periodKey = period === 'semana' ? startOfIsoWeek(row.fecha) : period === 'mes' ? row.fecha.slice(0, 7) : row.fecha;
      const valores = periodos.get(periodKey) ?? new Map<string, number>();
      valores.set(row.proveedor, (valores.get(row.proveedor) ?? 0) + Number(row.librasHoso));
      periodos.set(periodKey, valores);
      totalesProveedor.set(row.proveedor, (totalesProveedor.get(row.proveedor) ?? 0) + Number(row.librasHoso));
    }
    return {
      proveedores,
      periodos: Array.from(periodos.entries()).sort(([a], [b]) => period === 'mes' && monthOrder === 'asc' ? a.localeCompare(b) : b.localeCompare(a)),
      totalesProveedor,
      totalGeneral: rows.reduce((sum, row) => sum + Number(row.librasHoso), 0),
    };
  }, [rows, period, monthOrder, weeklyRange.fechaFinal, monthlyRange.fechaFinal]);

  const isWeekly = period === 'semana';
  const isMonthly = period === 'mes';
  const isFixedRange = isWeekly || isMonthly;
  const periodLabel = isMonthly ? 'Mensual' : isWeekly ? 'Semanal' : 'Diario';
  const periodNoun = isMonthly ? 'mes' : isWeekly ? 'semana' : 'día';
  const heading = proveedorPeriodHeading({ period, costMode, unit, hasSource: !!source });

  return <Box sx={{ minWidth: 0, width: '100%' }}>
    {!hideHeader && <>
      <Typography variant="subtitle2" fontWeight={800} sx={{ fontSize: 13, mb: 0.25 }}>{heading.title}</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.9 }}>{heading.subtitle}</Typography>
    </>}
    {isLoading && <Skeleton variant="rounded" height={260} />}
    {isError && <Alert severity="error" sx={{ py: 0.5 }}>Error al cargar el detalle {periodLabel.toLowerCase()}: {error instanceof Error ? error.message : 'desconocido'}</Alert>}
    {!isLoading && !isError && rows.length === 0 && !isFixedRange && <Alert severity="info" sx={{ py: 0.5 }}>Sin materia prima de proveedores visibles en el rango seleccionado.</Alert>}
    {!isLoading && !isError && (rows.length > 0 || isFixedRange) && <TableContainer sx={{ maxHeight: 460, borderRadius: 1, minWidth: 0, maxWidth: '100%', overflowX: 'auto', border: '1px solid rgba(148, 163, 184, 0.18)' }}>
      <Table size="small" stickyHeader sx={{
            '& tr > :first-child': {
              position: 'sticky',
              left: 0,
              boxShadow: '2px 0 0 #e2e8f0',
            },
          }}>
        <TableHead><TableRow>
          <TableCell sx={{ ...HEADER_SX, position: 'sticky', left: 0, zIndex: 4, minWidth: isWeekly ? (showWeekNumber ? 250 : 210) : 125 }}>{isMonthly ? 'Mes' : isWeekly ? 'Semana' : 'Fecha'}</TableCell>
          {report.proveedores.map((proveedor) => <TableCell key={proveedor} align="right" sx={HEADER_SX}>{proveedor}</TableCell>)}
          <TableCell align="right" sx={HEADER_SX}>Total {periodNoun}</TableCell>
        </TableRow></TableHead>
        <TableBody>
          {report.periodos.map(([fecha, valores]) => <TableRow key={fecha} hover>
            <TableCell sx={{ position: 'sticky', left: 0, zIndex: 1, bgcolor: 'background.paper', fontWeight: 700 }}>{isWeekly ? <>{showWeekNumber && <Box component="span" sx={{ display: 'inline-block', pr: 1, mr: 1, borderRight: '1px solid', borderRightColor: 'divider' }}>Sem {isoWeekNumber(fecha)}</Box>}{`${formatPeriodo(fecha)} → ${formatPeriodo(endOfIsoWeek(fecha))}`}</> : formatPeriodo(fecha)}</TableCell>
            {report.proveedores.map((proveedor) => <TableCell key={proveedor} align="right">{formatValue(valores.get(proveedor) ?? 0, valueFormat)}</TableCell>)}
            <TableCell align="right" sx={{ fontWeight: 800 }}>{formatValue(Array.from(valores.values()).reduce((sum, value) => sum + value, 0), valueFormat)}</TableCell>
          </TableRow>)}
          <TableRow>
            <TableCell sx={{ ...TOTAL_SX, bottom: isMonthly ? 34 : 0, left: 0, zIndex: 3 }}>Total proveedor</TableCell>
            {report.proveedores.map((proveedor) => <TableCell key={proveedor} align="right" sx={{ ...TOTAL_SX, bottom: isMonthly ? 34 : 0 }}>{formatValue(report.totalesProveedor.get(proveedor) ?? 0, valueFormat)}</TableCell>)}
            <TableCell align="right" sx={{ ...TOTAL_SX, bottom: isMonthly ? 34 : 0 }}>{formatValue(report.totalGeneral, valueFormat)}</TableCell>
          </TableRow>
          {isMonthly && <TableRow sx={{ height: 34 }}>
            <TableCell title="Participación sobre el total de los meses mostrados y los proveedores seleccionados" sx={{ ...TOTAL_SX, left: 0, zIndex: 3, color: 'primary.main' }}>% recibido</TableCell>
            {report.proveedores.map((proveedor) => <TableCell key={proveedor} align="right" sx={{ ...TOTAL_SX, color: 'primary.main' }}>{formatValue(report.totalGeneral > 0 ? (report.totalesProveedor.get(proveedor) ?? 0) / report.totalGeneral * 100 : 0, 'percent')}</TableCell>)}
            <TableCell align="right" sx={{ ...TOTAL_SX, color: 'primary.main' }}>{formatValue(report.totalGeneral > 0 ? 100 : 0, 'percent')}</TableCell>
          </TableRow>}
        </TableBody>
      </Table>
    </TableContainer>}
  </Box>;
}
