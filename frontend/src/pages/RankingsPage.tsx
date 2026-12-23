import { useState } from 'react';
import RankingsShareDialog from '../components/reports/RankingsShareDialog';
import RankingsGoalsDialog from '../components/reports/RankingsGoalsDialog';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import { Button, MenuItem, TextField } from '@mui/material';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import RankingsTvBoard, { EMPTY_GOAL, GENERAL_VIEW, type TvGoal, type TvRoom, type TvView } from '../components/reports/RankingsTvBoard';

export interface Ranking { updatedAt: string; totalEmployees: number; employees: { position: number; employeeId?: number; name: string; pounds: number }[] }
export interface RankingsRoomOption { id: number; nombre: string }
/** Lo mismo que recibe el televisor: la vista general o la de una sala. */
export interface RankingsSnapshot { view: TvView; pelado: Ranking & { alcance?: 'todas' | 'sala' }; meta: TvGoal; rooms: { dia: string; actualizado: string; horasTranscurridas: number; salas: TvRoom[] } }
/** Igual que los televisores: cada 30 segundos (el servidor guarda la vista 30 s). */
const RANKINGS_REFRESH_MS = 30_000;
const EMPTY: Ranking = { updatedAt: '', totalEmployees: 0, employees: [] };
export const roomOptionLabel = (nombre: string) => nombre.split(/\s+/).map(word => /\d/.test(word) ? word : word.charAt(0) + word.slice(1).toLowerCase()).join(' ');

const whiteSelect = {
  minWidth: 190,
  '& .MuiOutlinedInput-root': { color: '#fff', bgcolor: 'rgba(255,255,255,.12)', borderRadius: 2, fontWeight: 700 },
  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,.3)' },
  '& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,.6)' },
  '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#fff' },
  '& .MuiInputLabel-root, & .MuiInputLabel-root.Mui-focused': { color: 'rgba(255,255,255,.8)' },
  '& .MuiSvgIcon-root': { color: '#fff' },
};

export default function RankingsPage({ userId, canShare = false, canSetGoals = false }: { userId: string; canShare?: boolean; canSetGoals?: boolean }) {
  const [shareOpen, setShareOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [sala, setSala] = useState('');
  const options = useQuery({ queryKey: ['rankings', userId, 'vistas'], staleTime: 10 * 60_000,
    queryFn: async () => (await apiClient.get<{ salas: RankingsRoomOption[] }>('/dashboard/rankings/vistas')).data.salas });
  const snapshot = useQuery({
    queryKey: ['rankings', userId, 'vista', sala || 'general'], placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => (await apiClient.get<RankingsSnapshot>('/dashboard/rankings/vista', { params: sala ? { sala } : {}, signal })).data,
    staleTime: RANKINGS_REFRESH_MS, refetchInterval: RANKINGS_REFRESH_MS, refetchIntervalInBackground: true,
  });
  const data = snapshot.isPlaceholderData ? undefined : snapshot.data;
  const loading = !data;
  // Mismo tablero que el televisor: el filtro muestra cómo se ve cada pantalla.
  return <>
    <RankingsTvBoard embedded view={data?.view ?? GENERAL_VIEW}
      pelado={data?.pelado ?? EMPTY} meta={data?.meta ?? EMPTY_GOAL} rooms={data?.rooms.salas ?? []}
      loadingRankings={loading} loadingRooms={loading}
      updatedAt={snapshot.dataUpdatedAt || Date.now()} stale={snapshot.isError}
      actions={<>
        <TextField select size="small" label="Vista de TV" value={sala} onChange={event => setSala(event.target.value)} sx={whiteSelect}>
          <MenuItem value="">General (todas las salas)</MenuItem>
          {options.data?.map(option => <MenuItem key={option.id} value={String(option.id)}>{roomOptionLabel(option.nombre)}</MenuItem>)}
        </TextField>
        {canSetGoals && <Button size="small" variant="contained" startIcon={<FlagOutlinedIcon />} onClick={() => setGoalsOpen(true)}
          sx={{ bgcolor: 'rgba(255,255,255,.16)', color: '#fff', boxShadow: 'none', whiteSpace: 'nowrap', '&:hover': { bgcolor: 'rgba(255,255,255,.26)', boxShadow: 'none' } }}>Metas por sala</Button>}
        {canShare && <Button size="small" variant="contained" startIcon={<ShareOutlinedIcon />} onClick={() => setShareOpen(true)}
          sx={{ bgcolor: 'rgba(255,255,255,.16)', color: '#fff', boxShadow: 'none', whiteSpace: 'nowrap', '&:hover': { bgcolor: 'rgba(255,255,255,.26)', boxShadow: 'none' } }}>Compartir pantalla</Button>}
      </>} />
    {canSetGoals && <RankingsGoalsDialog open={goalsOpen} onClose={() => setGoalsOpen(false)} userId={userId} />}
    {canShare && <RankingsShareDialog open={shareOpen} onClose={() => setShareOpen(false)} userId={userId} />}
  </>;
}
