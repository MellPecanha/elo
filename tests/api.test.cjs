const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createApi} = require('../api.cjs');

async function request(api, method, url, data, session, extraHeaders={}) {
  const req=Readable.from(data===undefined?[]:[Buffer.from(JSON.stringify(data))]);
  req.method=method;req.url=url;
  req.headers={host:'localhost:4173','content-type':'application/json',...extraHeaders};
  if(session){req.headers.cookie=session.cookie;req.headers['x-elo-user']=session.uid;}
  const headers={};
  let status,content;
  const res={
    setHeader(k,v){headers[k.toLowerCase()]=v;},
    writeHead(code,h){status=code;for(const [k,v] of Object.entries(h))this.setHeader(k,v);},
    end(value){content=value;}
  };
  await api(req,res);
  const json=headers['content-type'].includes('application/json')?JSON.parse(content):null;
  return {status,headers,json,content,session:headers['set-cookie']&&{cookie:headers['set-cookie'].split(';')[0],uid:json.user?.id}};
}
const first={cpf:'529.982.247-25',name:'Paciente de exemplo',password:'exemplo senha A'};
const second={cpf:'11144477735',name:'Outro paciente',password:'exemplo senha B'};
const record={type:'exam',date:'2026-12-20',title:'Exame de exemplo',status:'pending',notes:'Aguardando retirada.'};
const text='Retirada marcada para sexta.';
const file={name:'comprovante.txt',mime:'text/plain',base64:Buffer.from(text).toString('base64'),text:'Outra informação'};
const demo=require('../php/privado/demo/prontuario.json');

test('data de nascimento e sexo biológico ficam na conta e são validados', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'elo-perfil-'));
  const dbPath=path.join(dir,'elo.db');
  let api=createApi({dbPath});
  t.after(()=>{api.close();fs.rmSync(dir,{recursive:true,force:true});});
  const created=await request(api,'POST','/api/register',{...first,demoData:true});
  assert.deepEqual(created.json,{user:{id:created.session.uid,name:first.name,birthDate:null,sex:null},habits:null,revision:0});
  assert.deepEqual((await request(api,'GET','/api/records',undefined,created.session)).json.records,[]);
  const save=(data,session=created.session)=>request(api,'PUT','/api/profile',data,session);
  const {dayOffset}=require('../data.js');
  for(const data of [{birthDate:'1990-02-30',sex:'female'},{birthDate:dayOffset(1),sex:'female'},{birthDate:'1700-01-01',sex:'female'},{birthDate:'1990-02-20'},{birthDate:'1990-02-20',sex:'outro'},{sex:'male'}])
    assert.equal((await save(data)).status,400,JSON.stringify(data));
  assert.equal((await save({birthDate:'1990-02-20',sex:'female'},null)).status,401);
  assert.equal((await save({birthDate:'1990-02-20',sex:'female'})).json.user.sex,'female');
  assert.equal((await save({birthDate:dayOffset(0),sex:'male'})).status,200);
  api.close();api=createApi({dbPath});
  assert.deepEqual((await request(api,'GET','/api/session',undefined,created.session)).json.user,{id:created.session.uid,name:first.name,birthDate:dayOffset(0),sex:'male'});
  api.close();
  // Base criada antes destes campos.
  const db=new (require('node:sqlite').DatabaseSync)(dbPath);
  db.exec('ALTER TABLE accounts DROP COLUMN birth_date;ALTER TABLE accounts DROP COLUMN sex');db.close();
  api=createApi({dbPath});
  assert.equal((await request(api,'GET','/api/session',undefined,created.session)).json.user.birthDate,null);
});
test('conta, sessão e hábitos permanecem após reabrir a base', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'elo-api-'));
  const dbPath=path.join(dir,'elo.db');
  let api=createApi({dbPath});
  t.after(()=>{api.close();fs.rmSync(dir,{recursive:true,force:true});});
  assert.equal((await request(api,'GET','/api/session')).status,401);
  assert.equal((await request(api,'POST','/api/register',{...first,cpf:'123'})).status,400);
  const registered=await request(api,'POST','/api/register',first);
  assert.equal(registered.status,201);
  assert.match(registered.headers['set-cookie'], /HttpOnly/);
  const a=registered.session;
  const habits={records:[],reminders:[],completed:{},profile:{name:'Paciente',demo:false,goalSteps:5000,goalSleep:8,goalWater:2}};
  assert.equal((await request(api,'PUT','/api/habits',{habits,revision:0},a)).json.revision,1);
  assert.equal((await request(api,'PUT','/api/habits',{habits,revision:0},a)).status,409);
  api.close();api=createApi({dbPath});
  assert.deepEqual((await request(api,'GET','/api/session',undefined,a)).json.habits,habits);
  assert.equal((await request(api,'POST','/api/logout',{},a)).status,200);
  assert.equal((await request(api,'GET','/api/session',undefined,a)).status,401);
  assert.equal((await request(api,'POST','/api/login',{...first,password:'outra senha longa'})).status,401);
  assert.equal((await request(api,'POST','/api/login',first)).json.user.id,a.uid);
});
test('prontuários, anexos e alterações ficam associados à conta da sessão',async t=>{
  const api=createApi({dbPath:':memory:'});t.after(()=>api.close());
  const a=(await request(api,'POST','/api/register',first)).session;
  const b=(await request(api,'POST','/api/register',second)).session;
  const saved=await request(api,'POST','/api/records',{...record,attachments:[file]},a);
  assert.equal(saved.status,201);
  const {id,attachments:[attachment]}=saved.json.record;
  assert.equal(attachment.text,text);
  assert.equal((await request(api,'GET','/api/records',undefined,b)).json.records.length,0);
  assert.equal((await request(api,'GET','/api/records',undefined,{...b,uid:a.uid})).status,403);
  assert.equal((await request(api,'GET','/api/files/'+attachment.id,undefined,b)).status,404);
  const downloaded=await request(api,'GET','/api/files/'+attachment.id,undefined,a);
  assert.equal(downloaded.content.toString(),text);assert.match(downloaded.headers['content-disposition'],/^attachment/);
  assert.equal((await request(api,'PUT','/api/records/'+id,{...record,title:'Editado',attachments:[{id:attachment.id}]},a)).json.record.attachments[0].id,attachment.id);
  assert.equal((await request(api,'PUT','/api/records/'+id,{...record,attachments:[{id:'desconhecido'}]},a)).status,400);
  assert.equal((await request(api,'GET','/api/records',undefined,a)).json.records[0].title,'Editado');
  assert.equal((await request(api,'DELETE','/api/records/'+id,undefined,b)).status,404);
  assert.equal((await request(api,'DELETE','/api/records/'+id,undefined,a)).status,200);
  assert.equal((await request(api,'GET','/api/files/'+attachment.id,undefined,a)).status,404);
});

