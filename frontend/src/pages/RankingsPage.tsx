import { useState } from 'react';
import RankingsShareDialog from '../components/reports/RankingsShareDialog';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import { useFilters } from '../context/FiltersContext';
import { Alert, Avatar, Box, Button, Chip, LinearProgress, Paper, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip, Typography } from '@mui/material';
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined';
import SetMealOutlinedIcon from '@mui/icons-material/SetMealOutlined';
import ContentCutOutlinedIcon from '@mui/icons-material/ContentCutOutlined';
import { useQueries, useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import PeladoPorSalaTable from '../components/live/PeladoPorSalaTable';
import type { PeladoPorSalaResponse } from '../types';
import { LIVE_REFRESH_INTERVAL_MS } from '../hooks/useDashboardData';

export interface Ranking { updatedAt: string; totalEmployees: number; employees: { position: number; employeeId?: number; name: string; pounds: number }[] }
const processes = [{ key: 'pelado', title: 'Pelado', icon: <SetMealOutlinedIcon />, color: '#008b83' }, { key: 'descabezado', title: 'Descabezado', icon: <ContentCutOutlinedIcon />, color: '#bd7923' }];
const medals = [
  { color: '#a47c25', background: '#faf5e8', label: 'Oro · Primer lugar' },
  { color: '#74808e', background: '#f0f3f6', label: 'Plata · Segundo lugar' },
  { color: '#a56f4b', background: '#f7eee8', label: 'Bronce · Tercer lugar' },
];
const LIMIT = 10;
const number = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });

export default function RankingsPage({ userId, canShare = false }: { userId: string; canShare?: boolean }) {
  const [shareOpen,setShareOpen] = useState(false);
  const { showCharts } = useFilters();
  const key = (process: string) => ['rankings', userId, process, 'today-v3-top10'];
  const queries = useQueries({ queries: processes.map(process => ({ queryKey: key(process.key),
    queryFn: async () => (await apiClient.get<Ranking>(`/dashboard/rankings/${process.key}`)).data,
    staleTime: 5 * 60_000, refetchInterval: 5 * 60_000, refetchOnWindowFocus: false,
  })) });

  const rooms = useQuery({
    queryKey: ['rankings', userId, 'pelado-salas:today-v1'],
    queryFn: async ({ signal }) => (await apiClient.get<PeladoPorSalaResponse>('/dashboard/rankings/pelado/salas', { signal })).data,
    staleTime: LIVE_REFRESH_INTERVAL_MS, refetchInterval: LIVE_REFRESH_INTERVAL_MS, refetchIntervalInBackground: true,
  });
  const roomActivity = { isLoading: rooms.isLoading, isError: rooms.isError, error: rooms.error, dataUpdatedAt: rooms.dataUpdatedAt,
    data: rooms.data ? { salas: rooms.data } : undefined };

  return <Stack sx={{height:'100%',minHeight:0}} spacing={1}>
    {canShare && <Stack direction="row" alignItems="center" justifyContent="space-between"><Typography fontWeight={800} color="primary.main">Rankings de hoy</Typography><Button size="small" variant="outlined" startIcon={<ShareOutlinedIcon />} onClick={()=>setShareOpen(true)}>Compartir pantalla</Button></Stack>}
    <Box sx={{flex:1,minHeight:0}}><RankingsBoard userId={userId} showCharts={showCharts} queries={queries} roomActivity={roomActivity} /></Box>
    {canShare && <RankingsShareDialog open={shareOpen} onClose={()=>setShareOpen(false)} userId={userId} />}
  </Stack>;
}

