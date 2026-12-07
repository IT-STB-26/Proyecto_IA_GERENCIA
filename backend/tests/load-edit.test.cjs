const {test}=require('node:test');
const assert=require('node:assert/strict');
const {applyLoadEdit,editCandidates,additionalEditCandidates,lotKey}=require('../dist/services/load-edit');
const {planPreload,itemKey}=require('../dist/services/preload-planner');
const base={nombreClientePrincipal:'Principal',nombreCliente:'Cliente',codigoItem:'ITEM',nombreItem:'Producto',estiloFinal:'IQF',marca:'Marca',talla:'71/90',empaque:'Caja',tipoItem:'PT',disponibilidad:'DISPONIBLE',fechaProduccion:'2026-10-19',noOrdenCompra:'1',codigoExterno:'A',pesoKilos:100,cantidadSerial:10,nombreFinca:'Finca',laguna:'A1',color:'A2',codigoProduccion:'PROD1'};
const second={...base,noOrdenCompra:'2',codigoProduccion:'PROD2',fechaProduccion:'2026-10-23',pesoKilos:200};
const key=itemKey(base);
const saved=planPreload([base],{},[{key,quantity:10}]);
const line=(allocations,requested=10)=>[{key,requested,allocations}];
test('reemplaza producción retirada con otra orden y recalcula kg y faltantes',()=>{
 const edited=applyLoadEdit(saved,[base,second],line([{key:lotKey(base),quantity:4},{key:lotKey(second),quantity:6}]));
 assert.equal(edited[0].assigned,10);assert.equal(edited[0].missing,0);assert.equal(edited[0].pesoKilos,160);
 assert.equal(saved[0].allocations[0].cantidadSerial,10);
});
test('puede reducir y dejar un faltante o cambiar cantidad solicitada',()=>{
 const edited=applyLoadEdit(saved,[base],line([{key:lotKey(base),quantity:6}],12));
 assert.equal(edited[0].missing,6);assert.equal(edited[0].pesoKilos,60);
});
test('conserva la asignación histórica aunque ya no aparezca en inventario',()=>{
 const edited=applyLoadEdit(saved,[],line([{key:lotKey(base),quantity:10}]));
 assert.equal(edited[0].pesoKilos,100);assert.equal(edited[0].assigned,10);
});
test('no permite aumentar una producción agotada ni exceder stock actual',()=>{
 assert.throws(()=>applyLoadEdit(saved,[],line([{key:lotKey(base),quantity:11}],11)),/existencia/);
 assert.throws(()=>applyLoadEdit(saved,[second],line([{key:lotKey(second),quantity:11}],11)),/existencia/);
});
test('no ofrece otro cliente ni empaque',()=>{
 const others=[{...second,nombreCliente:'Otro'},{...second,empaque:'Otro'}];
 assert.equal(editCandidates(saved,others)[0].lots.length,1);
 assert.throws(()=>applyLoadEdit(saved,others,line([{key:lotKey(others[0]),quantity:1}])),/existencia/);
});
test('rechaza duplicados, cantidades fraccionarias y sobreasignaciones',()=>{
 assert.throws(()=>applyLoadEdit(saved,[base],line([{key:lotKey(base),quantity:1},{key:lotKey(base),quantity:1}])),/Revisa/);
 assert.throws(()=>applyLoadEdit(saved,[base],line([{key:lotKey(base),quantity:1.5}])),/enteros/);
 assert.throws(()=>applyLoadEdit(saved,[base],line([{key:lotKey(base),quantity:10}],9)),/supera/);
 assert.throws(()=>applyLoadEdit(saved,[base],[]),/Revisa/);
});
test('guarda exclusiones del autocompletado y permite conservar cantidades parciales',()=>{
 const lines=line([{key:lotKey(second),quantity:10}]);lines[0].excludedLots=[lotKey(base)];
 const edited=applyLoadEdit(saved,[base,second],lines);
 assert.deepEqual(edited[0].excludedLots,[lotKey(base)]);
 assert.deepEqual(editCandidates(edited,[base,second])[0].excludedLots,[lotKey(base)]);
 lines[0].allocations=[{key:lotKey(base),quantity:1}];
 const partial=applyLoadEdit(saved,[base,second],lines);
 assert.equal(partial[0].assigned,1);
 assert.equal(partial[0].missing,9);
 assert.deepEqual(partial[0].excludedLots,[lotKey(base)]);
});

