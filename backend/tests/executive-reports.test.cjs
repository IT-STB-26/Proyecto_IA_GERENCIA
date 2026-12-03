const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const { buildExecutiveReport, executiveReportDates, EXECUTIVE_REPORTS_QUERY, getExecutiveReports, executiveDetailScope, getExecutiveDetail } = require('../dist/services/executive-reports.service');
const { runQuery } = require('../dist/services/sql.service');
const { closePool } = require('../dist/config/db');
const { closeRedis } = require('../dist/config/redis');
const sql = require('mssql');
after(async () => { await closePool(); await closeRedis(); });
const metrics = ['librasTotales','reempaque','reproceso','librasFinales','maquila'];
const row = (proceso, tipoCliente, cliente, pounds) => ({proceso,tipoCliente,cliente,librasTotales:pounds,reempaque:0,reproceso:0,librasFinales:pounds,maquila:0});

test('Las tres agrupaciones conservan almacenamiento, clientes mixtos y precisión de origen', () => {
  const report = buildExecutiveReport([
    row('IQF','ALMACENAMIENTO','AC',37.4782), row('IQF','PROGRAMA','AC',0.0049),
    {...row('IQF','TERCERO','AC',20),reempaque:20,librasFinales:0},
    {...row('OTROS','PROGRAMA','B',3),reproceso:3,librasFinales:0,maquila:6},
    row('IQF','PROGRAMA','AC',0.0049),
  ],'2026-12-01','2026-12-03');
  assert.equal(report.totals.librasTotales,60.488);
  assert.equal(report.totals.librasFinales,37.488);
  for (const rows of Object.values(report.rows)) {
    for (const metric of metrics) assert.ok(Math.abs(rows.reduce((s,r)=>s+r[metric],0)-report.totals[metric])<1e-8);
  }
  assert.equal(report.rows.clientes.length,2);
  assert.equal(report.rows.clientes[0].tipoCliente,'ALMACENAMIENTO / PROGRAMA / TERCERO');
  assert.equal(report.rows['proceso-cliente'].find(r=>r.tipoCliente==='PROGRAMA'&&r.proceso==='IQF').librasTotales,0.0098);
  assert.equal(buildExecutiveReport([],'2026-12-01','2026-12-03').totals.librasTotales,0);
});

test('Rango por defecto del mes y validación estricta de fechas', () => {
  assert.deepEqual(executiveReportDates(undefined,undefined,'2026-12-03'),{fechaInicial:'2026-12-01',fechaFinal:'2026-12-03'});
  assert.deepEqual(executiveReportDates('2024-02-29','2024-03-01','2026-12-03'),{fechaInicial:'2024-02-29',fechaFinal:'2024-03-01'});
  for (const [initial, final] of [['2026-02-29','2026-03-01'],['2026-12-04','2026-12-03'],[['2026-12-01'],'2026-12-03'],['2026-12-01',{}],['2026-2-01','2026-12-03']]) {
    assert.throws(()=>executiveReportDates(initial,final,'2026-12-03'),e=>e.statusCode===400);
  }
});

