const {test}=require('node:test');
const assert=require('node:assert/strict');
const rankings=require('../dist/services/rankings.service');
const dashboard=require('../dist/services/dashboard.service');
const cache=require('../dist/utils/ttlCache');
rankings.getEmployeeRankings=async()=>({updatedAt:'2026-12-22',totalEmployees:20,employees:Array.from({length:20},(_,i)=>({employeeId:i+100,position:i+1,name:`Nombre ${i}`,pounds:10,privateSalary:999}))});
dashboard.getPeladoPorSala=async()=>({dia:'2026-12-22',actualizado:'2026-12-22',horasTranscurridas:8,detalleTallas:[{employeeId:123}],salas:[{
  sala:'SALA #1',tallaMasPelada:'61/70',tallasHoy:[{talla:'61/70',libras:100,employeeId:123}],personasActivas:5,librasPeladasHoy:100,librasPorHora:12.5,horasTrabajadas:8,pagoAcumuladoHoy:999,librasUltimos30Min:99,
}]});
cache.withTtlCache=async(_key,_ttl,load)=>load();
const {getSharedRankingsSnapshot}=require('../dist/services/rankings-sharing.service');
test('la pantalla pública entrega solo top 10 y columnas visibles, sin IDs, pagos o detalles privados',async()=>{
  const data=await getSharedRankingsSnapshot();
  assert.equal(data.pelado.employees.length,10);
  assert.deepEqual(Object.keys(data.pelado.employees[0]).sort(),['name','position','pounds']);
  assert.equal(data.rooms.salas[0].librasPeladasHoy,100);
  const serialized=JSON.stringify(data);
  for(const excluded of ['employeeId','pagoAcumuladoHoy','privateSalary','detalleTallas','librasUltimos30Min'])assert.ok(!serialized.includes(excluded),excluded);
});