test('rebaja solo asignaciones del cliente y lote, sin duplicar descuentos ni negativos',()=>{
 const {subtractLoad}=require('../dist/services/load-remainder');
 const partial=planPreload([base],{},[{key,quantity:6}]);
 const other={...base,nombreCliente:'Otro'};
 const held={...base,disponibilidad:'RETENIDO'};
 const inventory=[{...base,cantidadSerial:4,pesoKilos:40},{...base,cantidadSerial:4,pesoKilos:40},second,other,held];
 const remaining=subtractLoad(inventory,partial,'Cliente');
 assert.deepEqual(remaining.map(row=>row.cantidadSerial),[0,2,10,10,10]);
 assert.deepEqual(remaining.map(row=>row.pesoKilos),[0,20,200,100,100]);
 assert.equal(inventory[0].cantidadSerial,4);
 assert.equal(subtractLoad([base],saved,'Cliente')[0].cantidadSerial,0);
 const exhausted=subtractLoad([{...base,cantidadSerial:2,pesoKilos:20}],saved,'Cliente');
 assert.equal(exhausted[0].cantidadSerial,0);assert.equal(exhausted[0].pesoKilos,0);
 const next=planPreload(remaining,{},[{key,quantity:5}]);
 assert.equal(next[0].allocations[0].cantidadSerial,5);
 assert.equal(next[0].allocations[0].codigoProduccion,held.codigoProduccion);
 assert.equal(next[0].pesoKilos,50);
});

test('toma todos los códigos completos por antigüedad antes de los parciales',()=>{
 const partial={...base,parcial:true};
 const newest={...second,fechaProduccion:'2026-10-25',codigoProduccion:'NEW'};
 const result=planPreload([partial,newest,second],{},[{key,quantity:25}])[0];
 assert.deepEqual(result.allocations.map(row=>row.codigoProduccion),['PROD2','NEW','PROD1']);
 assert.deepEqual(result.allocations.map(row=>row.cantidadSerial),[10,10,5]);
});

test('actualizar precarga agrega existencias nuevas sin duplicar lo asignado y es idempotente',()=>{
 const {completePreload}=require('../dist/services/load-edit');
 const initial=planPreload([{...base,cantidadSerial:4,pesoKilos:40}],{},[{key,quantity:10}]);
 const unchanged=completePreload(initial,[{...base,cantidadSerial:4,pesoKilos:40}]);
 assert.equal(unchanged[0].assigned,4);assert.equal(unchanged[0].missing,6);
 const completed=completePreload(initial,[base]);
 assert.equal(completed[0].assigned,10);assert.equal(completed[0].missing,0);assert.equal(completed[0].pesoKilos,100);
 assert.equal(completePreload(completed,[base])[0].assigned,10);
 assert.equal(initial[0].assigned,4);
});

test('actualizar precarga conserva históricos, exclusiones y separación de ítem y cliente',()=>{
 const {completePreload}=require('../dist/services/load-edit');
 const initial=planPreload([{...base,cantidadSerial:4,pesoKilos:40}],{},[{key,quantity:10}]);
 initial[0].excludedLots=[lotKey(second)];
 const others=[second,{...second,nombreCliente:'Otro'},{...second,empaque:'Otro'}];
 const unchanged=completePreload(initial,others);
 assert.equal(unchanged[0].assigned,4);assert.equal(unchanged[0].pesoKilos,40);
 initial[0].excludedLots=[];
 const filled=completePreload(initial,[{...second,cantidadSerial:3,pesoKilos:60}]);
 assert.equal(filled[0].assigned,7);assert.equal(filled[0].missing,3);assert.equal(filled[0].pesoKilos,100);
 assert.equal(filled[0].allocations.find(row=>row.codigoProduccion===base.codigoProduccion).cantidadSerial,4);
});


