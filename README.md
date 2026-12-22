# Dashboard Gerencial · Producción Camaronera

Dashboard ejecutivo para una planta empacadora de camarón, con actualización
automática cada 5 minutos. Muestra exactamente 3 reportes:

1. **Libras congeladas netas por tipo de proceso** (gráfico de barras +
   Resumen Ejecutivo) — excluye FRESH TAIL (compra de materia prima) y reempaque.
2. **Rendimientos IQF x Hora — diario** (tabla pivote: fechas × líneas IQF,
   rango de fechas filtrable).
3. **Rendimientos IQF x Hora — mensual** (tabla pivote, últimos 12 meses).

Las tablas IQF replican el reporte oficial "RENDIMIENTOS IQF X HORA" de la
planta: cada celda es el **promedio simple** de los rendimientos
(libras/hora) por grupo línea/estilo/ejecutivo/turno, y los Grand Total son
el promedio sobre todos los grupos de la fila/columna (fórmula verificada
contra los números del reporte original).

## Arquitectura

```
Dashboard Gerencial/
├── backend/                  # API Node.js + Express + TypeScript + mssql
│   └── src/
│       ├── config/           # Variables de entorno y pool de SQL Server
│       ├── controllers/      # Parseo de filtros y respuestas HTTP
│       ├── middleware/       # Manejo de errores
│       ├── routes/           # /api/dashboard/*
│       ├── services/         # Ejecución de SPs y mapeo de resultados
│       ├── types/            # Tipado compartido
│       └── utils/            # Normalización de columnas de los SPs
├── frontend/                 # React + Vite + TypeScript + MUI + ApexCharts
│   └── src/
│       ├── api/              # Cliente Axios
│       ├── components/
│       │   ├── ai/           # Panel "Asistente IA" (Fase 2)
│       │   ├── charts/       # DynamicChart (motor JSON) + ChartWidget
│       │   ├── filters/      # Filtros globales
│       │   ├── insights/     # Resumen Ejecutivo automático
│       │   └── layout/       # AppBar + contenedor
│       ├── config/           # dashboardConfig.ts (widgets declarados en JSON)
│       ├── context/          # FiltersContext (filtros globales)
│       ├── hooks/            # React Query (refresco cada 5 min)
│       ├── pages/            # DashboardPage
│       ├── types/            # ChartConfig y respuestas de API
│       └── utils/            # Formato de valores e insights
├── docker-compose.yml
└── README.md
```

## Endpoints de la API

La trazabilidad completa de cada indicador —fuente SQL, columnas, fórmulas,
filtros, cachés y contratos JSON— está en
[`docs/DATA_LINEAGE.md`](docs/DATA_LINEAGE.md).

Todos aceptan `fechaInicial`, `fechaFinal` (YYYY-MM-DD) y `turno` como query
params. Por defecto se consultan los últimos 30 días.

| Endpoint                                   | Fuente de datos                                             |
| ------------------------------------------ | ----------------------------------------------------------- |
| `GET /api/dashboard/libras-netas-proceso`  | `AV_Produccion_Diaria_Resumen` (sin fkTipo 2 ni 4)          |
| `GET /api/dashboard/iqf-libras-hora-dia`   | `AV_Produccion_Diaria_2020` + `EquiposIQF`                  |
| `GET /api/dashboard/iqf-libras-hora-mes`   | Igual que el diario, ventana de 12 meses (param `meses`)    |

Notas:

- Las consultas (`backend/src/services/reports.queries.ts`) se ejecutan como
  SQL directo sobre las tablas fuente, replicando la lógica de los SPs de
  lectura. No se usan los SPs porque `a_Fill_Produccion_Diaria_lectura_dos`
  no compila en la base (referencia la columna inexistente
  `AV_LotesRemision.ClaseClienteTexto`).
- `fkTipo` en `AV_Produccion_Diaria_Resumen`: 0 = RECEPCION (producción),
  1 = REPROCESO, 2 = RE-EMPAQUE (excluido), 4 = REGISTRO FRESCO / FRESH TAIL
  (excluido por ser compra de materia prima).
- El reporte IQF descarta grupos con 15 minutos o menos de trabajo, igual que
  el SP original (@Resumen=23).
- El filtro `turno` se aplica en la capa de servicio; en la base el valor es
  "Turno A" / "Turno B" y el API acepta ambas formas ("A" o "Turno A").

## Requisitos

- Node.js 20+
- Acceso a la base SQL Server con las tablas `AV_Produccion_Diaria_Resumen`,
  `AV_Produccion_Diaria_2020` y `EquiposIQF`
