import { useEffect, useState } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import type { Ranking } from '../../pages/RankingsPage';
import type { PeladoSalaRow } from '../../types';

/**
 * Vista de televisor de la pantalla compartida de Rankings: tres columnas tipo marcador
 * (Pelado, Descabezado, Salas) con podio y barras comparativas.
 * Las medidas usan vh/vw para que todo quepa sin desplazamiento en cualquier televisor 16:9;
 * en pantallas angostas se apila y permite desplazarse.
 */
export type TvRoom = Pick<PeladoSalaRow, 'sala' | 'tallaMasPelada' | 'tallasHoy' | 'personasActivas' | 'librasPeladasHoy' | 'librasPorHora' | 'horasTrabajadas'>;
interface Props {
  pelado: Ranking;
  descabezado: Ranking;
  rooms: TvRoom[];
  updatedAt: number;
  stale: boolean;
  /** Solo en el televisor: bloquea la pantalla. */
  onLock?: () => void;
  lockDisabled?: boolean;
  /** Dentro del dashboard: ocupa el contenedor en vez de la pantalla completa. */
  embedded?: boolean;
  /** Botones extra en la barra superior (p. ej. Compartir pantalla). */
  actions?: React.ReactNode;
  loadingRankings?: boolean;
  loadingRooms?: boolean;
}

const TZ = 'America/Tegucigalpa';
const INK = '#0f2440';
const MUTED = '#64748b';
const NAVY = '#0c2b52';
const MEDALS = [
  { color: '#f2b200', soft: '#fff6d6', label: 'Oro' },
  { color: '#94a3b8', soft: '#eef2f6', label: 'Plata' },
  { color: '#d9783b', soft: '#fdebdf', label: 'Bronce' },
];
const PROCESSES = [
  { key: 'pelado', title: 'Pelado', accent: '#0ea5e9', deep: '#0369a1' },
  { key: 'descabezado', title: 'Descabezado', accent: '#8b5cf6', deep: '#6d28d9' },
] as const;
const ROOMS_ACCENT = { accent: '#10b981', deep: '#047857' };

const lbs = (value: number) => Math.round(value).toLocaleString('es-HN');
const dec = (value: number) => value.toLocaleString('es-HN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const roomPerformance = (room: TvRoom) => room.personasActivas > 0 ? room.librasPorHora / room.personasActivas : 0;
const roomNumber = (name: string) => Number(name.replace(/\D/g, '')) || 0;
const talla = (value: string | null) => value?.replace(/(\d)\s*[-–—/]\s*(?=\d)/g, '$1/') || '—';
// --u es calc(var(--u) * 1) en el televisor (pantalla completa) y 1cqh dentro del dashboard (alto del contenedor).
const fs = (vh: number, min: number) => `max(${min}px, calc(var(--u) * ${vh}))`;
const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
const CONNECTORS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y']);
/** «SILBIA MARGARITA LOPEZ HERNANDEZ» → «Silbia Lopez»: nombre y primer apellido, legible a distancia. */
function shortName(full: string) {
  const words = full.trim().toUpperCase().split(/\s+/).filter(word => word && !CONNECTORS.has(word));
  if (words.length <= 2) return words.map(title).join(' ');
  return `${title(words[0])} ${title(words[words.length >= 4 ? 2 : words.length - 1])}`;
}
/** Nombre completo en formato título: «SILBIA MARGARITA LOPEZ» → «Silbia Margarita Lopez». */
const fullName = (full: string) => full.trim().split(/\s+/).map(word => CONNECTORS.has(word.toUpperCase()) ? word.toLowerCase() : title(word)).join(' ');
const initials = (full: string) => shortName(full).split(' ').map(word => word.charAt(0)).join('').slice(0, 2);
const roomLabel = (name: string) => name.split(/\s+/).map(word => /\d/.test(word) ? word : title(word)).join(' ');

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 15_000); return () => window.clearInterval(id); }, []);
  return now;
}

