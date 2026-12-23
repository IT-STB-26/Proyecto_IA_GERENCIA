import { createHash, randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import sql from 'mssql';
import { getAuthPool } from '../config/authDb';
import { env } from '../config/env';
import { ApiError } from '../middleware/errorHandler';
import { getRankingsSnapshot, type RankingsRoomOption } from './rankings-views.service';
import { getProductionLive } from './production-live.service';
import { SHARE_SLUG, isDuplicateKey, newShareSlug, newShareCode, formatShareCode, normalizeShareCode } from '../database/rankings-sharing.schema';

export const SHARE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export { SHARE_SLUG };
const DEVICE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const deviceHash = (token: string) => createHash('sha256').update(token).digest('hex');
/** Pantallas que se pueden compartir con un televisor, con el permiso de la página y el de generar códigos. */
export const SHARED_SCREENS = {
  rankings: { page: 'rankings', manage: 'generar_codigos_rankings', label: 'Rankings' },
  produccion: { page: 'produccion_tiempo_real', manage: 'generar_codigos_produccion', label: 'Producción en tiempo real' },
} as const;
export type SharedScreen = keyof typeof SHARED_SCREENS;
// Solo para quien gestiona (crear, nuevo código, revocar). Servir la pantalla no depende de quien creó el enlace.
// Los nombres de permiso salen de la constante anterior, nunca de la solicitud.
const ACTIVE_OWNER = (screen: SharedScreen) => `u.activo=1 AND u.debe_cambiar_password=0 AND (u.es_administrador=1 OR (
  EXISTS (SELECT 1 FROM dbo.dashboard_usuarios_permisos p WHERE p.usuario_id=u.id AND p.permiso='${SHARED_SCREENS[screen].page}') AND
  EXISTS (SELECT 1 FROM dbo.dashboard_usuarios_permisos p WHERE p.usuario_id=u.id AND p.permiso='${SHARED_SCREENS[screen].manage}')
))`;
// Quien gestiona (genera códigos o revoca) debe seguir activo y con permiso en el momento de la operación.
const ACTOR_ALLOWED = (screen: SharedScreen) => `EXISTS (SELECT 1 FROM dbo.dashboard_usuarios u WHERE u.id=@actor AND ${ACTIVE_OWNER(screen)})`;
const noPermission = (screen: SharedScreen) => new ApiError(403,`No tienes permiso para generar códigos de ${SHARED_SCREENS[screen].label}.`);
const denied = () => new ApiError(401, 'Enlace no disponible o código incorrecto.');

export function rankingsSharingOrigin(): string {
  try {
    const url = new URL(env.RANKINGS_SHARE_ORIGIN);
    const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (url.protocol !== 'https:' && !(env.NODE_ENV !== 'production' && local && url.protocol === 'http:'))) throw new Error();
    return url.origin;
  } catch { throw new ApiError(503, 'Configura RANKINGS_SHARE_ORIGIN con el dominio HTTPS publicado.'); }
}
// Enlace en la raíz del dominio: https://gerencia.esfseafood.com/K7MP3X
const shareUrl = (slug: string) => `${rankingsSharingOrigin()}/${slug}`;

