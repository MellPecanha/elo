const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {createApp}=require('../server.cjs');

test('a página pública leva ao aplicativo e o prontuário exige sessão',async t=>{
  const app=createApp({dbPath:':memory:',shareOrigin:'https://consulta.example'});
  t.after(()=>app.close());
  function get(url,host='127.0.0.1:4173') {
    return new Promise((resolve,reject)=>{
      const req=Readable.from([]);
      Object.assign(req,{url,method:'GET',headers:{host}});
      const headers={};let status;
      const res={setHeader(k,v){headers[k]=v;},writeHead(code,h={}){status=code;Object.assign(headers,h);return this;},
        end(data){resolve({status,headers,text:data?.toString() || ''});}};
      Promise.resolve(app(req,res)).catch(reject);
    });
  }
  const landing=await get('/');
  assert.equal(landing.status,200);
  assert.match(landing.text,/href=["']\/app["']/);
  assert.match(landing.text,/href=["']\/app\?criar["']/);
  assert.match(landing.text,/href=["']\/app\?demo=1["']/);
  assert.doesNotMatch(landing.text, /rel="stylesheet"|<script[^>]+src=|<img[^>]+src="(?!data:)/);
  assert.match(landing.text, /Seus exames estão <em>espalhados/);
  const twin = await get('/gemeo.html');
  for (const page of [landing,twin]) {
    assert.equal(page.status,200);
    assert.match(page.text,/id="twin-view"><img src="data:image\/webp;base64,/);
    const scripts=[...page.text.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length,4);
    for (const [,code] of scripts) {
      const hash=require('node:crypto').createHash('sha256').update(code).digest('base64');
      assert.ok(page.headers['Content-Security-Policy'].includes("'sha256-"+hash+"'"));
    }
  }
  const index=await get('/app');
  assert.equal(index.headers['X-Elo-Features'],'exam-acceptance history-sharing attachment-corrections full-history-sharing frontal-avatars patient-profile');
  const publicHost='consulta.example';
  assert.match((await get('/compartilhado',publicHost)).text,/Histórico compartilhado/);
  for(const file of ['/leitura.js','/controles.js','/controles.css','/vida.js','/vida.css','/style.css','/partilha.css','/clinica.css','/rotina.css','/elo.svg'])
    assert.equal((await get(file,publicHost)).status,200);
  for(const url of ['/app','/api/session','/api/shares','/api/records'])
    assert.equal((await get(url,publicHost)).status,404);
  assert.equal((await get('/app?criar')).text,index.text);
  assert.equal((await get('/index.html')).text,landing.text);
  assert.equal((await get('/landing.html')).text,landing.text);
  assert.match(landing.text,/O Elo reúne seus exames, medicamentos e cirurgias/);
  assert.doesNotMatch(landing.text,/id="record-dialog"/);
  assert.equal(index.status,200);
  assert.equal(index.headers['Cache-Control'],'no-store');
  const assets=[...index.text.matchAll(/(?:src|href)="([^"#]+\.(?:css|js|svg|webp))"/g)].map(m=>m[1]);
  assert.ok(assets.includes('conta.js') && assets.includes('clinica.js') && assets.includes('conversa.js'));
  for(const file of assets)assert.equal((await get('/'+file)).status,200,file);
  for(const [file,patient] of [['01-titular-divergente.txt','Rafael Moraes Vale'],['02-hemograma-lia.txt','Lia Nunes Prado']]){
    const report=await get('/demo/'+file);
    assert.equal(report.status,200);
    assert.equal(report.headers['Content-Disposition'],'attachment; filename="'+file+'"');
    assert.ok(report.text.includes('Paciente: '+patient));
  }
  assert.equal((await get('/demo/README.md')).status,404);
  assert.equal((await get('/api/records')).status,401);
});