test('SQL: pesos registrados, reempaque, reproceso, fecha inclusiva y filtros ejecutivos', {skip:process.env.EXECUTIVE_REPORTS_SQL_TEST!=='true'}, async () => {
  const fixture = `
DECLARE @AV_Produccion_Diaria_2020 TABLE(NombreTipoProceso varchar(50),ClienteTipoTexto varchar(50),NombreGrupo varchar(50),fkEmpresa int,fkTipo int,PesoLibras decimal(18,4),LibrasRegistro decimal(18,4),SubTotal decimal(18,4),DiaProduccion2024 datetime,ProcesadaPlanta bit);
DECLARE @Empresas TABLE(IDEmpresa int,fkClienteProduccion int);
DECLARE @ClientesProduccion TABLE(IDCliente int,VaEjecutivo bit);
INSERT @Empresas VALUES(1,1),(2,2);
INSERT @ClientesProduccion VALUES(1,1),(2,0);
INSERT @AV_Produccion_Diaria_2020 VALUES
('FRESH TAIL','PROGRAMA','A',1,4,26404,355,0,'2026-12-01',1),
('IQF','PROGRAMA','A',1,0,100.1234,0,200.2468,'2026-12-03 23:59:59',1),
('IQF','PROGRAMA','A',1,2,20.0049,0,0,'2026-12-02',1),
('IQF','PROGRAMA','A',1,1,5.0011,0,0,'2026-12-02',1),
('IQF','ALMACENAMIENTO','A',1,0,37.4782,0,0,'2026-12-02',1),
('IQF','RECHAZO','B',2,0,999,0,0,'2026-12-02',1),
('IQF','PROGRAMA','A',1,0,999,0,0,'2026-12-02',0),
('IQF','PROGRAMA','A',1,0,999,0,0,'2026-11-30',1),
('IQF','PROGRAMA','A',1,0,999,0,0,'2026-12-04',1);`;
  const rows = await runQuery(fixture + EXECUTIVE_REPORTS_QUERY.replace(/dbo\.([A-Za-z_0-9]+)/g,'@$1'),[
    {name:'Fecha_Inicial',type:sql.Date,value:'2026-12-01'}, {name:'Fecha_Final',type:sql.Date,value:'2026-12-03'},
  ]);
  const report = buildExecutiveReport(rows,'2026-12-01','2026-12-03');
  assert.equal(report.totals.librasTotales,517.6076);
  assert.equal(report.totals.reempaque,20.0049);
  assert.equal(report.totals.reproceso,5.0011);
  assert.equal(report.totals.librasFinales,492.6016);
  assert.equal(report.totals.maquila,200.2468);
});

