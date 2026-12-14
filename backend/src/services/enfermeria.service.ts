import axios from 'axios';
import { env } from '../config/env';
import { ApiError } from '../middleware/errorHandler';

export function enfermeriaFilters(query: Record<string, unknown>): Record<string, string> {
  const filters: Record<string, string> = {};
  for (const key of ['preset', 'desde', 'hasta', 'departamento', 'genero']) {
    const value = query[key];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || value.length > 200) throw new ApiError(400, `Filtro ${key} no válido.`);
    filters[key] = value;
  }
  filters.preset ??= 'mes';
  if (filters.preset !== 'custom') { delete filters.desde; delete filters.hasta; }
  else {
    for (const key of ['desde', 'hasta']) {
      const value = filters[key];
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new ApiError(400, 'Selecciona ambas fechas válidas.');
    }
    if (filters.desde > filters.hasta) throw new ApiError(400, 'Desde no puede ser posterior a Hasta.');
  }
  return filters;
}

export async function getEnfermeriaDashboard(filters: Record<string, string>) {
  if (!env.ENFERMERIA_API_KEY) throw new ApiError(503, 'La conexión de Enfermería no está configurada. Contacta al administrador.');
  try {
    const response = await axios.get('https://sso.esfseafood.com/api/enfermeria/dashboard', {
      headers: { Authorization: `Bearer ${env.ENFERMERIA_API_KEY}`, Accept: 'application/json' },
      params: filters, timeout: 30_000, maxRedirects: 0, maxContentLength: 5 * 1024 * 1024,
    });
    const d = response.data;
    if (!d || typeof d.hayDatos !== 'boolean' || !d.filtros || !d.opciones || !d.indicadores || !d.graficas) throw new ApiError(502, 'La fuente de Enfermería devolvió datos con formato no válido.');
    return d;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Do not log Axios errors: they include the bearer credential and health data.
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      if (status === 400) {
        const message = error.response?.data?.error;
        throw new ApiError(400, typeof message === 'string' ? message : 'Revisa los filtros seleccionados.');
      }
      if (status === 401 || status === 403) throw new ApiError(502, 'La fuente rechazó el acceso. El administrador debe revisar la clave de Enfermería.');
      if (status === 503) throw new ApiError(503, 'La API de Enfermería no está habilitada. Avisa al administrador de SSO.');
    }
    throw new ApiError(502, 'No se pudieron cargar los datos');
  }
}
