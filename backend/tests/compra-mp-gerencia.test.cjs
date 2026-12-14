const assert = require('node:assert/strict');
const {test,after}=require('node:test');
const axios=require('axios');
const service=require('../dist/services/compra-mp-gerencia.service');
const {env}=require('../dist/config/env');
const {closeRedis}=require('../dist/config/redis');
after(closeRedis);
const row={mes:'2026-11',proveedor_id:'p-1',proveedor:'Proveedor',gramaje:'Pequeño',talla:'41/50',codigos:2,lbs_wso:65,lbs_hoso:100,monto_usd:202.5,lbs_wso_sin_precio:25,precio_promedio_usd_lb_wso:2.7,lbs_wso_precio_compromiso:50,lbs_wso_precio_factura:25};
const monthly={generado:'2026-12-04T10:00:00Z',cantidad:1,totales:{lbs_wso:65,lbs_hoso:100,monto_usd:202.5,lbs_wso_sin_precio:25},filas:[row]};
const commitment={id:1,proveedor_id:'p-1',proveedor:'Proveedor',periodo:'2026 - 2027',fecha_inicio:'2026-01-01',fecha_fin:'2027-01-01',
 tamanos:[{gramaje:'Pequeño',lbs_acordadas:90,lbs_entregadas_wso:65,lbs_entregadas_hoso:100,lbs_pendientes:-10,cumplimiento_pct:111.11,monto_entregado_usd:202.5}],
 tallas:[{gramaje:'Pequeño',talla:'41/50',lbs_acordadas:null,precio_usd:2.7,monto_acordado_usd:null,lbs_entregadas_wso:65,lbs_entregadas_hoso:100,monto_entregado_usd:202.5,lbs_pendientes:null,ultima_entrega:'2026-11-30'}]};

