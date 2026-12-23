import { Router, Request, Response, CookieOptions, json } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as sharing from '../services/rankings-sharing.service';
import { getRankingsRoomOptions, resolveRankingsRoom } from '../services/rankings-views.service';

// `slug` llega ya normalizado a mayúsculas; la ruta de la cookie distingue mayúsculas.
export const deviceCookieName = (slug: string) => `${env.NODE_ENV === 'production' ? '__Secure-' : ''}rankings_device_${slug.toLowerCase()}`;
export function deviceCookieOptions(slug: string): CookieOptions {
  return { httpOnly:true,secure:env.NODE_ENV === 'production' || sharing.rankingsSharingOrigin().startsWith('https:'),
    sameSite:'strict',path:`/api/shared/rankings/${slug.toUpperCase()}`,maxAge:365*24*60*60_000 };
}
export function readDeviceCookie(req: Request, id: string): string {
  const name = deviceCookieName(id);
  const match = (req.headers.cookie ?? '').split(';').map(part=>part.trim()).find(part=>part.startsWith(`${name}=`));
  return match ? match.slice(name.length+1) : '';
}
function privateHeaders(_req: Request,res:Response,next:()=>void) {
  res.set({ 'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Referrer-Policy':'no-referrer',
    'X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff' });
  next();
}
const configuration = (_req:Request,_res:Response,next:(error?:unknown)=>void) => {
  try { sharing.rankingsSharingOrigin();next(); } catch(error) {next(error);}
};
/** Gestión de enlaces de televisor de una pantalla; cada una exige el permiso de su página y el de generar códigos. */
function sharesManagementRouter(screen: sharing.SharedScreen) {
  const { page, manage, label } = sharing.SHARED_SCREENS[screen];
  const router = Router();
  router.use(privateHeaders,(_req,res,next)=>{
    const user=res.locals.authUser;
    if (!user?.esAdministrador && !(user?.permisos?.includes(page) && user.permisos.includes(manage))) {res.status(403).json({error:`No tienes permiso para generar códigos de ${label}.`});return;}
    next();
  },configuration,rateLimit({windowMs:60_000,limit:30,standardHeaders:true,legacyHeaders:false,
    keyGenerator:(_req,res)=>`${screen}-share-admin:${res.locals.authUser.id}`,message:{error:'Demasiadas solicitudes. Intenta más tarde.'}}));
  router.use((req,res,next)=>{
    if (req.method !== 'GET' && req.header('X-Rankings-Share-Action') !== 'manage') {
      res.status(403).json({error:'Solicitud no permitida.'});return;
    }
    next();
  });
  router.get('/',asyncHandler(async (_req,res)=>{
    res.json({links:await sharing.listRankingsShares(screen)});
  }));
  if (screen === 'rankings') router.get('/salas',asyncHandler(async (_req,res)=>{
    res.json({salas:await getRankingsRoomOptions()});
  }));
  router.post('/',asyncHandler(async (req,res)=>{
    const name=typeof req.body?.nombre==='string'?req.body.nombre.trim():'';
    if (!name || name.length>80) throw new ApiError(400,'Escribe un nombre de hasta 80 caracteres para la pantalla.');
    const room=screen==='rankings'?await resolveRankingsRoom(req.body?.salaId):null;
    res.status(201).json(await sharing.createRankingsShare(res.locals.authUser.id,name,room,screen));
  }));
  router.param('id',(req,res,next,id)=>{
    if (!sharing.SHARE_ID.test(id)) {res.status(400).json({error:'Enlace no válido.'});return;}
    next();
  });
  router.post('/:id/code',asyncHandler(async (req,res)=>{
    res.json(await sharing.generateRankingsShareCode(res.locals.authUser.id,req.params.id,screen));
  }));
  router.delete('/:id',asyncHandler(async (req,res)=>{
    await sharing.revokeRankingsShare(res.locals.authUser.id,req.params.id,screen);res.sendStatus(204);
  }));
  return router;
}
export const rankingsSharesManagementRouter = sharesManagementRouter('rankings');
export const productionSharesManagementRouter = sharesManagementRouter('produccion');

export const sharedRankingsRouter = Router();
sharedRankingsRouter.use(privateHeaders,rateLimit({windowMs:60_000,limit:120,standardHeaders:true,legacyHeaders:false,
  message:{error:'Demasiadas solicitudes. Intenta de nuevo en un minuto.'}}),json({limit:'1kb',strict:true}));
sharedRankingsRouter.use((req,res,next)=>{
  if (Object.keys(req.query).length) {res.status(400).json({error:'Esta vista no acepta filtros externos.'});return;}
  next();
});
sharedRankingsRouter.use(configuration);
sharedRankingsRouter.param('id',(req,res,next,id)=>{
  const slug=id.toUpperCase();
  if (!sharing.SHARE_SLUG.test(slug)) {res.status(401).json({error:'Enlace no disponible.'});return;}
  req.params.id=slug;next();
});
const codeIpLimiter=rateLimit({windowMs:10*60_000,limit:20,skipSuccessfulRequests:true,standardHeaders:true,legacyHeaders:false,
  message:{error:'Demasiados intentos. Espera diez minutos.'}});
const codeLinkLimiter=rateLimit({windowMs:10*60_000,limit:40,skipSuccessfulRequests:true,standardHeaders:true,legacyHeaders:false,
  keyGenerator:req=>`rankings-code:${req.params.id}`,message:{error:'Demasiados intentos para este enlace. Espera diez minutos.'}});
sharedRankingsRouter.post('/:id/session',codeIpLimiter,codeLinkLimiter,asyncHandler(async (req,res)=>{
  if (req.header('X-Rankings-Access')!=='code') throw new ApiError(403,'Solicitud no permitida.');
  const token=await sharing.openRankingsDevice(req.params.id,req.body?.code);
  res.cookie(deviceCookieName(req.params.id),token,deviceCookieOptions(req.params.id)).sendStatus(204);
}));
sharedRankingsRouter.get('/:id',asyncHandler(async (req,res)=>{
  const token=readDeviceCookie(req,req.params.id);
  const device=await sharing.authorizeRankingsDevice(req.params.id,token);
  if (!device) throw new ApiError(401,'Introduce el código de acceso.');
  const snapshot=await sharing.getSharedRankingsSnapshot(device);
  // Cookie persistente renovable; no se crea una sesión del dashboard.
  res.cookie(deviceCookieName(req.params.id),token,deviceCookieOptions(req.params.id)).json(snapshot);
}));
sharedRankingsRouter.delete('/:id/session',asyncHandler(async (req,res)=>{
  if (req.header('X-Rankings-Access')!=='device') throw new ApiError(403,'Solicitud no permitida.');
  await sharing.closeRankingsDevice(req.params.id,readDeviceCookie(req,req.params.id));
  const {maxAge,...options}=deviceCookieOptions(req.params.id);
  res.clearCookie(deviceCookieName(req.params.id),options).sendStatus(204);
}));
sharedRankingsRouter.use((_req,res)=>res.status(404).json({error:'Recurso no disponible.'}));
sharedRankingsRouter.use((error:unknown,_req:Request,res:Response,_next:unknown)=>{
  const type=error&&typeof error==='object'&&'type'in error?error.type:undefined;
  const status=error instanceof ApiError?error.statusCode:type==='entity.parse.failed'?400:type==='entity.too.large'?413:503;
  res.status(status).json({error:status===401?'Enlace no disponible o código incorrecto.':status===403?'Solicitud no permitida.':'No se puede abrir esta pantalla en este momento.'});
});
