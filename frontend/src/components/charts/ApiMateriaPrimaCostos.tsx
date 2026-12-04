import { Fragment } from 'react';
import { Alert, Box, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import type { CompraMpMonthlyRow, CompraMpPrices } from '../../types/compraMpGerencia';

const amount = (value: number, digits = 2) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export default function ApiMateriaPrimaCostos({ data, purchases, hidden, loading, error }: { data?: CompraMpPrices; purchases?: CompraMpMonthlyRow[]; hidden: Set<string>; loading: boolean; error?: string }) {
  const rows = (data?.filas ?? []).filter(row => !hidden.has(row.proveedor));
  const clients = [...new Set(rows.map(row => row.proveedor))].sort((a, b) => a.localeCompare(b, 'es'));
  const unpriced = new Map<string, number>();
  for (const row of purchases ?? []) { const key = JSON.stringify([row.proveedor, row.gramaje, row.talla]); unpriced.set(key, (unpriced.get(key) ?? 0) + Math.round(row.lbs_hoso_sin_precio * 100)); }
  return <Box>
    <Stack spacing={.25} mb={1}><Typography variant="subtitle2" fontWeight={800}>Costos por proveedor/cliente y talla</Typography><Typography variant="caption" color="text.secondary">Precio ponderado por libra HOSO y costo en USD calculados por la fuente para cada proveedor y talla. Los precios de compromiso tienen prioridad; si faltan, se usa la factura dolarizada.</Typography></Stack>
    {loading && <Skeleton variant="rounded" height={180} />}
    {error && <Alert severity="error">{error}</Alert>}
    {data && <TableContainer sx={{ maxHeight: 460, borderRadius: 1, border: 1, borderColor: 'divider' }}><Table size="small" stickyHeader aria-label="Costos por proveedor y talla" sx={{ minWidth: 850, '& th': { bgcolor: '#f1f5f9', fontWeight: 800 }, '& td, & th': { fontSize: 12, px: 1.5, py: 1.2 }, '& td': { fontVariantNumeric: 'tabular-nums' } }}>
      <TableHead><TableRow><TableCell>Proveedor / Cliente</TableCell><TableCell>Tamaño</TableCell><TableCell>Talla</TableCell><TableCell align="right">Libras HOSO</TableCell><TableCell align="right">Precio USD/lb HOSO</TableCell><TableCell align="right">Costo USD</TableCell><TableCell align="right">HOSO sin precio</TableCell></TableRow></TableHead>
      <TableBody>{clients.map(client => { const items = rows.filter(row => row.proveedor === client); return <Fragment key={client}>{items.map((row, i) => <TableRow key={i} hover>
        {i === 0 && <TableCell rowSpan={items.length} sx={{ fontWeight: 800, verticalAlign: 'top', borderRight: 1, borderRightColor: 'divider' }}>{client}</TableCell>}
        <TableCell>{row.gramaje}</TableCell><TableCell>{row.talla}</TableCell><TableCell align="right">{amount(row.lbs_hoso)}</TableCell><TableCell align="right">{row.precio_promedio_usd === null ? '—' : `$${amount(row.precio_promedio_usd, 4)}`}</TableCell><TableCell align="right" sx={{ fontWeight: 700 }}>${amount(row.monto_usd)}</TableCell><TableCell align="right">{purchases ? amount((unpriced.get(JSON.stringify([row.proveedor, row.gramaje, row.talla])) ?? 0) / 100) : '—'}</TableCell>
      </TableRow>)}</Fragment>; })}
      {!rows.length && <TableRow><TableCell colSpan={7} align="center">Sin compras de proveedores visibles en el período.</TableCell></TableRow>}
      {!!rows.length && <TableRow sx={{ '& td': { bgcolor: '#e8eef7', fontWeight: 800 } }}><TableCell colSpan={3}>Total de proveedores visibles</TableCell><TableCell align="right">{amount(rows.reduce((sum, row) => sum + row.lbs_hoso, 0))}</TableCell><TableCell /><TableCell align="right">${amount(rows.reduce((sum, row) => sum + row.monto_usd, 0))}</TableCell><TableCell align="right">{purchases ? amount([...unpriced].filter(([key]) => clients.includes(JSON.parse(key)[0])).reduce((sum, [, value]) => sum + value, 0) / 100) : '—'}</TableCell></TableRow>}
      </TableBody>
    </Table></TableContainer>}
  </Box>;
}