test('resumo do PDF usa o texto extraído do arquivo salvo', {skip:!require('../extract.cjs').extractor()}, async t=>{
  const api=createApi({dbPath:':memory:'});
  t.after(()=>api.close());
  const session=(await request(api,'POST','/api/register',first)).session;
  const stream='BT /F1 12 Tf 20 150 Td 16 TL (Paciente: Paciente de exemplo) Tj T* (Laudo laboratorial) Tj T* (Hemoglobina: 13,8 g/dL) Tj ET';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'
  ];
  let pdf='%PDF-1.4\n';
  const offsets=objects.map((obj,i)=>{const offset=pdf.length;pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';return offset;});
  const start=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
  const saved=await request(api,'POST','/api/records',{...record,attachments:[
    {name:'recibo.pdf',mime:'application/pdf',base64:Buffer.from(pdf).toString('base64')}
  ]},session);
  assert.equal(saved.status,201);
  const source=require('../conversa.js').answer('Resuma recibo.pdf',[saved.json.record]).sources[0];
  assert.equal(source.id,saved.json.record.id);
  assert.equal(source.file,'recibo.pdf');
  assert.match(source.quote,/13,8 g\/dL/);
});

test('edições concorrentes preservam a versão mais recente',async t=>{
  const api=createApi({dbPath:':memory:'});t.after(()=>api.close());
  const a=(await request(api,'POST','/api/register',first)).session;
  const created=(await request(api,'POST','/api/records',record,a)).json.record;
  const target='/api/records/'+created.id;
  assert.equal((await request(api,'PUT',target,{...record,revision:created.revision,title:'Nova versão'},a)).status,200);
  assert.equal((await request(api,'PUT',target,{...record,revision:created.revision},a)).status,409);
  assert.equal((await request(api,'DELETE',target,undefined,a,{'if-match':String(created.revision)})).status,409);
  assert.equal((await request(api,'GET','/api/records',undefined,a)).json.records[0].title,'Nova versão');
});

test('preparar login de teste cria credenciais e aguarda o botão Entrar para iniciar sessão', async t=>{
  const api=createApi({dbPath:':memory:'});
  t.after(()=>api.close());
  const prepared=await request(api,'POST','/api/register',{...first,session:false});
  assert.equal(prepared.status,201);
  assert.deepEqual(prepared.json,{ok:true});
  assert.equal(prepared.headers['set-cookie'],undefined);
  assert.equal((await request(api,'GET','/api/session')).status,401);
  assert.equal((await request(api,'POST','/api/register',{...first,password:'outra senha longa',session:false})).status,409);
  const login=await request(api,'POST','/api/login',first);
  assert.equal(login.status,200);
  assert.equal((await request(api,'GET','/api/session',undefined,login.session)).json.user.name,first.name);
});
test('conta preparada pelo botão abre com exemplos pesquisáveis; cadastro pessoal começa vazio', async t=>{
  const api=createApi({dbPath:':memory:'});
  t.after(()=>api.close());
  assert.equal((await request(api,'POST','/api/register',{...first,session:false,demoData:true})).status,201);
  const login=await request(api,'POST','/api/login',first);
  assert.equal(login.json.habits.records.length,28);
  assert.deepEqual([login.json.user.birthDate,login.json.user.sex],['1988-05-10','female']);
  const {records}=(await request(api,'GET','/api/records',undefined,login.session)).json;
  assert.equal(records.length,demo.records.length);
  assert.equal(records.filter(r=>r.status==='pending').length,2);
  const {answer}=require('../conversa.js');
  const found=answer('Resuma comprovante-coleta.pdf',records).sources[0];
  assert.equal(found.file,'comprovante-coleta.pdf');
  assert.equal(found.quote,'');
  const report=answer('Resuma hemograma-exemplo.txt',records).sources[0];
  assert.equal(report.file,'hemograma-exemplo.txt');
  assert.match(report.quote,/13,8 g\/dL/);
  const personal=await request(api,'POST','/api/register',second);
  assert.equal(personal.json.habits,null);
  assert.equal((await request(api,'GET','/api/records',undefined,personal.session)).json.records.length,0);
});

test('popular conta existente preserva o dia já registrado e os anexos; repetir mantém as edições', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'elo-seed-'));
  const dbPath=path.join(dir,'test.sqlite');
  const api=createApi({dbPath});
  const db=new (require('node:sqlite').DatabaseSync)(dbPath);
  t.after(()=>{db.close();api.close();fs.rmSync(dir,{recursive:true,force:true});});
  const session=(await request(api,'POST','/api/register',first)).session;
  const today=require('../data.js').dayOffset(0);
  const entry={date:today,steps:1122,sleep:7,water:2,mood:4,pulse:null};
  const habits={profile:{name:'Nome escolhido',goalSteps:3300,goalSleep:7.5,goalWater:2,demo:false},records:[entry],reminders:[],completed:{}};
  await request(api,'PUT','/api/habits',{habits,revision:0},session);
  const original=(await request(api,'POST','/api/records',{...record,attachments:[file]},session)).json.record;
  const {seedDemoAccount}=require('../demo-seed.cjs');
  assert.deepEqual(seedDemoAccount(db,session.uid),{habits:27,records:demo.records.length,files:8,pending:2});
  const current=(await request(api,'GET','/api/session',undefined,session)).json.habits;
  assert.deepEqual(current.profile,habits.profile);
  assert.deepEqual(current.records.find(r=>r.date===today),entry);
  const list=(await request(api,'GET','/api/records',undefined,session)).json.records;
  assert.deepEqual(list.find(r=>r.id===original.id),original);
  const sample=list.find(r=>r.id!==original.id);
  await request(api,'DELETE','/api/records/'+sample.id,undefined,session);
  assert.deepEqual(seedDemoAccount(db,session.uid),{habits:0,records:0,files:0,pending:0});
  assert.equal((await request(api,'GET','/api/records',undefined,session)).json.records.length,demo.records.length);
});

