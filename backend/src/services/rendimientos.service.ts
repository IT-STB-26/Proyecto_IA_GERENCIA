import sql from 'mssql';
import { pickNumber, pickString } from '../utils/rows';
import { runQuery, SqlRow } from './sql.service';
import { runStbQuery } from './stb.service';

export interface YieldTotals {
  clasificadas: number; compradas: number; empacadas: number; sobrantes: number;
  rendimiento: number | null; merma: number;
}
export interface YieldDay extends YieldTotals {
  fecha: string; vsAnio: number | null;
  compradasFresco: number; compradasIqf: number; empacadasPrograma: number; empacadasRechazo: number;
}
/** Programa = anillos + PPV (todas sus variantes) + PTO; rechazo = PD + cook. Otros estilos (WSO) solo suman al total. */
export function packedCategory(estilo: string): 'programa' | 'rechazo' | null {
  const value = estilo.trim().toUpperCase();
  if (value === 'ANILLOS' || value === 'PTO' || /^PPV(-|$)/.test(value)) return 'programa';
  return value === 'PD' || value === 'COOK' ? 'rechazo' : null;
}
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
  const [lotRows, purchaseRows, opRows, remainderRows, closureRows, iqfRows] = await Promise.all([
    runStbQuery(`SELECT CONVERT(varchar(10),l.Fecha,23) Fecha,l.CodigoLote,l.FincaPBI Finca,l.LagunaPBI Laguna,
      t.NOMBRE_TALLA Talla,l.LibrasAdquiridas Clasificadas,l.LibrasConsumidas Consumidas,l.LibrasSaldo Saldo,
      l.Estado,l.TipoCierre,CONVERT(varchar(23),l.FechaCierre,126) FechaCierre,
      CONVERT(varchar(23),l.FechaRegistro,126) FechaRegistro
      FROM dbo.CL_LoteCompra l LEFT JOIN dbo.DCP_TALLAS t ON t.ID_TALLA=l.IdTalla
      WHERE l.Fecha>=@desde AND l.Fecha<DATEADD(day,1,@hasta) ORDER BY l.Fecha,l.CodigoLote`, params),
    runQuery(`SELECT CONVERT(varchar(10),mp.FechaProduccion,23) Fecha,lr.Finca,lr.Laguna,lr.Ciclo,
      op.FkLoteRemision LoteRemision,SUM(mp.PesoLibras) Compradas
      FROM dbo.AV_MateriaPrima mp
      JOIN dbo.OrdenesProduccion op ON op.IdOrdenProduccion=mp.IdOrdenProduccion
      LEFT JOIN dbo.AV_LotesRemision lr ON lr.IdLoteRemision=op.FkLoteRemision
      WHERE mp.TipoMateria='FRESCO' AND mp.FechaProduccion>=@desde AND mp.FechaProduccion<DATEADD(day,1,@hasta)
      GROUP BY mp.FechaProduccion,lr.Finca,lr.Laguna,lr.Ciclo,op.FkLoteRemision`, params),
    runQuery(`SELECT op.OrdenProduccion,CONVERT(varchar(10),op.FechaProduccion,23) FechaProduccion,
      LTRIM(RTRIM(op.LoteProduccion)) CodigoLote,op.CodigoItem,op.DescripcionItem,op.TotalLibras Empacadas,
      a.TipoOP,a.Finca,a.Laguna,a.Ciclo,op.FkLoteRemision LoteRemision,i.EstiloFinal,
      (SELECT COUNT(DISTINCT s.FkMaster) FROM dbo.Seriales s WHERE s.FkOrdenProduccion=op.IdOrdenProduccion) Masteres
      FROM dbo.AV_OrdenesProduccion_TotalLibras op
      LEFT JOIN dbo.AV_OrdenesProduccion a ON a.IdOrdenProduccion=op.IdOrdenProduccion
      LEFT JOIN dbo.AV_Items i ON i.IdItem=op.fkItem
      WHERE (SUBSTRING(op.LoteProduccion,5,2) BETWEEN SUBSTRING(CONVERT(varchar(10),@desde,23),3,2) AND SUBSTRING(CONVERT(varchar(10),@hasta,23),3,2)
        OR (op.FechaProduccion>=@desde AND op.FechaProduccion<DATEADD(day,1,@hasta)))
        AND op.LoteProduccion LIKE '[0-9][0-9][0-9][0-9][0-9][0-9]-%' ORDER BY op.FechaProduccion,op.OrdenProduccion`, params),
    runQuery(`SELECT CONVERT(varchar(10),FechaOrigen,23) Fecha,SUM(Libras) Sobrantes FROM dbo.SobrantesMasteres
      WHERE Anulado=0 AND FechaOrigen>=@desde AND FechaOrigen<DATEADD(day,1,@hasta) GROUP BY FechaOrigen`, params),
    runQuery(`SELECT CONVERT(varchar(10),FechaInicio,23) Desde,CONVERT(varchar(10),FechaFinal,23) Hasta
      FROM dbo.CierresFechasCompras WHERE FechaInicio<DATEADD(day,1,@hasta) AND FechaFinal>=@desde`, params),
    runQuery(`SELECT CONVERT(varchar(10),FechaProduccion,23) Fecha,SUM(PesoLibras) CompradasIqf FROM dbo.AV_MateriaPrima
      WHERE TipoMateria='IQF' AND FechaProduccion>=@desde AND FechaProduccion<DATEADD(day,1,@hasta) GROUP BY FechaProduccion`, params),
  ]);
  const lotByCode = new Map(lotRows.map(row => [pickString(row, 'CodigoLote').trim(), row]));
  const ops = opRows.flatMap(row => {
    const codigoLote = pickString(row, 'CodigoLote').trim();
    const lot = lotByCode.get(codigoLote);
    return lot ? [{ fecha: date(lot, 'Fecha'), codigoLote, orden: pickString(row, 'OrdenProduccion'), fechaProduccion: date(row, 'FechaProduccion'), tipoOrden: pickString(row, 'TipoOP'), finca: pickString(row, 'Finca'), laguna: pickString(row, 'Laguna'), ciclo: pickString(row, 'Ciclo'), loteRemision: pickNumber(row, 'LoteRemision'), masteres: pickNumber(row, 'Masteres'), item: pickString(row, 'CodigoItem'), descripcion: pickString(row, 'DescripcionItem'), empacadas: pickNumber(row, 'Empacadas') }] : [];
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
  // El total comprado ya incluye lo congelado como IQF; fresco es el resto.
  const iqfByDay = new Map(iqfRows.map(row => [date(row, 'Fecha'), pickNumber(row, 'CompradasIqf')]));
  const packedByDay = new Map<string, { programa: number; rechazo: number }>();
  opRows.forEach(row => {
    const lot = lotByCode.get(pickString(row, 'CodigoLote').trim());
    const category = packedCategory(pickString(row, 'EstiloFinal'));
    if (!lot || !category) return;
    const fecha = date(lot, 'Fecha');
    const packed = packedByDay.get(fecha) ?? { programa: 0, rechazo: 0 };
    packed[category] += pickNumber(row, 'Empacadas');
    packedByDay.set(fecha, packed);
  });
  const summary = (start: string) => {
    const sums = [...daily].filter(([fecha]) => fecha >= start && fecha <= fechaFinal).reduce((s, [, r]) => ({ clasificadas: s.clasificadas + r.clasificadas, compradas: s.compradas + r.compradas, empacadas: s.empacadas + r.empacadas, sobrantes: s.sobrantes + r.sobrantes }), { clasificadas: 0, compradas: 0, empacadas: 0, sobrantes: 0 });
    return yieldTotals(sums.clasificadas, sums.compradas, sums.empacadas, sums.sobrantes);
  };
  const anio = summary(yearStart), mes = summary(monthStart), periodo = summary(fechaInicial);
  const diario: YieldDay[] = [...daily].filter(([fecha]) => fecha >= fechaInicial && fecha <= fechaFinal).sort(([a], [b]) => a.localeCompare(b)).map(([fecha, r]) => {
    const totals = yieldTotals(r.clasificadas, r.compradas, r.empacadas, r.sobrantes);
    const compradasIqf = iqfByDay.get(fecha) ?? 0, packed = packedByDay.get(fecha);
    return { fecha, ...totals, compradasFresco: r.compradas - compradasIqf, compradasIqf,
      empacadasPrograma: packed?.programa ?? 0, empacadasRechazo: packed?.rechazo ?? 0, merma: r.empacadas + r.sobrantes - r.compradas, vsAnio: totals.rendimiento !== null && anio.rendimiento !== null ? totals.rendimiento - anio.rendimiento : null };
  });
  const selectedOps = ops.filter(row => row.fecha >= fechaInicial && row.fecha <= fechaFinal);
  const packedByLot = new Map<string, number>();
  ops.forEach(row => packedByLot.set(row.codigoLote, (packedByLot.get(row.codigoLote) ?? 0) + row.empacadas));
  const lotes = lotRows.filter(row => date(row, 'Fecha') >= fechaInicial).map(row => {
    const codigoLote = pickString(row, 'CodigoLote').trim(), clasificadas = pickNumber(row, 'Clasificadas'), empacadas = packedByLot.get(codigoLote) ?? 0;
    return { fecha: date(row, 'Fecha'), codigoLote, finca: pickString(row, 'Finca'), laguna: pickString(row, 'Laguna'), talla: pickString(row, 'Talla'), clasificadas, consumidas: pickNumber(row, 'Consumidas'), saldo: pickNumber(row, 'Saldo'), estado: pickString(row, 'Estado'), tipoCierre: pickString(row, 'TipoCierre') || null, fechaCierre: pickString(row, 'FechaCierre') || null, fechaRegistro: pickString(row, 'FechaRegistro') || null, empacadas, rendimiento: clasificadas > 0 ? empacadas / clasificadas * 100 : null };
  });
  // Cada OP ya contiene su peso y su conteo de másteres sin multiplicar uniones.
  const ordenes = selectedOps;
  type Detail = { fecha: string; finca: string; laguna: string; ciclo: string; loteRemision: number;
    compradas: number; procesadas: number; empacadas: number; merma: number; estado: string };
  const details = new Map<string, Detail>();
  const detail = (fecha: string, row: { finca: string; laguna: string; ciclo: string; loteRemision: number }) => {
    const key = `${fecha}|${row.loteRemision}`;
    if (!details.has(key)) details.set(key, { finca: row.finca, laguna: row.laguna, ciclo: row.ciclo, loteRemision: row.loteRemision,
      fecha, compradas: 0, procesadas: 0, empacadas: 0, merma: 0,
      estado: closureRows.some(closure => fecha >= date(closure, 'Desde') && fecha <= date(closure, 'Hasta')) ? 'CERRADO' : 'ABIERTO' });
    return details.get(key)!;
  };
  purchaseRows.forEach(row => {
    const fecha = date(row, 'Fecha');
    if (fecha < fechaInicial || fecha > fechaFinal) return;
    detail(fecha, { finca: pickString(row, 'Finca'), laguna: pickString(row, 'Laguna'), ciclo: pickString(row, 'Ciclo'), loteRemision: pickNumber(row, 'LoteRemision') }).compradas += pickNumber(row, 'Compradas');
  });
  selectedOps.forEach(row => { detail(row.fecha, row).empacadas += row.empacadas; });
  // Procesadas usa la fecha real de la OP, incluso si la compra quedó fuera del rango.
  opRows.forEach(row => {
    const fecha = date(row, 'FechaProduccion');
    if (fecha < fechaInicial || fecha > fechaFinal) return;
    detail(fecha, { finca: pickString(row, 'Finca'), laguna: pickString(row, 'Laguna'), ciclo: pickString(row, 'Ciclo'), loteRemision: pickNumber(row, 'LoteRemision') }).procesadas += pickNumber(row, 'Empacadas');
  });
  const detalle = [...details.values()].map(row => ({ ...row, merma: row.compradas - row.procesadas }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.finca.localeCompare(b.finca) || a.laguna.localeCompare(b.laguna) || a.loteRemision - b.loteRemision);
  return { anio, mes, periodo, lagunas: new Set(lotRows.filter(row => date(row, 'Fecha') >= fechaInicial).map(row => `${pickString(row, 'Finca').trim()}|${pickString(row, 'Laguna').trim()}`)).size,
    diario, lotes, ordenes, detalle,
    actualizado: new Date().toISOString(), fechaInicial, fechaFinal };
}
