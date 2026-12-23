import { useEffect, useState } from 'react';
import { Box, CircularProgress, Stack, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import DashboardLayout, { DashboardView } from './components/layout/DashboardLayout';
import DashboardPage from './pages/DashboardPage';
import PeladoPage from './pages/PeladoPage';
import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import UsersPage from './pages/UsersPage';
import PurchaseOrderSummary from './pages/PurchaseOrderSummary';
import PurchaseOrdersPage from './pages/PurchaseOrdersPage';
import PreloadPage from './pages/PreloadPage';
import InventoryPage from './pages/InventoryPage';
import InventoryPtPage from './pages/InventoryPtPage';
import FreshInventoryPage from './pages/FreshInventoryPage';
import CompraMpGerenciaPage from './pages/CompraMpGerenciaPage';
import CompraMateriaPrimaPage from './pages/CompraMateriaPrimaPage';
import RecepcionPage from './pages/RecepcionPage';
import DescabezadoPage from './pages/DescabezadoPage';
import ClasificadoPage from './pages/ClasificadoPage';
import ExportacionesPage from './pages/ExportacionesPage';
import PowerBIPage from './pages/PowerBIPage';
import EnfermeriaPage from './pages/EnfermeriaPage';
import PrestamosPage from './pages/PrestamosPage';
import RankingsPage from './pages/RankingsPage';
import ExecutiveReportsPage from './pages/ExecutiveReportsPage';
import ProcessSummaryPage from './pages/ProcessSummaryPage';
import ProductionStaffPage from './pages/ProductionStaffPage';
import RendimientosPage from './pages/RendimientosPage';
import ProduccionTiempoRealPage from './pages/ProduccionTiempoRealPage';
import { FiltersProvider } from './context/FiltersContext';
import { apiClient } from './api/client';
import { AuthUser, normalizeAuthUser } from './types/auth';
import { Permiso, tienePermiso } from './config/permissions';

const PERMISO_POR_VISTA: Record<DashboardView, Permiso> = {
  'compra-materia-prima': 'compra_materia_prima',
  'compra-mp-gerencia': 'compra_mp_gerencia',
  recepcion: 'recepcion',
  'produccion-tiempo-real': 'produccion_tiempo_real',
  descabezado: 'descabezado',
  clasificado: 'clasificado',
  dashboard: 'iqf',
  pelado: 'pelado',
  exportaciones: 'exportaciones',
  users: 'usuarios',
  inventory: 'inventario',
  'inventario-pt': 'inventario_pt',
  carga: 'cargas',
  'ordenes-compra': 'ordenes_compra',
  'resumen-ordenes-compra': 'resumen_ordenes_compra',
  'inventario-fresco': 'inventario_fresco',
  prestamos: 'prestamos',
  enfermeria: 'enfermeria',
  rendimientos: 'rendimientos',
  'resumen-procesos': 'resumen_procesos',
  'reportes-ejecutivos': 'reportes_ejecutivos',
  personal: 'personal',
  rankings: 'rankings',
  'power-bi': 'power_bi',
};

const VIEW_ORDER: DashboardView[] = [
  'compra-materia-prima',
  'compra-mp-gerencia',
  'recepcion',
  'descabezado',
  'clasificado',
  'pelado',
  'dashboard',
  'exportaciones',
  'inventory',
  'inventario-pt',
  'carga',
  'ordenes-compra',
  'resumen-ordenes-compra',
  'inventario-fresco',
  'prestamos',
  'enfermeria',
  'rendimientos',
  'resumen-procesos',
  'produccion-tiempo-real',
  'reportes-ejecutivos',
  'personal',
  'rankings',
  'power-bi',
  'users',
];

function canAccessView(user: AuthUser, view: DashboardView): boolean {
  return tienePermiso(user, PERMISO_POR_VISTA[view]);
}

const VIEW_STORAGE_KEY = 'dashboard-current-view';

function readStoredView(): DashboardView | null {
  try {
    const stored = localStorage.getItem(VIEW_STORAGE_KEY);
    const value = stored === 'precarga' ? 'carga' : stored;
    return VIEW_ORDER.includes(value as DashboardView) ? value as DashboardView : null;
  } catch {
    return null;
  }
}

function persistView(view: DashboardView | null): void {
  try {
    if (view) localStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    // localStorage puede no estar disponible (modo privado, cuota llena); no es crítico.
  }
}

/** Primera vista a la que el usuario tiene acceso, en orden de prioridad. */
function defaultView(user: AuthUser): DashboardView | null {
  return VIEW_ORDER.find((view) => canAccessView(user, view)) ?? null;
}

/** Vista guardada de la sesión anterior si el usuario todavía tiene acceso; si no, la primera disponible. */
function resolveView(user: AuthUser): DashboardView | null {
  const stored = readStoredView();
  if (stored && canAccessView(user, stored)) return stored;
  return defaultView(user);
}

function SinAcceso() {
  return (
    <Stack sx={{ height: '100%' }} alignItems="center" justifyContent="center" spacing={1.5}>
      <LockOutlinedIcon sx={{ fontSize: 40, color: 'text.disabled' }} />
      <Typography variant="h6" fontWeight={800}>Sin acceso</Typography>
      <Typography color="text.secondary" sx={{ maxWidth: 360, textAlign: 'center' }}>
        Tu usuario no tiene permisos asignados a ninguna sección. Contacta a un administrador.
      </Typography>
    </Stack>
  );
}

export default function App() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [currentView, setCurrentView] = useState<DashboardView | null>(null);

  useEffect(() => {
    apiClient.get<{ authenticated: boolean; user: AuthUser | null }>('/auth/status')
      .then(({ data }) => {
        const user = data.user ? normalizeAuthUser(data.user) : null;
        setAuthenticated(data.authenticated);
        setUser(user);
        if (user) setCurrentView(resolveView(user));
      })
      .catch(() => setAuthenticated(false));
  }, []);

  const logout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      setAuthenticated(false);
      setUser(null);
    }
  };

  if (authenticated === null) {
    return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>;
  }
  if (!authenticated || !user) return <LoginPage onLogin={(loggedUser) => {
    const normalized = normalizeAuthUser(loggedUser);
    setUser(normalized);
    setAuthenticated(true);
    setCurrentView(resolveView(normalized));
  }} />;
  if (user.debeCambiarPassword) {
    return <ChangePasswordPage onLogout={logout} onChanged={() => setUser({ ...user, debeCambiarPassword: false })} />;
  }

  const view = currentView && canAccessView(user, currentView) ? currentView : defaultView(user);

  return (
    <FiltersProvider view={view} userId={user.id}>
      <DashboardLayout
        onLogout={logout}
        user={user}
        currentView={view}
        onViewChange={(next) => {
          setCurrentView(next);
          persistView(next);
        }}
      >
        {view === 'compra-mp-gerencia' ? (
          <CompraMpGerenciaPage userId={user.id} />
        ) : view === 'compra-materia-prima' ? (
          <CompraMateriaPrimaPage userId={user.id} />
        ) : view === 'recepcion' ? (
          <RecepcionPage />
        ) : view === 'produccion-tiempo-real' ? (
          <ProduccionTiempoRealPage canAssignLines={tienePermiso(user, 'asignar_lineas_produccion')} canShare={tienePermiso(user, 'generar_codigos_produccion')} userId={user.id} />
        ) : view === 'descabezado' ? (
          <DescabezadoPage />
        ) : view === 'clasificado' ? (
          <ClasificadoPage user={user} />
        ) : view === 'exportaciones' ? (
          <ExportacionesPage userId={user.id} />
        ) : view === 'inventario-fresco' ? (
          <FreshInventoryPage />
        ) : view === 'inventory' ? (
          <InventoryPage canRequestLoad={tienePermiso(user, 'cargas')} userId={user.id} onPreload={() => { setCurrentView('carga'); persistView('carga'); }} />
        ) : view === 'inventario-pt' ? (
          <InventoryPtPage userId={user.id} canCategorize={tienePermiso(user, 'categorizar_clientes_pt')} canOrderStyles={tienePermiso(user, 'ordenar_estilos_inventario')} />
        ) : view === 'carga' ? (
          <PreloadPage canViewInventory={tienePermiso(user, 'inventario')} userId={user.id} onInventory={() => { setCurrentView('inventory'); persistView('inventory'); }} />
        ) : view === 'ordenes-compra' ? (
          <PurchaseOrdersPage userId={user.id} />
        ) : view === 'resumen-ordenes-compra' ? (
          <PurchaseOrderSummary userId={user.id} />
        ) : view === 'enfermeria' ? (
          <EnfermeriaPage />
        ) : view === 'prestamos' ? (
          <PrestamosPage />
        ) : view === 'rankings' ? (
          <RankingsPage userId={user.id} canShare={tienePermiso(user, 'generar_codigos_rankings')} canSetGoals={tienePermiso(user, 'definir_metas_rankings')} />
        ) : view === 'reportes-ejecutivos' ? (
          <ExecutiveReportsPage userId={user.id} />
        ) : view === 'resumen-procesos' ? (
          <ProcessSummaryPage userId={user.id} />
        ) : view === 'personal' ? (
          <ProductionStaffPage userId={user.id} />
        ) : view === 'rendimientos' ? (
          <RendimientosPage userId={user.id} />
        ) : view === 'power-bi' ? (
          <PowerBIPage />
        ) : view === 'users' ? (
          <UsersPage
            currentUserId={user.id}
            onCurrentUserUpdated={(updatedUser) => {
              setUser(updatedUser);
              setCurrentView(resolveView(updatedUser));
            }}
          />
        ) : view === 'pelado' ? (
          <PeladoPage userId={user.id} canEditGoal={tienePermiso(user, 'definir_meta_pelado')} />
        ) : view === 'dashboard' ? (
          <DashboardPage userId={user.id} canOrderClients={tienePermiso(user, 'ordenar_clientes_iqf')} />
        ) : (
          <SinAcceso />
        )}
      </DashboardLayout>
    </FiltersProvider>
  );
}
