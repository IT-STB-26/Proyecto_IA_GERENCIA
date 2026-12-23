import { useEffect, useState } from 'react';
import axios, { isAxiosError } from 'axios';
import { Alert, Box, Button, CircularProgress, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import type { RankingsSnapshot } from './RankingsPage';
import { ProductionLiveBoard } from './ProduccionTiempoRealPage';
import type { ProduccionTiempoRealResponse } from '../types';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import RankingsTvBoard, { EMPTY_GOAL, GENERAL_VIEW } from '../components/reports/RankingsTvBoard';
import { apiClient } from '../api/client';

const api=axios.create({baseURL:`${String(apiClient.defaults.baseURL ?? '/api').replace(/\/$/,'')}/shared/rankings`,withCredentials:true,timeout:60_000});
const SLUG=/^[A-HJ-NP-Z2-9]{6}$/;
// Mayúsculas y guion automático: K7MP3XQ9 → K7MP-3XQ9 (el servidor acepta ambos).
// El servidor indica qué tablero corresponde al enlace. Producción llega recortada a los indicadores visibles.
type Snapshot=({pantalla?:'rankings'}&RankingsSnapshot)|{pantalla:'produccion';produccion:ProduccionTiempoRealResponse};
const formatCode=(raw:string)=>{const c=raw.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);return c.length>4?`${c.slice(0,4)}-${c.slice(4)}`:c;};

export default function SharedRankingsPage() {
  const parts=window.location.pathname.split('/').filter(Boolean);
  // Se acepta escrito en minúsculas; la API y la cookie usan la forma en mayúsculas.
  const id=parts.length===1?parts[0].toUpperCase():'';
  useEffect(()=>{if(SLUG.test(id)&&window.location.pathname!==`/${id}`)window.history.replaceState(null,'',`/${id}`);},[id]);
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
  const dark={minHeight:'100dvh',display:'grid',placeItems:'center',p:2,color:'#0f2440',
    background:'radial-gradient(900px 600px at 85% 10%, rgba(56,189,248,.35), transparent 60%), linear-gradient(135deg,#0c2b52 0%,#164a8b 55%,#1e63b5 100%)'};
  if(!secure||!SLUG.test(id))return <Box sx={dark}><Alert severity="error" sx={{fontSize:20}}>{!secure?'Abre este enlace mediante HTTPS.':'El enlace de esta pantalla no es válido.'}</Alert></Box>;
  if(locked||unauthorized)return <Box sx={dark}>
    <Box component="form" onSubmit={e=>{e.preventDefault();void enter();}} sx={{width:'100%',maxWidth:620,p:{xs:3,sm:6},borderRadius:5,
      bgcolor:'#fff',boxShadow:'0 30px 80px rgba(4,20,45,.45)'}}>
      <Stack spacing={3.5} alignItems="center" textAlign="center">
        <Box component="img" src="/images/logo-esf.png" alt="" sx={{height:84}}/>
        <Box>
          <Typography sx={{fontSize:{xs:30,sm:42},fontWeight:900,letterSpacing:'-.02em',lineHeight:1.1}}>Pantalla de producción</Typography>
          <Typography sx={{mt:1.5,fontSize:{xs:17,sm:22},color:'#64748b'}}>Escribe el código para activar esta pantalla</Typography>
        </Box>
        {error&&<Alert severity="error" sx={{width:'100%',fontSize:18,textAlign:'left'}}>{error}</Alert>}
        <Box component="input" autoFocus aria-label="Código de acceso" placeholder="XXXX-XXXX" value={code} maxLength={9} autoComplete="off" autoCapitalize="characters" spellCheck={false}
          onChange={(e:React.ChangeEvent<HTMLInputElement>)=>setCode(formatCode(e.target.value))}
          sx={{width:'100%',boxSizing:'border-box',textAlign:'center',fontFamily:'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',fontSize:{xs:40,sm:60},fontWeight:800,letterSpacing:'.12em',
            color:'#0c2b52',bgcolor:'#f1f5fa',border:'2px solid #d5dfeb',borderRadius:3,py:2,outline:'none',
            '&::placeholder':{color:'#c3cedb'},'&:focus':{borderColor:'#1e63b5',bgcolor:'#fff',boxShadow:'0 0 0 5px rgba(30,99,181,.15)'}}} />
        <Button type="submit" fullWidth variant="contained" disabled={busy||code.replace('-','').length!==8}
          sx={{py:2,fontSize:{xs:20,sm:26},fontWeight:900,borderRadius:3,textTransform:'none',background:'linear-gradient(90deg,#164a8b,#1e63b5)',boxShadow:'0 10px 24px rgba(22,74,139,.3)',
            '&.Mui-disabled':{background:'#e2e8f0',color:'#94a3b8',boxShadow:'none'}}}>{busy?'Verificando…':'Activar pantalla'}</Button>
        <Typography sx={{fontSize:{xs:14,sm:16},color:'#94a3b8'}}>Solo se pide una vez. Esta pantalla quedará recordada.</Typography>
      </Stack>
    </Box>
  </Box>;
  if(!query.data)return <Box sx={dark}>
    {query.isError?<Stack spacing={2} alignItems="center"><Alert severity="error" sx={{fontSize:20}}>No se pudo cargar esta pantalla.</Alert><Button variant="contained" size="large" onClick={()=>void query.refetch()}>Reintentar</Button></Stack>:<CircularProgress size={64} sx={{color:'#fff'}}/>}
  </Box>;
  const data=query.data;
  if(data.pantalla==='produccion')return <>
    {error&&<Alert severity="error" sx={{position:'fixed',top:16,left:'50%',transform:'translateX(-50%)',zIndex:10,fontSize:18}}>{error}</Alert>}
    <ProductionLiveBoard tv data={data.produccion} isLoading={false} isError={query.isError&&!unauthorized} error={query.error} dataUpdatedAt={query.dataUpdatedAt} isFetching={query.isFetching}
      actions={<Tooltip title="Bloquear pantalla (pedirá un código nuevo)"><span><IconButton aria-label="Bloquear pantalla" size="small" disabled={busy} onClick={()=>void lock()} sx={{color:'#cbd5e1','&:hover':{color:'#475569'}}}><LockOutlinedIcon fontSize="small"/></IconButton></span></Tooltip>}/>
  </>;
  return <>
    {error&&<Alert severity="error" sx={{position:'fixed',top:16,left:'50%',transform:'translateX(-50%)',zIndex:10,fontSize:18}}>{error}</Alert>}
    <RankingsTvBoard view={data.view??GENERAL_VIEW} pelado={data.pelado} meta={data.meta??EMPTY_GOAL} rooms={data.rooms.salas} updatedAt={query.dataUpdatedAt}
      stale={query.isError&&!unauthorized} onLock={()=>void lock()} lockDisabled={busy}/>
  </>;
}
