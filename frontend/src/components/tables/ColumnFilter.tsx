import { useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, IconButton, Popover, Stack, TextField, Tooltip, Typography } from '@mui/material';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import FilterAltIcon from '@mui/icons-material/FilterAlt';

export interface ColumnFilterOption { value: string; label: string }
export default function ColumnFilter({ label, options, selected, onChange }: {
  label: string; options: ColumnFilterOption[]; selected: string[]; onChange: (values: string[]) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [search, setSearch] = useState('');
  const visible = options.filter(option => option.label.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')));
  return <>
    <Tooltip title={selected.length ? `${label}: ${selected.length} valores seleccionados` : `Filtrar ${label}`}>
      <IconButton size="small" color={selected.length ? 'primary' : 'default'} aria-label={`Filtrar ${label}`} aria-haspopup="dialog" aria-expanded={!!anchor}
        onClick={event => { setAnchor(event.currentTarget); setSearch(''); }}>
        {selected.length ? <FilterAltIcon fontSize="small" /> : <FilterAltOutlinedIcon fontSize="small" />}
      </IconButton>
    </Tooltip>
    <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
      <Stack role="dialog" aria-label={`Filtro de ${label}`} spacing={1} sx={{ p: 2, width: 280 }}>
        <Typography fontWeight={700}>{label}</Typography>
        <TextField autoFocus size="small" label="Buscar valores" value={search} onChange={event => setSearch(event.target.value)} />
        <Typography variant="caption" color="text.secondary">{selected.length ? `${selected.length} seleccionados` : 'Todos los valores'}</Typography>
        <Box sx={{ maxHeight: 260, overflowY: 'auto' }}>{visible.map(option => <FormControlLabel key={option.value} sx={{ display: 'flex', m: 0 }}
          control={<Checkbox size="small" checked={selected.includes(option.value)} onChange={(_, checked) => onChange(checked ? [...selected, option.value] : selected.filter(value => value !== option.value))} />}
          label={<Typography variant="body2">{option.label}</Typography>} />)}
          {!visible.length && <Typography variant="body2" color="text.secondary">Sin coincidencias</Typography>}
        </Box>
        <Stack direction="row" justifyContent="space-between"><Button size="small" disabled={!selected.length} onClick={() => onChange([])}>Limpiar filtro</Button><Button size="small" onClick={() => setAnchor(null)}>Cerrar</Button></Stack>
      </Stack>
    </Popover>
  </>;
}
