import { useMemo, useState } from 'react';
import { Box, Button, ButtonBase, Checkbox, Divider, FormControlLabel, Popover, Stack, TextField, Typography } from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import FilterAltIcon from '@mui/icons-material/FilterAlt';

/**
 * Encabezado de columna con filtro de valores al estilo Excel.
 * `hidden` guarda los valores ocultos, así los valores nuevos aparecen visibles por defecto.
 */
export default function ColumnValueFilter({ label, options, hidden, onChange }: {
  label: string;
  options: string[];
  hidden: string[];
  onChange: (hidden: string[]) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState('');
  const hiddenSet = useMemo(() => new Set(hidden), [hidden]);
  const term = search.trim().toLocaleLowerCase('es');
  const matches = options.filter(option => !term || option.toLocaleLowerCase('es').includes(term));
  const shownMatches = matches.filter(option => !hiddenSet.has(option));
  const allMatchesShown = matches.length > 0 && shownMatches.length === matches.length;
  const active = options.some(option => hiddenSet.has(option));

  const toggle = (option: string) => onChange(hiddenSet.has(option) ? hidden.filter(value => value !== option) : [...hidden, option]);
  const toggleMatches = () => onChange(allMatchesShown
    ? Array.from(new Set([...hidden, ...matches]))
    : hidden.filter(value => !matches.includes(value)));
  const close = () => { setAnchor(null); setSearch(''); };

  return <>
    <ButtonBase onClick={event => setAnchor(event.currentTarget)} aria-haspopup="dialog" aria-label={`Filtrar ${label}`}
      sx={{ font: 'inherit', color: active ? 'primary.main' : 'inherit', borderRadius: 1, px: .5, mx: -.5, gap: .25, '&:hover': { bgcolor: 'rgba(22,74,139,.06)' } }}>
      {label}
      {active ? <FilterAltIcon sx={{ fontSize: 15 }} /> : <ArrowDropDownIcon sx={{ fontSize: 18 }} />}
    </ButtonBase>
    <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
      <Stack spacing={1} sx={{ width: 320, maxWidth: 'calc(100vw - 32px)', p: 1.5 }}>
        <Typography variant="subtitle2" fontWeight={800}>Filtrar: {label}</Typography>
        <TextField size="small" placeholder="Buscar" value={search} onChange={event => setSearch(event.target.value)} autoFocus />
        <FormControlLabel sx={{ m: 0 }} label={<Typography variant="body2" fontWeight={700}>{term ? 'Seleccionar resultados' : 'Seleccionar todo'}</Typography>}
          control={<Checkbox size="small" checked={allMatchesShown} indeterminate={shownMatches.length > 0 && !allMatchesShown} disabled={!matches.length} onChange={toggleMatches} />} />
        <Divider />
        <Box sx={{ maxHeight: 300, overflow: 'auto' }}>
          {matches.map(option => <FormControlLabel key={option} sx={{ m: 0, display: 'flex' }} label={<Typography variant="body2">{option}</Typography>}
            control={<Checkbox size="small" checked={!hiddenSet.has(option)} onChange={() => toggle(option)} />} />)}
          {!matches.length && <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>Sin coincidencias.</Typography>}
        </Box>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="caption" color="text.secondary">{options.length - options.filter(option => hiddenSet.has(option)).length} de {options.length} visibles</Typography>
          <Stack direction="row" spacing={.5}>
            {active && <Button size="small" onClick={() => onChange([])}>Limpiar</Button>}
            <Button size="small" variant="contained" onClick={close}>Listo</Button>
          </Stack>
        </Stack>
      </Stack>
    </Popover>
  </>;
}
