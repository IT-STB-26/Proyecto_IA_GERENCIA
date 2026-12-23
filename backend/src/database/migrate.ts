import { RANKINGS_SHARING_MIGRATION, RANKINGS_SHARING_CODE_EXPIRY_MIGRATION, RANKINGS_SHARING_SLUG_MIGRATION, RANKINGS_SHARING_TEAM_OWNERSHIP_MIGRATION, RANKINGS_SHARING_ROOM_MIGRATION, RANKINGS_SHARING_SCREEN_MIGRATION } from './rankings-sharing.schema';
import { backfillRankingsShareSlugs } from './rankings-sharing.schema';
import bcrypt from 'bcryptjs';
import { TELEGRAM_LOANS_MIGRATION } from '../telegram/schema';
import sql from 'mssql';
import { env } from '../config/env';

const databaseName = env.AUTH_DB_DATABASE;
if (!/^[A-Za-z0-9_-]{1,128}$/.test(databaseName)) {
  throw new Error('AUTH_DB_DATABASE solo puede contener letras, números, guiones y guion bajo.');
}

const connectionBase: sql.config = {
  server: env.AUTH_DB_SERVER,
  port: env.AUTH_DB_PORT,
  user: env.AUTH_DB_USER,
  password: env.AUTH_DB_PASSWORD,
  options: {
    encrypt: env.AUTH_DB_ENCRYPT,
    trustServerCertificate: env.AUTH_DB_TRUST_SERVER_CERTIFICATE,
  },
  connectionTimeout: 15000,
  requestTimeout: 60000,
};