test('prévia e salvamento conferem o titular cadastral e o conteúdo real',async t=>{
  const api=createApi({dbPath:':memory:'});t.after(()=>api.close());
  const session=(await request(api,'POST','/api/register',first)).session;
  const doc=text=>({name:'exame.txt',mime:'text/plain',base64:Buffer.from(text).toString('base64')});
  const good=doc('Paciente: Paciente de exemplo\nLaudo laboratorial\nHemoglobina: 13,8 g/dL');
  const other=doc('Paciente: Mariana Oliveira\nHemoglobina: 13,8 g/dL');
  const receipt=doc('Paciente: Paciente de exemplo\nComprovante de coleta\nProtocolo: 23988');
  const preview=await request(api,'POST','/api/exam-review',good,session);
  assert.equal(preview.json.review.status,'compatible');
  assert.equal(preview.json.review.patientName,first.name);
  assert.match(preview.json.review.evidence,/13,8/);
  assert.equal((await request(api,'GET','/api/records',undefined,session)).json.records.length,0);
  const missing=(await request(api,'POST','/api/exam-review',receipt,session)).json.review;
  assert.equal(missing.identity,'match');assert.equal(missing.data,'missing');
  const conflict=(await request(api,'POST','/api/exam-review',other,session)).json.review;
  assert.equal(conflict.status,'mismatch');
  assert.equal((await request(api,'POST','/api/records',{...record,attachments:[good,{...other,text:'Paciente: Paciente de exemplo',review:preview.json.review}]},session)).status,422);
  assert.equal((await request(api,'GET','/api/records',undefined,session)).json.records.length,0);
  const saved=(await request(api,'POST','/api/records',{...record,attachments:[good,receipt]},session)).json.record;
  assert.deepEqual(saved.attachments[0].review,preview.json.review);
  assert.deepEqual(saved.attachments[1].review,missing);
  const b=(await request(api,'POST','/api/register',second)).session;
  const fid=saved.attachments[0].id;
  assert.equal((await request(api,'POST','/api/exam-review',{fileId:fid},b)).status,404);
  assert.equal((await request(api,'POST','/api/files/'+fid+'/review',{},b)).status,404);
  assert.deepEqual((await request(api,'POST','/api/files/'+fid+'/review',{},session)).json.review,preview.json.review);
});

