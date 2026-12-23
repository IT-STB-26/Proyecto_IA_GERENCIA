import { useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { apiClient } from '../../api/client';
import { roomOptionLabel, type RankingsRoomOption } from '../../pages/RankingsPage';

type Link = { id: string; nombre: string; url: string; creadoEn: string; revocadoEn?: string | null; codigoExpiraEn?: string; creadoPor?: string; salaNombre?: string | null };
const action = { headers: { 'X-Rankings-Share-Action': 'manage' } };
// Muestra la causa que envía el servidor (dominio sin configurar, sin permiso, sesión vencida…).
const loadError = (error: unknown) => {
  if (!isAxiosError(error)) return '.';
  const message = typeof error.response?.data?.error === 'string' ? error.response.data.error : '';
  const status = error.response?.status;
  if (status === 404 && !message) return ': el servidor aún no tiene esta función publicada (404).';
  return message ? `: ${message}${status ? ` (${status})` : ''}` : status ? ` (error ${status}).` : ': no hay conexión con el servidor.';
};
const SCREENS = {
  rankings: { base: '/rankings-shares', title: 'Compartir Rankings', defaultName: 'Pantalla de Rankings' },
  produccion: { base: '/production-shares', title: 'Compartir Producción en tiempo real', defaultName: 'Pantalla de Producción' },
} as const;
/** Enlaces de televisor de una pantalla (Rankings o Producción en tiempo real); cada una tiene su lista y su permiso. */
export default function RankingsShareDialog({ open, onClose, userId, screen = 'rankings' }: { open: boolean; onClose: () => void; userId: string; screen?: keyof typeof SCREENS }) {
  const { base, title, defaultName } = SCREENS[screen];
  const isRankings = screen === 'rankings';
  const [name,setName] = useState<string>(defaultName);
  const [sala,setSala] = useState('');
  const [fresh,setFresh] = useState<{url:string;code:string}|null>(null);
  const [visible,setVisible] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [copied,setCopied] = useState('');
  const query = useQuery({ queryKey:['tv-shares',screen,userId],enabled:open,retry:false,
    queryFn:async ()=>(await apiClient.get<{links:Link[]}>(base)).data.links });
  const rooms = useQuery({ queryKey:['tv-shares','salas'],enabled:open&&isRankings,staleTime:10*60_000,
    queryFn:async ()=>(await apiClient.get<{salas:RankingsRoomOption[]}>('/rankings-shares/salas')).data.salas });
  const roomName = (id:string) => rooms.data?.find(room=>String(room.id)===id)?.nombre;
  const run = async (task:()=>Promise<void>) => {
    setBusy(true);setError('');setCopied('');
    try { await task();await query.refetch(); }
    catch(error) {setError(isAxiosError(error)&&typeof error.response?.data?.error==='string'?error.response.data.error:'No se pudo completar la operación.');}
    finally {setBusy(false);}
  };
  const copy = async (value:string,label:string) => {
    try {await navigator.clipboard.writeText(value);setCopied(`${label} copiado.`);}
    catch {setError('No se pudo copiar. Selecciona y copia el texto manualmente.');}
  };
  const close = () => {setFresh(null);setVisible(false);setError('');setCopied('');onClose();};
  return <Dialog open={open} onClose={busy?undefined:close} fullWidth maxWidth="md">
    <DialogTitle>{title} · acceso de solo lectura</DialogTitle>
    <DialogContent dividers><Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">El enlace no vence. Cada televisor pide el código una sola vez y queda recordado. El código vale 24 horas; generar uno nuevo no desconecta los televisores ya autorizados. Revocar bloquea todo el enlace. Esta lista es compartida por todos los que tienen el permiso.</Typography>
      {(error||query.isError) && <Alert severity="error">{error||`No se pudieron cargar los enlaces${loadError(query.error)}`}</Alert>}
      {copied && <Alert severity="success" onClose={()=>setCopied('')}>{copied}</Alert>}
      <Stack direction={{xs:'column',sm:'row'}} spacing={1}>
        <TextField fullWidth size="small" label="Nombre de la pantalla" value={name} onChange={e=>setName(e.target.value)} inputProps={{maxLength:80}} />
        {isRankings && <TextField select size="small" label="Qué muestra" value={sala} sx={{minWidth:{sm:230}}} onChange={e=>{
          const next=e.target.value;setSala(next);
          // Propone un nombre útil si el usuario no escribió uno propio.
          if(/^(Pantalla de Rankings|TV .*)$/.test(name))setName(next?`TV ${roomOptionLabel(roomName(next)??'')}`:'Pantalla de Rankings');
        }}>
          <MenuItem value="">General (todas las salas)</MenuItem>
          {rooms.data?.map(room=><MenuItem key={room.id} value={String(room.id)}>{roomOptionLabel(room.nombre)}</MenuItem>)}
        </TextField>}
        <Button variant="contained" disabled={busy||!name.trim()||query.isError} sx={{whiteSpace:'nowrap'}} onClick={()=>void run(async()=>{
          const {data}=await apiClient.post<Link&{code:string}>(base,{nombre:name.trim(),...(sala?{salaId:Number(sala)}:{})},action);
          setFresh({url:data.url,code:data.code});setVisible(false);
        })}>Crear enlace</Button>
      </Stack>
      {fresh && <Box sx={{p:2,bgcolor:'#f0f6fd',borderRadius:2}}><Stack spacing={1.5}>
        <Typography fontWeight={800}>Guarda el código: solo se muestra ahora</Typography>
        <TextField label="Enlace permanente" value={fresh.url} fullWidth size="small" InputProps={{readOnly:true,endAdornment:<IconButton aria-label="Copiar enlace" onClick={()=>void copy(fresh.url,'Enlace')}><ContentCopyOutlinedIcon fontSize="small" /></IconButton>}} />
        <TextField label="Código de acceso" type={visible?'text':'password'} value={fresh.code} fullWidth size="small" InputProps={{readOnly:true,endAdornment:<><IconButton aria-label="Mostrar u ocultar código" onClick={()=>setVisible(v=>!v)}><VisibilityOutlinedIcon fontSize="small" /></IconButton><IconButton aria-label="Copiar código" onClick={()=>void copy(fresh.code,'Código')}><ContentCopyOutlinedIcon fontSize="small" /></IconButton></>}} />
        <Typography variant="caption" color="text.secondary">Comparte el código por separado del enlace. Nunca se guarda como texto visible en el servidor.</Typography>
        <Button component="a" href={fresh.url} target="_blank" rel="noopener noreferrer" variant="outlined">Abrir pantalla compartida</Button>
      </Stack></Box>}
      <Divider />
      <Typography fontWeight={800}>Enlaces</Typography>
      {query.isPending && <Typography color="text.secondary">Cargando…</Typography>}
      {query.data?.length===0 && <Typography color="text.secondary">Todavía no hay enlaces.</Typography>}
      {query.data?.map(link=><Box key={link.id} sx={{p:1.5,border:1,borderColor:'divider',borderRadius:2}}>
        <Stack direction={{xs:'column',sm:'row'}} gap={1} alignItems={{sm:'center'}}>
          <Box sx={{flex:1,minWidth:0}}><Stack direction="row" spacing={1} alignItems="center"><Typography fontWeight={700}>{link.nombre}{link.revocadoEn?' · Revocado':''}</Typography>{isRankings&&<Chip size="small" variant="outlined" color={link.salaNombre?'primary':'default'} label={link.salaNombre?roomOptionLabel(link.salaNombre):'General'} />}</Stack><Typography variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere',display:'block'}}>{link.url}</Typography>{link.creadoPor&&<Typography variant="caption" color="text.secondary">Creado por {link.creadoPor}</Typography>}</Box>
          {!link.revocadoEn && <Stack direction="row" spacing={.5} flexWrap="wrap">
            <Button size="small" onClick={()=>void copy(link.url,'Enlace')}>Copiar enlace</Button>
            <Tooltip title="Genera un código nuevo válido 24 horas para autorizar otro televisor"><Button size="small" disabled={busy} onClick={()=>void run(async()=>{
              const {data}=await apiClient.post<{code:string}>(`${base}/${link.id}/code`,{},action);
              setFresh({url:link.url,code:data.code});setVisible(false);
            })}>Nuevo código</Button></Tooltip>
            <Button size="small" color="error" disabled={busy} onClick={()=>void run(async()=>{await apiClient.delete(`${base}/${link.id}`,action);setFresh(null);})}>Revocar</Button>
          </Stack>}
        </Stack>
      </Box>)}
    </Stack></DialogContent>
    <DialogActions><Button disabled={busy} onClick={close}>Cerrar</Button></DialogActions>
  </Dialog>;
}