- Docker (opcional, para despliegue)

## Instalación (desarrollo)

### 1. Backend

```bash
cd backend
cp .env.example .env      # editar credenciales de SQL Server
npm install
npm run dev               # http://localhost:3002
```

Verificar: `curl http://localhost:3002/api/health`

### 2. Frontend

```bash
cd frontend
npm install
npm run dev               # http://localhost:5173
```

El dev server de Vite hace proxy de `/api` hacia `http://localhost:3002`.

## Despliegue con Docker

```bash
cp .env.example .env      # credenciales de SQL Server para docker-compose
docker compose up -d --build
```

- Frontend: http://localhost:8080 (nginx hace proxy de `/api` al backend)
- Backend: http://localhost:3002
- Redis: solo red interna de Docker (no publica puerto al equipo ni a la red)

Si SQL Server corre en la máquina anfitriona, `DB_SERVER=host.docker.internal`
(valor por defecto) funciona en Docker Desktop para Mac/Windows.

## Variables de entorno

### Backend (`backend/.env`)

| Variable                      | Descripción                          | Default     |
| ----------------------------- | ------------------------------------ | ----------- |
| `PORT`                        | Puerto de la API                     | `3002`      |
| `CORS_ORIGIN`                 | Orígenes permitidos (coma-separados) | `*`         |
| `LOGIN_PASSWORD`              | Contraseña inicial del administrador | Obligatoria |
| `ADMIN_USER` / `ADMIN_NAME` / `ADMIN_EMAIL` | Cuenta administradora inicial | `admin` |
| `SESSION_SECRET`              | Secreto de firma (mín. 32 caracteres)| Obligatoria |
| `SESSION_HOURS`               | Duración de la sesión                | `12`        |
| `COOKIE_SECURE`               | Cookie solo por HTTPS                | `false`     |
| `DB_SERVER`                   | Host de SQL Server                   | `localhost` |
| `DB_PORT`                     | Puerto de SQL Server                 | `1433`      |
| `DB_DATABASE`                 | Base de datos                        | —           |
| `DB_USER` / `DB_PASSWORD`     | Credenciales SQL                     | —           |
| `DB_ENCRYPT`                  | Conexión cifrada                     | `false`     |
| `DB_TRUST_SERVER_CERTIFICATE` | Confiar en certificado               | `true`      |
| `AUTH_DB_*`                   | Conexión SQL con escritura para usuarios/sesiones; usa `DB_*` si se omite | — |
| `MAIL_HOST` / `MAIL_PORT`     | Servidor que envía accesos temporales | — |
| `MAIL_USERNAME` / `MAIL_PASSWORD` | Credenciales del servidor SMTP   | — |
| `MAIL_FROM_ADDRESS` / `MAIL_FROM_NAME` | Remitente de los correos     | — |
| `NVIDIA_API_KEY`              | Clave del API Catalog de NVIDIA      | —           |
| `AI_BASE_URL`                 | URL base compatible con OpenAI       | `https://integrate.api.nvidia.com/v1` |
| `AI_MODEL`                    | Modelo NVIDIA usado por el asistente | `nvidia/llama-3.3-nemotron-super-49b-v1.5` |
| `AI_CONTEXT_PATH`             | Ruta del contexto Markdown de la BD  | Detección automática en desarrollo |
| `POWERBI_TENANT_ID` / `POWERBI_CLIENT_ID` / `POWERBI_CLIENT_SECRET` | Credenciales de la aplicación de Microsoft Entra | — |
| `POWERBI_WORKSPACE_ID` / `POWERBI_REPORT_ID` | IDs del área de trabajo y reporte de Power BI | — |
| `CACHE_ENABLED`               | Activa caché local y Redis              | `true` |
| `REDIS_URL`                   | Conexión Redis; vacío permite continuar solo con SQL/caché local | — |
| `REDIS_PREFIX`                | Espacio de nombres de las llaves        | `dashboard-gerencial:v1` |
| `CACHE_HISTORICAL_TTL_SECONDS` | Vigencia de rangos ya cerrados          | `43200` (12 h) |
| `CACHE_CURRENT_TTL_SECONDS`   | Vigencia de rangos que incluyen hoy     | `600` (10 min) |
| `CACHE_LIVE_TTL_SECONDS`      | Vigencia de consultas únicamente de hoy | `60` |
| `CACHE_LOCAL_TTL_SECONDS`     | Caché breve dentro de cada backend      | `30` |

### Frontend (`frontend/.env`)