// Lista única: todos los que tienen el permiso ven y gestionan los mismos enlaces.
export async function listRankingsShares(screen: SharedScreen = 'rankings') {
  const result = await (await getAuthPool()).request().input('screen',sql.VarChar(20),screen).query(`
    SELECT TOP(100) l.id,l.slug,l.nombre,l.creado_en creadoEn,l.revocado_en revocadoEn,l.codigo_expira_en codigoExpiraEn,u.nombre creadoPor,
      l.sala_id salaId,l.sala_nombre salaNombre
    FROM dbo.dashboard_rankings_enlaces l LEFT JOIN dbo.dashboard_usuarios u ON u.id=l.creado_por
    WHERE l.slug IS NOT NULL AND l.pantalla=@screen
    ORDER BY CASE WHEN l.revocado_en IS NULL THEN 0 ELSE 1 END,l.creado_en DESC`);
  return result.recordset.map(({ slug, ...row }) => ({ ...row, url:shareUrl(slug) }));
}
/** `room` nulo = pantalla general; si no, la pantalla muestra solo esa sala. */
export async function createRankingsShare(owner: string, label: string, room: RankingsRoomOption | null = null, screen: SharedScreen = 'rankings') {
  if (screen !== 'rankings') room = null;
  rankingsSharingOrigin();
  const code = newShareCode();
  const hash = await bcrypt.hash(code,12);
  for (let attempt = 0; ; attempt++) {
    const slug = newShareSlug();
    try {
      const result = await (await getAuthPool()).request().input('owner',sql.UniqueIdentifier,owner)
        .input('label',sql.NVarChar(80),label).input('hash',sql.VarChar(100),hash).input('slug',sql.VarChar(8),slug)
        .input('screen',sql.VarChar(20),screen).input('salaId',sql.Int,room?.id ?? null).input('salaNombre',sql.NVarChar(60),room?.nombre.slice(0,60) ?? null).query(`
          INSERT dbo.dashboard_rankings_enlaces(creado_por,nombre,codigo_hash,codigo_expira_en,slug,sala_id,sala_nombre,pantalla)
          OUTPUT inserted.id,inserted.nombre,inserted.creado_en creadoEn,inserted.codigo_expira_en codigoExpiraEn,inserted.sala_id salaId,inserted.sala_nombre salaNombre
          SELECT @owner,@label,@hash,DATEADD(hour,24,SYSUTCDATETIME()),@slug,@salaId,@salaNombre,@screen FROM dbo.dashboard_usuarios u
          WHERE u.id=@owner AND ${ACTIVE_OWNER(screen)}`);
      const row = result.recordset[0];
      if (!row) throw noPermission(screen);
      return { ...row, url:shareUrl(slug), code:formatShareCode(code) };
    } catch (error) { if (!isDuplicateKey(error) || attempt >= 9) throw error; }
  }
}
// Cada pantalla solo se gestiona con su propio permiso: Rankings no revoca enlaces de Producción ni al revés.
export async function revokeRankingsShare(actor: string, id: string, screen: SharedScreen = 'rankings') {
  const result = await (await getAuthPool()).request().input('actor',sql.UniqueIdentifier,actor).input('id',sql.UniqueIdentifier,id)
    .input('screen',sql.VarChar(20),screen).query(`
    UPDATE dbo.dashboard_rankings_enlaces SET revocado_en=COALESCE(revocado_en,SYSUTCDATETIME())
    OUTPUT inserted.id WHERE id=@id AND pantalla=@screen AND ${ACTOR_ALLOWED(screen)}`);
  if (!result.recordset.length) throw new ApiError(404,'Enlace no encontrado.');
}
export async function generateRankingsShareCode(actor: string, id: string, screen: SharedScreen = 'rankings') {
  const code = newShareCode();
  const hash = await bcrypt.hash(code,12);
  const result = await (await getAuthPool()).request().input('actor',sql.UniqueIdentifier,actor)
    .input('id',sql.UniqueIdentifier,id).input('hash',sql.VarChar(100),hash).input('screen',sql.VarChar(20),screen).query(`
      UPDATE dbo.dashboard_rankings_enlaces SET codigo_hash=@hash,codigo_expira_en=DATEADD(hour,24,SYSUTCDATETIME())
      OUTPUT inserted.id,inserted.codigo_expira_en codigoExpiraEn
      WHERE id=@id AND pantalla=@screen AND revocado_en IS NULL AND ${ACTOR_ALLOWED(screen)}`);
  if (!result.recordset.length) throw new ApiError(404,'Enlace no encontrado.');
  return { code:formatShareCode(code),codigoExpiraEn:result.recordset[0].codigoExpiraEn };
}
export async function openRankingsDevice(slug: string, code: unknown): Promise<string> {
  const normalized = normalizeShareCode(code);
  if (!SHARE_SLUG.test(slug) || !normalized) throw denied();
  const pool = await getAuthPool();
  const result = await pool.request().input('slug',sql.VarChar(8),slug).query(`
    SELECT l.id,l.codigo_hash,l.revision FROM dbo.dashboard_rankings_enlaces l
    WHERE l.slug=@slug AND l.revocado_en IS NULL AND l.codigo_expira_en>SYSUTCDATETIME()`);
  const row = result.recordset[0];
  if (!row || !await bcrypt.compare(normalized,row.codigo_hash)) throw denied();
  const token = randomBytes(32).toString('base64url');
  // Revalida código y vencimiento al insertar; generar otro código no expulsa televisores ya autorizados.
  const inserted = await pool.request().input('id',sql.UniqueIdentifier,row.id).input('revision',sql.Int,row.revision)
    .input('codeHash',sql.VarChar(100),row.codigo_hash).input('hash',sql.Char(64),deviceHash(token)).query(`
      INSERT dbo.dashboard_rankings_dispositivos(token_hash,enlace_id,revision)
      OUTPUT inserted.enlace_id
      SELECT @hash,l.id,l.revision FROM dbo.dashboard_rankings_enlaces l
      WHERE l.id=@id AND l.revision=@revision AND l.codigo_hash=@codeHash AND l.codigo_expira_en>SYSUTCDATETIME() AND l.revocado_en IS NULL`);
  if (!inserted.recordset.length) throw denied();
  return token;
}
export type AuthorizedDevice = { pantalla?: SharedScreen; salaId: number | null; salaNombre: string | null };
/** Devuelve qué muestra el enlace (pantalla y sala; sala null = general) si el televisor está autorizado; si no, false. */
export async function authorizeRankingsDevice(slug: string, token: string): Promise<AuthorizedDevice | false> {
  if (!SHARE_SLUG.test(slug) || !DEVICE_TOKEN.test(token)) return false;
  const result = await (await getAuthPool()).request().input('slug',sql.VarChar(8),slug).input('hash',sql.Char(64),deviceHash(token)).query(`
    SELECT d.enlace_id,l.pantalla,l.sala_id salaId,l.sala_nombre salaNombre FROM dbo.dashboard_rankings_dispositivos d
    JOIN dbo.dashboard_rankings_enlaces l ON l.id=d.enlace_id AND l.revision=d.revision
    WHERE l.slug=@slug AND d.token_hash=@hash AND l.revocado_en IS NULL`);
  const row = result.recordset[0];
  return row ? { pantalla: row.pantalla === 'produccion' ? 'produccion' : 'rankings', salaId: row.salaId ?? null, salaNombre: row.salaNombre ?? null } : false;
}
export async function closeRankingsDevice(slug: string, token: string) {
  if (!SHARE_SLUG.test(slug) || !DEVICE_TOKEN.test(token)) return;
  await (await getAuthPool()).request().input('slug',sql.VarChar(8),slug).input('hash',sql.Char(64),deviceHash(token))
    .query(`DELETE d FROM dbo.dashboard_rankings_dispositivos d JOIN dbo.dashboard_rankings_enlaces l ON l.id=d.enlace_id
      WHERE l.slug=@slug AND d.token_hash=@hash`);
}

