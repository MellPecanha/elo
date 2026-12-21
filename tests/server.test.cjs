const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {createApp}=require('../server.cjs');

test('a página inicial entrega os recursos da área autenticada e exige sessão para o prontuário',async t=>{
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
  const index=await get('/');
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