test('aceite do titular persiste por anexo e preserva o parecer na reanálise', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'elo-aceite-'));
  const dbPath=path.join(dir,'elo.db');
  let api=createApi({dbPath});
  t.after(()=>{api.close();fs.rmSync(dir,{recursive:true,force:true});});
  const owner=(await request(api,'POST','/api/register',first)).session;
  const other=(await request(api,'POST','/api/register',second)).session;
  const report={...file,base64:Buffer.from('Paciente: '+first.name+'\nHemoglobina: 13,8 g/dL').toString('base64')};
  const saved=(await request(api,'POST','/api/records',{...record,attachments:[file,file,report]},owner)).json.record;
  const [pending,sibling,compatible]=saved.attachments;
  const accept=(id,session)=>request(api,'POST','/api/files/'+id+'/accept',undefined,session);
  assert.equal(pending.review.status,'review');
  assert.equal(compatible.review.status,'compatible');
  assert.equal(pending.acceptance,null);
  assert.equal((await accept(pending.id)).status,401);
  assert.equal((await accept(pending.id,other)).status,404);
  assert.equal((await accept(compatible.id,owner)).status,409);
  const results=await Promise.all([accept(pending.id,owner),accept(pending.id,owner)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);
  const {acceptance}=results[0].json;
  assert.equal(acceptance.acceptedBy,first.name);
  assert.equal(new Date(acceptance.acceptedAt).toISOString(),acceptance.acceptedAt);
  assert.deepEqual(results[1].json,{acceptance});
  api.close();
  api=createApi({dbPath});
  assert.deepEqual((await accept(pending.id,owner)).json,{acceptance});
  const rechecked=await request(api,'POST','/api/files/'+pending.id+'/review',undefined,owner);
  assert.deepEqual(rechecked.json.review,pending.review);
  const [updated]=(await request(api,'GET','/api/records',undefined,owner)).json.records;
  assert.deepEqual(updated.attachments,[{...pending,acceptance},sibling,compatible]);
  const target='/api/files/'+pending.id+'/accept';
  assert.equal((await request(api,'DELETE',target,undefined,other)).status,404);
  assert.equal((await accept(pending.id,owner)).json.acceptance.acceptedAt,acceptance.acceptedAt);
  for(let attempt=0;attempt<2;attempt++)
    assert.deepEqual((await request(api,'DELETE',target,undefined,owner)).json,{acceptance:null});
  const [reopened]=(await request(api,'GET','/api/records',undefined,owner)).json.records;
  assert.deepEqual(reopened.attachments,[pending,sibling,compatible]);
  assert.equal((await accept(pending.id,owner)).status,200);
});

