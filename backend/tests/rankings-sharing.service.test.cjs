const {test}=require('node:test');
const assert=require('node:assert/strict');
const sql=require('mssql');
const {randomUUID}=require('crypto');
const bcrypt=require('bcryptjs');
const authDb=require('../dist/config/authDb');
const originalPool=authDb.getAuthPool;
const sharing=require('../dist/services/rankings-sharing.service');

test('SQL: códigos, dispositivos permanentes, aislamiento por enlace, rotación y revocación', {skip:process.env.RANKINGS_SHARING_SQL_TEST!=='true'}, async()=>{
  const pool=await originalPool();
  const tx=new sql.Transaction(pool);
  await tx.begin();
  authDb.getAuthPool=async()=>({request:()=>new sql.Request(tx)});
  const marker=randomUUID();
  const admin=await new sql.Request(tx).input('name',sql.NVarChar(60),`qa-${marker}`).input('email',sql.NVarChar(254),`qa-${marker}@example.invalid`).query(`
    INSERT dbo.dashboard_usuarios(usuario,nombre,correo,password_hash,debe_cambiar_password,es_administrador,activo)
    OUTPUT inserted.id VALUES(@name,N'Prueba temporal de Rankings',@email,'not-a-login-hash',0,1,1)`);
  const owner=admin.recordset[0].id;
  const colleague=(await new sql.Request(tx).input('name',sql.NVarChar(60),`qa2-${marker}`).input('email',sql.NVarChar(254),`qa2-${marker}@example.invalid`).query(`
    INSERT dbo.dashboard_usuarios(usuario,nombre,correo,password_hash,debe_cambiar_password,es_administrador,activo)
    OUTPUT inserted.id VALUES(@name,N'Colega temporal de Rankings',@email,'not-a-login-hash',0,1,1)`)).recordset[0].id;
  const slugOf=url=>url.split('/').pop();
  try{
    const link=await sharing.createRankingsShare(owner,'Pantalla de prueba');
    const second=await sharing.createRankingsShare(owner,'Otra pantalla',{id:2,nombre:'SALA #2',descabezado:false});
    assert.equal(second.salaId,2);
    assert.match(link.url,/^https:\/\/gerencia\.esfseafood\.com\/[A-HJ-NP-Z2-9]{6}$/);
    const slug=slugOf(link.url),secondSlug=slugOf(second.url);
    assert.match(link.code,/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    const stored=await new sql.Request(tx).input('id',sql.UniqueIdentifier,link.id).query('SELECT codigo_hash FROM dbo.dashboard_rankings_enlaces WHERE id=@id');
    assert.notEqual(stored.recordset[0].codigo_hash,link.code);
    assert.ok(await bcrypt.compare(link.code.replace('-',''),stored.recordset[0].codigo_hash));
    const listed=await sharing.listRankingsShares();
    assert.ok(listed.some(row=>row.id===link.id&&row.creadoPor==='Prueba temporal de Rankings'),'lista única con autor');
    assert.ok(listed.every(row=>!('codigo_hash'in row)&&!('code'in row)&&!('slug'in row)));
    await assert.rejects(sharing.openRankingsDevice(slug,'ABCD-EFGH'),e=>e.statusCode===401);
    await assert.rejects(sharing.openRankingsDevice(slug,'x'.repeat(40)),e=>e.statusCode===401);
    const lower=await sharing.openRankingsDevice(slug,` ${link.code.replace('-','').toLowerCase()} `);
    assert.ok(await sharing.authorizeRankingsDevice(slug,lower),'acepta minúsculas, sin guion y con espacios');
    const device=await sharing.openRankingsDevice(slug,link.code);
    assert.ok(await sharing.authorizeRankingsDevice(slug,device));
    assert.equal(await sharing.authorizeRankingsDevice(secondSlug,device),false);
    assert.deepEqual(await sharing.authorizeRankingsDevice(slug,device),{pantalla:'rankings',salaId:null,salaNombre:null},'enlace general');
    const roomDevice=await sharing.openRankingsDevice(secondSlug,second.code);
    assert.deepEqual(await sharing.authorizeRankingsDevice(secondSlug,roomDevice),{pantalla:'rankings',salaId:2,salaNombre:'SALA #2'},'el televisor recibe la sala de su enlace');
    assert.ok((await sharing.listRankingsShares()).some(row=>row.id===second.id&&row.salaNombre==='SALA #2'));
    // Producción en tiempo real: mismo mecanismo, lista y permisos propios.
    const live=await sharing.createRankingsShare(owner,'TV producción',{id:2,nombre:'SALA #2'},'produccion');
    assert.equal(live.salaId,null,'Producción no usa sala');
    const liveSlug=slugOf(live.url);
    const liveDevice=await sharing.openRankingsDevice(liveSlug,live.code);
    assert.deepEqual(await sharing.authorizeRankingsDevice(liveSlug,liveDevice),{pantalla:'produccion',salaId:null,salaNombre:null});
    assert.ok(!(await sharing.listRankingsShares()).some(row=>row.id===live.id),'no aparece en la lista de Rankings');
    assert.ok((await sharing.listRankingsShares('produccion')).some(row=>row.id===live.id));
    await assert.rejects(sharing.revokeRankingsShare(colleague,live.id,'rankings'),e=>e.statusCode===404,'Rankings no revoca enlaces de Producción');
    await assert.rejects(sharing.generateRankingsShareCode(colleague,live.id),e=>e.statusCode===404,'ni genera sus códigos');
    const rankingsOnly=(await new sql.Request(tx).input('name',sql.NVarChar(60),`qa3-${marker}`).input('email',sql.NVarChar(254),`qa3-${marker}@example.invalid`).query(`
      INSERT dbo.dashboard_usuarios(usuario,nombre,correo,password_hash,debe_cambiar_password,es_administrador,activo)
      OUTPUT inserted.id VALUES(@name,N'Solo Rankings',@email,'not-a-login-hash',0,0,1)`)).recordset[0].id;
    await new sql.Request(tx).input('id',sql.UniqueIdentifier,rankingsOnly).query(`INSERT dbo.dashboard_usuarios_permisos(usuario_id,permiso) VALUES(@id,'rankings'),(@id,'generar_codigos_rankings')`);
    await assert.rejects(sharing.createRankingsShare(rankingsOnly,'x',null,'produccion'),e=>e.statusCode===403,'sin permiso de Producción no crea');
    await assert.rejects(sharing.revokeRankingsShare(rankingsOnly,live.id,'produccion'),e=>e.statusCode===404,'sin permiso de Producción no revoca');
    await new sql.Request(tx).input('id',sql.UniqueIdentifier,rankingsOnly).query(`INSERT dbo.dashboard_usuarios_permisos(usuario_id,permiso) VALUES(@id,'produccion_tiempo_real'),(@id,'generar_codigos_produccion')`);
    await sharing.revokeRankingsShare(rankingsOnly,live.id,'produccion');
    assert.equal(await sharing.authorizeRankingsDevice(liveSlug,liveDevice),false);
    assert.equal(await sharing.authorizeRankingsDevice(slug,sharing.deviceHash(device)),false);
    assert.equal(await sharing.authorizeRankingsDevice(slug,'bad%cookie'),false);
    const storedDevice=await new sql.Request(tx).input('id',sql.UniqueIdentifier,link.id).query('SELECT token_hash FROM dbo.dashboard_rankings_dispositivos WHERE enlace_id=@id');
    assert.ok(storedDevice.recordset.some(row=>row.token_hash===sharing.deviceHash(device)));
    await new sql.Request(tx).input('id',sql.UniqueIdentifier,link.id).query("UPDATE dbo.dashboard_rankings_dispositivos SET creado_en=DATEADD(year,-5,SYSUTCDATETIME()) WHERE enlace_id=@id");
    assert.ok(await sharing.authorizeRankingsDevice(slug,device),'sin vencimiento automático del dispositivo');
    for(const field of ['activo','es_administrador','debe_cambiar_password']){
      await new sql.Request(tx).input('id',sql.UniqueIdentifier,owner).query(`UPDATE dbo.dashboard_usuarios SET ${field}=${field==='debe_cambiar_password'?1:0} WHERE id=@id`);
      assert.ok(await sharing.authorizeRankingsDevice(slug,device),`la pantalla no depende del creador (${field})`);
      await new sql.Request(tx).input('id',sql.UniqueIdentifier,owner).query(`UPDATE dbo.dashboard_usuarios SET ${field}=${field==='debe_cambiar_password'?0:1} WHERE id=@id`);
    }
    await assert.rejects(sharing.revokeRankingsShare(randomUUID(),link.id),e=>e.statusCode===404,'actor inexistente');
    const rotated=await sharing.generateRankingsShareCode(colleague,link.id);
    assert.ok(await sharing.authorizeRankingsDevice(slug,device),'un código nuevo de otro usuario no desconecta televisores');
    await assert.rejects(sharing.openRankingsDevice(slug,link.code),e=>e.statusCode===401);
    const next=await sharing.openRankingsDevice(slug,rotated.code);
    assert.ok(await sharing.authorizeRankingsDevice(slug,next));
    await sharing.closeRankingsDevice(slug,next);
    assert.equal(await sharing.authorizeRankingsDevice(slug,next),false);
    const finalDevice=await sharing.openRankingsDevice(slug,rotated.code);
    await new sql.Request(tx).input('id',sql.UniqueIdentifier,owner).query('DELETE dbo.dashboard_usuarios_permisos WHERE usuario_id=@id; DELETE dbo.dashboard_usuarios WHERE id=@id');
    assert.ok(await sharing.authorizeRankingsDevice(slug,finalDevice),'borrar al creador no borra ni apaga el enlace');
    assert.ok((await sharing.listRankingsShares()).some(row=>row.id===link.id&&row.creadoPor===null),'queda sin autor');
    await sharing.revokeRankingsShare(colleague,link.id);
    assert.equal(await sharing.authorizeRankingsDevice(slug,finalDevice),false);
    await assert.rejects(sharing.openRankingsDevice(slug,rotated.code),e=>e.statusCode===401);
    await assert.rejects(sharing.generateRankingsShareCode(colleague,link.id),e=>e.statusCode===404,'revocado');
  }finally{
    authDb.getAuthPool=originalPool;
    await tx.rollback(); // No quedan usuarios, códigos, enlaces ni dispositivos de prueba.
    await authDb.closeAuthPool();
  }
});

test('el dominio de los enlaces es explícito y rechaza HTTP remoto, credenciales, rutas y parámetros',()=>{
  const {env}=require('../dist/config/env');
  const saved=env.RANKINGS_SHARE_ORIGIN;
  try{
    for(const value of ['', 'http://example.com', 'https://user:pass@example.com','https://example.com/path','https://example.com/?code=secret','https://example.com/#secret']){
      env.RANKINGS_SHARE_ORIGIN=value;
      assert.throws(()=>sharing.rankingsSharingOrigin(),e=>e.statusCode===503);
    }
    env.RANKINGS_SHARE_ORIGIN='https://gerencia.esfseafood.com';
    assert.equal(sharing.rankingsSharingOrigin(),'https://gerencia.esfseafood.com');
  }finally{env.RANKINGS_SHARE_ORIGIN=saved;}
});