export default function RankingsTvBoard({ pelado, descabezado, rooms, updatedAt, stale, onLock, lockDisabled, embedded = false, actions, loadingRankings = false, loadingRooms = false }: Props) {
  const now = useClock();
  const rankings = { pelado, descabezado };
  const sortedRooms = [...rooms].sort((a, b) => roomPerformance(b) - roomPerformance(a) || roomNumber(a.sala) - roomNumber(b.sala));
  const date = now.toLocaleDateString('es-HN', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  return <Box sx={{
    ...(embedded
      ? { '--u': '1cqh', '--uw': '1cqw', containerType: 'size', height: '100%', minHeight: { xs: 900, md: 0 }, borderRadius: 3, overflow: 'hidden' }
      : { '--u': '1vh', '--uw': '1vw', minHeight: '100dvh', height: { md: '100dvh' }, overflow: { xs: 'auto', md: 'hidden' } }),
    bgcolor: '#e9eef5', color: INK,
    display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', fontVariantNumeric: 'tabular-nums',
  }}>
    {/* Barra superior */}
    <Box sx={{
      display: 'flex', alignItems: 'center', gap: 'calc(var(--uw) * 1.4)', px: 'calc(var(--uw) * 2)', py: 'calc(var(--u) * 1.6)', color: '#fff',
      background: `linear-gradient(100deg, ${NAVY} 0%, #164a8b 60%, #1e63b5 100%)`, boxShadow: '0 calc(var(--u) * .6) calc(var(--u) * 2) rgba(12,43,82,.25)',
    }}>
      <Box component="img" src="/images/logo-esf.png" alt="" sx={{ height: fs(6.2, 36), borderRadius: 'calc(var(--u) * 1.2)', bgcolor: '#fff', p: 'calc(var(--u) * .5)' }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ fontSize: fs(4.4, 22), fontWeight: 900, letterSpacing: '-.02em', lineHeight: 1 }}>Rankings de producción</Box>
        <Box sx={{ fontSize: fs(2.1, 13), opacity: .8, mt: 'calc(var(--u) * .6)' }}>{date.charAt(0).toUpperCase() + date.slice(1)}</Box>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 'calc(var(--uw) * .7)', px: 'calc(var(--uw) * 1.2)', py: 'calc(var(--u) * .9)', borderRadius: 99, bgcolor: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.22)' }}>
        <Box sx={{ width: fs(1.4, 9), height: fs(1.4, 9), borderRadius: '50%', bgcolor: stale ? '#fbbf24' : '#4ade80',
          animation: stale ? 'none' : 'tvPulse 2s ease-in-out infinite',
          '@keyframes tvPulse': { '0%,100%': { boxShadow: '0 0 0 0 rgba(74,222,128,.7)' }, '50%': { boxShadow: '0 0 0 calc(var(--u) * .9) rgba(74,222,128,0)' } },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' } }} />
        <Box sx={{ fontSize: fs(2, 12), fontWeight: 800, letterSpacing: '.1em' }}>{stale ? 'SIN CONEXIÓN' : 'EN VIVO'}</Box>
      </Box>
      <Box sx={{ textAlign: 'right', display: { xs: 'none', sm: 'block' } }}>
        <Box sx={{ fontSize: fs(5.4, 26), fontWeight: 900, lineHeight: 1, letterSpacing: '-.02em' }}>
          {now.toLocaleTimeString('es-HN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}
        </Box>
        <Box sx={{ fontSize: fs(1.7, 11), opacity: .75, mt: 'calc(var(--u) * .4)' }}>
          Actualizado {new Date(updatedAt).toLocaleTimeString('es-HN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}
        </Box>
      </Box>
      {actions}
      {onLock && <Tooltip title="Bloquear pantalla (pedirá un código nuevo)">
        <span><IconButton aria-label="Bloquear pantalla" size="small" disabled={lockDisabled} onClick={onLock} sx={{ color: 'rgba(255,255,255,.3)', '&:hover': { color: '#fff' } }}><LockOutlinedIcon fontSize="small" /></IconButton></span>
      </Tooltip>}
    </Box>

    <Box sx={{ minHeight: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 'calc(var(--uw) * 1.3)', p: 'calc(var(--u) * 2) calc(var(--uw) * 1.6)' }}>
      {PROCESSES.map(process => <Leaderboard key={process.key} title={process.title} accent={process.accent} deep={process.deep} ranking={rankings[process.key]} loading={loadingRankings} />)}
      <RoomsBoard rooms={sortedRooms} loading={loadingRooms} />
    </Box>
  </Box>;
}

function Panel({ title: heading, subtitle, accent, children }: { title: string; subtitle: string; accent: string; children: React.ReactNode }) {
  return <Box sx={{ minWidth: 0, minHeight: { xs: 560, md: 0 }, display: 'flex', flexDirection: 'column', bgcolor: '#fff', borderRadius: 'calc(var(--u) * 2)', overflow: 'hidden',
    boxShadow: '0 calc(var(--u) * .4) calc(var(--u) * 1) rgba(15,36,64,.05), 0 calc(var(--u) * 1.6) calc(var(--u) * 4) rgba(15,36,64,.08)', borderTop: `calc(var(--u) * .7) solid ${accent}` }}>
    <Box sx={{ px: 'calc(var(--uw) * 1.4)', pt: 'calc(var(--u) * 1.6)', pb: 'calc(var(--u) * 1)' }}>
      <Box sx={{ fontSize: fs(3.6, 20), fontWeight: 900, letterSpacing: '-.02em', lineHeight: 1 }}>{heading}</Box>
      <Box sx={{ fontSize: fs(1.8, 11), color: MUTED, fontWeight: 600, mt: 'calc(var(--u) * .6)' }}>{subtitle}</Box>
    </Box>
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>{children}</Box>
  </Box>;
}

const Empty = ({ text }: { text: string }) => <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', color: MUTED, fontSize: fs(2.6, 15), fontWeight: 600 }}>{text}</Box>;

function Leaderboard({ title: heading, accent, deep, ranking, loading }: { title: string; accent: string; deep: string; ranking: Ranking; loading: boolean }) {
  const employees = ranking.employees.slice(0, 10);
  const top = employees[0]?.pounds ?? 0;
  const rest = employees.slice(3);
  // Orden visual del podio: 2° · 1° · 3°.
  const podium = [1, 0, 2].map(index => employees[index] ? { employee: employees[index], index } : null);
  const heights = ['calc(var(--u) * 10.5)', 'calc(var(--u) * 7.5)', 'calc(var(--u) * 5.5)'];
  return <Panel title={heading} subtitle={loading ? 'Top 10 de hoy' : `Top 10 de hoy · ${ranking.totalEmployees.toLocaleString('es-HN')} empleados con libras`} accent={accent}>
    {loading ? <Empty text="Cargando…" /> : !employees.length ? <Empty text="Sin libras registradas hoy" /> : <>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', alignItems: 'end', gap: 'calc(var(--uw) * .6)', px: 'calc(var(--uw) * 1.2)', pt: 'calc(var(--u) * .6)' }}>
        {podium.map((slot, column) => !slot ? <Box key={column} /> : <Box key={slot.employee.position} sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          <Box sx={{ width: fs(slot.index === 0 ? 8 : 6.4, 38), height: fs(slot.index === 0 ? 8 : 6.4, 38), borderRadius: '50%', display: 'grid', placeItems: 'center',
            fontWeight: 900, fontSize: fs(slot.index === 0 ? 3 : 2.4, 14), color: deep, bgcolor: MEDALS[slot.index].soft,
            border: `calc(var(--u) * .45) solid ${MEDALS[slot.index].color}`, boxShadow: slot.index === 0 ? `0 0 0 calc(var(--u) * .7) ${MEDALS[0].color}22` : 'none' }}>
            {initials(slot.employee.name)}
          </Box>
          <Box title={slot.employee.name} sx={{ mt: 'calc(var(--u) * .8)', width: '100%', fontSize: fs(slot.index === 0 ? 2.1 : 1.95, 11), fontWeight: 800, lineHeight: 1.12, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>
            {fullName(slot.employee.name)}
          </Box>
          <Box sx={{ fontSize: fs(slot.index === 0 ? 4 : 3.2, 18), fontWeight: 900, color: deep, lineHeight: 1.1, letterSpacing: '-.02em' }}>
            {lbs(slot.employee.pounds)}<Box component="span" sx={{ fontSize: '.45em', color: MUTED, fontWeight: 700, ml: '.3em' }}>lbs</Box>
          </Box>
          <Box aria-label={`${slot.index + 1}° lugar, ${MEDALS[slot.index].label}`} sx={{ mt: 'calc(var(--u) * .8)', width: '100%', height: heights[slot.index], borderRadius: 'calc(var(--u) * 1.2) calc(var(--u) * 1.2) 0 0',
            background: `linear-gradient(180deg, ${MEDALS[slot.index].color}, ${MEDALS[slot.index].color}cc)`, display: 'grid', placeItems: 'start center', pt: 'calc(var(--u) * 1)',
            color: '#fff', fontWeight: 900, fontSize: fs(slot.index === 0 ? 5 : 4, 22), textShadow: '0 calc(var(--u) * .2) calc(var(--u) * .6) rgba(0,0,0,.18)' }}>
            {slot.index + 1}
          </Box>
        </Box>)}
      </Box>
      <Box sx={{ height: 'calc(var(--u) * .35)', mx: 'calc(var(--uw) * 1.2)', bgcolor: '#e2e8f0', borderRadius: 9 }} />
      <Box sx={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'repeat(7, minmax(0, 1fr))', px: 'calc(var(--uw) * 1.2)', py: 'calc(var(--u) * .8)' }}>
        {rest.map(employee => <Box key={employee.position} sx={{ minHeight: 0, display: 'flex', alignItems: 'center', gap: 'calc(var(--uw) * .9)', borderBottom: '1px solid #eef2f7', '&:last-of-type': { borderBottom: 0 } }}>
          <Box sx={{ flexShrink: 0, width: fs(3.4, 22), fontSize: fs(2.4, 14), fontWeight: 900, color: '#94a3b8', textAlign: 'center' }}>{employee.position}</Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box title={employee.name} sx={{ fontSize: fs(2.1, 13), fontWeight: 700, lineHeight: 1.12, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{fullName(employee.name)}</Box>
            <Box sx={{ mt: 'calc(var(--u) * .5)', height: 'calc(var(--u) * .75)', borderRadius: 9, bgcolor: `${accent}1f`, overflow: 'hidden' }}>
              <Box sx={{ width: `${top ? Math.max(4, employee.pounds / top * 100) : 0}%`, height: '100%', borderRadius: 9, bgcolor: accent, transition: 'width .8s ease' }} />
            </Box>
          </Box>
          <Box sx={{ flexShrink: 0, minWidth: 'calc(var(--uw) * 5.5)', textAlign: 'right', fontSize: fs(2.8, 16), fontWeight: 900 }}>{lbs(employee.pounds)}</Box>
        </Box>)}
      </Box>
    </>}
  </Panel>;
}

function RoomsBoard({ rooms, loading }: { rooms: TvRoom[]; loading: boolean }) {
  const best = rooms[0] ? roomPerformance(rooms[0]) : 0;
  const scale = rooms.length <= 5 ? 1.2 : rooms.length <= 7 ? 1 : rooms.length <= 9 ? .85 : .72;
  return <Panel title="Salas" subtitle="Libras por hora por persona · hoy" accent={ROOMS_ACCENT.accent}>
    {loading ? <Empty text="Cargando…" /> : !rooms.length ? <Empty text="Sin actividad de pelado hoy" /> :
      <Box sx={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: `repeat(${Math.max(rooms.length, 5)}, minmax(0, 1fr))`, gap: `calc(var(--u) * ${.8 * scale})`, px: 'calc(var(--uw) * 1.2)', pt: 'calc(var(--u) * .4)', pb: 'calc(var(--u) * 1.4)' }}>
        {rooms.map((room, index) => {
          const value = roomPerformance(room);
          const leader = index === 0 && best > 0;
          return <Box key={room.sala} sx={{ minHeight: 0, display: 'flex', alignItems: 'center', gap: 'calc(var(--uw) * .9)', px: 'calc(var(--uw) * .9)', borderRadius: 'calc(var(--u) * 1.4)',
            bgcolor: leader ? '#ecfdf5' : '#f6f8fb', border: `1px solid ${leader ? '#a7f3d0' : 'transparent'}` }}>
            <Box sx={{ flexShrink: 0, width: fs(4.6 * scale, 24), height: fs(4.6 * scale, 24), borderRadius: '50%', display: 'grid', placeItems: 'center',
              fontSize: fs(2.2 * scale, 12), fontWeight: 900, color: leader ? '#fff' : ROOMS_ACCENT.deep, bgcolor: leader ? ROOMS_ACCENT.accent : '#dcfce7' }}>
              {leader ? '🏆' : index + 1}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 'calc(var(--uw) * .6)', minWidth: 0 }}>
                <Box sx={{ fontSize: fs(2.6 * scale, 13), fontWeight: 900, whiteSpace: 'nowrap', lineHeight: 1.1 }}>{roomLabel(room.sala)}</Box>
                {room.tallaMasPelada && <Box title="Talla más pelada hoy" sx={{ flexShrink: 0, px: 'calc(var(--uw) * .5)', py: 'calc(var(--u) * .15)', borderRadius: 9, bgcolor: '#e0f2fe', color: '#075985',
                  fontSize: fs(1.6 * Math.min(scale, 1.1), 9), fontWeight: 800, whiteSpace: 'nowrap' }}>Talla {talla(room.tallaMasPelada)}</Box>}
              </Box>
              <Box sx={{ my: `calc(var(--u) * ${.5 * scale})`, height: `calc(var(--u) * ${.8 * scale})`, borderRadius: 9, bgcolor: '#d1fae5', overflow: 'hidden' }}>
                <Box sx={{ width: `${best ? Math.max(4, value / best * 100) : 0}%`, height: '100%', borderRadius: 9, bgcolor: ROOMS_ACCENT.accent, transition: 'width .8s ease' }} />
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 'calc(var(--uw) * .5)', minWidth: 0, whiteSpace: 'nowrap', lineHeight: 1 }}>
                <Box sx={{ fontSize: fs(3 * Math.min(scale, 1.1), 15), fontWeight: 900, color: INK, letterSpacing: '-.01em' }}>{lbs(room.librasPeladasHoy)}</Box>
                <Box sx={{ fontSize: fs(1.7 * Math.min(scale, 1), 10), color: MUTED, fontWeight: 700 }}>lbs hoy</Box>
                <Box sx={{ fontSize: fs(1.7 * Math.min(scale, 1), 10), color: MUTED, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>· {room.personasActivas} personas</Box>
              </Box>
            </Box>
            <Box sx={{ flexShrink: 0, textAlign: 'right', minWidth: 'calc(var(--uw) * 4.5)' }}>
              <Box sx={{ fontSize: fs(3.8 * scale, 17), fontWeight: 900, lineHeight: 1, color: leader ? ROOMS_ACCENT.deep : INK, letterSpacing: '-.02em' }}>{room.personasActivas > 0 ? dec(value) : '—'}</Box>
              <Box sx={{ fontSize: fs(1.5 * Math.min(scale, 1), 9), color: MUTED, fontWeight: 700, mt: 'calc(var(--u) * .3)' }}>lbs/h por pers.</Box>
            </Box>
          </Box>;
        })}
      </Box>}
  </Panel>;
}
