import sql from 'mssql';
import { PlannedItem } from './preload-planner';
import { runQuery, SqlRow } from './sql.service';
import { buildTrazabilidadExcel } from './trazabilidad.excel';

export async function buildPreloadTraceability(items: PlannedItem[], shipment: string): Promise<Buffer | null> {
  const allocations = items.flatMap(group => group.allocations).filter(item => item.cantidadSerial > 0);
  if (!allocations.length) return null;
  const codes = [...new Set(allocations.map(item => item.codigoProduccion).filter(Boolean))];
  // Read origin metadata only; quantities and weights always come from the saved load.
  const metadata: SqlRow[] = [];
  // The plant database uses a compatibility level without OPENJSON.
  // Batch parameters to stay below SQL Server's 2100-parameter limit.
  for (let start = 0; start < codes.length; start += 500) {
    const batch = codes.slice(start, start + 500);
    metadata.push(...await runQuery(`
    SELECT op.OrdenProduccion AS codigoProduccion,
      COALESCE(NULLIF(LTRIM(RTRIM(op.FincaMadre)), ''), lr.Finca) AS finca,
      COALESCE(NULLIF(LTRIM(RTRIM(op.NoLagunaMadre)), ''), lr.laguna) AS laguna,
      op.LoteBandejas AS loteBandejas, c.NombreColor AS color
    FROM dbo.OrdenesProduccion op
    JOIN dbo.AV_LotesRemision lr ON lr.IdLoteRemision = op.FkLoteRemision
    LEFT JOIN dbo.Colores c ON c.PKcolor = op.fkColor
    WHERE op.OrdenProduccion IN (${batch.map((_, index) => `@Code${index}`).join(', ')})
  `, batch.map((value, index) => ({ name: `Code${index}`, type: sql.NVarChar(100), value }))));
  }
  const byCode = new Map(metadata.map(row => [String(row.codigoProduccion), row]));
  const rows = allocations.map(item => {
    const origin = byCode.get(item.codigoProduccion ?? '');
    const date = new Date(item.fechaProduccion);
    return {
      codigoEmbarque: shipment, contenedor: '', po: item.noOrdenCompra,
      cliente: item.nombreCliente, item: item.nombreItem, codigoItem: item.codigoItem,
      finca: origin?.finca ?? item.nombreFinca, laguna: origin?.laguna ?? item.laguna,
      fechaProduccion: Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '',
      codigoProduccion: item.codigoProduccion || item.codigoExterno,
      master: item.cantidadSerial, libras: item.pesoKilos * 2.2046,
      color: origin?.color ?? item.color, loteBandejas: origin?.loteBandejas ?? '',
    };
  }).sort((a, b) => a.item.localeCompare(b.item, 'es')
    || String(a.finca ?? '').localeCompare(String(b.finca ?? ''), 'es')
    || String(a.laguna ?? '').localeCompare(String(b.laguna ?? ''), 'es')
    || a.fechaProduccion.localeCompare(b.fechaProduccion)
    || a.codigoProduccion.localeCompare(b.codigoProduccion));
  return buildTrazabilidadExcel(rows, allocations.some(item => /\bUK\b/i.test(item.nombreCliente)));
}