test('documento de outro tipo ou exame legado divergente não recebe aceite', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'elo-aceite-legado-'));
  const dbPath=path.join(dir,'elo.db');
  let api=createApi({dbPath});
  t.after(()=>{api.close();fs.rmSync(dir,{recursive:true,force:true});});
  const owner=(await request(api,'POST','/api/register',first)).session;
  const mismatch={...file,base64:Buffer.from('Paciente: Mariana Oliveira\nHemoglobina: 13,8 g/dL').toString('base64')};
  const saved=(await request(api,'POST','/api/records',{...record,type:'note',attachments:[mismatch]},owner)).json.record;
  const target='/api/files/'+saved.attachments[0].id+'/accept';
  assert.equal((await request(api,'POST',target,undefined,owner)).status,404);
  api.close();
  const db=new (require('node:sqlite').DatabaseSync)(dbPath);
  db.exec('DROP TABLE exam_acceptances');
  db.prepare("UPDATE records SET type='exam' WHERE id=?").run(saved.id);
  db.close();
  api=createApi({dbPath});
  assert.equal((await request(api,'POST',target,undefined,owner)).status,409);
  const [retained]=(await request(api,'GET','/api/records',undefined,owner)).json.records;
  assert.equal(retained.attachments[0].review.status,'mismatch');
  assert.equal(retained.attachments[0].acceptance,null);
});

