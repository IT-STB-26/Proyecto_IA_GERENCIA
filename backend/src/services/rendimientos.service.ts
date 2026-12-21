import sql from 'mssql';
import { pickNumber, pickString } from '../utils/rows';
import { runQuery, SqlRow } from './sql.service';
import { runStbQuery } from './stb.service';

export interface YieldTotals {
  clasificadas: number; compradas: number; empacadas: number; sobrantes: number;
  rendimiento: number | null; merma: number;
}
export interface YieldDay extends YieldTotals { fecha: string; vsAnio: number | null }
const date = (row: SqlRow, key: string) => {
  const value = row[key];
  return value instanceof Date ? value.toISOString().slice(0, 10) : pickString(row, key).slice(0, 10);
};
export function yieldTotals(clasificadas: number, compradas: number, empacadas: number, sobrantes: number): YieldTotals {
  return { clasificadas, compradas, empacadas, sobrantes, rendimiento: clasificadas > 0 ? empacadas / clasificadas * 100 : null, merma: compradas - clasificadas };
}

export async function getRendimientosProduccion(fechaInicial: string, fechaFinal: string) {
  const yearStart = `${fechaFinal.slice(0, 4)}-01-01`;
  const monthStart = `${fechaFinal.slice(0, 7)}-01`;
  const desde = fechaInicial < yearStart ? fechaInicial : yearStart;
  const params = [{ name: 'desde', type: sql.Date, value: desde }, { name: 'hasta', type: sql.Date, value: fechaFinal }];
  // Las libras del lote de compra son la base clasificada del reporte original.
  // Cada origen se consulta por separado para evitar multiplicar pesos al unir OP.
  const [lotRows, purchaseRows, opRows, remainderRows] = await Promise.all([
    runStbQuery(`SELECT CONVERT(varchar(10),l.Fecha,23) Fecha,l.CodigoLote,l.FincaPBI Finca,l.LagunaPBI Laguna,
      t.NOMBRE_TALLA Talla,l.LibrasAdquiridas Clasificadas
      FROM dbo.CL_LoteCompra l LEFT JOIN dbo.DCP_TALLAS t ON t.ID_TALLA=l.IdTalla
      WHERE l.Fecha>=@desde AND l.Fecha<DATEADD(day,1,@hasta) ORDER BY l.Fecha,l.CodigoLote`, params),
    runQuery(`SELECT CONVERT(varchar(10),FechaProduccion,23) Fecha,Finca,Laguna,SUM(PesoLibras) Compradas
      FROM dbo.AV_MateriaPrima WHERE TipoMateria='FRESCO' AND FechaProduccion>=@desde AND FechaProduccion<DATEADD(day,1,@hasta)
      GROUP BY FechaProduccion,Finca,Laguna`, params),
    runQuery(`SELECT op.OrdenProduccion,CONVERT(varchar(10),op.FechaProduccion,23) FechaProduccion,
      LTRIM(RTRIM(op.LoteProduccion)) CodigoLote,op.CodigoItem,op.DescripcionItem,op.TotalLibras Empacadas
      FROM dbo.AV_OrdenesProduccion_TotalLibras op
      WHERE SUBSTRING(op.LoteProduccion,5,2) BETWEEN SUBSTRING(CONVERT(varchar(10),@desde,23),3,2) AND SUBSTRING(CONVERT(varchar(10),@hasta,23),3,2)
        AND op.LoteProduccion LIKE '[0-9][0-9][0-9][0-9][0-9][0-9]-%' ORDER BY op.FechaProduccion,op.OrdenProduccion`, params),
    runQuery(`SELECT CONVERT(varchar(10),FechaOrigen,23) Fecha,SUM(Libras) Sobrantes FROM dbo.SobrantesMasteres
      WHERE Anulado=0 AND FechaOrigen>=@desde AND FechaOrigen<DATEADD(day,1,@hasta) GROUP BY FechaOrigen`, params),
  ]);
  const lotByCode = new Map(lotRows.map(row => [pickString(row, 'CodigoLote').trim(), row]));
  const ops = opRows.flatMap(row => {
    const codigoLote = pickString(row, 'CodigoLote').trim();
    const lot = lotByCode.get(codigoLote);
    return lot ? [{ fecha: date(lot, 'Fecha'), codigoLote, orden: pickString(row, 'OrdenProduccion'), fechaProduccion: date(row, 'FechaProduccion'), item: pickString(row, 'CodigoItem'), descripcion: pickString(row, 'DescripcionItem'), empacadas: pickNumber(row, 'Empacadas') }] : [];
  });
  const daily = new Map<string, { clasificadas: number; compradas: number; empacadas: number; sobrantes: number }>();
  const day = (fecha: string) => {
    if (!daily.has(fecha)) daily.set(fecha, { clasificadas: 0, compradas: 0, empacadas: 0, sobrantes: 0 });
    return daily.get(fecha)!;
  };
  lotRows.forEach(row => { day(date(row, 'Fecha')).clasificadas += pickNumber(row, 'Clasificadas'); });
  purchaseRows.forEach(row => { day(date(row, 'Fecha')).compradas += pickNumber(row, 'Compradas'); });
  ops.forEach(row => { day(row.fecha).empacadas += row.empacadas; });
  remainderRows.forEach(row => { day(date(row, 'Fecha')).sobrantes += pickNumber(row, 'Sobrantes'); });
  const summary = (start: string) => {
    const sums = [...daily].filter(([fecha]) => fecha >= start && fecha <= fechaFinal).reduce((s, [, r]) => ({ clasificadas: s.clasificadas + r.clasificadas, compradas: s.compradas + r.compradas, empacadas: s.empacadas + r.empacadas, sobrantes: s.sobrantes + r.sobrantes }), { clasificadas: 0, compradas: 0, empacadas: 0, sobrantes: 0 });
    return yieldTotals(sums.clasificadas, sums.compradas, sums.empacadas, sums.sobrantes);
  };
  const anio = summary(yearStart), mes = summary(monthStart), periodo = summary(fechaInicial);
  const diario: YieldDay[] = [...daily].filter(([fecha]) => fecha >= fechaInicial && fecha <= fechaFinal).sort(([a], [b]) => a.localeCompare(b)).map(([fecha, r]) => {
    const totals = yieldTotals(r.clasificadas, r.compradas, r.empacadas, r.sobrantes);
    return { fecha, ...totals, vsAnio: totals.rendimiento !== null && anio.rendimiento !== null ? totals.rendimiento - anio.rendimiento : null };
  });
  const selectedOps = ops.filter(row => row.fecha >= fechaInicial && row.fecha <= fechaFinal);
  const packedByLot = new Map<string, number>();
  ops.forEach(row => packedByLot.set(row.codigoLote, (packedByLot.get(row.codigoLote) ?? 0) + row.empacadas));
  const lotes = lotRows.filter(row => date(row, 'Fecha') >= fechaInicial).map(row => {
    const codigoLote = pickString(row, 'CodigoLote').trim(), clasificadas = pickNumber(row, 'Clasificadas'), empacadas = packedByLot.get(codigoLote) ?? 0;
    return { fecha: date(row, 'Fecha'), codigoLote, finca: pickString(row, 'Finca'), laguna: pickString(row, 'Laguna'), talla: pickString(row, 'Talla'), clasificadas, empacadas, rendimiento: clasificadas > 0 ? empacadas / clasificadas * 100 : null };
  });
  const opGroups = new Map<string, { orden: string; fechaProduccion: string; item: string; descripcion: string; empacadas: number }>();
  selectedOps.forEach(row => {
    const previous = opGroups.get(row.orden);
    if (previous) previous.empacadas += row.empacadas;
    else opGroups.set(row.orden, { orden: row.orden, fechaProduccion: row.fechaProduccion, item: row.item, descripcion: row.descripcion, empacadas: row.empacadas });
  });
  return { anio, mes, periodo, lagunas: new Set(lotRows.filter(row => date(row, 'Fecha') >= fechaInicial).map(row => `${pickString(row, 'Finca').trim()}|${pickString(row, 'Laguna').trim()}`)).size,
    diario, lotes, ordenes: [...opGroups.values()], detalle: selectedOps,
    actualizado: new Date().toISOString(), fechaInicial, fechaFinal };
}