test('disponibles ahora usa el saldo actual aunque cambie respecto a la carga guardada',()=>{
 const initial=planPreload([base],{},[{key,quantity:6}]);
 for(const quantity of [3,18,0]) {
  const inventory=quantity ? [{...base,cantidadSerial:quantity,pesoKilos:quantity*10}] : [];
  const lot=editCandidates(initial,inventory)[0].lots.find(lot=>lot.key===lotKey(base));
  assert.equal(lot.current,quantity);
  assert.equal(lot.assigned,6);
  assert.equal(lot.maximum,Math.max(quantity,6));
 }
 assert.equal(initial[0].initialStock[0].cantidadSerial,10);
 assert.equal(initial[0].allocations[0].cantidadSerial,6);
});


test('excluye los 14 sin orden y conserva los 79 pendientes al editar',()=>{
 const stock={...base,cantidadSerial:707,pesoKilos:7070};
 const initial=planPreload([stock],{},[{key,quantity:700}]);
 const inventory=[stock,{...base,disponibilidad:'PENDIENTE',cantidadSerial:79,pesoKilos:790},{...base,noOrdenCompra:'Sin orden',cantidadSerial:14,pesoKilos:140}];
 const group=editCandidates(initial,inventory)[0];
 assert.equal(group.inventoryTotal,786);
 assert.equal(group.inventoryTotal-group.lots.reduce((s,x)=>s+x.assigned,0),86);
 assert.equal(group.lots.reduce((s,x)=>s+Math.max(0,x.current-x.assigned),0),86);
});


test('busca ítems nuevos del mismo cliente, distingue variantes y excluye agotados, sin orden y ya incluidos',()=>{
 const extra={...second,codigoItem:'NUEVO',nombreItem:'Nuevo producto'};
 const variant={...extra,empaque:'Otra caja'};
 const choices=additionalEditCandidates(saved,[base,extra,{...extra,noOrdenCompra:'3'},variant,{...extra,nombreCliente:'Otro'},{...extra,nombreClientePrincipal:'Otro principal'},{...extra,codigoItem:'AGOTADO',cantidadSerial:0},{...extra,codigoItem:'SINORDEN',noOrdenCompra:'Sin orden'},{...extra,codigoItem:'INVALIDO',pesoKilos:NaN}]);
 assert.equal(choices.length,2);assert.ok(choices.every(group=>group.item.nombreCliente==='Cliente'));
 const option=choices.find(group=>group.key===itemKey(extra));
 assert.equal(option.requested,0);assert.equal(option.inventoryTotal,20);assert.equal(option.lots.length,2);
 assert.ok(option.lots.every(lot=>lot.assigned===0));
});
test('agrega un ítem a una carga existente, conserva lo guardado y calcula peso y faltantes',()=>{
 const extra={...second,codigoItem:'NUEVO',nombreItem:'Nuevo producto'};
 const extraKey=itemKey(extra);
 const edited=applyLoadEdit(saved,[base,extra],[...line([{key:lotKey(base),quantity:10}]),{key:extraKey,requested:12,allocations:[{key:lotKey(extra),quantity:7}]}]);
 assert.equal(edited.length,2);assert.equal(edited[0].assigned,10);assert.equal(edited[0].pesoKilos,100);
 assert.equal(edited[1].requested,12);assert.equal(edited[1].assigned,7);assert.equal(edited[1].missing,5);assert.equal(edited[1].pesoKilos,140);
 assert.equal(saved.length,1);assert.equal(edited[1].initialStock[0].cantidadSerial,10);
 const completed=require('../dist/services/load-edit').completePreload(edited,[base,extra]);
 assert.equal(completed[1].assigned,10);assert.equal(completed[1].missing,2);
});
test('rechaza nuevos ítems de otro cliente, agotados, inventados o con cantidades inválidas',()=>{
 const extra={...second,codigoItem:'NUEVO',nombreItem:'Nuevo producto'};
 const lines=quantity=>[...line([{key:lotKey(base),quantity:10}]),{key:itemKey(extra),requested:quantity,allocations:[]}];
 assert.throws(()=>applyLoadEdit(saved,[base],lines(1)),/ítem nuevo/);
 assert.throws(()=>applyLoadEdit(saved,[base,{...extra,nombreCliente:'Otro'}],lines(1)),/ítem nuevo/);
 assert.throws(()=>applyLoadEdit(saved,[base,{...extra,cantidadSerial:0}],lines(1)),/ítem nuevo/);
 for(const quantity of [0,-1,1.5])assert.throws(()=>applyLoadEdit(saved,[base,extra],lines(quantity)),/entera mayor/);
 const over=lines(11);over[1].allocations=[{key:lotKey(extra),quantity:11}];
 assert.throws(()=>applyLoadEdit(saved,[base,extra],over),/existencia/);
 assert.throws(()=>applyLoadEdit(saved,[base,extra],[lines(1)[1]]),/Revisa/);
});

