import { randomInt } from 'crypto';
import sql from 'mssql';

// Sin I, O, 0 ni 1 para evitar confusiones al escribir con el control remoto.
const SLUG_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SHARE_SLUG = /^[A-HJ-NP-Z2-9]{6}$/;
const randomFromAlphabet = (length: number) => Array.from({ length }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join('');
// Código de acceso de 8 caracteres (32^8 ≈ 1,1 billones), mostrado como K7MP-3XQ9.
// Es seguro porque vence a las 24 horas y los intentos fallidos están limitados por red y por enlace.
export const SHARE_CODE = /^[A-HJ-NP-Z2-9]{8}$/;
export const newShareCode = () => randomFromAlphabet(8);
export const formatShareCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
/** Acepta minúsculas, guiones y espacios; devuelve '' si no tiene el formato. */
export function normalizeShareCode(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 32) return '';
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  return SHARE_CODE.test(code) ? code : '';
}
export const newShareSlug = () => randomFromAlphabet(6);
export const isDuplicateKey = (error: unknown) =>
  !!error && typeof error === 'object' && 'number' in error && [2601, 2627].includes(Number((error as { number: unknown }).number));

export const RANKINGS_SHARING_MIGRATION = `
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version=22)
BEGIN
  BEGIN TRANSACTION;
  CREATE TABLE dbo.dashboard_rankings_enlaces (
    id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    creado_por UNIQUEIDENTIFIER NOT NULL REFERENCES dbo.dashboard_usuarios(id) ON DELETE CASCADE,
    nombre NVARCHAR(80) NOT NULL,
    codigo_hash VARCHAR(100) NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    revocado_en DATETIME2 NULL
  );
  CREATE INDEX IX_rankings_enlaces_creador ON dbo.dashboard_rankings_enlaces(creado_por,creado_en);
  CREATE TABLE dbo.dashboard_rankings_dispositivos (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    enlace_id UNIQUEIDENTIFIER NOT NULL REFERENCES dbo.dashboard_rankings_enlaces(id) ON DELETE CASCADE,
    revision INT NOT NULL,
    creado_en DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_rankings_dispositivos_enlace ON dbo.dashboard_rankings_dispositivos(enlace_id);
  INSERT dbo.dashboard_migraciones(version,nombre) VALUES(22,N'enlaces permanentes de Rankings con código y dispositivos revocables');
  COMMIT TRANSACTION;
END;
`;

export const RANKINGS_SHARING_CODE_EXPIRY_MIGRATION = `
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version=23)
BEGIN
  BEGIN TRANSACTION;
  ALTER TABLE dbo.dashboard_rankings_enlaces ADD codigo_expira_en DATETIME2 NOT NULL
    CONSTRAINT DF_rankings_codigo_expira DEFAULT (DATEADD(hour,24,SYSUTCDATETIME())) WITH VALUES;
  INSERT dbo.dashboard_migraciones(version,nombre) VALUES(23,N'códigos de Rankings válidos 24 horas, independientes del dispositivo');
  COMMIT TRANSACTION;
END;
`;

// Enlaces cortos y fáciles de escribir en un televisor (https://gerencia.esfseafood.com/K7MP3X).
// El índice se crea con EXEC porque la columna aún no existe al compilar el lote.
export const RANKINGS_SHARING_SLUG_MIGRATION = `
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version=24)
BEGIN
  BEGIN TRANSACTION;
  ALTER TABLE dbo.dashboard_rankings_enlaces ADD slug VARCHAR(8) NULL;
  EXEC(N'CREATE UNIQUE INDEX UX_rankings_enlaces_slug ON dbo.dashboard_rankings_enlaces(slug) WHERE slug IS NOT NULL');
  INSERT dbo.dashboard_migraciones(version,nombre) VALUES(24,N'enlaces cortos de Rankings');
  COMMIT TRANSACTION;
END;
`;

