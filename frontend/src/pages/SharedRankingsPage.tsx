import { useEffect, useState } from 'react';
import axios, { isAxiosError } from 'axios';
import { Alert, Box, Button, CircularProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useQuery } from '@tanstack/react-query';
import { RankingsBoard, Ranking, RankingRoomActivity } from './RankingsPage';
import { ReadOnlyFiltersProvider } from '../context/FiltersContext';
import { apiClient } from '../api/client';
import type { PeladoPorSalaResponse, PeladoSalaRow } from '../types';

const api=axios.create({baseURL:`${String(apiClient.defaults.baseURL ?? '/api').replace(/\/$/,'')}/shared/rankings`,withCredentials:true,timeout:60_000});
const SLUG=/^[A-HJ-NP-Z2-9]{6}$/;
// Mayúsculas y guion automático: K7MP3XQ9 → K7MP-3XQ9 (el servidor acepta ambos).
const formatCode=(raw:string)=>{const c=raw.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);return c.length>4?`${c.slice(0,4)}-${c.slice(4)}`:c;};
type PublicRoom=Pick<PeladoSalaRow,'sala'|'tallaMasPelada'|'tallasHoy'|'personasActivas'|'librasPeladasHoy'|'librasPorHora'|'horasTrabajadas'>;
interface Snapshot {pelado:Ranking;descabezado:Ranking;rooms:Pick<PeladoPorSalaResponse,'dia'|'actualizado'|'horasTranscurridas'>&{salas:PublicRoom[]}}

export default function SharedRankingsPage() {
  const parts=window.location.pathname.split('/').filter(Boolean);
  // Se acepta escrito en minúsculas; la API y la cookie usan la forma en mayúsculas.
  const id=parts.length===3&&parts[0]==='compartido'&&parts[1]==='rankings'?parts[2].toUpperCase():'';
  useEffect(()=>{if(SLUG.test(id)&&parts[2]!==id)window.history.replaceState(null,'',`/compartido/rankings/${id}`);},[id]);
  const secure=window.location.protocol==='https:'||(import.meta.env.DEV&&['localhost','127.0.0.1','[::1]'].includes(window.location.hostname));
  const [locked,setLocked]=useState(false);
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const query=useQuery({queryKey:['shared-rankings-screen',id],enabled:secure&&SLUG.test(id)&&!locked,retry:false,
    queryFn:async({signal})=>(await api.get<Snapshot>(`/${id}`,{signal})).data,
    refetchInterval:30_000,refetchIntervalInBackground:true,refetchOnWindowFocus:true});
  const unauthorized=isAxiosError(query.error)&&query.error.response?.status===401;
  useEffect(()=>{if(unauthorized)setLocked(true);},[unauthorized]);
  const enter=async()=>{
    setBusy(true);setError('');
    try {await api.post(`/${id}/session`,{code:code.trim()},{headers:{'X-Rankings-Access':'code'}});setCode('');setLocked(false);await query.refetch();}
    catch(error){setError(isAxiosError(error)&&error.response?.status===429?'Demasiados intentos. Espera diez minutos.':'No se pudo abrir. Verifica el código o solicita uno nuevo al administrador.');}
    finally{setBusy(false);}
  };
  const lock=async()=>{
    setBusy(true);setError('');
    try {await api.delete(`/${id}/session`,{headers:{'X-Rankings-Access':'device'}});setLocked(true);setCode('');}
    catch {setError('No se pudo bloquear la pantalla. Intenta de nuevo.');}
    finally {setBusy(false);}
  };
  if(!secure||!SLUG.test(id))return <Stack sx={{height:'100dvh',p:3}} alignItems="center" justifyContent="center"><Alert severity="error">{!secure?'Abre este enlace mediante HTTPS.':'El enlace de esta pantalla no es válido.'}</Alert></Stack>;
  if(locked||unauthorized)return <Box sx={{minHeight:'100dvh',display:'grid',placeItems:'center',p:2,background:'linear-gradient(135deg,#102f4f,#277f8d)'}}>
    <Paper component="form" onSubmit={e=>{e.preventDefault();void enter();}} elevation={12} sx={{p:{xs:3,sm:4},borderRadius:4,width:'100%',maxWidth:440}}>
      <Stack spacing={2.5}>
        <Box><LockOutlinedIcon color="primary" sx={{fontSize:36,mb:1}}/><Typography variant="h5" fontWeight={800}>Rankings de producción</Typography><Typography color="text.secondary" sx={{mt:1}}>Introduce el código para autorizar este navegador.</Typography></Box>
        {error&&<Alert severity="error">{error}</Alert>}
        <TextField autoFocus fullWidth label="Código de acceso" placeholder="XXXX-XXXX" value={code} onChange={e=>setCode(formatCode(e.target.value))}
          inputProps={{maxLength:9,autoComplete:'off',autoCapitalize:'characters',spellCheck:false,style:{fontFamily:'monospace',fontSize:28,letterSpacing:4,textAlign:'center'}}} />
        <Button type="submit" size="large" variant="contained" disabled={busy||code.replace('-','').length!==8}>{busy?'Verificando…':'Abrir pantalla'}</Button>
        <Typography variant="caption" color="text.secondary">El enlace no vence automáticamente. El acceso se recuerda en este navegador mientras conserve sus cookies y el administrador lo mantenga autorizado.</Typography>
      </Stack>
    </Paper>
  </Box>;
  if(!query.data)return <Stack sx={{height:'100dvh',p:3}} alignItems="center" justifyContent="center" spacing={2}>
    {query.isError?<><Alert severity="error">No se pudo cargar esta pantalla.</Alert><Button onClick={()=>void query.refetch()}>Reintentar</Button></>:<CircularProgress/>}
  </Stack>;
  const data=query.data;
  const rooms:PeladoPorSalaResponse={...data.rooms,detalleTallas:[],salas:data.rooms.salas.map(room=>({...room,librasUltimos30Min:0,pagoAcumuladoHoy:0,empleadosRegistrandoHoy:0}))};
  const roomActivity:RankingRoomActivity={data:{salas:rooms},isLoading:false,isError:false,error:null,dataUpdatedAt:query.dataUpdatedAt};
  const queries=[data.pelado,data.descabezado].map(ranking=>({data:ranking,isLoading:false,isError:false,isFetching:query.isFetching,refetch:()=>query.refetch()}));
  return <ReadOnlyFiltersProvider><Stack sx={{height:'100dvh',minHeight:0,p:{xs:1,md:2},bgcolor:'#edf3f8'}} spacing={1}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
      <Typography fontWeight={800} color="primary.main" sx={{fontSize:{xs:16,md:22}}}>Producción · Rankings</Typography>
      <Stack direction="row" spacing={1} alignItems="center"><Typography variant="caption" color="text.secondary">Solo lectura</Typography><Button size="small" disabled={busy} onClick={()=>void lock()}>Bloquear pantalla</Button></Stack>
    </Stack>
    {error&&<Alert severity="error">{error}</Alert>}
    {query.isError&&!unauthorized&&<Alert severity="warning">No se pudo actualizar. Se muestra la última lectura disponible.</Alert>}
    <Box sx={{flex:1,minHeight:0}}><RankingsBoard userId="shared-rankings" showCharts={false} queries={queries} roomActivity={roomActivity}/></Box>
  </Stack></ReadOnlyFiltersProvider>;
}