test('o link temporário mostra apenas a seleção e encerra o acesso aos dados e arquivos',async t=>{
  const api=createApi({dbPath:':memory:',shareOrigin:'https://consulta.example'});
  t.after(()=>api.close());
  const owner=(await request(api,'POST','/api/register',first)).session;
  const other=(await request(api,'POST','/api/register',second)).session;
  const save=(data,session=owner)=>request(api,'POST','/api/records',{...record,type:'note',...data},session);
  const chosen=(await save({attachments:[file,{...file,name:'secreto.txt'}]})).json.record;
  await save({title:'Fora da seleção'});
  const foreign=(await save({},other)).json.record;
  const today=require('../data.js').dayOffset(0);
  const day={date:today,steps:123,sleep:7,water:2,pulse:null,mood:4};
  const habits={records:[day],reminders:[],completed:{},profile:{name:'Paciente',demo:false,goalSteps:5000,goalSleep:8,goalWater:2}};
  assert.equal((await request(api,'PUT','/api/habits',{habits,revision:0},owner)).status,200);
  const make=(data,who=owner)=>request(api,'POST','/api/shares',data,who);
  const entry={id:chosen.id,revision:chosen.revision,files:[chosen.attachments[0].id]};
  const body={records:[entry],dates:[today],includeNotes:false,hours:1,label:' Dra. Ana '};
  assert.equal((await make({...body,label:'x'.repeat(61)})).status,400);
  for(const opens of [0,101,1.5,'3']) assert.equal((await make({...body,opens})).status,400);
  assert.equal((await make({...body,hours:0})).status,400);
  assert.equal((await make({...body,records:[],dates:[]})).status,400);
  assert.equal((await make({...body,records:[{...entry,id:foreign.id}]})).status,409);
  assert.equal((await request(api,'POST','/api/shares',body)).status,401);
  const {json:link,status}=await make(body);
  assert.equal(status,201);
  assert.equal(new URL(link.url).origin,'https://consulta.example');
  const token=new URL(link.url).hash.slice(1);
  const read=(token,extra={})=>request(api,'POST','/api/shared',{token,...extra},null,{origin:'https://consulta.example',host:'consulta.example'});
  const visitor={name:' Ana Lima ',reason:'Consulta ou atendimento'};
  const open=async token=>(await read(token,{visitor})).json.access;
  // Mesmo com o link válido, nada sai sem nome e motivo.
  for(const extra of [{},{access:'x'},{access:null},{file:chosen.attachments[0].id}]) assert.equal((await read(token,extra)).status,403);
  for(const wrong of [null,{},{name:'Ana Lima'},{name:'  ',reason:visitor.reason},{name:'Ana Lima',reason:'x'.repeat(201)}])
    assert.equal((await read(token,{visitor:wrong})).status,400);
  assert.equal((await read('x'.repeat(43),{visitor})).status,404);
  const access=await open(token);
  const view=(await read(token,{access})).json;
  assert.ok(view.created<=Date.now());
  assert.deepEqual((await request(api,'GET','/api/shares',undefined,owner)).json.active,
    [{id:link.id,expires:link.expires,label:'Dra. Ana',created:view.created,records:1,files:1,notes:false,days:1,visits:1,opens:null}]);
  // Quem consulta vê o nome do paciente, nunca a identificação do link.
  assert.deepEqual(view,{expires:link.expires,name:first.name,birthDate:null,created:view.created,clinical:[{title:chosen.title,date:chosen.date,type:'note',status:chosen.status,
    files:[{id:chosen.attachments[0].id,name:file.name}]}],habits:[day]});
  assert.equal((await read(token,{access,file:chosen.attachments[0].id})).content.toString(),text);
  assert.equal((await read(token,{access,file:chosen.attachments[1].id})).status,404);
  assert.equal((await request(api,'DELETE','/api/shares/'+link.id,undefined,other)).status,404);
  assert.equal((await request(api,'DELETE','/api/shares/'+link.id,undefined,owner)).status,200);
  assert.equal((await read(token,{access})).status,404);
  // O registro de quem abriu continua depois do encerramento, só para o próprio paciente.
  const seen=async who=>(await request(api,'GET','/api/shares',undefined,who)).json.accesses.map(({created,...item})=>item);
  assert.deepEqual(await seen(owner),[{name:'Ana Lima',reason:visitor.reason,label:'Dra. Ana'}]);
  assert.deepEqual(await seen(other),[]);
  assert.equal((await read(token,{file:chosen.attachments[0].id})).status,404);
  const later=(await make({...body,includeNotes:true})).json;
  const laterToken=new URL(later.url).hash.slice(1);
  assert.equal((await read(laterToken,{access})).status,403);
  assert.equal((await read(laterToken,{access:await open(laterToken)})).json.clinical[0].notes,record.notes);
  t.mock.method(Date,'now',()=>later.expires);
  assert.equal((await read(laterToken)).status,404);
  assert.equal((await read(laterToken,{file:chosen.attachments[0].id})).status,404);
});

test('o limite de aberturas bloqueia novas visitas, e a prévia do paciente não conta',async t=>{
  const api=createApi({dbPath:':memory:'});t.after(()=>api.close());
  const {session}=await request(api,'POST','/api/register',first);
  await request(api,'POST','/api/records',{...record,type:'note'},session);
  const link=(await request(api,'POST','/api/shares',{scope:'all',hours:24,opens:2},session)).json;
  const token=link.url.split('#')[1], visitor={name:'Ana Lima',reason:'Segunda opinião'};
  const read=extra=>request(api,'POST','/api/shared',{token,...extra});
  assert.equal((await read({access:link.preview})).status,200);
  const first_=(await read({visitor})).json.access;
  assert.equal((await read({visitor})).status,201);
  assert.equal((await read({visitor})).status,410);
  assert.equal((await read({})).status,410);
  // Quem já abriu continua lendo na mesma visita.
  assert.equal((await read({access:first_})).status,200);
  assert.equal((await read({access:link.preview})).status,200);
  const [active]=(await request(api,'GET','/api/shares',undefined,session)).json.active;
  assert.deepEqual([active.visits,active.opens],[2,2]);
  const later=Date.now()+13*3600000;t.mock.method(Date,'now',()=>later);
  assert.equal((await read({access:link.preview})).status,410);
});

