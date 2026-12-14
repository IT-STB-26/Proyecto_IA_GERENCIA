import { useEffect, useState } from 'react';
import { Alert, Box, Button, Collapse, LinearProgress, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import LocalHospitalOutlinedIcon from '@mui/icons-material/LocalHospitalOutlined';
import FilterListOutlinedIcon from '@mui/icons-material/FilterListOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import { isAxiosError } from 'axios';
import { apiClient } from '../api/client';
import type { EnfermeriaBar, EnfermeriaColumns, EnfermeriaDashboard } from '../types/enfermeria';

const womenColor = '#db2777';
const menColor = '#2563eb';
const sexColor = (series: EnfermeriaColumns['series'][number]) => series.genero === 'F' || /mujer/i.test(series.nombre) ? womenColor : series.genero === 'M' || /hombre/i.test(series.nombre) ? menColor : series.color;

const number = (value: number) => value.toLocaleString('es-HN');
const decimal = (value: number) => value.toLocaleString('es-HN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const panel = { p: { xs: 1.5, sm: 2 }, borderRadius: 2, minWidth: 0 };

function Bars({ title, rows }: { title: string; rows: EnfermeriaBar[] }) {
  const max = Math.max(0, ...rows.map(row => row.valor));
  return <Paper variant="outlined" sx={panel}>
    <Typography fontWeight={700} mb={2}>{title}</Typography>
    <Stack spacing={1.5}>{rows.map((row, index) => <Box key={index} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', sm: 'minmax(120px, 1fr) minmax(60px, 1.2fr) auto' }, gap: 1.5, alignItems: 'center' }}>
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{row.etiqueta}</Typography>
      <Box sx={{ gridRow: { xs: 2, sm: 'auto' }, gridColumn: { xs: '1 / -1', sm: 'auto' }, height: 12 }}><Box sx={{ height: '100%', width: `${max ? row.valor / max * 100 : 0}%`, bgcolor: row.color, borderRadius: '0 4px 4px 0' }} /></Box>
      <Typography variant="caption" fontWeight={700} sx={{ whiteSpace: 'nowrap', gridColumn: { xs: 2, sm: 3 }, gridRow: 1 }}>{number(row.valor)} · {decimal(row.porcentaje)}%</Typography>
    </Box>)}</Stack>
  </Paper>;
}

function Columns({ chart, height = 240 }: { chart: EnfermeriaColumns; height?: number }) {
  const totals = chart.etiquetas.map((_, i) => chart.series.reduce((sum, series) => sum + series.valores[i], 0));
  const max = Math.max(1, ...totals);
  return <Box>
    <Stack direction="row" spacing={2} mb={1}>{chart.series.map((series, i) => <Stack key={i} direction="row" alignItems="center" spacing={0.75}><Box sx={{ width: 10, height: 10, bgcolor: sexColor(series), borderRadius: 1 }} /><Typography variant="caption">{series.nombre}</Typography></Stack>)}</Stack>
    <Box sx={{ overflowX: 'auto' }}>
      <Box sx={{ height, minWidth: Math.max(240, chart.etiquetas.length * 32), display: 'flex', position: 'relative', pl: 4, pb: 4, pt: 1 }}>
        {[0, 0.25, 0.5, 0.75, 1].map(fraction => <Box key={fraction} sx={{ position: 'absolute', left: 32, right: 0, bottom: `calc(${32 - 40 * fraction}px + ${fraction * 100}%)`, borderTop: 1, borderColor: 'divider', pointerEvents: 'none' }}><Typography variant="caption" color="text.secondary" sx={{ position: 'absolute', right: '100%', pr: 0.5, transform: 'translateY(-50%)' }}>{number(max * fraction)}</Typography></Box>)}
        {chart.etiquetas.map((label, index) => <Tooltip key={index} arrow title={<Box><Typography variant="caption" fontWeight={700}>{chart.etiquetasDetalle?.[index] ?? label}</Typography>{chart.series.map((series, i) => <Typography variant="caption" display="block" key={i}>{series.nombre}: {number(series.valores[index])}</Typography>)}<Typography variant="caption" display="block" fontWeight={700}>Total: {number(totals[index])}</Typography></Box>}>
          <Box tabIndex={0} aria-label={`${chart.etiquetasDetalle?.[index] ?? label}: ${chart.series.map(s => `${s.nombre} ${number(s.valores[index])}`).join(', ')}. Total ${number(totals[index])}`} sx={{ flex: 1, minWidth: 0, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
            <Box sx={{ height: `${totals[index] / max * 100}%`, width: '65%', maxWidth: 48, display: 'flex', flexDirection: 'column-reverse', overflow: 'hidden', borderRadius: '4px 4px 0 0' }}>{chart.series.map((series, i) => <Box key={i} sx={{ height: `${totals[index] ? series.valores[index] / totals[index] * 100 : 0}%`, bgcolor: sexColor(series), flexShrink: 0 }} />)}</Box>
            <Typography variant="caption" color="text.secondary" sx={{ position: 'absolute', top: '100%', pt: 1, whiteSpace: 'nowrap', fontSize: 10 }}>{label}</Typography>
          </Box>
        </Tooltip>)}
      </Box>
    </Box>
  </Box>;
}

export default function EnfermeriaPage() {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState({ preset: 'mes', desde: '', hasta: '', departamento: '', genero: '' });
  const [data, setData] = useState<EnfermeriaDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const dateError = filters.preset === 'custom' && (!filters.desde || !filters.hasta || filters.desde > filters.hasta);
  useEffect(() => {
    if (dateError) { setLoading(false); setData(null); return; }
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    const { preset, desde, hasta, departamento, genero } = filters;
    apiClient.get<EnfermeriaDashboard>('/dashboard/enfermeria/dashboard', {
      params: { preset, departamento, genero, ...(preset === 'custom' ? { desde, hasta } : {}) }, signal: controller.signal,
    }).then(({ data: result }) => { if (!controller.signal.aborted) setData(result); })
      .catch(err => { if (!controller.signal.aborted) setError(isAxiosError(err) && typeof err.response?.data?.error === 'string' ? err.response.data.error : 'No se pudieron cargar los datos'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, retry, dateError]);
  // Response lives only in this mounted page; no query cache or persistent storage.
  const [options, setOptions] = useState<EnfermeriaDashboard['opciones'] | null>(null);
  const [dates, setDates] = useState({ desde: '', hasta: '' });
  useEffect(() => { if (data) { setOptions(data.opciones); setDates({ desde: data.filtros.desde, hasta: data.filtros.hasta }); } }, [data]);
  const changeDate = (key: 'desde' | 'hasta', value: string) => setFilters(current => ({ ...current, preset: 'custom', desde: current.preset === 'custom' ? current.desde : dates.desde, hasta: current.preset === 'custom' ? current.hasta : dates.hasta, [key]: value }));
  const i = data?.indicadores;
  const cards = i ? [
    ['Consultas', number(i.consultas.total), `${number(i.consultas.promedioPorDia)} por día en promedio`],
    ['Trabajadores atendidos', number(i.trabajadoresAtendidos.total), i.trabajadoresAtendidos.porcentajePlanilla === null ? '' : `${number(i.trabajadoresAtendidos.porcentajePlanilla)}% de la planilla`],
    ['Días de incapacidad (TDI)', number(i.diasIncapacidad.total), `${number(i.diasIncapacidad.consultasConIncapacidad)} consultas con incapacidad`],
    ['Promedio de incapacidad (PIP)', number(i.promedioIncapacidad), 'días por consulta'],
    ['Mujeres · Hombres', `${number(i.sexo.porcentajeMujeres)}% · ${number(i.sexo.porcentajeHombres)}%`, `${number(i.sexo.mujeres)} mujeres · ${number(i.sexo.hombres)} hombres`],
  ] : [];
  const g = data?.graficas;
  return <Stack spacing={1.5} sx={{ height: '100%', overflowY: 'auto', overflowX: 'hidden', minHeight: 0, minWidth: 0, pb: 2, '& > *': { flexShrink: 0 } }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }} spacing={1}>
      <Box><Stack direction="row" spacing={0.75} alignItems="center"><LocalHospitalOutlinedIcon color="primary" fontSize="small" /><Typography variant="overline" color="text.secondary">Salud ocupacional</Typography></Stack><Typography variant="h5" fontWeight={800}>Dashboard</Typography><Typography variant="body2" color="text.secondary">Estadísticas de las consultas de enfermería.</Typography></Box>
      <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
        <Button size="small" startIcon={<FilterListOutlinedIcon />} endIcon={<ExpandMoreIcon sx={{ transform: filtersOpen ? 'rotate(180deg)' : 'none' }} />} aria-expanded={filtersOpen} aria-controls="enfermeria-filtros" onClick={() => setFiltersOpen(open => !open)} sx={{ minHeight: 44 }}>{filtersOpen ? 'Ocultar filtros' : 'Filtros'}</Button>
        <Button size="small" startIcon={<RefreshOutlinedIcon />} disabled={loading} onClick={() => setRetry(v => v + 1)} sx={{ minHeight: 44 }}>Actualizar</Button>
      </Stack>
    </Stack>
    <Collapse in={filtersOpen} id="enfermeria-filtros"><Paper variant="outlined" sx={panel}><Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: '1.1fr 1fr 1fr 1.7fr 1fr' }, gap: 1.5, '& .MuiTextField-root': { minWidth: 0 }, '& input': { minWidth: 0 } }}>
      <TextField select size="small" label="Periodo" value={filters.preset} onChange={e => setFilters(current => ({ ...current, preset: e.target.value, desde: dates.desde, hasta: dates.hasta }))}>{(options?.presets ?? [{ id: 'mes', nombre: 'Este mes' }]).map(option => <MenuItem key={option.id} value={option.id}>{option.nombre}</MenuItem>)}</TextField>
      <TextField size="small" type="date" label="Desde" InputLabelProps={{ shrink: true }} value={filters.preset === 'custom' ? filters.desde : dates.desde} onChange={e => changeDate('desde', e.target.value)} />
      <TextField size="small" type="date" label="Hasta" InputLabelProps={{ shrink: true }} value={filters.preset === 'custom' ? filters.hasta : dates.hasta} onChange={e => changeDate('hasta', e.target.value)} />
      <TextField select size="small" label="Departamento" value={filters.departamento} onChange={e => setFilters(current => ({ ...current, departamento: e.target.value }))}><MenuItem value="">Todos</MenuItem>{options?.departamentos.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}</TextField>
      <TextField select size="small" label="Género" value={filters.genero} onChange={e => setFilters(current => ({ ...current, genero: e.target.value }))}><MenuItem value="">Todos</MenuItem>{options?.generos.map(option => <MenuItem key={option.id} value={option.id}>{option.nombre}</MenuItem>)}</TextField>
    </Box></Paper></Collapse>
    {dateError && <Alert severity="warning">Selecciona ambas fechas y verifica que Desde no sea posterior a Hasta.</Alert>}
    {loading && <LinearProgress aria-label="Cargando Enfermería" />}
    {error && <Alert severity="error" action={<Button color="inherit" onClick={() => setRetry(v => v + 1)}>Reintentar</Button>}>{error}</Alert>}
    {data && <>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(5, minmax(0, 1fr))' }, gap: 1 }}>{cards.map(([title, value, sub], index) => <Paper variant="outlined" key={title} sx={{ p: 1.25, borderRadius: 2, minWidth: 0, textAlign: 'center', display: 'flex', flexDirection: 'column', justifyContent: 'center', gridColumn: { xs: index === 4 ? '1 / -1' : 'auto', md: 'auto' } }}><Typography color="text.secondary" fontWeight={700} sx={{ fontSize: 11, lineHeight: 1.3 }}>{title}</Typography><Typography sx={{ fontSize: { xs: 21, xl: 24 }, lineHeight: 1.2, fontWeight: 800, my: 0.5, overflowWrap: 'anywhere' }}>{index === 4 && i ? <><Box component="span" sx={{ color: womenColor }}>{number(i.sexo.porcentajeMujeres)}%</Box> · <Box component="span" sx={{ color: menColor }}>{number(i.sexo.porcentajeHombres)}%</Box></> : value}</Typography><Typography color="text.secondary" sx={{ fontSize: 10, lineHeight: 1.3 }}>{index === 4 && i ? <><Box component="span" sx={{ color: womenColor }}>{number(i.sexo.mujeres)} mujeres</Box> · <Box component="span" sx={{ color: menColor }}>{number(i.sexo.hombres)} hombres</Box></> : sub}</Typography></Paper>)}</Box>
      {!data.hayDatos ? <Paper variant="outlined" sx={{ ...panel, py: 5, textAlign: 'center' }}><Typography>No hay consultas en el periodo seleccionado.</Typography></Paper> : g && <>
        <Paper variant="outlined" sx={panel}><Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" mb={2} spacing={1}><Typography fontWeight={700}>{g.evolucion.titulo}</Typography><Typography variant="caption" color="text.secondary"><Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Pase el cursor sobre las columnas para ver el detalle</Box><Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>Mantén pulsada una columna para ver el detalle. Desliza para ver más.</Box></Typography></Stack><Columns chart={g.evolucion} /></Paper>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
          <Bars title="Tipo de consulta" rows={g.porTipo} /><Bars title="Consultas por categoría" rows={g.porCategoria} />
          <Bars title="10 enfermedades más frecuentes" rows={g.enfermedadesFrecuentes} /><Bars title="Consultas por departamento" rows={g.porDepartamento} />
          <Paper variant="outlined" sx={panel}><Typography fontWeight={700} mb={2}>Consultas por edad y sexo</Typography><Columns chart={g.porEdadSexo} height={220} /></Paper>
          <Paper variant="outlined" sx={panel}><Typography fontWeight={700} mb={2}>Trabajadores con más consultas</Typography><TableContainer sx={{ maxWidth: '100%', overflowX: 'auto' }}><Table sx={{ minWidth: 440 }} size="small" aria-label="Trabajadores con más consultas"><TableHead><TableRow><TableCell>Trabajador</TableCell><TableCell>Departamento</TableCell><TableCell align="right">Consultas</TableCell><TableCell align="right">Días inc.</TableCell></TableRow></TableHead><TableBody>{g.trabajadoresConMasConsultas.map((row, index) => <TableRow key={index}><TableCell><Typography variant="body2">{row.nombre}</Typography><Typography variant="caption" color="text.secondary">{row.codigo}</Typography></TableCell><TableCell>{row.departamento}</TableCell><TableCell align="right">{number(row.consultas)}</TableCell><TableCell align="right">{number(row.diasIncapacidad)}</TableCell></TableRow>)}</TableBody></Table></TableContainer></Paper>
        </Box>
      </>}
    </>}
  </Stack>;
}
