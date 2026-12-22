import dotenv from 'dotenv';

dotenv.config();

function numberFromEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} debe ser un entero entre ${min} y ${max}.`);
  }
  return value;
}

function booleanFromEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new Error(`${name} debe ser true o false.`);
}

function clockFromEnv(name: string, fallback: string): string {
  const value = process.env[name] || fallback;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error(`${name} debe tener formato HH:mm.`);
  return value;
}

export const env = {
  RANKINGS_SHARE_ORIGIN: process.env.RANKINGS_SHARE_ORIGIN?.trim() ?? '',
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: numberFromEnv('PORT', 3002, 1, 65535),
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? '',
  API_KEY: process.env.API_KEY ?? '',
  ENFERMERIA_API_KEY: process.env.ENFERMERIA_API_KEY?.trim() ?? '',
  COMPRA_MP_API_URL: process.env.COMPRA_MP_API_URL?.trim() || 'https://erp.esfseafood.com/api/externo/compra-mp',
  API_KEY_GERENCIA_AI: process.env.API_KEY_GERENCIA_AI?.trim() ?? '',
  PURCHASE_ORDERS_API_URL: process.env.PURCHASE_ORDERS_API_URL?.trim() ?? '',
  PURCHASE_ORDERS_API_KEY: process.env.PURCHASE_ORDERS_API_KEY?.trim() ?? '',
  LOGIN_PASSWORD: process.env.LOGIN_PASSWORD ?? '',
  SESSION_SECRET: process.env.SESSION_SECRET ?? '',
  SESSION_HOURS: numberFromEnv('SESSION_HOURS', 12, 1, 168),
  COOKIE_SECURE: (process.env.COOKIE_SECURE ?? 'false') === 'true',
  DB_SERVER: process.env.DB_SERVER ?? 'localhost',
  DB_PORT: numberFromEnv('DB_PORT', 1433, 1, 65535),
  DB_DATABASE: process.env.DB_DATABASE ?? '',
  DB_USER: process.env.DB_USER ?? '',
  DB_PASSWORD: process.env.DB_PASSWORD ?? '',
  DB_ENCRYPT: (process.env.DB_ENCRYPT ?? 'false') === 'true',
  DB_TRUST_SERVER_CERTIFICATE:
    (process.env.DB_TRUST_SERVER_CERTIFICATE ?? 'true') === 'true',
  AUTH_DB_SERVER: process.env.AUTH_DB_SERVER ?? process.env.DB_SERVER ?? 'localhost',
  AUTH_DB_PORT: numberFromEnv(
    'AUTH_DB_PORT',
    numberFromEnv('DB_PORT', 1433, 1, 65535),
    1,
    65535,
  ),
  AUTH_DB_DATABASE: process.env.AUTH_DB_DATABASE ?? 'DashboardGerencialAuth',
  AUTH_DB_USER: process.env.AUTH_DB_USER ?? process.env.DB_USER ?? '',
  AUTH_DB_PASSWORD: process.env.AUTH_DB_PASSWORD ?? process.env.DB_PASSWORD ?? '',
  AUTH_DB_ENCRYPT:
    (process.env.AUTH_DB_ENCRYPT ?? process.env.DB_ENCRYPT ?? 'false') === 'true',
  AUTH_DB_TRUST_SERVER_CERTIFICATE:
    (process.env.AUTH_DB_TRUST_SERVER_CERTIFICATE
      ?? process.env.DB_TRUST_SERVER_CERTIFICATE
      ?? 'true') === 'true',
  STB_DB_SERVER: process.env.STB_DB_SERVER ?? process.env.DB_SERVER ?? 'localhost',
  STB_DB_PORT: numberFromEnv(
    'STB_DB_PORT',
    numberFromEnv('DB_PORT', 1433, 1, 65535),
    1,
    65535,
  ),
  STB_DB_DATABASE: process.env.STB_DB_DATABASE ?? 'STB_data',
  STB_DB_USER: process.env.STB_DB_USER ?? process.env.DB_USER ?? '',
  STB_DB_PASSWORD: process.env.STB_DB_PASSWORD ?? process.env.DB_PASSWORD ?? '',
  STB_DB_ENCRYPT:
    (process.env.STB_DB_ENCRYPT ?? process.env.DB_ENCRYPT ?? 'false') === 'true',
  STB_DB_TRUST_SERVER_CERTIFICATE:
    (process.env.STB_DB_TRUST_SERVER_CERTIFICATE
      ?? process.env.DB_TRUST_SERVER_CERTIFICATE
      ?? 'true') === 'true',
  // STBPayroll tiene credenciales independientes; no hereda las de STB_data.
  PAYROLL_DB_SERVER: process.env.PAYROLL_DB_SERVER ?? '',
  PAYROLL_DB_PORT: numberFromEnv('PAYROLL_DB_PORT', 1433, 1, 65535),
  PAYROLL_DB_DATABASE: process.env.PAYROLL_DB_DATABASE || 'STBPayroll',
  PAYROLL_DB_USER: process.env.PAYROLL_DB_USER ?? '',
  PAYROLL_DB_PASSWORD: process.env.PAYROLL_DB_PASSWORD ?? '',
  PAYROLL_DB_ENCRYPT: booleanFromEnv('PAYROLL_DB_ENCRYPT', false),
  PAYROLL_DB_TRUST_SERVER_CERTIFICATE: booleanFromEnv('PAYROLL_DB_TRUST_SERVER_CERTIFICATE', true),
  PAYROLL_ATTENDANCE_LINKED_SERVER: process.env.PAYROLL_ATTENDANCE_LINKED_SERVER || '172.16.50.215',
  PAYROLL_ATTENDANCE_DATABASE: process.env.PAYROLL_ATTENDANCE_DATABASE || 'Marcador_Biometrico',
  PAYROLL_ATTENDANCE_DAY_START: clockFromEnv('PAYROLL_ATTENDANCE_DAY_START', '04:00'),
  PAYROLL_ATTENDANCE_DAY_START_CONFIRMED: booleanFromEnv('PAYROLL_ATTENDANCE_DAY_START_CONFIRMED', false),
  ADMIN_USER: process.env.ADMIN_USER ?? 'admin',
  ADMIN_NAME: process.env.ADMIN_NAME ?? 'Administrador',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL ?? process.env.MAIL_FROM_ADDRESS ?? 'admin@localhost',
  MAIL_MAILER: process.env.MAIL_MAILER ?? 'smtp',
  MAIL_HOST: process.env.MAIL_HOST ?? process.env.SMTP_HOST ?? '',
  MAIL_PORT: numberFromEnv('MAIL_PORT', Number(process.env.SMTP_PORT) || 587, 1, 65535),
  MAIL_ENCRYPTION: (process.env.MAIL_ENCRYPTION ?? '').toLowerCase(),
  MAIL_USERNAME: process.env.MAIL_USERNAME ?? process.env.SMTP_USER ?? '',
  MAIL_PASSWORD: process.env.MAIL_PASSWORD ?? process.env.SMTP_PASSWORD ?? '',
  MAIL_FROM_ADDRESS: process.env.MAIL_FROM_ADDRESS ?? '',
  MAIL_FROM_NAME: process.env.MAIL_FROM_NAME ?? 'Dashboard Gerencial',
  AI_API_KEY: process.env.NVIDIA_API_KEY ?? process.env.AI_API_KEY ?? '',
  AI_BASE_URL: process.env.AI_BASE_URL ?? 'https://integrate.api.nvidia.com/v1',
  AI_MODEL: process.env.AI_MODEL ?? 'nvidia/llama-3.3-nemotron-super-49b-v1.5',
  AI_CONTEXT_PATH: process.env.AI_CONTEXT_PATH ?? '',
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN?.trim() || '',
  TELEGRAM_LOANS_MODEL: process.env.TELEGRAM_LOANS_MODEL ?? 'nvidia/nemotron-3.5-super-vl-120b-a12b',
  TELEGRAM_LOANS_AI_URL: process.env.TELEGRAM_LOANS_AI_URL?.trim() || process.env.AI_BASE_URL?.trim() || 'https://integrate.api.nvidia.com/v1',
  TELEGRAM_LOANS_AI_KEY: process.env.TELEGRAM_LOANS_AI_KEY?.trim() || process.env.NVIDIA_API_KEY?.trim() || process.env.AI_API_KEY?.trim() || '',
  POWERBI_TENANT_ID: process.env.POWERBI_TENANT_ID ?? '',
  POWERBI_CLIENT_ID: process.env.POWERBI_CLIENT_ID ?? '',
  POWERBI_CLIENT_SECRET: process.env.POWERBI_CLIENT_SECRET ?? '',
  POWERBI_WORKSPACE_ID: process.env.POWERBI_WORKSPACE_ID ?? '',
  POWERBI_REPORT_ID: process.env.POWERBI_REPORT_ID ?? '',
  CACHE_ENABLED: booleanFromEnv('CACHE_ENABLED', true),
  REDIS_URL: process.env.REDIS_URL ?? '',
  REDIS_PREFIX: process.env.REDIS_PREFIX ?? 'dashboard-gerencial:v1',
  CACHE_HISTORICAL_TTL_SECONDS: numberFromEnv(
    'CACHE_HISTORICAL_TTL_SECONDS', 12 * 60 * 60, 60, 7 * 24 * 60 * 60,
  ),
  CACHE_CURRENT_TTL_SECONDS: numberFromEnv('CACHE_CURRENT_TTL_SECONDS', 10 * 60, 30, 24 * 60 * 60),
  CACHE_LIVE_TTL_SECONDS: numberFromEnv('CACHE_LIVE_TTL_SECONDS', 60, 15, 60 * 60),
  CACHE_LOCAL_TTL_SECONDS: numberFromEnv('CACHE_LOCAL_TTL_SECONDS', 30, 1, 300),
  // Minutos que una consulta se mantiene renovándose en segundo plano tras su último uso. 0 = desactivado.
  CACHE_REFRESH_AHEAD_MINUTES: numberFromEnv('CACHE_REFRESH_AHEAD_MINUTES', 30, 0, 24 * 60),
  CACHE_REFRESH_CONCURRENCY: numberFromEnv('CACHE_REFRESH_CONCURRENCY', 2, 1, 8),
};