test('compartilhar tudo sem expiração conserva uma cópia do histórico atual até o encerramento',async t=>{
  const api=createApi({dbPath:':memory:'});t.after(()=>api.close());
  const {session}=await request(api,'POST','/api/register',first);
  const day={steps:10,sleep:7,water:2,mood:4,pulse:null};
  const habits={records:[{date:'2026-12-01',...day},{date:'2026-12-02',...day}],reminders:[],completed:{},profile:{name:'Paciente',demo:false,goalSteps:5000,goalSleep:8,goalWater:2}};
  await request(api,'PUT','/api/habits',{habits,revision:0},session);
  await request(api,'POST','/api/records',{...record,attachments:[file]},session);
  await request(api,'POST','/api/records',{...record,type:'note',title:'Nota'},session);
  const other=(await request(api,'POST','/api/register',second)).session;
  const create=(owner,body)=>request(api,'POST','/api/shares',body,owner);
  assert.equal((await create(other,{scope:'all',hours:null})).status,400);
  await request(api,'POST','/api/records',{...record,title:'Outro titular'},other);
  const {json:{records}}=await request(api,'GET','/api/records',undefined,session);
  assert.equal((await create(session,{scope:'all'})).status,400);
  const {status,json:link}=await create(session,{scope:'all',hours:null});
  assert.equal(status,201);
  assert.equal(link.expires,null);
  const token=link.url.split('#')[1];
  const read=(extra={})=>request(api,'POST','/api/shared',{token,...extra});
  await request(api,'POST','/api/records',{...record,title:'Registro posterior'},session);
  const linkTime=Date.now();
  const clock=t.mock.method(Date,'now',()=>linkTime+365*86400000);
  const {access}=(await read({visitor:{name:'Ana Lima',reason:'Segunda opinião'}})).json;
  const view=(await read({access})).json;
  assert.equal(view.expires,null);
  const expected=records.map(({title,date,type,status,notes,attachments})=>({title,date,type,status,notes,files:attachments.map(({id,name})=>({id,name}))}));
  assert.deepEqual(view.clinical,expected);
  assert.deepEqual(view.habits,[...habits.records].sort((a,b)=>b.date.localeCompare(a.date)));
  const fid=records.flatMap(r=>r.attachments)[0].id;
  assert.equal((await read({access,file:fid})).status,200);
  clock.mock.mockImplementation(()=>linkTime+366*86400000);
  assert.equal((await read({access})).status,403);
  clock.mock.restore();
  assert.deepEqual((await request(api,'GET','/api/shares',undefined,session)).json.active,
    [{id:link.id,expires:null,label:'',created:view.created,records:2,files:1,notes:true,days:2,visits:1,opens:null}]);
  assert.equal((await request(api,'DELETE','/api/shares/'+link.id,undefined,session)).status,200);
  assert.equal((await read()).status,404);
  assert.equal((await read({file:fid})).status,404);
});

test('vacinas e fatos com data aproximada são guardados e seguem no link com o nascimento',async t=>{
  const api=createApi({dbPath:':memory:'});t.after(()=>api.close());
  const {session}=await request(api,'POST','/api/register',first);
  await request(api,'PUT','/api/profile',{birthDate:'1988-05-10',sex:'female'},session);
  const vaccine={type:'vaccine',title:'Febre amarela',date:'1995-08-20',approximate:true,status:'finished',notes:'Relato da mãe.',attachments:[]};
  const saved=(await request(api,'POST','/api/records',vaccine,session)).json.record;
  assert.deepEqual([saved.type,saved.date,saved.approximate],['vaccine','1995-01-01',true]);
  for(const wrong of [{approximate:'sim'},{date:'2999-01-01'}]) assert.equal((await request(api,'POST','/api/records',{...vaccine,...wrong},session)).status,400);
  const {url}=(await request(api,'POST','/api/shares',{scope:'all',hours:1},session)).json, token=url.split('#')[1];
  const {access}=(await request(api,'POST','/api/shared',{token,visitor:{name:'Ana Lima',reason:'Segunda opinião'}})).json;
  const view=(await request(api,'POST','/api/shared',{token,access})).json;
  assert.deepEqual([view.birthDate,view.clinical[0].approximate],['1988-05-10',true]);
  const exact=(await request(api,'PUT','/api/records/'+saved.id,{...vaccine,approximate:false,revision:saved.revision},session)).json.record;
  assert.deepEqual([exact.date,exact.approximate],['1995-08-20',false]);
});
