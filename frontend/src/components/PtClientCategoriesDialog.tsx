import { useMemo, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, MenuItem, Select, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { apiClient } from '../api/client';
import { PT_CATEGORY_LABELS, PtCategory, PT_CATEGORIES } from '../utils/ptCategories';

type Categories = Record<string, PtCategory>;

export default function PtClientCategoriesDialog({ clients, categories, onClose, onSaved }: { clients: string[]; categories: Categories; onClose: () => void; onSaved: (categories: Categories) => void }) {
  const [draft, setDraft] = useState<Categories>(categories);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Incluye clientes ya categorizados aunque hoy no tengan inventario.
  const allClients = useMemo(() => Array.from(new Set([...clients, ...Object.keys(categories)])).sort((a, b) => a.localeCompare(b, 'es')), [clients, categories]);
  const visible = allClients.filter(client => client.toLowerCase().includes(search.trim().toLowerCase()));
  const pending = allClients.filter(client => !draft[client]).length;

  const setCategory = (client: string, category: PtCategory | '') => setDraft(current => {
    const next = { ...current };
    if (category) next[client] = category; else delete next[client];
    return next;
  });
  const save = async () => {
    setSaving(true); setError('');
    try {
      const { data } = await apiClient.put<{ categories: Categories }>('/inventory/pt/categories', { categories: draft });
      onSaved(data.categories);
    } catch (err: any) {
      setError(err.response?.data?.error ?? 'No se pudieron guardar las categorías. Intenta nuevamente.');
    } finally { setSaving(false); }
  };

  return <Dialog open onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
    <DialogTitle fontWeight={800}>Categorizar clientes</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={1.5}>
        <Typography variant="body2" color="text.secondary">Asigna a cada cliente su categoría. Se guarda para todos los usuarios de Inventario.{pending ? ` ${pending} sin categoría.` : ''}</Typography>
        <TextField size="small" placeholder="Buscar cliente" value={search} onChange={event => setSearch(event.target.value)} autoFocus
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
        {error && <Alert severity="error">{error}</Alert>}
        <TableContainer sx={{ maxHeight: 440, border: 1, borderColor: 'divider', borderRadius: 1 }}>
          <Table stickyHeader size="small">
            <TableHead><TableRow><TableCell sx={{ fontWeight: 800 }}>Nombre cliente</TableCell><TableCell sx={{ fontWeight: 800, width: 190 }}>Categoría</TableCell></TableRow></TableHead>
            <TableBody>
              {visible.map(client => <TableRow key={client} hover>
                <TableCell>{client}</TableCell>
                <TableCell>
                  <Select size="small" fullWidth displayEmpty value={draft[client] ?? ''} disabled={saving} onChange={event => setCategory(client, event.target.value as PtCategory | '')}
                    inputProps={{ 'aria-label': `Categoría de ${client}` }}>
                    <MenuItem value=""><em>Sin categoría</em></MenuItem>
                    {PT_CATEGORIES.map(category => <MenuItem key={category} value={category}>{PT_CATEGORY_LABELS[category]}</MenuItem>)}
                  </Select>
                </TableCell>
              </TableRow>)}
              {!visible.length && <TableRow><TableCell colSpan={2} align="center" sx={{ color: 'text.secondary', py: 3 }}>No hay clientes que coincidan.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose} disabled={saving}>Cancelar</Button>
      <Button variant="contained" onClick={() => void save()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
    </DialogActions>
  </Dialog>;
}
