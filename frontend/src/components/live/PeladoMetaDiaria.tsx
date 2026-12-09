import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, Stack, TextField, Tooltip, Typography } from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import { apiClient } from '../../api/client';
import { REFRESH_INTERVAL_MS } from '../../hooks/useDashboardData';
import { formatValue } from '../../utils/format';
import { remainingPeelingGoalWorkdays } from '../../utils/peelingGoalWorkdays';

type GoalResponse = { goal: number | null; hoursGoal?: number };

export default function PeladoMetaDiaria({ total, loading, unavailable, canEdit, period = 'diaria', hours }: { hours?: number; period?: 'diaria' | 'mensual'; total: number; loading: boolean; unavailable: boolean; canEdit: boolean }) {
  const queryKey = ['pelado', `meta-${period}`];
  const endpoint = `/dashboard/pelado-meta-${period}`;
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [hoursDraft, setHoursDraft] = useState('232');
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: async () => (await apiClient.get<GoalResponse>(endpoint)).data,
    refetchInterval: REFRESH_INTERVAL_MS,
  });
  const save = useMutation({
    mutationFn: async (goal: number) => (await apiClient.put<GoalResponse>(endpoint, { goal, hoursGoal: Number(hoursDraft) })).data,
    onSuccess: (value) => { client.setQueryData(queryKey, value); setOpen(false); },
  });
  const goal = data?.goal;
  const percent = goal ? Math.max(0, total / goal * 100) : 0;
  const reached = percent >= 100;
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Tegucigalpa', year: 'numeric', month: 'numeric', day: 'numeric',
  }).formatToParts(new Date());
  const datePart = (type: Intl.DateTimeFormatPartTypes) => Number(dateParts.find((part) => part.type === type)?.value);
  const remainingDays = remainingPeelingGoalWorkdays(datePart('year'), datePart('month'), datePart('day'));
  const requiredPerDay = !goal || total >= goal ? 0 : remainingDays > 0 ? Math.ceil((goal - total) / remainingDays) : null;
  const progress = Math.min(100, Math.max(0, percent));
  const hoursGoal = data?.hoursGoal;
  const remainingHours = hoursGoal !== undefined && hours !== undefined ? Math.max(0, hoursGoal - hours) : null;
  const hoursAvailable = !isLoading && !isError && !loading && !unavailable && !!hoursGoal && hours !== undefined && Number.isFinite(hours);
  const hoursPercent = hoursAvailable ? Math.max(0, hours / hoursGoal * 100) : 0;
  const hoursProgress = Math.min(100, hoursPercent);
  const validHours = (hoursDraft.trim() !== '' && Number.isFinite(Number(hoursDraft)) && Number(hoursDraft) > 0 && Number(hoursDraft) <= (period === 'mensual' ? 744 : 24));
  const valid = validHours && draft.trim() !== '' && Number.isFinite(Number(draft)) && Number(draft) > 0 && Number(draft) <= 1_000_000_000;
  const [whole, fraction] = draft.split('.');
  const formattedDraft = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction !== undefined ? `.${fraction}` : '');
  const edit = () => { setDraft(goal?.toString() ?? ''); setHoursDraft(String(hoursGoal ?? (period === 'mensual' ? 232 : 8))); save.reset(); setOpen(true); };

  return <>
    <Box sx={{ minWidth: 0, height: '100%', boxSizing: 'border-box', display: 'flex', px: 1.5, py: 1, border: 1, borderColor: reached && !unavailable ? 'success.light' : 'divider', borderRadius: 1.5, bgcolor: 'background.paper' }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ width: '100%' }}>
        <FlagOutlinedIcon sx={{ fontSize: 18, color: reached && !unavailable ? 'success.main' : 'primary.main' }} />
        <Box sx={{ flex: 1, minWidth: 0, alignSelf: 'stretch', display: 'flex', flexDirection: 'column' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" useFlexGap flexWrap="wrap" gap={0.5}>
            <Typography variant="caption" fontWeight={800}>Meta {period}{period === 'mensual' ? ' lbs peladas' : ''}{goal ? ` · ${formatValue(goal)} lbs` : ''}</Typography>
            <Typography variant="caption" color={reached && !unavailable ? 'success.main' : 'text.secondary'} fontWeight={700} aria-live="polite">
              {isLoading ? 'Cargando meta…' : isError ? 'No se pudo cargar la meta' : !goal ? (canEdit ? 'Define tu objetivo en libras' : 'Meta pendiente de definir') : loading ? 'Cargando producción…' : unavailable ? 'Producción no disponible' : `${percent.toLocaleString('es-HN', { maximumFractionDigits: 1 })}% · ${reached ? '¡Meta alcanzada!' : `Faltan ${formatValue(Math.max(0, goal - total))} lbs`}`}
            </Typography>
          </Stack>
          <LinearProgress variant="determinate" value={goal && !loading && !unavailable ? Math.min(percent, 100) : 0} color={reached && !unavailable ? 'success' : 'primary'} aria-label={`Avance de la meta ${period} de pelado`} sx={{ mt: 0.5, height: 6, borderRadius: 4, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { borderRadius: 4, backgroundImage: 'linear-gradient(90deg, #dc2626 0%, #facc15 50%, #16a34a 100%)', backgroundSize: '100% 100%', clipPath: `inset(0 ${100 - (goal && !loading && !unavailable ? progress : 0)}% 0 0 round 4px)`, transform: 'none !important', transition: 'clip-path 0.4s ease' }, '@media (prefers-reduced-motion: reduce)': { '& .MuiLinearProgress-bar': { transition: 'none' } } }} />
          {period === 'mensual' && <Stack direction="row" justifyContent="space-between" useFlexGap flexWrap="wrap" gap={0.5} sx={{ mt: 0.75 }}>
            <Typography variant="caption" color="text.secondary">{remainingDays} {remainingDays === 1 ? 'día laborable restante' : 'días laborables restantes'}</Typography>
            {!isLoading && !isError && !!goal && !loading && !unavailable && <Typography variant="caption" fontWeight={700} color={reached ? 'success.main' : 'text.primary'}>
              {requiredPerDay === null ? 'No quedan días laborables este mes' : `${formatValue(requiredPerDay)} lbs por día para llegar a la meta`}
            </Typography>}
          </Stack>}
          {<Box sx={{ mt: 'auto', pt: 0.75 }}>
            <Typography variant="caption" fontWeight={800} display="block">{period === 'mensual' ? 'Meta mensual hrs pelado' : 'Meta de horas'} · {hoursGoal !== undefined ? `${hoursGoal.toLocaleString('es-HN', { maximumFractionDigits: 2 })} h` : '—'}</Typography>
            <Typography variant="caption" color="text.secondary" display="block">
              {isLoading || loading ? 'Cargando horas…' : isError || unavailable || remainingHours === null ? 'Horas no disponibles' : `${hoursPercent.toLocaleString('es-HN', { maximumFractionDigits: 1 })}% · ${hours!.toLocaleString('es-HN', { maximumFractionDigits: 2 })} h trabajadas · ${remainingHours.toLocaleString('es-HN', { maximumFractionDigits: 2 })} h restantes`}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={hoursProgress}
              aria-label={`Avance de la meta ${period} de horas`}
              sx={{ mt: 0.5, mb: 0.75, height: 6, borderRadius: 4, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { borderRadius: 4, backgroundImage: 'linear-gradient(90deg, #dc2626 0%, #facc15 50%, #16a34a 100%)', backgroundSize: '100% 100%', clipPath: `inset(0 ${100 - hoursProgress}% 0 0 round 4px)`, transform: 'none !important', transition: 'clip-path 0.4s ease' }, '@media (prefers-reduced-motion: reduce)': { '& .MuiLinearProgress-bar': { transition: 'none' } } }}
            />
            {!isLoading && !isError && !loading && !unavailable && !!goal && remainingHours !== null && <Typography variant="caption" fontWeight={700} display="block">
              {reached ? '¡Meta de libras alcanzada!' : remainingHours > 0 ? `${formatValue(Math.ceil(Math.max(0, goal - total) / remainingHours))} lbs por hora para llegar a la meta` : 'Se agotó la meta de horas y aún faltan libras por producir'}
            </Typography>}
          </Box>}
        </Box>
        {canEdit && <Tooltip title={goal ? `Editar meta ${period}` : `Definir meta ${period}`}>
          <IconButton size="small" onClick={edit} disabled={isLoading || isError} aria-label={`Configurar meta ${period}`}><EditOutlinedIcon sx={{ fontSize: 17 }} /></IconButton>
        </Tooltip>}
      </Stack>
    </Box>
    <Dialog open={open && canEdit} onClose={() => { if (!save.isPending) setOpen(false); }} maxWidth={false} sx={{
      // The theme makes dialogs full-height on mobile; this editor stays compact.
      '& .MuiDialog-paper': {
        width: 'calc(100% - 48px)',
        maxWidth: '320px !important',
        height: 'auto',
        maxHeight: 'calc(100dvh - 48px)',
        minHeight: 0,
        m: 3,
        borderRadius: 2.5,
      },
    }}>
      <Box component="form" onSubmit={(event) => { event.preventDefault(); if (canEdit && valid && !save.isPending) save.mutate(Number(draft)); }}>
        <DialogTitle sx={{ px: 2, pt: 2, pb: 1, fontSize: 17, fontWeight: 800 }}>Meta {period} de pelado</DialogTitle>
        <DialogContent sx={{ px: 2, pb: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, fontSize: 12 }}>Meta compartida para cada {period === 'diaria' ? 'día' : 'mes'}, hasta que la cambies.</Typography>
          <TextField autoFocus fullWidth size="small" label="Meta en libras" type="text" value={formattedDraft} onChange={(event) => {
            const value = event.target.value.replace(/,/g, '');
            if (/^\d*(\.\d*)?$/.test(value)) setDraft(value.replace(/^0+(?=\d)/, ''));
          }} inputProps={{ inputMode: 'decimal' }} disabled={save.isPending} helperText="Ingresa una cantidad mayor que cero." />
          {<TextField fullWidth size="small" label={`Meta ${period} en horas`} type="number" value={hoursDraft} onChange={(event) => setHoursDraft(event.target.value)} inputProps={{ min: 0.01, max: period === 'mensual' ? 744 : 24, step: 'any', inputMode: 'decimal' }} disabled={save.isPending} helperText={period === 'mensual' ? 'Mayor que cero y hasta 744 horas. Valor inicial: 232 h.' : 'Mayor que cero y hasta 24 horas. Valor inicial: 8 h.'} sx={{ mt: 2 }} />}
          {save.isError && <Alert severity="error" sx={{ mt: 1.5 }}>No se pudo guardar la meta. Intenta de nuevo.</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 2, pt: 1 }}><Button size="small" onClick={() => setOpen(false)} disabled={save.isPending}>Cancelar</Button><Button size="small" type="submit" variant="contained" disabled={!valid || save.isPending}>{save.isPending ? 'Guardando…' : 'Guardar meta'}</Button></DialogActions>
      </Box>
    </Dialog>
  </>;
}
