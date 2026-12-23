const {test}=require('node:test');
const assert=require('node:assert/strict');
const rankings=require('../dist/services/rankings.service');
const dashboard=require('../dist/services/dashboard.service');
const cache=require('../dist/utils/ttlCache');
const calls=[];
rankings.getEmployeeRankings=async(process,_from,_to,salaId=null)=>(calls.push([process,salaId]),{updatedAt:'2026-12-22',totalEmployees:20,employees:Array.from({length:20},(_,i)=>({employeeId:i+100,position:i+1,name:`Nombre ${i}`,pounds:10,privateSalary:999}))});
dashboard.getPeladoPorSala=async()=>({dia:'2026-12-22',actualizado:'2026-12-22',horasTranscurridas:8,detalleTallas:[{employeeId:123}],salas:[{
  sala:'SALA #1',tallaMasPelada:'61/70',tallasHoy:[{talla:'61/70',libras:100,employeeId:123}],personasActivas:5,librasPeladasHoy:100,librasPorHora:12.5,horasTrabajadas:8,pagoAcumuladoHoy:999,librasUltimos30Min:99,
}]});
cache.withTtlCache=async(_key,_ttl,load)=>load();
const config=require('../dist/services/shared-config.service');
config.getRankingsRoomGoals=async()=>({1:6000,2:2500});
config.getPeelingDailyHoursGoal=async()=>9;
// Personas con 2 o más pesas por sala (consulta de Rankings).
const stb=require('../dist/services/stb.service');
const stbCalls=[];
stb.runStbQuery=async(query,params)=>(stbCalls.push({query,params}),[{Sala:'SALA #1 ',Personas:3}]);
const {getSharedRankingsSnapshot}=require('../dist/services/rankings-sharing.service');
test('la pantalla pública entrega solo top 10 y columnas visibles, sin IDs, pagos o detalles privados',async()=>{
  const data=await getSharedRankingsSnapshot();
  assert.equal(data.pelado.employees.length,10);
  assert.equal('descabezado' in data,false);
  assert.deepEqual(Object.keys(data.pelado.employees[0]).sort(),['name','position','pounds']);
  assert.equal(data.rooms.salas[0].librasPeladasHoy,100);
  const serialized=JSON.stringify(data);
  for(const excluded of ['employeeId','pagoAcumuladoHoy','privateSalary','detalleTallas','librasUltimos30Min'])assert.ok(!serialized.includes(excluded),excluded);
});

test('pantalla por sala: antes de 8:30 muestra todas las salas, después solo la suya; meta de la sala',async()=>{
  const {getRankingsSnapshot}=require('../dist/services/rankings-views.service');
  // 14:00 UTC = 8:00 en Tegucigalpa; 15:00 UTC = 9:00.
  calls.length=0;
  const early=await getRankingsSnapshot({id:1,nombre:'SALA #1'},new Date('2026-12-23T14:00:00Z'));
  assert.deepEqual(calls,[['pelado',null]]);
  assert.equal(early.pelado.alcance,'todas');
  calls.length=0;
  const late=await getRankingsSnapshot({id:1,nombre:'SALA #1'},new Date('2026-12-23T15:00:00Z'));
  assert.deepEqual(calls,[['pelado',1]]);
  assert.equal(late.pelado.alcance,'sala');
  assert.deepEqual(late.view,{tipo:'sala',sala:'SALA #1'});
  assert.deepEqual(late.meta,{metaLibras:6000,libras:100,librasPorHora:12.5,personas:3,horasTranscurridas:8,horasJornada:9},'solo cuenta quien tiene 2 o más pesas');
  assert.equal(late.rooms.salas[0].personasActivas,3);
  assert.equal(early.rooms.salas[0].personasActivas,3,'la regla aplica todo el día');
  assert.equal('descabezado' in late,false);
  const general=await getRankingsSnapshot(null,new Date('2026-12-23T15:00:00Z'));
  assert.equal(general.pelado.alcance,'todas');
  assert.equal(general.meta.metaLibras,8500,'la vista general suma las metas de las salas');
  assert.ok(!JSON.stringify(late).includes('employeeId'));
});
test('el filtro por sala solo afecta a pelado y usa parámetro',()=>{
  const {rankingsQuery}=require('../dist/services/rankings.service');
  assert.match(rankingsQuery('pelado',true),/l\.ID_SALA = @Sala/);
  assert.doesNotMatch(rankingsQuery('pelado'),/@Sala/);
  assert.doesNotMatch(rankingsQuery('descabezado',true),/@Sala/);
});

