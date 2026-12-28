import type { WidgetSource } from '../../types/widgetSource';
import { Dispatch, ReactNode, SetStateAction, useMemo, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Checkbox, Divider, FormControlLabel, LinearProgress, Popover, Skeleton, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import { useWidgetData } from '../../hooks/useDashboardData';
import type { CompraMpMateriaPrimaRow } from '../../types';
import { formatValue } from '../../utils/format';
import { categoryColor } from '../../utils/categoryColors';

const WSO_A_ENTERO_FACTOR = 0.65;
type ProviderRow = { proveedor: string; libras: number; porcentaje: number; total?: boolean; hoso?: number; costo?: number; costoLbCola?: number | null; costoLbEntero?: number | null };
const optionalNumber = (value: unknown) => value === null ? null : Number(value);

export default function MateriaPrimaProveedorCombinedCards({ hidden, setHidden, actions, extraActions, title, subtitle, children, source, monthlySource, costUnit = 'cola' }: { costUnit?: 'cola' | 'entero'; hidden: Set<string>; setHidden: Dispatch<SetStateAction<Set<string>>>; actions?: ReactNode; extraActions?: ReactNode; title?: ReactNode; subtitle?: ReactNode; children?: ReactNode; source?: WidgetSource; monthlySource?: WidgetSource }) {
  const sqlQuery = useWidgetData('compra-mp-por-proveedor', undefined, !source);
  const { data, isLoading, isError, error } = source ?? sqlQuery;
  const sqlMonthly = useWidgetData('compra-mp-materia-prima', undefined, !monthlySource);
  const monthlyData = (monthlySource ?? sqlMonthly).data;
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const providers = useMemo<ProviderRow[]>(() => (data ?? []).map((row) => ({
    proveedor: String(row.proveedor ?? 'Sin proveedor'),
    libras: Number(row.libras ?? 0),
    porcentaje: 0,
    ...(row.librasHoso !== undefined ? { hoso: Number(row.librasHoso) } : {}),
    ...(row.costoUsd !== undefined ? { costo: Number(row.costoUsd) } : {}),
    ...(row.costoLbCola !== undefined ? { costoLbCola: optionalNumber(row.costoLbCola), costoLbEntero: optionalNumber(row.costoLbEntero) } : {}),
  })), [data]);
  const providerNames = useMemo(() => Array.from(new Set([
    ...providers.map((row) => row.proveedor),
    ...((monthlyData ?? []) as CompraMpMateriaPrimaRow[]).map((row) => row.proveedor),
  ])).sort(), [providers, monthlyData]);
  const rows = useMemo<ProviderRow[]>(() => {
    const visible = providers.filter((row) => !hidden.has(row.proveedor));
    const total = visible.reduce((sum, row) => sum + row.libras, 0);
    return [
      ...visible.map((row) => ({ ...row, porcentaje: total > 0 ? row.libras / total * 100 : 0 })),
      ...(visible.length > 0 ? [{ proveedor: 'TOTAL', libras: source?.totals?.libras ?? total, porcentaje: 100, total: true, ...(source ? { hoso: source.totals?.hoso ?? visible.reduce((sum, row) => sum + (row.hoso ?? 0), 0), costo: source.totals?.costo ?? visible.reduce((sum, row) => sum + (row.costo ?? 0), 0), costoLbCola: source.totals?.costoLbCola, costoLbEntero: source.totals?.costoLbEntero } : {}) }] : []),
    ];
  }, [hidden, providers, source]);

  // En una sola fila (lg) con muchos proveedores, los millones de libras de un año no caben al tamaño normal.
  const tightCards = rows.length > 4 && rows.some((row) => row.libras >= 1_000_000 || (row.hoso ?? 0) >= 1_000_000);

  const toggleProvider = (provider: string) => {
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(provider)) next.delete(provider); else next.add(provider);
      return next;
    });
  };
  const visibleCount = providerNames.length - providerNames.filter((provider) => hidden.has(provider)).length;

  return <Card sx={{ flexShrink: 0 }}><CardContent sx={{ p: '14px !important' }}>
    <Stack direction={{ xs: 'column', lg: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', lg: 'center' }} spacing={1} mb={1}>
      <Box sx={{ minWidth: 0 }}><Typography variant="subtitle2" fontWeight={800}>{title ?? 'Materia Prima por Proveedor — WSO y Entero'}</Typography><Typography variant="caption" color="text.secondary">{subtitle ?? (source ? 'Rango de fechas seleccionado · WSO, HOSO y costos de la API · precios por proveedor y talla' : 'Rango de fechas seleccionado · Entero equivalente = WSO ÷ 0.65 · fuente: AV_MateriaPrima')}</Typography></Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="stretch" sx={{ minWidth: 0, flexShrink: 0 }}>
        <ToggleButtonGroup size="small" sx={{ width: { xs: '100%', sm: 'auto' }, '& .MuiToggleButton-root': { width: { xs: '100%', sm: 'auto' }, minHeight: 44, px: 1.25, fontSize: 11, fontWeight: 700 } }}>
          <ToggleButton value="proveedores" selected={Boolean(anchorEl)} aria-label="Seleccionar proveedores" onClick={(event) => setAnchorEl(event.currentTarget)}>
            <PeopleAltOutlinedIcon sx={{ fontSize: 14, mr: 0.5 }} />Proveedores ({visibleCount}/{providerNames.length})
          </ToggleButton>
        </ToggleButtonGroup>
        {actions && <ToggleButtonGroup size="small" aria-label="Reportes de materia prima"
          sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: { xs: 0.75, sm: 0 },
            '& .MuiToggleButtonGroup-grouped': { m: 0, minWidth: 0, minHeight: 44, px: 1, py: 1, fontSize: 11, fontWeight: 700, lineHeight: 1.2, border: '1px solid', borderColor: 'divider', borderRadius: { xs: '6px !important', sm: 0 } } }}>
          {actions}
        </ToggleButtonGroup>}
        {extraActions}
      </Stack>
    </Stack>
    <Popover open={Boolean(anchorEl)} anchorEl={anchorEl} onClose={() => setAnchorEl(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
      <Box sx={{ p: 1.5, width: 280, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', maxHeight: 'min(420px, 65dvh)', overflowY: 'auto' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.5}>
          <Typography variant="caption" fontWeight={800} color="text.secondary">PROVEEDORES</Typography>
          <Stack direction="row" spacing={1}>
            <Button size="small" sx={{ fontSize: 11, minWidth: 0, p: 0 }} onClick={() => setHidden(new Set())}>Todos</Button>
            <Button size="small" sx={{ fontSize: 11, minWidth: 0, p: 0 }} onClick={() => setHidden(new Set(providerNames))}>Ninguno</Button>
          </Stack>
        </Stack>
        <Divider sx={{ mb: 0.5 }} />
        <Stack spacing={0}>
          {providerNames.map((provider) => <FormControlLabel key={provider}
            sx={{ '& .MuiFormControlLabel-label': { fontSize: 13 }, ml: 0 }}
            control={<Checkbox size="small" checked={!hidden.has(provider)} onChange={() => toggleProvider(provider)} />}
            label={provider} />)}
          {providerNames.length === 0 && <Typography variant="caption" color="text.secondary">Sin proveedores en el período.</Typography>}
        </Stack>
      </Box>
    </Popover>
    {children !== undefined ? children : isLoading ? <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' }, gap: 1 }}>{[1,2,3].map((i)=><Skeleton key={i} variant="rounded" height={142}/>)}</Box>
    : isError ? <Alert severity="error">Error al cargar proveedores: {error instanceof Error ? error.message : 'desconocido'}</Alert>
    : (data?.length ?? 0) === 0 ? <Alert severity="info">Sin materia prima registrada en el rango seleccionado.</Alert>
    : rows.length === 0 ? <Alert severity="info">Ningún proveedor seleccionado — marca al menos uno en “Proveedores”.</Alert>
    : <Box sx={{ display:'grid', gridTemplateColumns:{xs:'1fr',sm:'repeat(2,minmax(0,1fr))',lg:`repeat(${Math.max(rows.length,1)},minmax(0,1fr))`}, gap:1 }}>
      {rows.map((row)=>{const color=row.total?'#164a8b':categoryColor(row.proveedor);return <Box key={row.proveedor} sx={{border:1,borderColor:row.total?'primary.main':'divider',borderTop:`3px solid ${color}`,borderRadius:1.5,bgcolor:row.total?'rgba(22,74,139,.06)':'background.paper',overflow:'hidden',minWidth:0}}>
        <Typography title={row.proveedor} fontWeight={800} textAlign="center" noWrap sx={{px:1.25,py:.8,fontSize:12,borderBottom:1,borderColor:'divider',color:row.total?'primary.main':'text.primary'}}>{row.proveedor}</Typography>
        <Box sx={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>{[
          {label:'WSO',value:row.libras,unit:'lbs de materia prima'},
          {label:'ENTERO',value:row.hoso ?? row.libras/WSO_A_ENTERO_FACTOR,unit:'lbs enteras (equiv.)'},
        ].map((metric,index)=><Box key={metric.label} sx={{py:1.1,px:tightCards?{xs:1.1,lg:.25}:1.1,textAlign:'center',borderLeft:index?1:0,borderColor:'divider',minWidth:0}}><Typography variant="caption" fontWeight={800} color="text.secondary">{metric.label}</Typography><Typography fontWeight={800} sx={{fontSize:tightCards?{xs:20,lg:15,xl:18}:{xs:20,xl:22},lineHeight:1.2}}>{formatValue(metric.value)}</Typography><Typography variant="caption" color="text.secondary" sx={{fontSize:10,lineHeight:1.15,display:'block'}}>{metric.unit}</Typography></Box>)}</Box>
        {row.costo !== undefined && <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', rowGap: .5, px: 1.25, py: .75, textAlign: 'center', borderTop: 1, borderColor: 'divider' }}>
          <Box><Typography variant="caption" color="text.secondary">Costo de compra</Typography><Typography fontWeight={800} color="primary.main">{formatValue(row.costo, 'currency')}</Typography></Box>
          {row.costoLbCola !== undefined && <Box><Typography variant="caption" color="text.secondary">{row.total ? 'Promedio' : 'Costo'} por lb {costUnit}</Typography><Typography fontWeight={800} color="primary.main">{formatValue((costUnit === 'cola' ? row.costoLbCola : row.costoLbEntero) ?? NaN, 'currency')}</Typography></Box>}
        </Box>}
        <Box sx={{px:1.25,pb:1}}><LinearProgress variant="determinate" value={Math.min(row.porcentaje,100)} sx={{height:4,borderRadius:2,bgcolor:`${color}20`,'& .MuiLinearProgress-bar':{bgcolor:color}}}/><Typography variant="caption" fontWeight={700} sx={{color,display:'block',textAlign:'center',mt:.35,fontSize:10.5}}>{row.total?'100% del total':`${row.porcentaje.toFixed(1)}% del total`}</Typography></Box>
      </Box>})}
    </Box>}
  </CardContent></Card>;
}