test('HTTP: permiso, fechas inválidas, mes por defecto y consulta real', {skip:process.env.EXECUTIVE_REPORTS_SQL_TEST!=='true'}, async () => {
  const express = require('express');
  const router = require('../dist/routes/dashboard.routes').default;
  const {errorHandler} = require('../dist/middleware/errorHandler');
  const app=express();
  app.use((req,res,next)=>{res.locals.authUser={esAdministrador:false,permisos:req.headers['x-test-executive']==='yes'?['reportes_ejecutivos']:['resumen_procesos']};next();});
  app.use('/api/dashboard',router);app.use(errorHandler);
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}/api/dashboard/reportes-ejecutivos`;
  const headers={'x-test-executive':'yes'};
  try {
    assert.equal((await fetch(base)).status,403);
    assert.equal((await fetch(`${base}/detalle?view=clientes&cliente=AC`)).status,403);
    assert.equal((await fetch(`${base}/detalle?view=proceso-cliente&proceso=IQF`,{headers})).status,400);
    const detailResponse=await fetch(`${base}/detalle?view=clientes&cliente=AC%20HOLDING&fechaInicial=2026-12-01&fechaFinal=2026-12-02`,{headers});
    assert.equal(detailResponse.status,200);
    assert.ok((await detailResponse.json()).rows.every(row=>row.cliente==='AC HOLDING'));
    assert.equal((await fetch(`${base}?fechaInicial=2026-02-30`,{headers})).status,400);
    const response=await fetch(base,{headers});assert.equal(response.status,200);
    const report=await response.json();
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Tegucigalpa',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    assert.equal(report.fechaInicial,`${today.slice(0,7)}-01`);assert.equal(report.fechaFinal,today);
    assert.ok(report.rows.proceso.length>0);
    for(const rows of Object.values(report.rows)) for(const metric of metrics) assert.ok(Math.abs(rows.reduce((sum,row)=>sum+row[metric],0)-report.totals[metric])<0.0001);
    const empty=await fetch(`${base}?fechaInicial=2099-01-01&fechaFinal=2099-01-31`,{headers});
    assert.equal(empty.status,200);assert.equal((await empty.json()).rows.proceso.length,0);
  } finally { await new Promise(resolve=>server.close(resolve)); }
});

test('Conciliación independiente con el resumen oficial en un mes y un rango histórico', {skip:process.env.EXECUTIVE_REPORTS_SQL_TEST!=='true'}, async () => {
  for (const [from,to] of [['2026-11-01','2026-11-30'],['2026-12-01','2026-12-02']]) {
    const report=await getExecutiveReports(from,to,true);
    const [official]=await runQuery(`SELECT
      SUM(CAST(PesoLibras AS decimal(28,4))) AS librasTotales,
      SUM(CASE WHEN fkTipo=2 THEN CAST(PesoLibras AS decimal(28,4)) ELSE 0 END) AS reempaque,
      SUM(CASE WHEN fkTipo=1 THEN CAST(PesoLibras AS decimal(28,4)) ELSE 0 END) AS reproceso,
      SUM(CASE WHEN fkTipo IN (1,2) THEN 0 ELSE CAST(PesoLibras AS decimal(28,4)) END) AS librasFinales,
      SUM(CAST(SubTotal AS decimal(28,4))) AS maquila
      FROM dbo.AV_Produccion_Diaria_Resumen
      WHERE DiaProduccion2024 >= @from AND DiaProduccion2024 < DATEADD(day,1,@to)
      AND VaEjecutivo=1 AND ProcesadaPlanta=1`,[
      {name:'from',type:sql.Date,value:from},{name:'to',type:sql.Date,value:to},
    ]);
    for (const metric of metrics) assert.ok(Math.abs(report.totals[metric]-Number(official[metric]))<0.0001,`${from} ${metric}: ${report.totals[metric]} vs ${official[metric]}`);
  }
});


test('El detalle valida las dimensiones y solo filtra por las de su vista', () => {
  assert.deepEqual(executiveDetailScope({view:'clientes',cliente:'AC',proceso:'NO USAR',tipoCliente:'NO USAR'}),{view:'clientes',cliente:'AC'});
  assert.deepEqual(executiveDetailScope({view:'proceso',proceso:'IQF',cliente:'NO USAR'}),{view:'proceso',proceso:'IQF'});
  assert.deepEqual(executiveDetailScope({view:'proceso-cliente',proceso:'IQF',tipoCliente:'TERCERO'}),{view:'proceso-cliente',proceso:'IQF',tipoCliente:'TERCERO'});
  for(const query of [{view:'otro'},{view:'clientes'},{view:'proceso',proceso:[]},{view:'proceso-cliente',proceso:'IQF'},{view:'clientes',cliente:' '},{view:'clientes',cliente:'x'.repeat(501)}]) {
    assert.throws(()=>executiveDetailScope(query),e=>e.statusCode===400);
  }
});

test('Las órdenes y los días concilian con la fila seleccionada en las tres vistas', {skip:process.env.EXECUTIVE_REPORTS_SQL_TEST!=='true'}, async () => {
  const from='2026-12-01',to='2026-12-02';
  const report=await getExecutiveReports(from,to,true);
  const selections=[
    {view:'proceso',proceso:'FRESH TAIL'},
    {view:'proceso',proceso:'IQF COOK PEELED'},
    {view:'proceso-cliente',proceso:'IQF COOK PEELED',tipoCliente:'TERCERO'},
    {view:'clientes',cliente:'AC HOLDING'},
  ];
  for(const scope of selections) {
    const parent=report.rows[scope.view].find(row=>Object.entries(scope).every(([key,value])=>key==='view'||row[key]===value));
    assert.ok(parent);
    const detail=await getExecutiveDetail(from,to,scope,true);
    assert.ok(detail.rows.length>0);
    for(const row of detail.rows) {
      assert.ok(row.fecha>=from&&row.fecha<=to);
      assert.ok(row.ordenProduccion&&row.talla&&row.estiloFinal);
      assert.ok(Number.isInteger(row.registros)&&row.registros>0);
      for(const [key,value] of Object.entries(scope)) if(key!=='view') assert.equal(row[key],value);
    }
    for(const metric of metrics) {
      assert.ok(Math.abs(parent[metric]-detail.totals[metric])<0.0001,`${JSON.stringify(scope)} ${metric}`);
      for(const rows of [detail.rows,detail.daily]) assert.ok(Math.abs(rows.reduce((sum,row)=>sum+row[metric],0)-detail.totals[metric])<0.0001);
    }
    if(scope.proceso==='FRESH TAIL') assert.ok(detail.rows.every(row=>row.estiloFinal==='FRESCO'));
    if(scope.view==='clientes') assert.ok(new Set(detail.rows.map(row=>row.tipoCliente)).size>1);
  }
});