// Misma vista que ve el dashboard; `pantalla` indica al televisor qué tablero dibujar.
export async function getSharedRankingsSnapshot(device: AuthorizedDevice = { salaId: null, salaNombre: null }) {
  if (device.pantalla === 'produccion') return { pantalla: 'produccion' as const, produccion: projectProductionLive(await getProductionLive()) };
  const rankings = await getRankingsSnapshot(device.salaId === null ? null : { id: device.salaId, nombre: device.salaNombre ?? '' });
  return { pantalla: 'rankings' as const, ...rankings };
}

type ProductionLive = Awaited<ReturnType<typeof getProductionLive>>;
type Section<T> = { ok: true; data: T } | { ok: false; error: string };
const mapSection = <T, R>(value: Section<T>, project: (data: T) => R): Section<R> => value.ok ? { ok: true, data: project(value.data) } : { ok: false, error: value.error };
const roomStaff = (salas: { sala: string; personasActivas: number }[]) => salas.map(({ sala, personasActivas }) => ({ sala, personasActivas }));
/**
 * Proyección explícita de Producción en tiempo real para el televisor: solo los indicadores que dibuja la página
 * (libras, ritmos, personas por sala/máquina/IQF y meta). Sin pagos, empleados, turnos ni identificadores internos.
 */
export function projectProductionLive(live: ProductionLive) {
  return {
    actualizado: live.actualizado,
    descabezado: mapSection(live.descabezado, d => ({ dia: d.dia, actualizado: d.actualizado, librasColaDia: d.librasColaDia,
      librasEnterasSemana: d.librasEnterasSemana, librasEnterasMes: d.librasEnterasMes, librasPromedioPorHora: d.librasPromedioPorHora, salas: roomStaff(d.salas) })),
    clasificado: mapSection(live.clasificado, d => ({
      resumen: { librasClasificadasHoy: d.resumen.librasClasificadasHoy, librasClasificadasPorHora: d.resumen.librasClasificadasPorHora,
        librasClasificadasSemana: d.resumen.librasClasificadasSemana, librasClasificadasMes: d.resumen.librasClasificadasMes },
      maquinas: d.maquinas.map(({ maquina, libras, librasPorHora }) => ({ maquina, libras, librasPorHora })),
      personasPorMaquina: d.personasPorMaquina.map(({ numero, personas }) => ({ numero, personas })) })),
    pelado: mapSection(live.pelado, d => ({
      hoy: { total: d.hoy.total, horasTrabajadas: d.hoy.horasTrabajadas, librasPorHoraPromedio: d.hoy.librasPorHoraPromedio,
        ritmoUltimaHora: { libras: d.hoy.ritmoUltimaHora.libras },
        estilos: d.hoy.estilos.map(({ estilo, libras, librasPorHora }) => ({ estilo, libras, librasPorHora })) },
      metaDiaria: d.metaDiaria, salas: roomStaff(d.salas) })),
    iqf: mapSection(live.iqf, d => ({ lineas: d.lineas.map(({ linea, libras, librasPorHora }) => ({ linea, libras, librasPorHora })),
      personasPorIqf: d.personasPorIqf.map(({ numero, personas }) => ({ numero, personas })) })),
  };
}
