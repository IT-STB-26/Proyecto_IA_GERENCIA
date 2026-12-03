/** Read-only comparison with the supplied December 2026 screenshots.
 * From backend: npx tsx src/scripts/reconcile-executive-reports.ts [--snapshot]
 * --snapshot applies the historical scan cutoff found from the AROS cumulative
 * weight. This diagnostic cutoff is never applied in the application.
 */
import sql from 'mssql';
import { closePool } from '../config/db';
import { runQuery } from '../services/sql.service';
import { buildExecutiveReport, EXECUTIVE_REPORTS_QUERY, ExecutiveReportRow } from '../services/executive-reports.service';

const reference: Record<string, number[]> = {
  AROS: [36072.38, 0, 0, 36072.38],
  'FRESH TAIL': [110510, 0, 0, 110510],
  'IQF COOK PEELED': [17634.53, 11413.15, 0, 6221.38],
  'IQF PEELED ND-PPV': [27015.17, 0, 0, 27015.17],
  'IQF PEELED PD': [11374.85, 1117.29, 0, 10257.56],
  'IQF WSO': [440.92, 0, 0, 440.92],
  OTROS: [38972.82, 502.82, 0, 38470],
};
const clientReference: Record<string, number[]> = {
  'AC HOLDING': [13370.74, 13033.26, 0, 337.48],
  'COMPRA MATERIA PRIMA': [110510, 0, 0, 110510],
  'FRANCIA DP': [37315.77, 0, 0, 37315.77],
  'JMC FISHERIES': [38170, 0, 0, 38170],
  'LFF UK': [25771.77, 0, 0, 25771.77],
  'RECHAZO PELADO': [16441.47, 0, 0, 16441.47],
  'RECHAZO WSO': [440.92, 0, 0, 440.92],
};
const typeReference: Record<string, number[]> = {
  'PROGRAMA|AROS': [36072.38, 0, 0, 36072.38],
  'PROGRAMA|FRESH TAIL': [110510, 0, 0, 110510],
  'PROGRAMA|IQF COOK PEELED': [13675.57, 7491.67, 0, 6183.90],
  'PROGRAMA|IQF PEELED ND-PPV': [27015.17, 0, 0, 27015.17],
  'PROGRAMA|IQF PEELED PD': [11374.85, 1117.29, 0, 10257.56],
  'PROGRAMA|IQF WSO': [440.92, 0, 0, 440.92],
  'PROGRAMA|OTROS': [802.82, 502.82, 0, 300],
  'TERCERO|IQF COOK PEELED': [3921.48, 3921.48, 0, 0],
  'TERCERO|OTROS': [38170, 0, 0, 38170],
};
const metrics = ['librasTotales', 'reempaque', 'reproceso', 'librasFinales'] as const;
async function main() {
  const snapshot = process.argv.includes('--snapshot');
  const query = snapshot ? EXECUTIVE_REPORTS_QUERY.replace('WHERE a.DiaProduccion2024 >=', 'WHERE a.FechaHoraTorre <= @Cutoff AND a.DiaProduccion2024 >=') : EXECUTIVE_REPORTS_QUERY;
  const raw = await runQuery(query, [
    {name: 'Fecha_Inicial', type: sql.Date, value: '2026-12-01'},
    {name: 'Fecha_Final', type: sql.Date, value: '2026-12-03'},
    ...(snapshot ? [{name: 'Cutoff', type: sql.DateTime2, value: new Date('2026-12-03T15:48:12.840Z')}] : []),
  ]);
  const report = buildExecutiveReport(raw as unknown as ExecutiveReportRow[], '2026-12-01', '2026-12-03');
  console.log(snapshot ? 'Corte de lecturas 2026-12-03 15:48:12.840 (hora SQL)' : 'Lecturas actuales');
  console.table(report.rows.proceso);
  console.table(report.rows['proceso-cliente']);
  console.table(report.rows.clientes);
  console.log('Totales de origen:', report.totals);
  const differences: { proceso: string; metric: string; reference: number; actual: number; difference: number }[] = [];
  let compared = 0;
  const views = [
    { reference, rows: report.rows.proceso, key: (row: ExecutiveReportRow) => row.proceso },
    { reference: clientReference, rows: report.rows.clientes, key: (row: ExecutiveReportRow) => row.cliente },
    { reference: typeReference, rows: report.rows['proceso-cliente'], key: (row: ExecutiveReportRow) => `${row.tipoCliente}|${row.proceso}` },
  ];
  for (const view of views) for (const [label, expected] of Object.entries(view.reference)) {
    const row = view.rows.find(row => view.key(row) === label);
    for (const [index, metric] of metrics.entries()) {
      const actual = Number((row?.[metric] ?? 0).toFixed(2));
      compared += 1;
      if (actual !== expected[index]) differences.push({proceso: label, metric, reference: expected[index], actual, difference: Number((actual - expected[index]).toFixed(2))});
    }
  }
  if (differences.length) console.table(differences);
  else console.log(`Las ${compared} cifras de las tres imágenes coinciden a dos decimales.`);
  if (snapshot && differences.length) throw new Error('El corte histórico difiere de las imágenes.');
  console.log('La imagen por tipo de cliente omite ALMACENAMIENTO: la aplicación lo conserva para conciliar los tres reportes.');
  for (const [view, rows] of Object.entries(report.rows)) for (const metric of metrics) {
    if (Math.abs(rows.reduce((sum, row) => sum + row[metric], 0) - report.totals[metric]) > 0.0001) throw new Error(`Descuadre en ${view}: ${metric}`);
  }
  console.log('Las tres agrupaciones concilian a precisión de origen.');
}
main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }).finally(closePool);
