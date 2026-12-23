import { useEffect, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { apiClient } from '../../api/client';
import { roomOptionLabel } from '../../pages/RankingsPage';

type RoomGoal = { id: number; nombre: string; metaLibras: number | null };
// Libras enteras con separador de miles mientras se escribe: 12500 → 12,500.
const withThousands = (raw: string) => { const digits = raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8); return digits ? Number(digits).toLocaleString('es-HN') : ''; };

/** Meta diaria de libras peladas por sala. Vale todos los días hasta que se cambie; la usan todos los televisores. */
export default function RankingsGoalsDialog({ open, onClose, userId }: { open: boolean; onClose: () => void; userId: string }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['rankings', userId, 'metas'], enabled: open, retry: false,
    queryFn: async () => (await apiClient.get<{ salas: RoomGoal[] }>('/dashboard/rankings/metas')).data.salas });
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  useEffect(() => {
    if (query.data) setDrafts(Object.fromEntries(query.data.map(room => [room.id, room.metaLibras ? withThousands(String(room.metaLibras)) : ''])));
  }, [query.data]);
  const save = async (room: RoomGoal, value: number | null) => {
    setBusy(room.id); setMessage(null);
    try {
      await apiClient.put(`/dashboard/rankings/metas/${room.id}`, { metaLibras: value });
      await query.refetch();
      await client.invalidateQueries({ queryKey: ['rankings', userId, 'vista'] });
      setMessage({ type: 'success', text: `${roomOptionLabel(room.nombre)}: ${value ? `meta de ${value.toLocaleString('es-HN')} lbs guardada` : 'meta quitada'}.` });
    } catch (error) {
      setMessage({ type: 'error', text: isAxiosError(error) && typeof error.response?.data?.error === 'string' ? error.response.data.error : 'No se pudo guardar la meta.' });
    } finally { setBusy(null); }
  };
  return <Dialog open={open} onClose={busy === null ? onClose : undefined} fullWidth maxWidth="sm">
    <DialogTitle>Meta diaria por sala</DialogTitle>
    <DialogContent dividers><Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">Libras peladas que cada sala debe alcanzar en el día. La meta se mantiene todos los días hasta que la cambies y se muestra en la pantalla de esa sala. La vista general suma las metas de todas las salas.</Typography>
      {message && <Alert severity={message.type} onClose={() => setMessage(null)}>{message.text}</Alert>}
      {query.isError && <Alert severity="error">No se pudieron cargar las salas.</Alert>}
      {query.isPending && <Typography color="text.secondary">Cargando…</Typography>}
      {query.data?.map(room => {
        const draft = drafts[room.id] ?? '';
        const value = Number(draft.replace(/\D/g, ''));
        const valid = draft !== '' && Number.isFinite(value) && value > 0 && value <= 10_000_000;
        const changed = (room.metaLibras ?? 0) !== (draft ? value : 0);
        return <Box key={room.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}>
          <Box sx={{ width: 150, flexShrink: 0 }}>
            <Typography fontWeight={800}>{roomOptionLabel(room.nombre)}</Typography>
            <Typography variant="caption" color="text.secondary">{room.metaLibras ? `Actual: ${room.metaLibras.toLocaleString('es-HN')} lbs` : 'Sin meta'}</Typography>
          </Box>
          <TextField size="small" fullWidth placeholder="Ej. 6,000" value={draft} inputProps={{ inputMode: 'numeric', 'aria-label': `Meta de ${room.nombre}` }}
            InputProps={{ endAdornment: <InputAdornment position="end">lbs</InputAdornment> }}
            onChange={event => setDrafts(current => ({ ...current, [room.id]: withThousands(event.target.value) }))}
            onKeyDown={event => { if (event.key === 'Enter' && valid && changed) void save(room, Math.round(value)); }} />
          <Button variant="contained" disabled={busy !== null || !valid || !changed} onClick={() => void save(room, Math.round(value))}>Guardar</Button>
          <Button color="error" disabled={busy !== null || !room.metaLibras} onClick={() => void save(room, null)}>Quitar</Button>
        </Box>;
      })}
    </Stack></DialogContent>
    <DialogActions><Button disabled={busy !== null} onClick={onClose}>Cerrar</Button></DialogActions>
  </Dialog>;
}
