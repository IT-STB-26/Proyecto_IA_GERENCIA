import { DragEvent, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List, ListItem, ListItemIcon, ListItemText, Stack, Tooltip, Typography } from '@mui/material';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import { apiClient } from '../api/client';

/** Ordena manualmente los estilos de Inventario (arrastrando o con flechas). */
export default function PtStyleOrderDialog({ styles, savedOrder, onClose, onSaved }: { styles: string[]; savedOrder: string[]; onClose: () => void; onSaved: (order: string[]) => void }) {
  const [order, setOrder] = useState(styles);
  const [dragging, setDragging] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const move = (from: number, to: number) => setOrder(current => {
    if (to < 0 || to >= current.length || from === to) return current;
    const next = [...current];
    const [style] = next.splice(from, 1);
    next.splice(to, 0, style);
    return next;
  });
  const drop = (event: DragEvent, index: number) => {
    event.preventDefault();
    if (dragging !== null) move(dragging, index);
    setDragging(null);
  };
  const save = async () => {
    setSaving(true); setError('');
    // Conserva al final los estilos ya ordenados que hoy no tienen inventario.
    const next = [...order, ...savedOrder.filter(style => !order.includes(style))];
    try {
      const { data } = await apiClient.put<{ order: string[] }>('/inventory/pt/style-order', { order: next });
      onSaved(data.order);
    } catch (err: any) {
      setError(err.response?.data?.error ?? 'No se pudo guardar el orden. Intenta nuevamente.');
    } finally { setSaving(false); }
  };
  return <Dialog open onClose={saving ? undefined : onClose} maxWidth="xs" fullWidth>
    <DialogTitle fontWeight={800}>Ordenar estilos</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">Arrastra los estilos o usa las flechas. El orden se usa en el resumen y en las columnas del detalle, para todos los usuarios.</Typography>
        {error && <Alert severity="error">{error}</Alert>}
        <List dense disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 1 }}>
          {order.map((style, index) => <ListItem key={style} draggable={!saving} onDragStart={() => setDragging(index)} onDragOver={event => event.preventDefault()} onDrop={event => drop(event, index)} onDragEnd={() => setDragging(null)}
            divider={index < order.length - 1} sx={{ cursor: 'grab', bgcolor: dragging === index ? 'action.selected' : undefined, pr: 11 }}
            secondaryAction={<Stack direction="row">
              <Tooltip title="Subir"><span><IconButton size="small" disabled={saving || index === 0} onClick={() => move(index, index - 1)} aria-label={`Subir ${style}`}><ArrowUpwardIcon fontSize="small" /></IconButton></span></Tooltip>
              <Tooltip title="Bajar"><span><IconButton size="small" disabled={saving || index === order.length - 1} onClick={() => move(index, index + 1)} aria-label={`Bajar ${style}`}><ArrowDownwardIcon fontSize="small" /></IconButton></span></Tooltip>
            </Stack>}>
            <ListItemIcon sx={{ minWidth: 30 }}><DragIndicatorIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary={`${index + 1}. ${style}`} primaryTypographyProps={{ fontWeight: 600 }} />
          </ListItem>)}
        </List>
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose} disabled={saving}>Cancelar</Button>
      <Button variant="contained" onClick={() => void save()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
    </DialogActions>
  </Dialog>;
}