async function migrate(): Promise<void> {
  const master = await new sql.ConnectionPool({ ...connectionBase, database: 'master' }).connect();
  try {
    await master.request().query(`
      IF DB_ID(N'${databaseName}') IS NULL
        CREATE DATABASE [${databaseName}];
    `);
  } finally {
    await master.close();
  }

  const pool = await new sql.ConnectionPool({ ...connectionBase, database: databaseName }).connect();
  try {
    await pool.request().query(`
      IF OBJECT_ID('dbo.dashboard_migraciones', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.dashboard_migraciones (
          version INT NOT NULL PRIMARY KEY,
          nombre NVARCHAR(200) NOT NULL,
          aplicada_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
        );
      END;

      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 1)
      BEGIN
        CREATE TABLE dbo.dashboard_usuarios (
          id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWSEQUENTIALID() PRIMARY KEY,
          usuario NVARCHAR(60) NOT NULL,
          nombre NVARCHAR(150) NOT NULL,
          correo NVARCHAR(254) NOT NULL,
          password_hash NVARCHAR(100) NOT NULL,
          debe_cambiar_password BIT NOT NULL DEFAULT 1,
          es_administrador BIT NOT NULL DEFAULT 0,
          activo BIT NOT NULL DEFAULT 1,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          actualizado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT UQ_dashboard_usuarios_usuario UNIQUE (usuario),
          CONSTRAINT UQ_dashboard_usuarios_correo UNIQUE (correo)
        );

        CREATE TABLE dbo.dashboard_sesiones (
          token_hash CHAR(64) NOT NULL PRIMARY KEY,
          usuario_id UNIQUEIDENTIFIER NOT NULL,
          expira_en DATETIME2 NOT NULL,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT FK_dashboard_sesiones_usuario
            FOREIGN KEY (usuario_id) REFERENCES dbo.dashboard_usuarios(id) ON DELETE CASCADE
        );
        CREATE INDEX IX_dashboard_sesiones_expira ON dbo.dashboard_sesiones(expira_en);

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (1, N'crear usuarios y sesiones');
      END;
    `);

    const count = await pool.request().query<{ total: number }>(
      'SELECT COUNT(*) AS total FROM dbo.dashboard_usuarios',
    );
    if (count.recordset[0].total === 0) {
      const hash = await bcrypt.hash(env.LOGIN_PASSWORD, 12);
      await pool.request()
        .input('usuario', sql.NVarChar(60), env.ADMIN_USER.trim().toLowerCase())
        .input('nombre', sql.NVarChar(150), env.ADMIN_NAME.trim())
        .input('correo', sql.NVarChar(254), env.ADMIN_EMAIL.trim().toLowerCase())
        .input('hash', sql.NVarChar(100), hash)
        .query(`
          INSERT INTO dbo.dashboard_usuarios
            (usuario, nombre, correo, password_hash, debe_cambiar_password, es_administrador)
          VALUES (@usuario, @nombre, @correo, @hash, 0, 1)
        `);
      console.log(`[migrate] Usuario administrador creado: ${env.ADMIN_USER}`);
    }

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 2)
      BEGIN
        CREATE TABLE dbo.dashboard_usuarios_permisos (
          usuario_id UNIQUEIDENTIFIER NOT NULL,
          permiso NVARCHAR(50) NOT NULL,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT PK_dashboard_usuarios_permisos PRIMARY KEY (usuario_id, permiso),
          CONSTRAINT FK_dashboard_usuarios_permisos_usuario
            FOREIGN KEY (usuario_id) REFERENCES dbo.dashboard_usuarios(id) ON DELETE CASCADE
        );

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (2, N'crear permisos por usuario');
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 3)
      BEGIN
        INSERT INTO dbo.dashboard_usuarios_permisos (usuario_id, permiso)
        SELECT u.id, N'inventario'
        FROM dbo.dashboard_usuarios u
        WHERE u.es_administrador = 0
          AND EXISTS (
            SELECT 1 FROM dbo.dashboard_usuarios_permisos p
            WHERE p.usuario_id = u.id AND p.permiso = N'iqf'
          )
          AND EXISTS (
            SELECT 1 FROM dbo.dashboard_usuarios_permisos p
            WHERE p.usuario_id = u.id AND p.permiso = N'pelado'
          )
          AND EXISTS (
            SELECT 1 FROM dbo.dashboard_usuarios_permisos p
            WHERE p.usuario_id = u.id AND p.permiso = N'usuarios'
          )
          AND NOT EXISTS (
            SELECT 1 FROM dbo.dashboard_usuarios_permisos p
            WHERE p.usuario_id = u.id AND p.permiso = N'inventario'
          );

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (3, N'agregar permiso de inventario');
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 4)
      BEGIN
        CREATE TABLE dbo.dashboard_inventario_preferencias (
          usuario_id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
          preferencias NVARCHAR(MAX) NOT NULL,
          actualizado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT FK_dashboard_inventario_preferencias_usuario
            FOREIGN KEY (usuario_id) REFERENCES dbo.dashboard_usuarios(id) ON DELETE CASCADE,
          CONSTRAINT CK_dashboard_inventario_preferencias_json CHECK (ISJSON(preferencias) = 1)
        );

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (4, N'crear preferencias de inventario por usuario');
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 5)
      BEGIN
        CREATE TABLE dbo.dashboard_password_resets (
          usuario_id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
          codigo_hash CHAR(64) NOT NULL,
          expira_en DATETIME2 NOT NULL,
          intentos TINYINT NOT NULL DEFAULT 0,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT FK_dashboard_password_resets_usuario
            FOREIGN KEY (usuario_id) REFERENCES dbo.dashboard_usuarios(id) ON DELETE CASCADE
        );
        CREATE INDEX IX_dashboard_password_resets_expira
          ON dbo.dashboard_password_resets(expira_en);

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (5, N'crear codigos de recuperacion de contraseña');
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 6)
      BEGIN
        CREATE TABLE dbo.dashboard_usuarios_preferencias (
          usuario_id UNIQUEIDENTIFIER NOT NULL,
          clave NVARCHAR(80) NOT NULL,
          valor NVARCHAR(MAX) NOT NULL,
          actualizado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT PK_dashboard_usuarios_preferencias PRIMARY KEY (usuario_id, clave),
          CONSTRAINT FK_dashboard_usuarios_preferencias_usuario
            FOREIGN KEY (usuario_id) REFERENCES dbo.dashboard_usuarios(id) ON DELETE CASCADE,
          CONSTRAINT CK_dashboard_usuarios_preferencias_json CHECK (ISJSON(valor) = 1)
        );

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (6, N'crear preferencias generales por usuario');
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 7)
      BEGIN
        CREATE TABLE dbo.dashboard_configuracion_compartida (
          clave NVARCHAR(80) NOT NULL PRIMARY KEY,
          valor NVARCHAR(MAX) NOT NULL,
          actualizado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT CK_dashboard_configuracion_compartida_json CHECK (ISJSON(valor) = 1)
        );

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (7, N'crear configuración compartida');
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 8)
      BEGIN
        CREATE TABLE dbo.prestamos_clientes (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          nombre NVARCHAR(180) NOT NULL,
          identidad NVARCHAR(30) NULL,
          telefono NVARCHAR(30) NOT NULL,
          telefono_alterno NVARCHAR(30) NULL,
          direccion NVARCHAR(500) NULL,
          correo NVARCHAR(254) NULL,
          referencia_nombre NVARCHAR(180) NULL,
          referencia_telefono NVARCHAR(30) NULL,
          notas NVARCHAR(1000) NULL,
          activo BIT NOT NULL DEFAULT 1,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          actualizado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
        );
        CREATE UNIQUE INDEX UX_prestamos_clientes_identidad
          ON dbo.prestamos_clientes(identidad) WHERE identidad IS NOT NULL;
        CREATE INDEX IX_prestamos_clientes_nombre ON dbo.prestamos_clientes(nombre);

        CREATE TABLE dbo.prestamos (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          numero NVARCHAR(30) NULL,
          cliente_id BIGINT NOT NULL,
          monto DECIMAL(18,2) NOT NULL,
          tasa_periodo DECIMAL(9,4) NOT NULL,
          cantidad_cuotas INT NOT NULL,
          frecuencia NVARCHAR(20) NOT NULL,
          tipo_amortizacion NVARCHAR(30) NOT NULL,
          fecha_desembolso DATE NOT NULL,
          fecha_primera_cuota DATE NOT NULL,
          total_interes DECIMAL(18,2) NOT NULL,
          total_pagar DECIMAL(18,2) NOT NULL,
          cuota_estimada DECIMAL(18,2) NOT NULL,
          recargo_diario DECIMAL(18,2) NOT NULL DEFAULT 0,
          notas NVARCHAR(1000) NULL,
          estado NVARCHAR(20) NOT NULL DEFAULT N'activo',
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          actualizado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT FK_prestamos_cliente FOREIGN KEY (cliente_id) REFERENCES dbo.prestamos_clientes(id),
          CONSTRAINT CK_prestamos_monto CHECK (monto > 0),
          CONSTRAINT CK_prestamos_cuotas CHECK (cantidad_cuotas BETWEEN 1 AND 1000),
          CONSTRAINT CK_prestamos_frecuencia CHECK (frecuencia IN (N'diario',N'semanal',N'quincenal',N'mensual')),
          CONSTRAINT CK_prestamos_tipo CHECK (tipo_amortizacion IN (N'cuota_fija',N'interes_fijo',N'solo_interes')),
          CONSTRAINT CK_prestamos_estado CHECK (estado IN (N'activo',N'pagado',N'cancelado'))
        );
        CREATE UNIQUE INDEX UX_prestamos_numero ON dbo.prestamos(numero) WHERE numero IS NOT NULL;
        CREATE INDEX IX_prestamos_cliente_estado ON dbo.prestamos(cliente_id, estado);

        CREATE TABLE dbo.prestamos_cuotas (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          prestamo_id BIGINT NOT NULL,
          numero INT NOT NULL,
          fecha_vencimiento DATE NOT NULL,
          capital DECIMAL(18,2) NOT NULL,
          interes DECIMAL(18,2) NOT NULL,
          recargo DECIMAL(18,2) NOT NULL DEFAULT 0,
          monto DECIMAL(18,2) NOT NULL,
          pagado DECIMAL(18,2) NOT NULL DEFAULT 0,
          estado NVARCHAR(20) NOT NULL DEFAULT N'pendiente',
          CONSTRAINT FK_prestamos_cuotas_prestamo FOREIGN KEY (prestamo_id) REFERENCES dbo.prestamos(id),
          CONSTRAINT UQ_prestamos_cuota UNIQUE (prestamo_id, numero),
          CONSTRAINT CK_prestamos_cuota_estado CHECK (estado IN (N'pendiente',N'parcial',N'pagada'))
        );
        CREATE INDEX IX_prestamos_cuotas_fecha ON dbo.prestamos_cuotas(fecha_vencimiento, estado);

        CREATE TABLE dbo.prestamos_pagos (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          numero NVARCHAR(30) NULL,
          prestamo_id BIGINT NOT NULL,
          cliente_id BIGINT NOT NULL,
          monto DECIMAL(18,2) NOT NULL,
          metodo NVARCHAR(30) NOT NULL,
          referencia NVARCHAR(100) NULL,
          notas NVARCHAR(500) NULL,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT FK_prestamos_pagos_prestamo FOREIGN KEY (prestamo_id) REFERENCES dbo.prestamos(id),
          CONSTRAINT FK_prestamos_pagos_cliente FOREIGN KEY (cliente_id) REFERENCES dbo.prestamos_clientes(id),
          CONSTRAINT CK_prestamos_pago_monto CHECK (monto > 0)
        );
        CREATE UNIQUE INDEX UX_prestamos_pagos_numero ON dbo.prestamos_pagos(numero) WHERE numero IS NOT NULL;
        CREATE INDEX IX_prestamos_pagos_fecha ON dbo.prestamos_pagos(creado_en);

        CREATE TABLE dbo.prestamos_pago_aplicaciones (
          pago_id BIGINT NOT NULL,
          cuota_id BIGINT NOT NULL,
          monto DECIMAL(18,2) NOT NULL,
          CONSTRAINT PK_prestamos_pago_aplicaciones PRIMARY KEY (pago_id, cuota_id),
          CONSTRAINT FK_prestamos_aplicacion_pago FOREIGN KEY (pago_id) REFERENCES dbo.prestamos_pagos(id),
          CONSTRAINT FK_prestamos_aplicacion_cuota FOREIGN KEY (cuota_id) REFERENCES dbo.prestamos_cuotas(id)
        );

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (8, N'crear modulo simplificado de prestamos');
      END;
    `);

    // Versión 9: el módulo deja de ser cartera por cobrar y pasa a controlar
    // la deuda propia con bancos y acreedores. Las tablas de la versión 8 solo
    // tenían datos de prueba, así que se eliminan y se crean de nuevo. Va en
    // dos lotes porque las tablas nuevas reutilizan nombres de las anteriores.
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 9)
      BEGIN
        IF OBJECT_ID('dbo.prestamos_pago_aplicaciones', 'U') IS NOT NULL DROP TABLE dbo.prestamos_pago_aplicaciones;
        IF OBJECT_ID('dbo.prestamos_pagos', 'U') IS NOT NULL DROP TABLE dbo.prestamos_pagos;
        IF OBJECT_ID('dbo.prestamos_cuotas', 'U') IS NOT NULL DROP TABLE dbo.prestamos_cuotas;
        IF OBJECT_ID('dbo.prestamos', 'U') IS NOT NULL DROP TABLE dbo.prestamos;
        IF OBJECT_ID('dbo.prestamos_clientes', 'U') IS NOT NULL DROP TABLE dbo.prestamos_clientes;
        IF OBJECT_ID('dbo.prestamos_acreedores', 'U') IS NOT NULL DROP TABLE dbo.prestamos_acreedores;
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 9)
      BEGIN
        CREATE TABLE dbo.prestamos_acreedores (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          nombre NVARCHAR(180) NOT NULL,
          tipo NVARCHAR(30) NOT NULL DEFAULT N'banco',
          contacto NVARCHAR(180) NULL,
          telefono NVARCHAR(30) NULL,
          notas NVARCHAR(1000) NULL,
          creado_por NVARCHAR(60) NOT NULL,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT UQ_prestamos_acreedores_nombre UNIQUE (nombre)
        );

        CREATE TABLE dbo.prestamos (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          numero NVARCHAR(30) NULL,
          acreedor_id BIGINT NOT NULL,
          referencia NVARCHAR(60) NULL,
          moneda NVARCHAR(3) NOT NULL,
          monto DECIMAL(18,2) NOT NULL,
          tasa_anual DECIMAL(9,4) NOT NULL,
          cantidad_cuotas INT NOT NULL,
          frecuencia NVARCHAR(20) NOT NULL,
          tipo_amortizacion NVARCHAR(30) NOT NULL,
          fecha_desembolso DATE NOT NULL,
          fecha_primera_cuota DATE NOT NULL,
          cargo_cuota DECIMAL(18,2) NOT NULL DEFAULT 0,
          notas NVARCHAR(1000) NULL,
          estado NVARCHAR(20) NOT NULL DEFAULT N'activo',
          creado_por NVARCHAR(60) NOT NULL,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          actualizado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT FK_prestamos_acreedor FOREIGN KEY (acreedor_id) REFERENCES dbo.prestamos_acreedores(id),
          CONSTRAINT CK_prestamos_monto CHECK (monto > 0),
          CONSTRAINT CK_prestamos_moneda CHECK (moneda IN (N'HNL',N'USD')),
          CONSTRAINT CK_prestamos_cuotas CHECK (cantidad_cuotas BETWEEN 1 AND 1000),
          CONSTRAINT CK_prestamos_frecuencia CHECK (frecuencia IN (N'semanal',N'quincenal',N'mensual',N'trimestral',N'semestral',N'anual')),
          CONSTRAINT CK_prestamos_tipo CHECK (tipo_amortizacion IN (N'cuota_fija',N'capital_fijo',N'solo_interes')),
          CONSTRAINT CK_prestamos_estado CHECK (estado IN (N'activo',N'pagado'))
        );
        CREATE UNIQUE INDEX UX_prestamos_numero ON dbo.prestamos(numero) WHERE numero IS NOT NULL;
        CREATE INDEX IX_prestamos_acreedor_estado ON dbo.prestamos(acreedor_id, estado);

        CREATE TABLE dbo.prestamos_cuotas (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          prestamo_id BIGINT NOT NULL,
          numero INT NOT NULL,
          fecha_vencimiento DATE NOT NULL,
          capital DECIMAL(18,2) NOT NULL,
          interes DECIMAL(18,2) NOT NULL,
          cargos DECIMAL(18,2) NOT NULL DEFAULT 0,
          monto DECIMAL(18,2) NOT NULL,
          pagado DECIMAL(18,2) NOT NULL DEFAULT 0,
          estado NVARCHAR(20) NOT NULL DEFAULT N'pendiente',
          CONSTRAINT FK_prestamos_cuotas_prestamo FOREIGN KEY (prestamo_id) REFERENCES dbo.prestamos(id),
          CONSTRAINT UQ_prestamos_cuota UNIQUE (prestamo_id, numero),
          CONSTRAINT CK_prestamos_cuota_estado CHECK (estado IN (N'pendiente',N'parcial',N'pagada'))
        );
        CREATE INDEX IX_prestamos_cuotas_fecha ON dbo.prestamos_cuotas(fecha_vencimiento, estado);

        CREATE TABLE dbo.prestamos_pagos (
          id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          numero NVARCHAR(30) NULL,
          prestamo_id BIGINT NOT NULL,
          tipo NVARCHAR(20) NOT NULL,
          fecha_pago DATE NOT NULL,
          monto DECIMAL(18,2) NOT NULL,
          metodo NVARCHAR(30) NOT NULL,
          referencia NVARCHAR(100) NULL,
          notas NVARCHAR(500) NULL,
          creado_por NVARCHAR(60) NOT NULL,
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          CONSTRAINT FK_prestamos_pagos_prestamo FOREIGN KEY (prestamo_id) REFERENCES dbo.prestamos(id),
          CONSTRAINT CK_prestamos_pago_monto CHECK (monto > 0),
          CONSTRAINT CK_prestamos_pago_tipo CHECK (tipo IN (N'cuota',N'abono_capital'))
        );
        CREATE UNIQUE INDEX UX_prestamos_pagos_numero ON dbo.prestamos_pagos(numero) WHERE numero IS NOT NULL;
        CREATE INDEX IX_prestamos_pagos_fecha ON dbo.prestamos_pagos(fecha_pago);

        CREATE TABLE dbo.prestamos_pago_aplicaciones (
          pago_id BIGINT NOT NULL,
          cuota_id BIGINT NOT NULL,
          monto DECIMAL(18,2) NOT NULL,
          capital DECIMAL(18,2) NOT NULL,
          interes DECIMAL(18,2) NOT NULL,
          cargos DECIMAL(18,2) NOT NULL,
          CONSTRAINT PK_prestamos_pago_aplicaciones PRIMARY KEY (pago_id, cuota_id),
          CONSTRAINT FK_prestamos_aplicacion_pago FOREIGN KEY (pago_id) REFERENCES dbo.prestamos_pagos(id),
          CONSTRAINT FK_prestamos_aplicacion_cuota FOREIGN KEY (cuota_id) REFERENCES dbo.prestamos_cuotas(id)
        );

        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (9, N'prestamos: control de deuda propia con acreedores');
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 10)
      BEGIN
        BEGIN TRANSACTION;
        ALTER TABLE dbo.prestamos_acreedores ADD
          eliminado_en DATETIME2 NULL,
          eliminado_por NVARCHAR(60) NULL,
          actualizado_en DATETIME2 NULL,
          actualizado_por NVARCHAR(60) NULL;
        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (10, N'acreedores: edición y borrado lógico');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 11)
      BEGIN
        BEGIN TRANSACTION;
        ALTER TABLE dbo.prestamos ADD eliminado_en DATETIME2 NULL, eliminado_por NVARCHAR(60) NULL;
        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (11, N'préstamos: borrado lógico');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      SET XACT_ABORT ON;
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 12)
      BEGIN
        BEGIN TRANSACTION;
        ALTER TABLE dbo.prestamos ADD opciones_plan NVARCHAR(MAX) NULL,
          interes_capitalizado DECIMAL(18,2) NOT NULL CONSTRAINT DF_prestamos_capitalizado DEFAULT 0;
        ALTER TABLE dbo.prestamos DROP CONSTRAINT CK_prestamos_tipo;
        ALTER TABLE dbo.prestamos ADD CONSTRAINT CK_prestamos_tipo CHECK
          (tipo_amortizacion IN (N'cuota_fija',N'capital_fijo',N'solo_interes',N'pago_unico',N'balon',N'creciente',N'extraordinarias',N'manual'));
        ALTER TABLE dbo.prestamos_cuotas ADD eliminado_en DATETIME2 NULL, eliminado_por NVARCHAR(60) NULL,
          motivo_reemplazo NVARCHAR(200) NULL, concepto NVARCHAR(200) NULL;
        ALTER TABLE dbo.prestamos_cuotas DROP CONSTRAINT UQ_prestamos_cuota;
        EXEC(N'CREATE UNIQUE INDEX UX_prestamos_cuota_vigente ON dbo.prestamos_cuotas(prestamo_id, numero) WHERE eliminado_en IS NULL');
        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (12, N'amortizaciones estructuradas e historial de cuotas');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 13)
      BEGIN
        BEGIN TRANSACTION;
        ALTER TABLE dbo.prestamos_cuotas ADD interes_diferido DECIMAL(18,2) NOT NULL
          CONSTRAINT DF_prestamos_cuotas_diferido DEFAULT 0;
        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (13, N'intereses diferidos preservados en abonos');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(TELEGRAM_LOANS_MIGRATION);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 15)
      BEGIN
        BEGIN TRANSACTION;
        INSERT dbo.dashboard_usuarios_permisos(usuario_id,permiso)
        SELECT p.usuario_id,N'inventario_fresco' FROM dbo.dashboard_usuarios_permisos p
        WHERE p.permiso=N'inventario' AND NOT EXISTS (
          SELECT 1 FROM dbo.dashboard_usuarios_permisos f WHERE f.usuario_id=p.usuario_id AND f.permiso=N'inventario_fresco');
        INSERT dbo.dashboard_migraciones(version,nombre) VALUES(15,N'permiso de inventario fresco separado de PT');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 16)
      BEGIN
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        CREATE TABLE dbo.dashboard_precargas (
          id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          usuario_id UNIQUEIDENTIFIER NOT NULL REFERENCES dbo.dashboard_usuarios(id),
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          contenido NVARCHAR(MAX) NOT NULL CHECK (ISJSON(contenido) = 1)
        );
        INSERT dbo.dashboard_migraciones(version,nombre) VALUES(16,N'solicitudes de carga y propuestas FIFO');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 17)
      BEGIN
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        CREATE INDEX IX_dashboard_precargas_fecha ON dbo.dashboard_precargas(creado_en DESC, id DESC);
        INSERT dbo.dashboard_migraciones(version,nombre) VALUES(17,N'historial de cargas por fecha');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 18)
      BEGIN
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        ALTER TABLE dbo.dashboard_precargas ADD revision INT NOT NULL CONSTRAINT DF_cargas_revision DEFAULT 1;
        CREATE TABLE dbo.dashboard_cargas_ediciones (
          id INT IDENTITY PRIMARY KEY,
          carga_id INT NOT NULL REFERENCES dbo.dashboard_precargas(id),
          revision INT NOT NULL,
          usuario_id UNIQUEIDENTIFIER NOT NULL REFERENCES dbo.dashboard_usuarios(id),
          creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
          motivo NVARCHAR(2000) NOT NULL,
          anterior NVARCHAR(MAX) NOT NULL CHECK (ISJSON(anterior)=1),
          nuevo NVARCHAR(MAX) NOT NULL CHECK (ISJSON(nuevo)=1),
          CONSTRAINT UQ_carga_edicion UNIQUE(carga_id, revision)
        );
        INSERT dbo.dashboard_migraciones(version,nombre) VALUES(18,N'edición de cargas con revisiones e historial');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      SET XACT_ABORT ON;
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 19)
      BEGIN
        BEGIN TRANSACTION;
        ALTER TABLE dbo.dashboard_precargas ADD eliminado_en DATETIME2 NULL,
          eliminado_por UNIQUEIDENTIFIER NULL REFERENCES dbo.dashboard_usuarios(id);
        INSERT dbo.dashboard_migraciones(version,nombre) VALUES(19,N'borrado lógico de cargas');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      SET XACT_ABORT ON;
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 20)
      BEGIN
        BEGIN TRANSACTION;
        ALTER TABLE dbo.prestamos ADD base_calculo NVARCHAR(12) NOT NULL
          CONSTRAINT DF_prestamos_base_calculo DEFAULT N'30_360';
        EXEC(N'ALTER TABLE dbo.prestamos ADD CONSTRAINT CK_prestamos_base_calculo CHECK (base_calculo IN (N''30_360'',N''ACTUAL_360''))');
        ALTER TABLE dbo.prestamos DROP CONSTRAINT CK_prestamos_tipo;
        ALTER TABLE dbo.prestamos ADD CONSTRAINT CK_prestamos_tipo CHECK
          (tipo_amortizacion IN (N'cuota_fija',N'capital_fijo',N'solo_interes',N'pago_unico',N'balon',N'creciente',N'extraordinarias',N'manual',N'personalizado'));
        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (20, N'préstamos: base de cálculo de interés y amortización personalizada');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(`
      SET XACT_ABORT ON;
      IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version = 21)
      BEGIN
        BEGIN TRANSACTION;
        ALTER TABLE dbo.prestamos_acreedores DROP CONSTRAINT UQ_prestamos_acreedores_nombre;
        EXEC(N'CREATE UNIQUE INDEX UX_prestamos_acreedores_nombre_vigente ON dbo.prestamos_acreedores(nombre) WHERE eliminado_en IS NULL');
        INSERT INTO dbo.dashboard_migraciones (version, nombre)
        VALUES (21, N'acreedores: nombre único solo entre vigentes');
        COMMIT TRANSACTION;
      END;
    `);

    await pool.request().query(RANKINGS_SHARING_MIGRATION);
    await pool.request().query(RANKINGS_SHARING_CODE_EXPIRY_MIGRATION);
    await pool.request().query(RANKINGS_SHARING_SLUG_MIGRATION);
    await backfillRankingsShareSlugs(pool);
    await pool.request().query(RANKINGS_SHARING_TEAM_OWNERSHIP_MIGRATION);
    await pool.request().query(RANKINGS_SHARING_ROOM_MIGRATION);
    await pool.request().query(RANKINGS_SHARING_SCREEN_MIGRATION);

    console.log(`[migrate] Base [${databaseName}] lista y actualizada.`);
  } finally {
    await pool.close();
  }
}

migrate().catch((error) => {
  console.error('[migrate] Error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