| Variable       | Descripción         | Default |
| -------------- | ------------------- | ------- |
| `VITE_API_URL` | URL base de la API  | `/api`  |

Las contraseñas y la configuración de correo se configuran solamente en el backend;
nunca deben usar el prefijo `VITE_`, ya que esas variables quedan visibles en
el navegador. Para generar un secreto seguro:

```bash
openssl rand -hex 32
```

En producción con HTTPS, configure `COOKIE_SECURE=true`.

## Migración de usuarios

La autenticación se guarda en una base SQL Server separada. Por defecto se
llama `DashboardGerencialAuth`; el nombre puede cambiarse con
`AUTH_DB_DATABASE`. La cuenta configurada en `AUTH_DB_USER` debe tener permiso
para crear esa base en la primera ejecución y permisos de lectura/escritura
sobre ella.

En desarrollo:

```bash
cd backend
npm run migrate
```

En producción con Docker, después de construir la imagen y antes de iniciar
el servicio:

```bash
docker compose run --rm backend npm run migrate:prod
docker compose up -d
```

La migración es repetible: solo aplica versiones pendientes. También crea el
administrador inicial cuando todavía no hay usuarios. Sus credenciales son
`ADMIN_USER` (por defecto `admin`) y `LOGIN_PASSWORD`.

## Diseño para la Fase 2 (Asistente IA)

Ningún gráfico está hardcodeado. Todo el dashboard se declara en
[frontend/src/config/dashboardConfig.ts](frontend/src/config/dashboardConfig.ts)
como un arreglo de objetos `ChartConfig` (JSON serializable) que el componente
`DynamicChart` sabe renderizar:

```json
{
  "id": "libras-netas-proceso",
  "type": "bar",
  "title": "Libras Congeladas Netas por Tipo de Proceso",
  "endpoint": "libras-netas-proceso",
  "xField": "proceso",
  "yField": "libras",
  "sort": { "field": "libras", "direction": "desc" },
  "valueFormat": "number"
}
```

`ChartConfig` soporta: `bar`, `column`, `line`, `area`, `donut`, `pie`,
múltiples series (`yField: string[]`), orden, formato de valores, colores,
alto y tamaño en la grilla (`gridSpan`).

En la Fase 2, el agente de IA recibirá un comando en lenguaje natural
("Compara Turno A contra Turno B"), generará un `ChartConfig` y el frontend lo
renderizará con el mismo motor — sin cambios de código. El panel lateral
"Asistente IA" ya está integrado en la barra superior como punto de entrada.

### Préstamos desde Telegram

La importación de PDF/foto conserva el calendario original sin recalcularlo y exige
revisión antes de registrar. Configuración, vinculación y pruebas locales en
[Telegram_Prestamos.md](docs/Telegram_Prestamos.md). La entrada calculada se mantiene.

### Órdenes de Compra

El menú Exportaciones contiene dos páginas independientes: **Órdenes de compra activas**
(permiso `ordenes_compra`, conserva los accesos existentes) y **Resumen de órdenes de compra**
(permiso `resumen_ordenes_compra`, asignable desde Usuarios). Cada API exige el permiso de su página;
ninguno concede acceso a la otra. Los administradores tienen acceso a ambas.
Los filtros están en los encabezados de las tablas, con selección múltiple y limpieza individual o general.
El resumen conserva arriba solamente el selector de períodos para consultar la API.
El resumen usa `GET /api/purchase-orders/summary?pedidos=2026-Q3Q4,2027-Q1Q2`,
que consulta `/api/externo/resumen-pedido` en el mismo servidor HTTPS configurado,
con `unidad=kg` y `hoso=pendiente`, y la misma clave privada del backend.
Permite seleccionar períodos y filtrar cliente, estilo y talla. Presenta kilos solicitados,
producidos, pendientes y atrasados, porcentaje atrasado y HOSO en libras por tamaño y total.
Los importes por línea y los totales sin filtros se conservan del origen; los subtotales
por estilo y los totales filtrados suman las líneas visibles y calculan el porcentaje
como atrasado / solicitado. No se recalcula el pendiente restando solicitado y producido.


En Exportaciones → Órdenes de Compra se consultan los pendientes del servicio externo
`/api/externo/ordenes-venta`. La conexión usa `PURCHASE_ORDERS_API_URL` y
`PURCHASE_ORDERS_API_KEY` en `backend/.env`; la clave no debe definirse como variable
`VITE_*`. Docker Compose carga el mismo archivo de entorno del backend.

