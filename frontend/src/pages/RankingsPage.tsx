import { useState } from 'react';
import RankingsShareDialog from '../components/reports/RankingsShareDialog';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import { Button } from '@mui/material';
import { useQueries, useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import RankingsTvBoard from '../components/reports/RankingsTvBoard';
import type { PeladoPorSalaResponse } from '../types';
import { LIVE_REFRESH_INTERVAL_MS } from '../hooks/useDashboardData';

export interface Ranking { updatedAt: string; totalEmployees: number; employees: { position: number; employeeId?: number; name: string; pounds: number }[] }
const processes = ['pelado', 'descabezado'] as const;
const EMPTY: Ranking = { updatedAt: '', totalEmployees: 0, employees: [] };

export default function RankingsPage({ userId, canShare = false }: { userId: string; canShare?: boolean }) {
  const [shareOpen,setShareOpen] = useState(false);
  const [pelado, descabezado] = useQueries({ queries: processes.map(process => ({ queryKey: ['rankings', userId, process, 'today-v3-top10'],
    queryFn: async () => (await apiClient.get<Ranking>(`/dashboard/rankings/${process}`)).data,
    staleTime: 5 * 60_000, refetchInterval: 5 * 60_000, refetchOnWindowFocus: false,
  })) });
  const rooms = useQuery({
    queryKey: ['rankings', userId, 'pelado-salas:today-v1'],
    queryFn: async ({ signal }) => (await apiClient.get<PeladoPorSalaResponse>('/dashboard/rankings/pelado/salas', { signal })).data,
    staleTime: LIVE_REFRESH_INTERVAL_MS, refetchInterval: LIVE_REFRESH_INTERVAL_MS, refetchIntervalInBackground: true,
  });
  // Mismo tablero que la pantalla compartida del televisor, dentro del contenedor de la página.
  return <>
    <RankingsTvBoard embedded
      pelado={pelado.data ?? EMPTY} descabezado={descabezado.data ?? EMPTY} rooms={rooms.data?.salas ?? []}
      loadingRankings={pelado.isLoading || descabezado.isLoading} loadingRooms={rooms.isLoading}
      updatedAt={Math.max(pelado.dataUpdatedAt, descabezado.dataUpdatedAt, rooms.dataUpdatedAt) || Date.now()}
      stale={pelado.isError || descabezado.isError || rooms.isError}
      actions={canShare && <Button size="small" variant="contained" startIcon={<ShareOutlinedIcon />} onClick={()=>setShareOpen(true)}
        sx={{ bgcolor: 'rgba(255,255,255,.16)', color: '#fff', boxShadow: 'none', whiteSpace: 'nowrap', '&:hover': { bgcolor: 'rgba(255,255,255,.26)', boxShadow: 'none' } }}>Compartir pantalla</Button>} />
    {canShare && <RankingsShareDialog open={shareOpen} onClose={()=>setShareOpen(false)} userId={userId} />}
  </>;
}