test('Producción en tiempo real en el televisor: solo indicadores visibles, sin pagos ni datos de empleados',async()=>{
  const live=require('../dist/services/production-live.service');
  const ok=data=>({ok:true,data});
  live.getProductionLive=async()=>({actualizado:'2026-12-23T15:00:00Z',
    descabezado:ok({dia:'2026-12-23',actualizado:'x',librasColaDia:10,librasEnterasSemana:20,librasEnterasMes:30,personasDia:9,librasPromedioPorHora:5,
      salas:[{sala:'SALA DESCABEZADO',personasActivas:4,pagoAcumuladoHoy:999,librasUltimos30Min:1}]}),
    clasificado:ok({resumen:{dia:'x',actualizado:'x',semanaInicio:'x',semanaFin:'x',librasClasificadasHoy:1,librasClasificadasSemana:2,librasClasificadasMes:3,librasClasificadasPorHora:4},
      maquinas:[{maquina:'M1',libras:5,horas:2,librasPorHora:2.5}],personasPorMaquina:[{numero:1,personas:3}]}),
    pelado:{ok:false,error:'No se pudieron cargar los datos de pelado.'},
    iqf:ok({dia:'x',actualizado:'x',lineas:[{linea:'IQF 1 (A)',libras:7,librasPorHora:1,employeeId:5}],turnos:[{privateSalary:1}],personasPorIqf:[{numero:1,personas:2}]})});
  const {getSharedRankingsSnapshot}=require('../dist/services/rankings-sharing.service');
  const data=await getSharedRankingsSnapshot({pantalla:'produccion',salaId:null,salaNombre:null});
  assert.equal(data.pantalla,'produccion');
  assert.equal(data.produccion.descabezado.data.librasColaDia,10);
  assert.deepEqual(data.produccion.descabezado.data.salas,[{sala:'SALA DESCABEZADO',personasActivas:4}]);
  assert.equal(data.produccion.pelado.ok,false);
  assert.deepEqual(data.produccion.iqf.data.lineas,[{linea:'IQF 1 (A)',libras:7,librasPorHora:1}]);
  const serialized=JSON.stringify(data);
  for(const excluded of ['pagoAcumuladoHoy','employeeId','privateSalary','turnos','personasDia','librasUltimos30Min'])assert.ok(!serialized.includes(excluded),excluded);
});

test('personas de Rankings: 2 o más pesas en la sala, del día y con parámetros',()=>{
  const {RANKINGS_PEOPLE_QUERY,RANKINGS_MIN_PESAS}=require('../dist/services/rankings-views.service');
  assert.equal(RANKINGS_MIN_PESAS,2);
  assert.match(RANKINGS_PEOPLE_QUERY,/GROUP BY COALESCE\(s\.NOMBRE_SALA, 'Sin sala'\), k\.ID_EMPLEADO/);
  assert.match(RANKINGS_PEOPLE_QUERY,/HAVING COUNT\(\*\) >= @MinPesas/);
  assert.doesNotMatch(RANKINGS_PEOPLE_QUERY,/d\.HORA/);
  assert.ok(stbCalls.some(call=>call.params.some(param=>param.name==='MinPesas'&&param.value===2)));
  assert.match(RANKINGS_PEOPLE_QUERY,/h\.FECHA = @Dia/);
});
