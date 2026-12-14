const { test } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { env } = require('../dist/config/env');
const { enfermeriaFilters, getEnfermeriaDashboard } = require('../dist/services/enfermeria.service');

test('Filtros de Enfermería: presets omiten fechas y custom exige ambas fechas reales', () => {
 assert.deepEqual(enfermeriaFilters({preset:'mes',desde:'invalid',hasta:'invalid',departamento:'PRODUCCION',genero:'F',extra:'ignored'}),{preset:'mes',departamento:'PRODUCCION',genero:'F'});
 assert.deepEqual(enfermeriaFilters({preset:'custom',desde:'2026-12-01',hasta:'2026-12-14'}),{preset:'custom',desde:'2026-12-01',hasta:'2026-12-14'});
 for(const q of [{preset:[]},{preset:'custom'},{preset:'custom',desde:'2026-02-30',hasta:'2026-12-14'},{preset:'custom',desde:'2026-12-15',hasta:'2026-12-14'}]) assert.throws(()=>enfermeriaFilters(q), e=>e.statusCode===400);
});

test('Transporte no almacena respuestas y oculta credenciales y datos en errores', async t => {
 const previous=env.ENFERMERIA_API_KEY; env.ENFERMERIA_API_KEY='test-secret'; t.after(()=>{env.ENFERMERIA_API_KEY=previous;});
 const body={hayDatos:false,filtros:{},opciones:{},indicadores:{},graficas:{}};
 const mock=t.mock.method(axios,'get',async(url,options)=>{
  assert.equal(url,'https://sso.esfseafood.com/api/enfermeria/dashboard');assert.equal(options.headers.Authorization,'Bearer test-secret');assert.equal(options.maxRedirects,0);return {data:body};
 });
 assert.deepEqual(await getEnfermeriaDashboard({preset:'mes'}),body);
 await getEnfermeriaDashboard({preset:'mes'});assert.equal(mock.mock.callCount(),2);
 for(const status of [401,403,500,503]) {
  mock.mock.mockImplementation(async()=>{throw {isAxiosError:true,response:{status,data:{error:'sensitive detail'}},config:{headers:{Authorization:'Bearer test-secret'}}};});
  await assert.rejects(getEnfermeriaDashboard({preset:'mes'}),e=>!e.message.includes('test-secret')&&!e.message.includes('sensitive detail')&&e.statusCode===(status===503?503:502));
 }
 mock.mock.mockImplementation(async()=>{throw {isAxiosError:true,response:{status:400,data:{error:'Género no válido'}}};});
 await assert.rejects(getEnfermeriaDashboard({genero:'X'}),e=>e.statusCode===400&&e.message==='Género no válido');
});

test('Ruta Enfermería exige su permiso y responde no-store incluso al denegar acceso', async t => {
 const express=require('express');const router=require('../dist/routes/dashboard.routes').default;const {errorHandler}=require('../dist/middleware/errorHandler');
 const app=express();app.use((req,res,next)=>{res.locals.authUser={esAdministrador:false,permisos:req.headers['x-test-access']==='yes'?['enfermeria']:['personal']};next();});app.use('/api/dashboard',router);app.use(errorHandler);
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 try {
  const url=`http://127.0.0.1:${server.address().port}/api/dashboard/enfermeria/dashboard`;
  const denied=await fetch(url);assert.equal(denied.status,403);assert.match(denied.headers.get('cache-control'),/no-store/);
  const invalid=await fetch(url+'?preset=custom',{headers:{'x-test-access':'yes'}});assert.equal(invalid.status,400);assert.match(invalid.headers.get('cache-control'),/no-store/);
 } finally {await new Promise(resolve=>server.close(resolve));}
});