test('Filtros: mes por defecto, fechas estrictas, proveedor y talla solo donde aplica',()=>{
 assert.deepEqual(service.compraMpFilters({},'2026-12-04','mensual'),{desde:'2026-12-01',hasta:'2026-12-04'});
 assert.deepEqual(service.compraMpFilters({desde:'2026-11-01',hasta:'2026-11-30',proveedor_id:'p-1',talla:'41/50',vista:'fecha'},'2026-12-04','compromisos'),{desde:'2026-11-01',hasta:'2026-11-30',proveedor_id:'p-1',vista:'fecha'});
 for(const query of [{desde:'2026-02-30'},{desde:'2026-12-05',hasta:'2026-12-04'},{proveedor_id:[]},{talla:{}},{vista:'otro'}]) assert.throws(()=>service.compraMpFilters(query,'2026-12-04','compromisos'),error=>error.statusCode===400);
});
test('Compras conserva montos, precios ponderados y libras sin precio enviados por origen',()=>{
 const data=service.normalizeCompraMpMonthly(monthly);
 assert.deepEqual(data.totales,monthly.totales);assert.deepEqual(data.filas[0],row);
 assert.equal(service.normalizeCompraMpMonthly({...monthly,filas:[{...row,precio_promedio_usd_lb_wso:null}]}).filas[0].precio_promedio_usd_lb_wso,null);
 for(const payload of [{},null,[],{...monthly,filas:[{...row,monto_usd:'202.5'}]},{...monthly,filas:[{...row,mes:'2026-13'}]}]) assert.throws(()=>service.normalizeCompraMpMonthly(payload),error=>error.statusCode===502);
 assert.equal(service.normalizeCompraMpMonthly({...monthly,filas:[],totales:{lbs_wso:0,lbs_hoso:0,monto_usd:0,lbs_wso_sin_precio:0}}).cantidad,0);
});
test('Mensual admite gramaje nulo del origen sin perder filas, libras ni costos',()=>{
 const source={...row,gramaje:null};
 const data=service.normalizeCompraMpMonthly({...monthly,filas:[row,source]});
 assert.equal(data.cantidad,2);
 assert.deepEqual(data.filas[1],{...source,gramaje:'Sin gramaje'});
 assert.deepEqual(data.totales,monthly.totales);
 for(const gramaje of [undefined,{},42]) assert.throws(()=>service.normalizeCompraMpMonthly({...monthly,filas:[{...row,gramaje}]}),error=>error.statusCode===502);
});
test('Compromisos conserva null por talla, negativos por sobreentrega y cumplimiento mayor a 100',()=>{
 const data=service.normalizeCompraMpCommitments({vista:'pedido',compromisos:[commitment]});
 assert.equal(data.compromisos[0].tallas[0].lbs_acordadas,null);assert.equal(data.compromisos[0].tallas[0].lbs_pendientes,null);
 assert.equal(data.compromisos[0].tamanos[0].lbs_pendientes,-10);assert.equal(data.compromisos[0].tamanos[0].cumplimiento_pct,111.11);
 assert.throws(()=>service.normalizeCompraMpCommitments({vista:'otro',compromisos:[]}),error=>error.statusCode===502);
});
test('Precios no reconstruye promedios y conserva acuerdos vigentes',()=>{
 const price={proveedor:'Proveedor',gramaje:'Pequeño',talla:'41/50',lbs_hoso:100,monto_usd:202.5,precio_promedio_usd:2.7,precio_min_usd:2.5,precio_max_usd:2.9,primera_compra:'2026-11-01',ultima_compra:'2026-11-30',precios_compromiso:[{compromiso_id:1,periodo:'2026',fecha_inicio:'2026-01-01',fecha_fin:'2026-12-31',precio_usd:2.7,lbs_acordadas:null}]};
 assert.deepEqual(service.normalizeCompraMpPrices({filas:[price]}).filas[0],price);
});
test('Transporte: dominio configurado, llave en encabezado y errores sin exponerla',async t=>{
 const originalKey=env.API_KEY_GERENCIA_AI;env.API_KEY_GERENCIA_AI='test-only-key';t.after(()=>{env.API_KEY_GERENCIA_AI=originalKey;});
 const mocked=t.mock.method(axios,'get',async(url,options)=>{
  assert.equal(url,env.COMPRA_MP_API_URL.replace(/\/$/,'')+'/mensual');assert.equal(options.headers['x-api-key'],'test-only-key');
  assert.deepEqual(options.params,{desde:'2026-11-01',hasta:'2026-11-30'});assert.equal(options.maxRedirects,0);
  return {data:monthly};
 });
 await service.getCompraMpGerencia('mensual',{desde:'2026-11-01',hasta:'2026-11-30'},true);
 mocked.mock.mockImplementation(async()=>{throw {isAxiosError:true,response:{status:401},config:{headers:{'x-api-key':'test-only-key'}}};});
 await assert.rejects(service.getCompraMpGerencia('mensual',{desde:'2026-11-01',hasta:'2026-11-30'},true),error=>error.statusCode===502&&!JSON.stringify(error).includes('test-only-key'));
 mocked.mock.mockImplementation(async()=>{throw {isAxiosError:true,code:'ETIMEDOUT'};});
 await assert.rejects(service.getCompraMpGerencia('mensual',{desde:'2026-11-01',hasta:'2026-11-30'},true),error=>error.statusCode===504);
});
test('HTTP exige permiso y rechaza filtros inválidos antes de contactar al origen',async()=>{
 const express=require('express');const app=express();const router=require('../dist/routes/dashboard.routes').default;const {errorHandler}=require('../dist/middleware/errorHandler');
 app.use((req,res,next)=>{res.locals.authUser={esAdministrador:false,permisos:req.headers['x-test-mp']==='yes'?['compra_mp_gerencia']:['compra_materia_prima']};next();});app.use('/api/dashboard',router);app.use(errorHandler);
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 try { const base=`http://127.0.0.1:${server.address().port}/api/dashboard/compra-mp-gerencia`;
  for(const report of ['mensual','compromisos','precios']) assert.equal((await fetch(`${base}/${report}`)).status,403);
  assert.equal((await fetch(`${base}/mensual?desde=2026-02-30`,{headers:{'x-test-mp':'yes'}})).status,400);
 } finally {await new Promise(resolve=>server.close(resolve));}
});
test('Los tres endpoints reales del dominio responden con datos validados y filtros', {skip:process.env.COMPRA_MP_LIVE_TEST!=='true'},async()=>{
 for(const report of ['mensual','compromisos','precios']) {
  const result=await service.getCompraMpGerencia(report,{desde:'2026-11-01',hasta:'2026-11-30',...(report==='compromisos'?{vista:'pedido'}:{})},true);
  assert.ok(result.cantidad>0);assert.ok(result.fetchedAt);
  if(report==='mensual') {
   const first=result.filas[0];const selected=await service.getCompraMpGerencia(report,{desde:'2026-11-01',hasta:'2026-11-30',proveedor_id:first.proveedor_id,talla:first.talla},true);
   assert.ok(selected.filas.length>0);assert.ok(selected.filas.every(row=>row.proveedor_id===first.proveedor_id&&row.talla===first.talla));
  }
 }
});