// Los enlaces son del equipo: no dependen de quien los creó. Borrar a ese usuario deja el autor vacío.
export const RANKINGS_SHARING_TEAM_OWNERSHIP_MIGRATION = `
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version=25)
BEGIN
  BEGIN TRANSACTION;
  DECLARE @fk SYSNAME = (SELECT TOP(1) fk.name FROM sys.foreign_keys fk
    JOIN sys.foreign_key_columns c ON c.constraint_object_id=fk.object_id
    WHERE fk.parent_object_id=OBJECT_ID('dbo.dashboard_rankings_enlaces')
      AND COL_NAME(c.parent_object_id,c.parent_column_id)='creado_por');
  DECLARE @dropFk NVARCHAR(400) = N'ALTER TABLE dbo.dashboard_rankings_enlaces DROP CONSTRAINT ' + QUOTENAME(@fk);
  IF @fk IS NOT NULL EXEC sp_executesql @dropFk;
  DROP INDEX IX_rankings_enlaces_creador ON dbo.dashboard_rankings_enlaces;
  ALTER TABLE dbo.dashboard_rankings_enlaces ALTER COLUMN creado_por UNIQUEIDENTIFIER NULL;
  CREATE INDEX IX_rankings_enlaces_creador ON dbo.dashboard_rankings_enlaces(creado_por,creado_en);
  ALTER TABLE dbo.dashboard_rankings_enlaces ADD CONSTRAINT FK_rankings_enlaces_creador
    FOREIGN KEY (creado_por) REFERENCES dbo.dashboard_usuarios(id) ON DELETE SET NULL;
  INSERT dbo.dashboard_migraciones(version,nombre) VALUES(25,N'enlaces de Rankings independientes de su creador');
  COMMIT TRANSACTION;
END;
`;

// Cada pantalla puede mostrar una sola sala (PES_SALAS.ID_SALA de STB); NULL = vista general.
// El nombre se guarda para la lista sin consultar STB y para distinguir la sala de descabezado.
export const RANKINGS_SHARING_ROOM_MIGRATION = `
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version=26)
BEGIN
  BEGIN TRANSACTION;
  ALTER TABLE dbo.dashboard_rankings_enlaces ADD sala_id INT NULL, sala_nombre NVARCHAR(60) NULL;
  INSERT dbo.dashboard_migraciones(version,nombre) VALUES(26,N'pantallas de Rankings por sala');
  COMMIT TRANSACTION;
END;
`;

// Un mismo mecanismo de enlaces sirve a varias pantallas: Rankings y Producción en tiempo real.
export const RANKINGS_SHARING_SCREEN_MIGRATION = `
SET XACT_ABORT ON;
IF NOT EXISTS (SELECT 1 FROM dbo.dashboard_migraciones WHERE version=27)
BEGIN
  BEGIN TRANSACTION;
  ALTER TABLE dbo.dashboard_rankings_enlaces ADD pantalla VARCHAR(20) NOT NULL
    CONSTRAINT DF_rankings_enlaces_pantalla DEFAULT 'rankings' WITH VALUES;
  EXEC(N'ALTER TABLE dbo.dashboard_rankings_enlaces ADD CONSTRAINT CK_rankings_enlaces_pantalla CHECK (pantalla IN (''rankings'',''produccion''))');
  INSERT dbo.dashboard_migraciones(version,nombre) VALUES(27,N'enlaces de televisor para Producción en tiempo real');
  COMMIT TRANSACTION;
END;
`;

export async function backfillRankingsShareSlugs(pool: sql.ConnectionPool) {
  const pending = await pool.request().query<{ id: string }>('SELECT id FROM dbo.dashboard_rankings_enlaces WHERE slug IS NULL');
  for (const { id } of pending.recordset) {
    for (let attempt = 0; ; attempt++) {
      try {
        await pool.request().input('id', sql.UniqueIdentifier, id).input('slug', sql.VarChar(8), newShareSlug())
          .query('UPDATE dbo.dashboard_rankings_enlaces SET slug=@slug WHERE id=@id AND slug IS NULL');
        break;
      } catch (error) { if (!isDuplicateKey(error) || attempt >= 9) throw error; }
    }
  }
}
