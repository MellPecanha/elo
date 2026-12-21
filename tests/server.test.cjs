const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {createApp}=require('../server.cjs');

test('a página pública leva ao aplicativo e o prontuário exige sessão',async t=>{
  const app=createApp({dbPath:':memory:'});
  t.after(()=>app.close());
  function get(url) {
    return new Promise((resolve,reject)=>{
      const req=Readable.from([]);
      Object.assign(req,{url,method:'GET',headers:{host:'127.0.0.1:4173'}});
      const headers={};let status;
      const res={setHeader(k,v){headers[k]=v;},writeHead(code,h={}){status=code;Object.assign(headers,h);return this;},
        end(data){resolve({status,headers,text:data?.toString() || ''});}};
      Promise.resolve(app(req,res)).catch(reject);
    });
  }
  const landing=await get('/');
  assert.equal(landing.status,200);
  assert.match(landing.text,/href=["']\/app["']/);
  assert.match(landing.text,/href=["']\/app\?demo=1["']/);
  assert.doesNotMatch(landing.text, /rel="stylesheet"|<script[^>]+src=|<img[^>]+src="(?!data:)/);
  assert.match(landing.text, /<style>[\s\S]*\.hero-art/);
  assert.match(landing.text, /src="data:image\/webp;base64,UklGR/);
  const script = landing.text.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = require('node:crypto').createHash('sha256').update(script).digest('base64');
  assert.ok(landing.headers['Content-Security-Policy'].includes("'sha256-"+hash+"'"));
  const illustration=await get('/landing-elos.webp');
  assert.equal(illustration.status,200);
  assert.equal(illustration.headers['Content-Type'],'image/webp');
  const index=await get('/app');
  assert.equal((await get('/app?demo=1')).text,index.text);
  assert.equal((await get('/index.html')).text,landing.text);
  assert.equal((await get('/landing.html')).text,landing.text);
  assert.match(landing.text,/O Elo reúne seus exames, medicamentos e cirurgias/);
  assert.doesNotMatch(landing.text,/id="record-dialog"/);
  assert.equal(index.status,200);
  assert.equal(index.headers['Cache-Control'],'no-store');
  const assets=[...index.text.matchAll(/(?:src|href)="([^"#]+\.(?:css|js|svg))"/g)].map(m=>m[1]);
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
