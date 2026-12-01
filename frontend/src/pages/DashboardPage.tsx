import { useEffect, useRef, useState } from 'react';
import { Box, Collapse, IconButton, Paper, Stack, Tooltip, Typography, useMediaQuery, useTheme } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import ChartWidget from '../components/charts/ChartWidget';
import NetProcessWidget from '../components/charts/NetProcessWidget';
import IqfLiveCounters from '../components/live/IqfLiveCounters';
import { dashboardWidgets } from '../config/dashboardConfig';
import GlobalFilters from '../components/filters/GlobalFilters';

const [, iqfDiario, iqfMensual] = dashboardWidgets;

const APP_BAR = 46;
const CONTAINER_PY = 20;   // py: 1.25 top + bottom
const STACK_GAPS = 24;      // dos espacios de spacing={1.5}
const GRID_ROW_GAP = 16;    // spacing={2}
const CARD_CHROME = 96;     // cardcontent padding + title block + margin

export default function DashboardPage({ userId, canOrderClients }: { userId: string; canOrderClients: boolean }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const filtersRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const netProcessRef = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState({ netas: 320, iqf: 240 });
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const calc = () => {
      const topH = topRef.current?.offsetHeight ?? 0;
      const filtersH = filtersRef.current?.offsetHeight ?? 0;
      const netProcessH = netProcessRef.current?.offsetHeight ?? 0;
      const availableForIqf =
        window.innerHeight -
        APP_BAR -
        CONTAINER_PY -
        filtersH -
        topH -
        STACK_GAPS -
        netProcessH -
        GRID_ROW_GAP;
      setHeights({
        netas: isMobile ? 340 : Math.max(220, Math.floor(window.innerHeight * 0.32)),
        iqf: isMobile ? 320 : Math.max(160, availableForIqf - CARD_CHROME),
      });
    };
    calc();
    window.addEventListener('resize', calc);
    const ro = new ResizeObserver(calc);
    if (filtersRef.current) ro.observe(filtersRef.current);
    if (topRef.current) ro.observe(topRef.current);
    if (netProcessRef.current) ro.observe(netProcessRef.current);
    return () => {
      window.removeEventListener('resize', calc);
      ro.disconnect();
    };
  }, [isMobile]);

  return (
    <Stack
      spacing={1.5}
      sx={{
        height: '100%',
        minHeight: 0,
        overflowY: 'auto',
      overflowX: 'hidden',
      }}
    >
      <Paper
        ref={filtersRef}
        elevation={0}
        sx={{
          px: { xs: 1.5, sm: 1.75 },
          py: 1.25,
          border: 1,
          borderColor: 'divider',
          flexShrink: 0,
          overflow: 'hidden',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 32, gap: 1 }}>
          <Box
            sx={{
              width: 30,
              height: 30,
              display: 'grid',
              placeItems: 'center',
              borderRadius: 1,
              bgcolor: 'rgba(22, 74, 139, 0.08)',
              color: 'primary.main',
            }}
          >
            <TuneOutlinedIcon sx={{ fontSize: 18 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" color="text.primary" fontWeight={800}>
              Filtros del dashboard
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
              Ajusta el período y turno de los reportes
            </Typography>
          </Box>
          <Tooltip title={filtersOpen ? 'Ocultar filtros' : 'Mostrar filtros'}>
            <IconButton
              size="small"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-label={filtersOpen ? 'Ocultar filtros' : 'Mostrar filtros'}
              aria-expanded={filtersOpen}
              sx={{ color: 'text.secondary' }}
            >
              {filtersOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            </IconButton>
          </Tooltip>
        </Box>
        <Collapse in={filtersOpen}>
          <Box sx={{ pt: 1.25 }}>
            <GlobalFilters />
          </Box>
        </Collapse>
      </Paper>

      <div ref={topRef} style={{ flexShrink: 0 }}>
        <IqfLiveCounters />
      </div>

      <Box
        sx={{
          flexShrink: 0,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
          gridTemplateRows: 'auto auto',
          gap: { xs: 1.5, md: 2 },
          pb: { xs: 1.5, md: 0 },
          overflow: 'visible',
        }}
      >
        <Box
          ref={netProcessRef}
          sx={{ gridColumn: '1 / -1', minWidth: 0 }}
        >
          <NetProcessWidget height={heights.netas} userId={userId} canOrderClients={canOrderClients} />
        </Box>
        <Box
          sx={{
            minWidth: 0,
            minHeight: { xs: 'auto', md: 0 },
            height: { xs: 'auto', md: heights.iqf + CARD_CHROME },
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <ChartWidget config={{ ...iqfDiario, height: heights.iqf }} workedHours="dia" />
        </Box>
        <Box
          sx={{
            minWidth: 0,
            minHeight: { xs: 'auto', md: 0 },
            height: { xs: 'auto', md: heights.iqf + CARD_CHROME },
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <ChartWidget config={{ ...iqfMensual, height: heights.iqf }} workedHours="mes" />
        </Box>
      </Box>
    </Stack>
  );
}