export interface RankingQueryState { data?: Ranking; isLoading: boolean; isFetching: boolean; isError: boolean; refetch: ()=>unknown }
export interface RankingRoomActivity { data?: {salas:PeladoPorSalaResponse}; isLoading:boolean; isError:boolean; error:Error|null; dataUpdatedAt:number }
export function RankingsBoard({userId,showCharts,queries,roomActivity}:{userId:string;showCharts:boolean;queries:readonly RankingQueryState[];roomActivity:RankingRoomActivity}) {
  return <Box sx={{ height: '100%', minHeight: 0, minWidth: 0, display: 'grid', gridTemplateRows: 'minmax(0, .85fr) minmax(0, 1.15fr)', gap: 1, overflow: 'hidden' }}>
    <Box sx={{ minHeight: 0, minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: { xs: 1, md: 1.5 } }}>
    {processes.map((process, index) => {
      const query = queries[index];
      const ranking = query.data;
      const employees = ranking?.employees.slice(0, LIMIT) ?? [];
      const max = employees[0]?.pounds ?? 0;
      return <Paper key={process.key} variant="outlined" sx={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', containerType: 'size', borderRadius: 3, borderColor:'#dce5ef', boxShadow:'0 6px 20px rgba(15,36,62,.06)', overflow: 'hidden' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={.5} sx={{ px: { xs: 1, md: 2 }, py: 'clamp(4px, 1.5cqh, 12px)', flexShrink: 0, background:'linear-gradient(115deg, #102f4f, #204b6b)', color:'#fff', borderBottom:`3px solid ${process.color}` }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
            <Avatar variant="rounded" sx={{ display: { xs: 'none', sm: 'flex' }, width: 'clamp(22px, 5cqh, 36px)', height: 'clamp(22px, 5cqh, 36px)', bgcolor: `${process.color}16`, color: process.color }}>{process.icon}</Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Tooltip title={process.title}><Typography noWrap fontWeight={800} sx={{ fontSize: 'clamp(15px, 5.5cqh, 20px)' }}>{process.title}</Typography></Tooltip>
              <Typography noWrap variant="caption" color="inherit" sx={{ opacity:.8, display: { xs: 'none', sm: 'block' }, fontSize: 'clamp(11px, 4cqh, 14px)' }}>{ranking ? `${employees.length} de ${ranking.totalEmployees.toLocaleString()} empleados con libras` : 'Los mayores volúmenes de hoy'}</Typography>
            </Box>
          </Stack>
          <Chip size="small" label={`TOP ${LIMIT}`} variant="outlined" sx={{ height: 'clamp(20px, 4cqh, 26px)', fontSize: { xs: 10, sm: 12 }, '& .MuiChip-label': { px: { xs: .75, sm: 1 } }, flexShrink: 0, color:'#fff', borderColor:'rgba(255,255,255,.5)', bgcolor:'rgba(255,255,255,.08)', fontWeight:800 }} />
        </Stack>
        <Box sx={{ height: 2, flexShrink: 0 }}>{query.isFetching && <LinearProgress sx={{ height: 2 }} />}</Box>
        {query.isError && <Alert severity="error" sx={{ m: .5, py: 0, flexShrink: 0, fontSize: 11 }}>No se pudo cargar. <Button color="inherit" size="small" onClick={() => void query.refetch()}>Reintentar</Button></Alert>}
        <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        {[0, 5].map(offset => <TableContainer key={offset} sx={{ minWidth: 0, minHeight: 0, overflow: 'hidden', borderRight: offset === 0 ? 1 : 0, borderColor: 'divider' }}>
          <Table size="small" aria-label={`${process.title}, puestos ${offset + 1} a ${offset + 5}`} sx={{ height: '100%', display: 'flex', flexDirection: 'column', tableLayout: 'fixed', '& tr': { display: 'grid', gridTemplateColumns: { xs: '24px minmax(0, 1fr) 58px', sm: '34px minmax(0, 1fr) 84px' }, alignItems: 'stretch', minHeight: 0 }, '& th, & td': { minWidth: 0, display: 'flex', alignItems: 'center', px: { xs: .5, sm: 1 }, py: 0, fontSize: 'clamp(12px, 5.5cqh, 16px)' } }}>
            <TableHead sx={{ display: 'block', flexShrink: 0 }}><TableRow sx={{ bgcolor: '#f8fafc', minHeight: '28px !important' }}>
              <TableCell>#</TableCell><TableCell>Empleado</TableCell><TableCell align="right" sx={{ justifyContent: 'flex-end' }}>Libras</TableCell>
            </TableRow></TableHead>
            <TableBody sx={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateRows: 'repeat(5, minmax(0, 1fr))' }}>
              {query.isLoading ? Array.from({ length: 5 }, (_, i) => <TableRow key={i}><TableCell colSpan={3} sx={{ gridColumn: '1 / -1' }}><Skeleton width="100%" /></TableCell></TableRow>) : employees.slice(offset, offset + 5).map(employee => <TableRow key={employee.employeeId ?? employee.position} hover sx={{ '&:nth-of-type(even)':{bgcolor:'#f5f8fc'}, '&:last-child td': { borderBottom: 0 } }}>
                <TableCell>
                  {employee.position <= 3 ? <Tooltip title={medals[employee.position - 1].label}>
                    <Avatar sx={{ width: 'clamp(22px, 8cqh, 34px)', height: 'clamp(22px, 8cqh, 34px)', bgcolor: medals[employee.position - 1].background, color: medals[employee.position - 1].color, border: '1px solid', borderColor: `${medals[employee.position - 1].color}40` }}>
                      <WorkspacePremiumOutlinedIcon sx={{ fontSize: 'clamp(16px, 6.5cqh, 26px)' }} titleAccess={medals[employee.position - 1].label} />
                    </Avatar>
                  </Tooltip> : <Avatar sx={{ width: 'clamp(22px, 8cqh, 32px)', height: 'clamp(22px, 8cqh, 32px)', fontSize: 'clamp(12px, 4.5cqh, 15px)', fontWeight: 800, bgcolor: '#f1f5f9', color: '#64748b' }}>{employee.position}</Avatar>}
                </TableCell>
                <TableCell><Tooltip title={employee.name}><Typography noWrap variant="body2" sx={{ minWidth: 0, fontSize: 'inherit' }} fontWeight={employee.position <= 3 ? 800 : 600}>{employee.name}</Typography></Tooltip></TableCell>
                <TableCell align="right" sx={{ justifyContent: 'flex-end' }}><Box sx={{ width: '100%', minWidth: 0, textAlign: 'right' }}>
                  <Typography noWrap fontWeight={800} variant="body2" sx={{ fontSize: 'inherit', fontVariantNumeric: 'tabular-nums', color: process.color }}>{number(employee.pounds)}</Typography>
                  {showCharts && <Box sx={{ height: 2, bgcolor: `${process.color}15`, borderRadius: 2, mt: .25 }}><Box sx={{ width: `${max ? employee.pounds / max * 100 : 0}%`, height: '100%', bgcolor: process.color, borderRadius: 2 }} /></Box>}
                </Box></TableCell>
              </TableRow>)}
              {!query.isLoading && ranking && !employees.length && offset === 0 && <TableRow sx={{ gridRow: '1 / -1' }}><TableCell colSpan={3} sx={{ gridColumn: '1 / -1', justifyContent: 'center', textAlign: 'center', color: 'text.secondary' }}>Sin libras registradas hoy.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>)}
        </Box>
        {ranking && <Tooltip title={`Actualizado ${new Date(ranking.updatedAt).toLocaleString('es-HN', { timeZone: 'America/Tegucigalpa' })}`}><Typography component="div" noWrap variant="caption" color="text.secondary" sx={{ px: { xs: 1, sm: 1.5 }, py: 'clamp(2px, .8cqh, 6px)', flexShrink: 0, borderTop: 1, borderColor: 'divider', fontSize: 'clamp(9px, 1.8cqh, 12px)' }}>Actualizado {new Date(ranking.updatedAt).toLocaleTimeString('es-HN', { timeZone: 'America/Tegucigalpa' })}</Typography></Tooltip>}
      </Paper>;
    })}
    </Box>
    <PeladoPorSalaTable live={roomActivity} userId={userId} compact hideThirtyMinutes />
  </Box>;
}
