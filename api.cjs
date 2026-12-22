'use strict';
const {DatabaseSync} = require('node:sqlite');
const {scrypt, timingSafeEqual, randomBytes, randomUUID, createHash} = require('node:crypto');
const {promisify} = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const derive = promisify(scrypt);
const {validateHabits,dayOffset}=require('./data.js');
const {seedDemoAccount}=require('./demo-seed.cjs');
const {reviewExam}=require('./exam-review.cjs');
const {extractPdf,readExamText}=require('./extract.cjs');
const MiB = 1024 * 1024;
const hours = 8 * 60 * 60;
const types = ['exam','surgery','medication','note','allergy','consultation','vaccine'];
const statuses = ['recorded','pending','active','finished'];
function fail(status, message) { throw Object.assign(new Error(message), {status}); }
function string(input, max, label, required = true) {
  if (typeof input !== 'string' || input.trim().length > max || (required && !input.trim())) fail(400,'Confira o campo '+label+'.');
  return input.trim();
}
function cpfDigits(value) {
  const cpf = typeof value==='string' && /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(value.trim()) ? value.replace(/\D/g,'') : '';
  if (!cpf || /^(\d)\1+$/.test(cpf)) return '';
  for (const n of [9,10]) {
    const sum = [...cpf.slice(0,n)].reduce((a,d,i)=>a+Number(d)*(n+1-i),0);
    if ((sum*10 % 11)%10 !== Number(cpf[n])) return '';
  }
  return cpf;
}
async function body(req,limit) {
  if ((req.headers['content-type']||'').split(';')[0].toLowerCase()!=='application/json') fail(415,'Envie os dados no formato JSON.');
  if (Number(req.headers['content-length'])>limit) fail(413,'O envio excede o tamanho permitido.');
  const chunks=[]; let length=0;
  for await(const value of req) {
    const chunk=Buffer.from(value); length+=chunk.length;
    if (length>limit) fail(413,'O envio excede o tamanho permitido.');
    chunks.push(chunk);
  }
  let data;
  try { data=JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400,'JSON inválido.'); }
  if (!data || typeof data!=='object' || Array.isArray(data)) fail(400,'Dados inválidos.');
  return data;
}
const passwordHash = (password,salt) => derive(password,salt,64,{N:131072,r:8,p:1,maxmem:160*MiB});
const extByMime={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','text/plain':'txt'};
function decodeAttachment(item) {
  if(!item || typeof item!=='object')fail(400,'Escolha um arquivo para conferir.');
  const name=string(item.name,200,'nome do arquivo');
  const mime=item.mime;
  if (!Object.hasOwn(extByMime,mime) || /[\x00-\x1f\x7f/\\]/.test(name)) fail(400,'Use um arquivo PDF, PNG, JPEG ou TXT com nome válido.');
  if (typeof item.base64!=='string' || !item.base64.length || item.base64.length>4*Math.ceil(4*MiB/3)) fail(400,'Cada anexo pode ter até 4 MB e precisa conter dados.');
  const bytes=Buffer.from(item.base64,'base64');
  if (!bytes.length || bytes.length>4*MiB || bytes.toString('base64')!==item.base64) fail(400,'Conteúdo de arquivo inválido.');
  const signatures={'application/pdf':Buffer.from('%PDF-'),'image/png':Buffer.from([137,80,78,71,13,10,26,10]),'image/jpeg':Buffer.from([255,216,255])};
  if (signatures[mime] && !bytes.subarray(0,signatures[mime].length).equals(signatures[mime])) fail(400,'O conteúdo do arquivo não corresponde ao tipo informado.');
  let text='';
  if (mime==='text/plain') {
    try {text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);} catch {fail(400,'Salve o arquivo TXT em UTF-8.');}
    if (text.includes('\0')) fail(400,'O arquivo TXT contém dados binários.');
  }
  return {id:randomUUID(),name,mime,bytes,text:text.slice(0,50000)};
}
function createApi({dbPath, shareOrigin=''}) {
  if(dbPath!==':memory:'){
    fs.mkdirSync(path.dirname(dbPath),{recursive:true,mode:0o700});
    fs.closeSync(fs.openSync(dbPath,'a',0o600));
  }
  const db=new DatabaseSync(dbPath);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, cpf TEXT UNIQUE NOT NULL, name TEXT NOT NULL, salt BLOB NOT NULL, hash BLOB NOT NULL, habits TEXT, revision INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES accounts(id), type TEXT NOT NULL,title TEXT NOT NULL,date TEXT NOT NULL,status TEXT NOT NULL,notes TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS owner_records ON records(uid,date);
    CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,rid TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,name TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,text TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS record_files ON files(rid);
    CREATE TABLE IF NOT EXISTS exam_readings(file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE, method TEXT NOT NULL, complete INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS exam_acceptances(file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE, accepted_at TEXT NOT NULL, accepted_by TEXT NOT NULL);`);
  const recordColumns=db.prepare('PRAGMA table_info(records)').all().map(col=>col.name);
  for(const [column,start] of [['revision',1],['approximate',0]])
    if(!recordColumns.includes(column)) db.exec('ALTER TABLE records ADD COLUMN '+column+' INTEGER NOT NULL DEFAULT '+start);
  // Contas anteriores ficam com NULL e respondem à configuração no próximo acesso.
  const accountColumns=db.prepare('PRAGMA table_info(accounts)').all().map(col=>col.name);
  for(const column of ['birth_date','sex'])
    if(!accountColumns.includes(column)) db.exec('ALTER TABLE accounts ADD COLUMN '+column+' TEXT');
  const shares = require('./shares.cjs').createShares(db);
  function sendFile(res, file) {
    res.writeHead(200,{'Content-Type':file.mime,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name).replace(/'/g,'%27'),'Content-Length':file.bytes.length});
    return res.end(Buffer.from(file.bytes));
  }
  const q=sql=>db.prepare(sql);
  const rate=new Map(); let hashing=0;
  function limit(key,max) {
    const now=Date.now();
    for(const [k,v] of rate) if(v.until<=now)rate.delete(k);
    const entry=rate.get(key)||{n:0,until:now+15*60*1000};
    if(++entry.n>max) fail(429,'Muitas tentativas. Tente novamente em alguns minutos.');
    rate.set(key,entry);
  }
  const userView=a=>({id:a.id,name:a.name,birthDate:a.birth_date,sex:a.sex});
  const view=a=>({user:userView(a),habits:a.habits?JSON.parse(a.habits):null,revision:a.revision});
  function identity(req) {
    const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('elo_session='))?.slice(12)||'';
    const account=q('SELECT a.* FROM accounts a JOIN sessions s ON s.uid=a.id WHERE s.token=? AND s.expires>?').get(token,Date.now());
    if(!account)fail(401,'Entre para acessar sua conta.');
    return {token,account};
  }
  const cookie=(req,value,age)=>'elo_session='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(req.socket?.encrypted?'; Secure':'');
  // The preview and save use the same reading, scoped to the patient and the exact bytes.
  const previews=new Map();
  async function readFileForExam(uid,file,force=false) {
    const key=uid+'|'+file.mime+'|'+createHash('sha256').update(file.bytes).digest('hex');
    const cached=previews.get(key);
    if(!force && cached && cached.until>Date.now()) return cached.reading;
    const result=await readExamText(Buffer.from(file.bytes),file.mime);
    const reading={method:result.method,complete:result.complete && result.text.length<=50000,text:result.text.slice(0,50000)};
    if(previews.size>=24) previews.delete(previews.keys().next().value);
    previews.set(key,{reading,until:Date.now()+180000});
    return reading;
  }
  function decision(reading,patientName) {
    const result=reviewExam({text:reading.text,patientName});
    if(!reading.complete && result.status==='compatible') result.status='review';
    return {...result,method:reading.method,complete:reading.complete,patientName};
  }
  function storeReading(fileId,reading) {
    db.prepare('INSERT OR REPLACE INTO exam_readings(file_id,method,complete) VALUES(?,?,?)').run(fileId,reading.method,Number(reading.complete));
  }
  async function refreshReading(uid,fid,force=false) {
    const file=q("SELECT f.mime,f.bytes FROM files f JOIN records r ON r.id=f.rid WHERE f.id=? AND r.uid=? AND r.type='exam'").get(fid,uid);
    if(!file) return null;
    const reading=await readFileForExam(uid,file,force);
    db.exec('SAVEPOINT refresh_reading');
    try{
      const updated=q("UPDATE files SET text=? WHERE id=? AND rid IN(SELECT id FROM records WHERE uid=? AND type='exam')").run(reading.text,fid,uid);
      if(updated.changes)storeReading(fid,reading);
      db.exec('RELEASE refresh_reading');
      return updated.changes?reading:null;
    }catch(error){db.exec('ROLLBACK TO refresh_reading; RELEASE refresh_reading');throw error;}
  }
  async function records(account,id=null) {
    const filters=id?' AND r.id=?':'';
    const args=id?[account.id,id]:[account.id];
    const pending=q("SELECT f.id FROM files f JOIN records r ON r.id=f.rid LEFT JOIN exam_readings x ON x.file_id=f.id WHERE x.file_id IS NULL AND r.type='exam' AND r.uid=?"+filters).all(...args);
    for(const file of pending) await refreshReading(account.id,file.id);
    const rows=q('SELECT r.id,type,title,date,approximate,status,notes,revision FROM records r WHERE uid=?'+filters+' ORDER BY date DESC,r.rowid DESC').all(...args);
    const files=q(`SELECT f.id,rid,name,mime,length(bytes) AS size,text,x.method,x.complete,
      a.accepted_at AS acceptedAt,a.accepted_by AS acceptedBy FROM files f JOIN records r ON r.id=f.rid
      LEFT JOIN exam_readings x ON x.file_id=f.id LEFT JOIN exam_acceptances a ON a.file_id=f.id
      WHERE r.uid=?`+filters+' ORDER BY f.rowid').all(...args);
    const map=new Map(rows.map(r=>[r.id,Object.assign(r,{approximate:!!r.approximate,attachments:[]})]));
    for(const {rid,method,complete,acceptedAt,acceptedBy,...file} of files){
      const record=map.get(rid);
      file.acceptance=record.type==='exam' && acceptedAt ? {acceptedAt,acceptedBy} : null;
      if(record.type==='exam') file.review=decision({text:file.text,method:method||'unreadable',complete:!!complete},account.name);
      record.attachments.push(file);
    }
    return rows;
  }
  async function handler(req,res) {
    const reply=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    try {
      const p=req.url.split('?')[0], method=req.method;
      const origin=req.headers.origin;
      const scheme=req.socket?.encrypted?'https':'http';
      const publicRead = p==='/api/shared' && method==='POST';
      if ((origin && origin!==scheme+'://'+req.headers.host && !(publicRead && origin===shareOrigin)) || req.headers['sec-fetch-site']==='cross-site') fail(403,'Origem não permitida.');
      if(publicRead) {
        const input=await body(req,4096);
        const shared=shares.read(input.token);
        if(Object.hasOwn(input,'visitor')) {
          limit('share:'+(req.socket?.remoteAddress||'local'),60);
          return reply(201,{access:shares.justify(shared,input.visitor)});
        }
        shares.requireAccess(shared,input.access);
        if(Object.hasOwn(input,'file')) return sendFile(res,shares.file(shared,input.file));
        return reply(200,{expires:shared.expires,name:shared.name,birthDate:shared.birthDate,created:shared.created,clinical:shared.clinical,habits:shared.habits});
      }
      if (method==='POST' && ['/api/register','/api/login'].includes(p)) {
        const register=p==='/api/register';
        const d=await body(req,8192), cpf=cpfDigits(d.cpf), password=d.password;
        const ip=req.socket?.remoteAddress||'local';
        limit(ip,90); if(cpf)limit(ip+':'+cpf,24);
        if(register&&!cpf)fail(400,'Informe um CPF válido.');
        if(typeof password!=='string'||password.length<10||password.length>128)fail(register?400:401,register?'A senha deve ter de 10 a 128 caracteres.':'CPF ou senha incorretos.');
        const name=register?string(d.name,60,'nome'):null;
        let a=q('SELECT * FROM accounts WHERE cpf=?').get(cpf);
        if(register && a)fail(409,'Não foi possível cadastrar este CPF. Tente entrar.');
        if(hashing>=2)fail(429,'Aguarde um instante antes de tentar novamente.');
        const salt=register?randomBytes(16):a?.salt||Buffer.alloc(16);
        let hash;hashing++;
        try {hash=await passwordHash(password,salt);} finally {hashing--;}
        if(register) {
          const id=randomUUID();
          db.exec('BEGIN IMMEDIATE');
          try {
            const changed=q('INSERT OR IGNORE INTO accounts (id,cpf,name,salt,hash) VALUES(?,?,?,?,?)').run(id,cpf,name,salt,hash).changes;
            if(!changed)fail(409,'Não foi possível cadastrar este CPF. Tente entrar.');
            if(d.demoData===true && d.session===false) seedDemoAccount(db,id);
            db.exec('COMMIT');
          }catch(error){db.exec('ROLLBACK');throw error;}
          if(d.session===false) return reply(201,{ok:true});
          a=q('SELECT * FROM accounts WHERE cpf=?').get(cpf);
        }else if(!a||!timingSafeEqual(hash,a.hash))fail(401,'CPF ou senha incorretos.');
        const token=randomBytes(32).toString('hex');
        q('DELETE FROM sessions WHERE expires<=?').run(Date.now());
        q('INSERT INTO sessions VALUES(?,?,?)').run(token,a.id,Date.now()+hours*1000);
        res.setHeader('Set-Cookie',cookie(req,token,hours));
        return reply(register?201:200,view(a));
      }
      const {token,account}=identity(req),uid=account.id;
      if(p==='/api/session'&&method==='GET')return reply(200,view(account));
      if(req.headers['x-elo-user']!==uid) fail(403,'A conta ativa mudou. Entre novamente.');
      if(p==='/api/shares' && method==='GET') return reply(200,shares.options(uid));
      if(p==='/api/shares' && method==='POST') {
        const {id,token,preview,expires}=shares.create(account,await body(req,256*1024));
        return reply(201,{id,expires,preview,url:shareOrigin+'/compartilhado#'+token});
      }
      const shareId=p.match(/^\/api\/shares\/([a-f0-9-]{36})$/);
      if(shareId && method==='DELETE') {
        shares.revoke(uid,shareId[1]);
        return reply(200,{ok:true});
      }
      if(p==='/api/logout'&&method==='POST'){
        q('DELETE FROM sessions WHERE token=?').run(token);res.setHeader('Set-Cookie',cookie(req,'',0));return reply(200,{ok:true});
      }
      if(p==='/api/profile'&&method==='PUT'){
        const {birthDate,sex}=await body(req,1024);
        const day=typeof birthDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(birthDate)?new Date(birthDate+'T12:00:00Z'):null;
        if(!day||!Number.isFinite(+day)||day.toISOString().slice(0,10)!==birthDate||birthDate>dayOffset(0)||birthDate<(new Date().getFullYear()-130)+'-01-01')
          fail(400,'Confira a data de nascimento.');
        if(!['female','male'].includes(sex))fail(400,'Informe o sexo biológico.');
        q('UPDATE accounts SET birth_date=?,sex=? WHERE id=?').run(birthDate,sex,uid);
        return reply(200,{user:userView({...account,birth_date:birthDate,sex})});
      }
      if(p==='/api/habits'&&method==='PUT'){
        const {habits,revision}=await body(req,4*MiB);
        if(!Number.isSafeInteger(revision)||!habits?.profile||!Array.isArray(habits.records)||!Array.isArray(habits.reminders)||!habits.completed||typeof habits.completed!=='object')fail(400,'Dados de hábitos inválidos.');
        let checked;
        try {checked=validateHabits(habits);} catch {fail(400,'Dados de hábitos inválidos.');}
        if(checked.profile.demo) fail(400,'A conta pessoal requer um perfil individual.');
        const changed=q('UPDATE accounts SET habits=?,revision=revision+1 WHERE id=? AND revision=?').run(JSON.stringify(checked),uid,revision).changes;
        if(!changed)fail(409,'Os hábitos foram atualizados em outra aba. Recarregue para continuar.');
        return reply(200,{revision:revision+1});
      }
      if(p==='/api/exam-review'&&method==='POST'){
        const input=await body(req,6*MiB);
        let file;
        if(typeof input.fileId==='string'){
          file=q('SELECT f.mime,f.bytes FROM files f JOIN records r ON r.id=f.rid WHERE f.id=? AND r.uid=?').get(input.fileId,uid);
          if(!file)fail(404,'Anexo não encontrado.');
        }else file=decodeAttachment(input);
        const reading=await readFileForExam(uid,file);
        return reply(200,{review:decision(reading,account.name)});
      }
      const recheck=p.match(/^\/api\/files\/([a-f0-9-]{36})\/review$/);
      if(recheck && method==='POST'){
        const reading=await refreshReading(uid,recheck[1],true);
        if(!reading)fail(404,'Anexo de exame não encontrado.');
        return reply(200,{review:decision(reading,account.name)});
      }
      const accept=p.match(/^\/api\/files\/([a-f0-9-]{36})\/accept$/);
      if(accept && method==='DELETE'){
        const owned=q("SELECT f.id FROM files f JOIN records r ON r.id=f.rid WHERE f.id=? AND r.uid=? AND r.type='exam'").get(accept[1],uid);
        if(!owned)fail(404,'Anexo de exame não encontrado.');
        q('DELETE FROM exam_acceptances WHERE file_id=?').run(owned.id);
        return reply(200,{acceptance:null});
      }
      if(accept && method==='POST'){
        const fileId=accept[1];
        const lookup=q(`SELECT f.text,x.method,x.complete FROM files f JOIN records r ON r.id=f.rid
          LEFT JOIN exam_readings x ON x.file_id=f.id WHERE f.id=? AND r.uid=? AND r.type='exam'`);
        const existing=lookup.get(fileId,uid);
        if(!existing)fail(404,'Anexo de exame não encontrado.');
        if(!existing.method)await refreshReading(uid,fileId);
        db.exec('BEGIN IMMEDIATE');
        let acceptance;
        try {
          const reading=lookup.get(fileId,uid);
          if(!reading)fail(404,'Anexo de exame não encontrado.');
          if(!reading.method || decision(reading,account.name).status!=='review')
            fail(409,'Somente exames que aguardam conferência podem receber o aceite.');
          q(`INSERT INTO exam_acceptances(file_id,accepted_at,accepted_by) VALUES(?,?,?)
            ON CONFLICT(file_id) DO NOTHING`).run(fileId,new Date().toISOString(),account.name);
          acceptance=q('SELECT accepted_at AS acceptedAt,accepted_by AS acceptedBy FROM exam_acceptances WHERE file_id=?').get(fileId);
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error;}
        return reply(200,{acceptance});
      }
      if(p==='/api/records'&&method==='GET')return reply(200,{records:await records(account)});
      const m=p.match(/^\/api\/records\/([a-f0-9-]{36})$/), fid=p.match(/^\/api\/files\/([a-f0-9-]{36})$/);
      if(fid&&method==='GET'){
        const f=q('SELECT name,mime,bytes FROM files f JOIN records r ON r.id=f.rid WHERE f.id=? AND uid=?').get(fid[1],uid);
        if(!f)fail(404,'Anexo não encontrado.');
        return sendFile(res,f);
      }
      if(m&&method==='DELETE'){
        const current=q('SELECT revision FROM records WHERE id=? AND uid=?').get(m[1],uid);
        if(!current)fail(404,'Registro não encontrado.');
        if(req.headers['if-match']!==undefined && req.headers['if-match']!==String(current.revision))
          fail(409,'Este registro foi alterado. Reabra o prontuário antes de excluir.');
        q('DELETE FROM records WHERE id=? AND uid=?').run(m[1],uid);
        return reply(200,{ok:true});
      }
      if((p==='/api/records'&&method==='POST')||(m&&method==='PUT')){
        const d=await body(req,17*MiB);
        const title=string(d.title,180,'título'),notes=string(d.notes??'',20000,'observações',false);
        const day=new Date(d.date+'T12:00:00Z');
        if(!types.includes(d.type)||!statuses.includes(d.status)||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||!Number.isFinite(+day)||day.toISOString().slice(0,10)!==d.date)fail(400,'Confira o tipo, a data e a situação do registro.');
        // Sem dia e mês conhecidos, só o ano vale.
        const approximate=d.approximate??false, date=approximate?d.date.slice(0,4)+'-01-01':d.date;
        if(typeof approximate!=='boolean'||approximate&&+date.slice(0,4)>new Date().getFullYear())fail(400,'Use a data aproximada só para o que já aconteceu.');
        const files=d.attachments??[];
        if(!Array.isArray(files)||files.length>3||files.some(f=>!f||typeof f!=='object'))fail(400,'Use até três anexos por registro.');
        const id=m?m[1]:randomUUID(), keep=new Set(), fresh=[];
        for(const f of files){
          if(Object.hasOwn(f,'id')){
            if(typeof f.id!=='string'||keep.has(f.id))fail(400,'Anexo inválido.');
            keep.add(f.id);
          } else {
            const file=decodeAttachment(f);
            if(d.type==='exam'){
              file.reading=await readFileForExam(uid,file);
              file.text=file.reading.text;
              if(decision(file.reading,account.name).status==='mismatch')
                fail(422,'O nome do paciente em '+file.name+' diverge do cadastro. Remova o anexo ou escolha o arquivo correto.');
            }else if(file.mime==='application/pdf') file.text=(await extractPdf(file.bytes)).slice(0,50000);
            fresh.push(file);
          }
        }
        if(m && keep.size && d.type==='exam'){
          const previous=q('SELECT type FROM records WHERE id=? AND uid=?').get(id,uid);
          if(previous && previous.type!=='exam'){
            for(const fid of keep){
              const existing=q('SELECT name,mime,bytes FROM files WHERE id=? AND rid=?').get(fid,id);
              if(!existing)fail(400,'Escolha um anexo deste registro.');
              if(decision(await readFileForExam(uid,existing),account.name).status==='mismatch')
                fail(422,'O nome do paciente em '+existing.name+' diverge do cadastro. Remova o anexo ou escolha o arquivo correto.');
            }
          }
        }
        db.exec('BEGIN IMMEDIATE');
        try {
          if(m){
            const current=q('SELECT revision FROM records WHERE id=? AND uid=?').get(id,uid);
            if(!current)fail(404,'Registro não encontrado.');
            if(d.revision!==undefined && d.revision!==current.revision)fail(409,'Este registro foi alterado. Reabra o prontuário antes de salvar.');
            if(!q('UPDATE records SET revision=revision+1,type=?,title=?,date=?,approximate=?,status=?,notes=? WHERE id=? AND uid=?').run(d.type,title,date,Number(approximate),d.status,notes,id,uid).changes)fail(404,'Registro não encontrado.');
          }else q('INSERT INTO records (id,uid,type,title,date,approximate,status,notes) VALUES(?,?,?,?,?,?,?,?)').run(id,uid,d.type,title,date,Number(approximate),d.status,notes);
          const existing=q('SELECT id FROM files WHERE rid=?').all(id).map(f=>f.id);
          for(const key of keep)if(!existing.includes(key))fail(400,'Escolha um anexo deste registro.');
          for(const key of existing)if(!keep.has(key))q('DELETE FROM files WHERE rid=? AND id=?').run(id,key);
          for(const f of fresh){
            q('INSERT INTO files(id,rid,name,mime,bytes,text) VALUES(?,?,?,?,?,?)').run(f.id,id,f.name,f.mime,f.bytes,f.text);
            if(f.reading)storeReading(f.id,f.reading);
          }
          db.exec('COMMIT');
        }catch(e){db.exec('ROLLBACK');throw e;}
        return reply(m?200:201,{record:(await records(account,id))[0]});
      }
      fail(404,'Recurso não encontrado.');
    }catch(e){return reply(e.status||500,{error:e.status?e.message:'Não foi possível concluir a operação.'});}
  }
  handler.close=()=>db.close();
  return handler;
}
module.exports={createApi};
