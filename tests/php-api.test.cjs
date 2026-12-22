// Testa o pacote da HostGator pela rede, passando pelo Apache, pelo PHP e pelo MySQL.
// ELO_PHP_URL=http://127.0.0.1:8095 node --test tests/php-api.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {answer} = require('../conversa.js');
const {dayOffset} = require('../data.js');
const demo = require('../php/privado/demo/prontuario.json');
const base = process.env.ELO_PHP_URL && new URL(process.env.ELO_PHP_URL);
const origin = process.env.ELO_PHP_ORIGIN || base?.origin;
const online = {skip:!base && 'defina ELO_PHP_URL'};

function request(method, url, data, session, extra={}) {
  const body = data === undefined ? null : Buffer.from(typeof data === 'string' ? data : JSON.stringify(data));
  const headers = {host:new URL(origin).host, 'x-forwarded-proto':new URL(origin).protocol.slice(0, -1),
    ...(body ? {'content-type':'application/json', 'content-length':body.length} : {}),
    ...(session ? {cookie:session.cookie, 'x-elo-user':session.uid} : {}), ...extra};
  return new Promise((resolve, reject) => {
    const req = http.request({host:base.hostname, port:base.port, path:url, method, headers}, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c)).on('end', () => {
        const content = Buffer.concat(chunks);
        const json = /json/.test(res.headers['content-type']) ? JSON.parse(content) : null;
        const cookie = res.headers['set-cookie']?.[0];
        resolve({status:res.statusCode, headers:res.headers, content, json, session:cookie && {cookie:cookie.split(';')[0], uid:json?.user?.id}});
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}
function newCpf() {
  const digits = Array.from({length:9}, () => Math.floor(Math.random() * 10));
  if (digits.every(n => n === digits[0])) digits[8] = (digits[8] + 1) % 10;
  for (const w of [10, 11]) digits.push(digits.reduce((sum, n, i) => sum + n * (w - i), 0) * 10 % 11 % 10);
  return digits.join('');
}
const password = 'exemplo senha Á longa';
const name = 'Paciente de exemplo';
async function account(patient=name) {
  const cpf = newCpf();
  const res = await request('POST', '/api/register', {cpf, name:patient, password});
  assert.equal(res.status, 201);
  return {...res.session, cpf};
}
const record = {type:'exam', date:'2026-12-20', title:'Exame de exemplo', status:'pending', notes:'Aguardando retirada.'};
const doc = (text, file='exame.txt', mime='text/plain') => ({name:file, mime, base64:Buffer.from(text).toString('base64')});
const good = doc('Paciente: ' + name + '\nLaudo laboratorial\nHemoglobina: 13,8 g/dL');
const other = doc('Paciente: Mariana Oliveira\nHemoglobina: 13,8 g/dL');
const plain = doc('Retirada marcada para sexta.', 'comprovante.txt');
function pdf(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => 4 + i * 2 + ' 0 R').join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  pages.forEach((lines, i) => {
    const stream = 'BT /F1 12 Tf 20 150 Td 16 TL ' + lines.map(l => '(' + l + ') Tj T*').join(' ') + ' ET';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const start = out.length;
  return out + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
}

test('páginas, recursos e arquivos bloqueados', online, async () => {
  for (const [url, needle] of [['/', 'Seus exames'], ['/app', 'record-dialog'], ['/app?criar', 'record-dialog'], ['/app?demo=1', 'record-dialog'], ['/compartilhado', 'Histórico compartilhado']]) {
    const page = await request('GET', url);
    assert.equal(page.status, 200, url);
    assert.ok(page.content.toString().includes(needle), url);
    assert.match(page.headers['content-security-policy'], /script-src 'self'/);
  }
  const landing = await request('GET', '/');
  for (const [, code] of landing.content.toString().matchAll(/<script>([\s\S]*?)<\/script>/g))
    assert.ok(landing.headers['content-security-policy'].includes(require('node:crypto').createHash('sha256').update(code).digest('base64')));
  for (const page of ['paciente.html', 'compartilhado.html'])
    for (const [, file] of fs.readFileSync(path.join(__dirname, '..', page), 'utf8').matchAll(/(?:src|href)="\/?([^"#]+\.(?:css|js|svg|webp))"/g))
      assert.equal((await request('GET', '/' + file)).status, 200, file);
  assert.match((await request('GET', '/demo/02-hemograma-lia.txt')).headers['content-disposition'], /^attachment/);
  for (const url of ['/.htaccess', '/api/.user.ini']) assert.notEqual((await request('GET', url)).status, 200, url);
  for (const url of ['/server.cjs', '/.elo/elo.sqlite', '/elo-privado/config.php']) assert.equal((await request('GET', url)).status >= 403, true, url);
});

test('conta, sessão, cookie e hábitos', online, async () => {
  assert.equal((await request('GET', '/api/session')).status, 401);
  assert.equal((await request('POST', '/api/register', {cpf:'123', name, password})).status, 400);
  assert.equal((await request('POST', '/api/login', '{')).status, 400);
  const cpf = newCpf();
  const created = await request('POST', '/api/register', {cpf, name, password, demoData:true});
  assert.deepEqual(created.json, {user:{id:created.session.uid, name, birthDate:null, sex:null}, habits:null, revision:0});
  assert.deepEqual((await request('GET', '/api/records', undefined, created.session)).json.records, []);
  assert.equal((await request('POST', '/api/register', {cpf, name, password})).status, 409);
  assert.equal((await request('POST', '/api/login', {cpf, password:password + 'x'})).status, 401);
  assert.equal((await request('POST', '/api/login', {cpf:newCpf(), password})).status, 401);
  const login = await request('POST', '/api/login', {cpf, password});
  assert.equal(login.status, 200);
  assert.equal(login.json.habits, null);
  assert.equal(login.json.revision, 0);
  const cookie = login.headers['set-cookie'][0];
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.equal(/; secure/i.test(cookie), origin.startsWith('https:'));
  const s = login.session;
  const habits = {records:[{date:dayOffset(0), steps:10, sleep:7.5, water:2, mood:4, pulse:null}], reminders:[], completed:{}, profile:{name:'Zé', demo:false, goalSteps:5000, goalSleep:8, goalWater:2}};
  assert.equal((await request('PUT', '/api/habits', {habits, revision:0}, s)).json.revision, 1);
  assert.equal((await request('PUT', '/api/habits', {habits, revision:0}, s)).status, 409);
  assert.equal((await request('PUT', '/api/habits', {habits:{...habits, completed:[]}, revision:1}, s)).status, 400);
  assert.equal((await request('PUT', '/api/habits', {habits:{...habits, records:[{...habits.records[0], sleep:30}]}, revision:1}, s)).status, 400);
  assert.deepEqual((await request('GET', '/api/session', undefined, s)).json.habits, habits);
  assert.equal((await request('GET', '/api/session', undefined, s, {origin:'https://malicioso.example'})).status, 403);
  assert.equal((await request('GET', '/api/session', undefined, s, {origin})).status, 200);
  assert.equal((await request('POST', '/api/logout', {}, s)).status, 200);
  assert.equal((await request('GET', '/api/session', undefined, s)).status, 401);
});

test('muitas tentativas no mesmo CPF são interrompidas', online, async () => {
  const cpf = newCpf();
  const status = [];
  for (let i = 0; i < 25; i++) status.push((await request('POST', '/api/login', {cpf, password:'curta'})).status);
  assert.deepEqual([status[0], status[23], status[24]], [401, 401, 429]);
});

test('prontuário e anexos pertencem à conta', online, async () => {
  const [a, b] = await Promise.all([account(), account('Outro paciente')]);
  const saved = await request('POST', '/api/records', {...record, type:'note', attachments:[plain]}, a);
  assert.equal(saved.status, 201);
  const {id, revision, attachments:[file]} = saved.json.record;
  assert.equal(revision, 1);
  assert.equal(file.text, 'Retirada marcada para sexta.');
  assert.equal(file.acceptance, null);
  assert.equal('review' in file, false);
  assert.deepEqual((await request('GET', '/api/records', undefined, b)).json.records, []);
  assert.equal((await request('GET', '/api/records', undefined, {...b, uid:a.uid})).status, 403);
  for (const [method, url] of [['GET', '/api/files/' + file.id], ['DELETE', '/api/records/' + id]])
    assert.equal((await request(method, url, undefined, b)).status, 404);
  assert.equal((await request('PUT', '/api/records/' + id, {...record, attachments:[]}, b)).status, 404);
  const download = await request('GET', '/api/files/' + file.id, undefined, a);
  assert.equal(download.content.toString(), 'Retirada marcada para sexta.');
  assert.match(download.headers['content-disposition'], /^attachment/);
  const target = '/api/records/' + id;
  assert.equal((await request('PUT', target, {...record, attachments:[{id:'desconhecido'}]}, a)).status, 400);
  const edited = await request('PUT', target, {...record, type:'note', title:'Editado', revision, attachments:[{id:file.id}]}, a);
  assert.equal(edited.json.record.attachments[0].id, file.id);
  assert.equal(edited.json.record.revision, 2);
  assert.equal((await request('PUT', target, {...record, revision}, a)).status, 409);
  assert.equal((await request('DELETE', target, undefined, a, {'if-match':'1'})).status, 409);
  assert.equal((await request('DELETE', target, undefined, a, {'if-match':'2'})).status, 200);
  assert.equal((await request('GET', '/api/files/' + file.id, undefined, a)).status, 404);
  assert.equal((await request('POST', '/api/records', {...record, date:'2026-02-30'}, a)).status, 400);
  assert.equal((await request('POST', '/api/records', {...record, attachments:[doc('texto', 'x.pdf', 'application/pdf')]}, a)).status, 400);
});

test('conferência do titular, aceite e reanálise', online, async () => {
  const [a, b] = await Promise.all([account(), account('Outro paciente')]);
  const preview = (await request('POST', '/api/exam-review', good, a)).json.review;
  assert.equal(preview.status, 'compatible');
  assert.equal(preview.method, 'text');
  assert.equal((await request('POST', '/api/exam-review', other, a)).json.review.status, 'mismatch');
  assert.equal((await request('POST', '/api/records', {...record, attachments:[good, other]}, a)).status, 422);
  assert.deepEqual((await request('GET', '/api/records', undefined, a)).json.records, []);
  const [ok, pending] = (await request('POST', '/api/records', {...record, attachments:[good, plain]}, a)).json.record.attachments;
  assert.deepEqual(ok.review, preview);
  const accept = '/api/files/' + pending.id + '/accept';
  assert.equal((await request('POST', accept, undefined, b)).status, 404);
  assert.equal((await request('POST', '/api/files/' + ok.id + '/accept', undefined, a)).status, 409);
  const both = await Promise.all([request('POST', accept, undefined, a), request('POST', accept, undefined, a)]);
  assert.deepEqual(both.map(r => r.status), [200, 200]);
  assert.deepEqual(both[0].json, both[1].json);
  assert.equal(new Date(both[0].json.acceptance.acceptedAt).toISOString(), both[0].json.acceptance.acceptedAt);
  assert.deepEqual((await request('POST', '/api/files/' + pending.id + '/review', undefined, a)).json.review, pending.review);
  assert.deepEqual((await request('GET', '/api/records', undefined, a)).json.records[0].attachments[1].acceptance, both[0].json.acceptance);
  assert.deepEqual((await request('DELETE', accept, undefined, a)).json, {acceptance:null});
  const note = (await request('POST', '/api/records', {...record, type:'note', attachments:[other]}, a)).json.record;
  assert.equal((await request('PUT', '/api/records/' + note.id, {...record, attachments:[{id:note.attachments[0].id}]}, a)).status, 422);
});

test('PDF com texto é lido; página vazia ou excesso de páginas pede revisão', online, async () => {
  const a = await account();
  const lines = ['Paciente: ' + name, 'Laudo laboratorial', 'Hemoglobina: 13,8 g/dL'];
  const review = async pages => (await request('POST', '/api/exam-review', doc(pdf(pages), 'laudo.pdf', 'application/pdf'), a)).json.review;
  const read = await review([lines]);
  assert.equal(read.status, 'compatible');
  assert.equal(read.method, 'pdf');
  assert.match(read.evidence, /13,8 g\/dL/);
  assert.equal((await review([lines, []])).complete, false);
  assert.equal((await review(Array(13).fill(lines))).status, 'review');
  const broken = (await request('POST', '/api/exam-review', doc('%PDF-1.4 quebrado', 'x.pdf', 'application/pdf'), a)).json.review;
  assert.equal(broken.method, 'unreadable');
  const saved = (await request('POST', '/api/records', {...record, attachments:[doc(pdf([lines]), 'recibo.pdf', 'application/pdf')]}, a)).json.record;
  assert.match(answer('Resuma recibo.pdf', [saved]).sources[0].quote, /13,8 g\/dL/);
});

test('três anexos de 4 MiB são aceitos e voltam idênticos; acima disso há erro claro', online, async () => {
  const a = await account();
  const bytes = require('node:crypto').randomBytes(4 * 1024 * 1024);
  Buffer.from([255, 216, 255]).copy(bytes);
  const photo = {name:'foto.jpg', mime:'image/jpeg', base64:bytes.toString('base64')};
  const saved = await request('POST', '/api/records', {...record, attachments:[photo, photo, photo]}, a);
  assert.equal(saved.status, 201);
  assert.equal(saved.json.record.attachments[2].review.status, 'review');
  const back = await request('GET', '/api/files/' + saved.json.record.attachments[2].id, undefined, a);
  assert.ok(back.content.equals(bytes));
  assert.equal((await request('POST', '/api/records', {...record, attachments:[photo, photo, photo, photo]}, a)).status, 413);
  assert.equal((await request('POST', '/api/exam-review', {...photo, base64:Buffer.concat([bytes, Buffer.alloc(3)]).toString('base64')}, a)).status, 400);
});

test('data de nascimento e sexo biológico são validados e persistem', online, async () => {
  const a = await account();
  const save = data => request('PUT', '/api/profile', data, a);
  for (const data of [{birthDate:'1990-02-30', sex:'female'}, {birthDate:dayOffset(2), sex:'female'}, {birthDate:'1700-01-01', sex:'female'}, {birthDate:'1990-02-20'}, {birthDate:'1990-02-20', sex:'outro'}, {sex:'male'}])
    assert.equal((await save(data)).status, 400, JSON.stringify(data));
  assert.equal((await request('PUT', '/api/profile', {birthDate:'1990-02-20', sex:'female'})).status, 401);
  const user = {id:a.uid, name, birthDate:'1990-02-20', sex:'female'};
  assert.deepEqual((await save({birthDate:'1990-02-20', sex:'female'})).json, {user});
  assert.deepEqual((await request('GET', '/api/session', undefined, a)).json.user, user);
});

test('perfil de teste vem completo sem abrir sessão', online, async () => {
  const cpf = newCpf();
  const created = await request('POST', '/api/register', {cpf, name:'Lia Nunes Prado', password, session:false, demoData:true});
  assert.deepEqual([created.status, created.json, created.session], [201, {ok:true}, undefined]);
  const {session:s, json:{habits, user}} = await request('POST', '/api/login', {cpf, password});
  assert.deepEqual([user.birthDate, user.sex, habits.records.length], ['1988-05-10', 'female', 28]);
  const {records} = (await request('GET', '/api/records', undefined, s)).json;
  assert.deepEqual([records.length, records.filter(r => r.status === 'pending').length], [demo.records.length, 2]);
  assert.match(answer('Resuma hemograma-exemplo.txt', records).sources[0].quote, /13,8 g\/dL/);
});

test('compartilhamento do histórico inteiro', online, async () => {
  const s = await account();
  const day = {steps:10, sleep:7, water:2, mood:4, pulse:null};
  const habits = {records:[{date:'2026-12-01', ...day}, {date:'2026-12-02', ...day}], reminders:[], completed:{}, profile:{name:'Paciente', demo:false, goalSteps:5000, goalSleep:8, goalWater:2}};
  await request('PUT', '/api/habits', {habits, revision:0}, s);
  await request('PUT', '/api/profile', {birthDate:'1990-02-20', sex:'female'}, s);
  await request('POST', '/api/records', {...record, attachments:[good]}, s);
  await request('POST', '/api/records', {...record, type:'note', title:'Nota'}, s);
  const {records} = (await request('GET', '/api/records', undefined, s)).json;
  assert.deepEqual(records.map(r => r.title), ['Nota', record.title]);
  assert.equal((await request('POST', '/api/shares', {scope:'all'}, s)).status, 400);
  const link = (await request('POST', '/api/shares', {scope:'all', hours:null}, s)).json;
  assert.equal(link.expires, null);
  const shared = {token:link.url.split('#')[1]};
  shared.access = (await request('POST', '/api/shared', {...shared, visitor:{name:'Ana Lima', reason:'Segunda opinião'}})).json.access;
  const view = (await request('POST', '/api/shared', shared)).json;
  assert.deepEqual(Object.keys(view).sort(), ['birthDate', 'clinical', 'created', 'expires', 'habits', 'name']);
  assert.deepEqual(view.clinical, records.map(({title, date, type, status, notes, attachments}) =>
    ({title, date, type, status, notes, files:attachments.map(({id, name}) => ({id, name}))})));
  assert.deepEqual(view.habits, [...habits.records].reverse());
  assert.deepEqual((await request('GET', '/api/shares', undefined, s)).json.active, [{id:link.id, expires:null, label:'', created:view.created, records:2, files:1, notes:true, days:2, visits:1, opens:null}]);
});

test('limite de aberturas vale mesmo com visitas simultâneas, e a prévia não conta', online, async () => {
  const s = await account();
  await request('POST', '/api/records', {...record, type:'note'}, s);
  for (const opens of [0, 101, 1.5, '3']) assert.equal((await request('POST', '/api/shares', {scope:'all', hours:24, opens}, s)).status, 400);
  const link = (await request('POST', '/api/shares', {scope:'all', hours:24, opens:2}, s)).json;
  const read = extra => request('POST', '/api/shared', {token:link.url.split('#')[1], ...extra});
  const preview = await read({access:link.preview});
  assert.equal(preview.status, 200);
  assert.deepEqual(Object.keys(preview.json).sort(), ['birthDate', 'clinical', 'created', 'expires', 'habits', 'name']);
  const visits = await Promise.all(Array.from({length:6}, () => read({visitor:{name:'Ana Lima', reason:'Segunda opinião'}})));
  assert.deepEqual(visits.map(v => v.status).sort(), [201, 201, 410, 410, 410, 410]);
  assert.equal((await read({})).status, 410);
  assert.equal((await read({access:visits.find(v => v.status === 201).json.access})).status, 200);
  const [active] = (await request('GET', '/api/shares', undefined, s)).json.active;
  assert.deepEqual([active.visits, active.opens], [2, 2]);
});

test('link compartilhado mostra só a seleção e pode ser encerrado', online, async () => {
  const [a, b] = await Promise.all([account(), account('Outro paciente')]);
  const chosen = (await request('POST', '/api/records', {...record, type:'note', attachments:[plain, {...plain, name:'secreto.txt'}]}, a)).json.record;
  const [shown, hidden] = chosen.attachments;
  const body = {records:[{id:chosen.id, revision:chosen.revision, files:[shown.id]}], dates:[], includeNotes:false, hours:1, label:' Dra. Ana '};
  assert.equal((await request('POST', '/api/shares', {...body, label:'x'.repeat(61)}, a)).status, 400);
  assert.equal((await request('POST', '/api/shares', {...body, hours:0}, a)).status, 400);
  assert.equal((await request('POST', '/api/shares', body, b)).status, 409);
  const made = await request('POST', '/api/shares', body, a);
  assert.equal(made.status, 201);
  assert.equal(new URL(made.json.url).origin, origin);
  const token = new URL(made.json.url).hash.slice(1);
  const read = extra => request('POST', '/api/shared', {token, ...extra});
  const visitor = {name:' Ana Lima ', reason:'Consulta ou atendimento'};
  for (const extra of [{}, {access:'x'}, {access:null}, {file:shown.id}]) assert.equal((await read(extra)).status, 403);
  for (const wrong of [null, {}, {name:'Ana Lima'}, {name:'  ', reason:visitor.reason}, {name:'Ana Lima', reason:'x'.repeat(201)}])
    assert.equal((await read({visitor:wrong})).status, 400);
  const {access} = (await read({visitor})).json;
  const view = (await read({access})).json;
  assert.equal((await request('GET', '/api/shares', undefined, a)).json.active[0].label, 'Dra. Ana');
  assert.deepEqual(view, {expires:made.json.expires, name:view.name, birthDate:null, created:view.created, clinical:[{title:chosen.title, date:chosen.date, type:'note', status:'pending', files:[{id:shown.id, name:shown.name}]}], habits:[]});
  assert.equal((await read({access, file:shown.id})).content.toString(), 'Retirada marcada para sexta.');
  assert.equal((await read({access, file:hidden.id})).status, 404);
  assert.equal((await request('DELETE', '/api/shares/' + made.json.id, undefined, b)).status, 404);
  assert.equal((await request('DELETE', '/api/shares/' + made.json.id, undefined, a)).status, 200);
  assert.equal((await read({access})).status, 404);
  const {accesses} = (await request('GET', '/api/shares', undefined, a)).json;
  assert.deepEqual(accesses.map(({created, ...item}) => item), [{name:'Ana Lima', reason:visitor.reason, label:'Dra. Ana'}]);
  assert.deepEqual((await request('GET', '/api/shares', undefined, b)).json.accesses, []);
  assert.equal((await read({file:shown.id})).status, 404);
});

test('vacinas e fatos com data aproximada são guardados e seguem no link com o nascimento', online, async () => {
  const s = await account();
  await request('PUT', '/api/profile', {birthDate:'1988-05-10', sex:'female'}, s);
  const vaccine = {type:'vaccine', title:'Febre amarela', date:'1995-08-20', approximate:true, status:'finished', notes:'Relato da mãe.', attachments:[]};
  const saved = (await request('POST', '/api/records', vaccine, s)).json.record;
  assert.deepEqual([saved.type, saved.date, saved.approximate], ['vaccine', '1995-01-01', true]);
  for (const wrong of [{approximate:'sim'}, {date:'2999-01-01'}]) assert.equal((await request('POST', '/api/records', {...vaccine, ...wrong}, s)).status, 400);
  const {url} = (await request('POST', '/api/shares', {scope:'all', hours:1}, s)).json, token = url.split('#')[1];
  const {access} = (await request('POST', '/api/shared', {token, visitor:{name:'Ana Lima', reason:'Segunda opinião'}})).json;
  const view = (await request('POST', '/api/shared', {token, access})).json;
  assert.deepEqual([view.birthDate, view.clinical[0].approximate], ['1988-05-10', true]);
  const exact = (await request('PUT', '/api/records/' + saved.id, {...vaccine, approximate:false, revision:saved.revision}, s)).json.record;
  assert.deepEqual([exact.date, exact.approximate], ['1995-08-20', false]);
});