test('Calendario diario/semanal/mensual conserva fronteras entre años y limita rangos diarios',()=>{
 const {compraMpPeriodRanges:ranges}=service;
 assert.deepEqual(ranges('dia','2026-12-31','2027-01-01','2026-12-04').map(r=>r.key),['2026-12-31','2027-01-01']);
 const weeks=ranges('semana','2026-01-01','2026-12-04','2026-01-01');
 assert.equal(weeks.length,12);assert.equal(weeks[11].desde,'2025-12-29');assert.equal(weeks[11].hasta,'2026-01-01');
 assert.deepEqual(ranges('mes','2026-11-01','2026-11-30','2026-12-04'),[{key:'mensual',desde:'2026-01-01',hasta:'2026-12-04'}]);
 assert.throws(()=>ranges('dia','2025-01-01','2026-12-04','2026-12-04'),e=>e.statusCode===400);
});
test('Detalle diario consulta cada fecha, suma por proveedor y conserva costos; nunca distribuye el mensual',async t=>{
 const originalKey=env.API_KEY_GERENCIA_AI;env.API_KEY_GERENCIA_AI='test-only-key';t.after(()=>{env.API_KEY_GERENCIA_AI=originalKey;});
 const requested=[];let active=0,maxActive=0;
 t.mock.method(axios,'get',async(_url,{params})=>{
  assert.equal(params.desde,params.hasta);requested.push(params.desde);active++;maxActive=Math.max(active,maxActive);
  await new Promise(resolve=>setTimeout(resolve,5));active--;
  const index=Number(params.desde.slice(8));
  return {data:{...monthly,filas:[{...row,lbs_hoso:index*100,monto_usd:index*270},{...row,talla:'51/60',lbs_hoso:index*10,monto_usd:index*25}]}};
 });
 const result=await service.getCompraMpPeriods('dia',{desde:'2026-12-01',hasta:'2026-12-06'},'2026-12-06',true);
 assert.equal(requested.length,6);assert.ok(maxActive<=4);assert.equal(result.rows.length,6);
 assert.equal(result.rows.find(row=>row.fecha==='2026-12-01').librasHoso,110);
 assert.equal(result.rows.find(row=>row.fecha==='2026-12-01').librasWso,130);
 assert.equal(result.rows.find(row=>row.fecha==='2026-12-03').costoUsd,885);
});
test('Un error de origen cancela la consolidación sin entregar días parciales como ceros',async t=>{
 const originalKey=env.API_KEY_GERENCIA_AI;env.API_KEY_GERENCIA_AI='test-only-key';t.after(()=>{env.API_KEY_GERENCIA_AI=originalKey;});
 t.mock.method(axios,'get',async(_url,{params})=>{if(params.desde==='2026-12-02')throw {isAxiosError:true,response:{status:503}};return {data:monthly};});
 await assert.rejects(service.getCompraMpPeriods('dia',{desde:'2026-12-01',hasta:'2026-12-06'},'2026-12-06',true),e=>e.statusCode===502);
});