test('actualizar precarga refleja cambios de orden de compra y otros datos de la producción',()=>{
 const {completePreload,syncPreloadLots}=require('../dist/services/load-edit');
 const initial=planPreload([{...base,cantidadSerial:4,pesoKilos:40},second],{},[{key,quantity:6}]);
 initial[0].excludedLots=[];
 const changedBase={...base,noOrdenCompra:'99',codigoExterno:'B',fechaProduccion:'2026-10-20',color:'A3',cantidadSerial:4,pesoKilos:40};
 const synced=syncPreloadLots(initial,[changedBase,second]);
 assert.equal(synced.changed,1);
 const lot=synced.items[0].allocations.find(row=>row.codigoProduccion==='PROD1');
 assert.equal(lot.noOrdenCompra,'99');assert.equal(lot.codigoExterno,'B');assert.equal(lot.fechaProduccion,'2026-10-20');assert.equal(lot.color,'A3');
 assert.equal(lot.cantidadSerial,4);assert.equal(lot.pesoKilos,40);
 assert.equal(initial[0].allocations[0].noOrdenCompra,'1');
 const completed=completePreload(synced.items,[changedBase,second]);
 assert.equal(completed[0].assigned,6);
 assert.equal(completed[0].allocations.find(row=>row.codigoProduccion==='PROD1').noOrdenCompra,'99');
 assert.equal(completed[0].allocations.filter(row=>row.codigoProduccion==='PROD1').length,1);
 assert.equal(syncPreloadLots(completed,[changedBase,second]).changed,0);
});

test('actualizar precarga no cambia producciones sin código o ambiguas y renombra exclusiones',()=>{
 const {syncPreloadLots}=require('../dist/services/load-edit');
 const noCode=planPreload([{...base,codigoProduccion:''}],{},[{key,quantity:2}]);
 assert.equal(syncPreloadLots(noCode,[{...base,codigoProduccion:'',noOrdenCompra:'5'}]).changed,0);
 const initial=planPreload([base],{},[{key,quantity:2}]);
 assert.equal(syncPreloadLots(initial,[{...base,noOrdenCompra:'5'},{...base,noOrdenCompra:'6'}]).changed,0);
 initial[0].excludedLots=[lotKey(second)];
 const moved={...second,noOrdenCompra:'7'};
 const synced=syncPreloadLots(initial,[base,moved]);
 assert.equal(synced.changed,0);
 const both=planPreload([base,second],{},[{key,quantity:12}]);
 both[0].excludedLots=[lotKey(second)];
 const result=syncPreloadLots(both,[base,moved]);
 assert.equal(result.changed,1);
 assert.deepEqual(result.items[0].excludedLots,[lotKey(moved)]);
});
