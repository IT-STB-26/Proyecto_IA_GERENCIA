import { Box, Tooltip } from '@mui/material';
import type { RingPendingItem } from '../../utils/executiveRingPending';

export default function ExecutiveRingQuantity({ value, pendingLb = 0, pendingItems = [] }: { value: number; pendingLb?: number; pendingItems?: RingPendingItem[] }) {
  const quantity = value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (pendingLb <= 0) return <>{quantity}</>;

  const pounds = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const title = <Box>
    <Box fontWeight={700} mb={.5}>Cantidad de aros parcial</Box>
    {pendingItems.length ? pendingItems.map(item => <Box key={`${item.codigoItem}-${item.item}`} mb={.75}>
      {pounds(item.libras)} lb corresponden al ítem <strong>{item.codigoItem}</strong> ({item.item}), que no tiene una configuración válida y única de anillos por máster.
    </Box>) : <Box mb={.75}>{pounds(pendingLb)} lb de Aros no tienen una configuración válida y única de anillos por máster.</Box>}
    <Box>Estas libras están incluidas en el reporte; su cantidad de aros queda pendiente.</Box>
  </Box>;
  return <Tooltip arrow describeChild title={title}>
    <Box component="span" tabIndex={0} sx={{ cursor: 'help', textDecoration: 'underline dotted', textUnderlineOffset: '3px' }}>{quantity}</Box>
  </Tooltip>;
}