El endpoint local `GET /api/purchase-orders` exige sesión, contraseña actualizada y
permiso `ordenes_compra` (los administradores tienen acceso implícito). El permiso
se asigna desde Usuarios. La pantalla de órdenes activas agrupa por contrato y cliente y permite filtrar
por las columnas de la tabla; los totales corresponden a las
líneas filtradas. El atraso de una orden es el máximo de sus líneas, no su suma.
La actualización es cada minuto y también manual, con fecha de origen y de consulta.

La integración es solo de lectura y usa un timeout de 15 segundos. Si falla la
conexión o el formato de origen, se muestra un error y se conserva la última consulta
correcta en pantalla. No se interpretan errores como una lista vacía de pendientes.

Pruebas: `cd backend && npm run test:ordenes-compra`; desde la raíz,
`./backend/node_modules/.bin/tsx --test frontend/tests/purchase-orders.test.ts`.

### Compra MP Gerencial

**Producción → Compra MP Gerencial** reutiliza los mismos componentes de la
página Compra de materia prima: contadores HOSO de día/semana/mes, tarjetas WSO y
Entero con selección de proveedores y reportes Diario/Semanal/Mensual/Por talla. Agrega costos USD en los
contadores y proveedores, y precios y costos por proveedor/cliente y talla.
Al elegir un reporte, su tabla reemplaza las tarjetas dentro del bloque; cada
vista ofrece Libras WSO, Libras HOSO y Ver costos. Pulsar la vista activa
restaura las tarjetas. Mensual se ordena de enero a diciembre; se eliminó el
bloque mensual inferior para evitar duplicar ese reporte.

Configurar `COMPRA_MP_API_URL=https://erp.esfseafood.com/api/externo/compra-mp`
y `API_KEY_GERENCIA_AI` únicamente en `backend/.env`. Permiso: `compra_mp_gerencia`.
La llave nunca se envía al navegador. Las preferencias de proveedores son
independientes de las de la página original.

Las rutas locales `GET /api/dashboard/compra-mp-gerencia/{mensual,compromisos,precios}`
conservan sus filtros documentados. `GET .../periodos?periodo=dia|semana|mes`
consolida por proveedor: consulta cada día seleccionado (hasta 366), cada una de
las últimas doce semanas, o el año en curso para mensual, con hasta cuatro
solicitudes simultáneas. No distribuye un total mensual entre fechas.
`GET/PUT .../preferencias-proveedores` guarda la selección por usuario.
Caché de origen de 60 segundos y actualización manual con `refresh=true`.

WSO, HOSO, costos y precios ponderados se conservan como los entrega la API;
la dolarización y la prioridad compromiso/factura no se reconstruyen en la UI.
Las libras sin precio se identifican sin inventar un monto. Los errores de
origen no se convierten en ceros ni reportes diarios parciales.

Pruebas: `cd backend && npm run test:compra-mp-gerencia`.
Conexión real: `COMPRA_MP_LIVE_TEST=true CACHE_ENABLED=false npm run test:compra-mp-gerencia`.
Desde la raíz: `./backend/node_modules/.bin/tsx --test frontend/tests/compra-mp-gerencia.test.ts`.

### Enfermería

La página **Administración → Enfermería** requiere sesión y el permiso `enfermeria` (los administradores tienen acceso). Asigna este permiso desde Usuarios.

Configura `ENFERMERIA_API_KEY` únicamente en el `.env` del backend o en las variables del servidor. Reinicia el backend después de configurar la clave. Nunca uses una variable `VITE_` para esta credencial.

`GET /api/dashboard/enfermeria/dashboard` consulta `https://sso.esfseafood.com/api/enfermeria/dashboard` con Bearer, timeout de 30 segundos y sin redirecciones. Acepta `preset`, `desde`, `hasta`, `departamento` y `genero`; las fechas solo se envían para `custom`. No usa caché de servidor y responde `Cache-Control: no-store, private`. La página mantiene los datos solamente en memoria mientras permanece abierta, sin guardarlos en el almacenamiento del navegador ni en la caché de React Query.

Las tarjetas, porcentajes, orden de series y filas se conservan como los entrega SSO. Los gráficos escalan los valores para su representación; el tooltip de columnas incluye detalle, series y total. Las pruebas de integración y transporte se ejecutan con `cd backend && npm run test:enfermeria`.


## Pantalla de Rankings con código

Acceso compartido, permanente y revocable, exclusivo de Rankings. La creación de enlaces requiere administrador. Consulta [publicación y controles de acceso](docs/rankings-sharing-deployment.md) para la migración 22, configuración HTTPS, rutas y encabezados en Render o Docker.
