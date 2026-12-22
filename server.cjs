const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {createApi} = require('./api.cjs');

const demoReports = new Set(['demo/01-titular-divergente.txt', 'demo/02-hemograma-lia.txt']);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.txt': 'text/plain' };
const files = new Set(['landing.html','landing.css','landing.js','index.html','gemeo.html','paciente.html','app.js','style.css','elo.svg','avatar.js','avatar.css','avatar-mulher.webp','avatar-homem.webp','avatar-crianca.webp','rotina.js','rotina.css','data.js','conta.js','conta.css','clinica.js','clinica.css','conversa.js','conversa.css','partilha.js','partilha.css','leitura.js','controles.js','controles.css','vida.js','vida.css','compartilhado.html']);
const sharedPaths = new Set(['/compartilhado','/leitura.js','/controles.js','/controles.css','/vida.js','/vida.css','/partilha.css','/clinica.css','/rotina.css','/style.css','/elo.svg','/api/shared']);
function createApp({dbPath, shareOrigin=process.env.ELO_SHARE_ORIGIN || ''}) {
  let publicHost;
  if (shareOrigin) {
    const url = new URL(shareOrigin);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
      throw new Error('ELO_SHARE_ORIGIN deve conter a origem HTTPS do compartilhamento.');
    publicHost = url.host;
    shareOrigin = url.origin;
  }
  const api=createApi({dbPath,shareOrigin});
  const handler=(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Cache-Control','no-store');
    const pathname=req.url.split('?')[0];
    const host=req.headers.host || '';
    if(publicHost && host===publicHost) {
      if(!sharedPaths.has(pathname)) return res.writeHead(404).end();
    } else if(!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) return res.writeHead(403).end();
    if(pathname.startsWith('/api/')) return api(req,res);
    const isLanding = ['/', '/index.html', '/landing.html'].includes(pathname);
    if(pathname==='/app') res.setHeader('X-Elo-Features','exam-acceptance history-sharing attachment-corrections full-history-sharing frontal-avatars patient-profile');
    const file = isLanding ? 'index.html' : pathname === '/app' ? 'paciente.html' : pathname === '/compartilhado' ? 'compartilhado.html' : pathname.slice(1);
    if(!['GET','HEAD'].includes(req.method)||!(files.has(file)||demoReports.has(file))) return res.writeHead(404).end();
    fs.readFile(path.join(__dirname,file),(err,bytes)=>{
      if(err)return res.writeHead(500).end();
      let scriptPolicy = "'self'";
      if(isLanding || file==='gemeo.html') {
        const scripts = bytes.toString('utf8').matchAll(/<script>([\s\S]*?)<\/script>/g);
        for(const script of scripts) scriptPolicy += " 'sha256-" + createHash('sha256').update(script[1]).digest('base64') + "'";
      }
      res.setHeader('Content-Security-Policy', `default-src 'self'; script-src ${scriptPolicy}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
      if(demoReports.has(file))res.setHeader('Content-Disposition','attachment; filename="'+path.basename(file)+'"');
      res.writeHead(200,{'Content-Type':types[path.extname(file)]+'; charset=utf-8'});
      res.end(req.method==='HEAD'?undefined:bytes);
    });
  };
  handler.close=()=>api.close();
  return handler;
}
if(require.main===module) {
  const port = Number(process.env.PORT || 4173);
  const dir=process.env.ELO_DATA_DIR || path.join(__dirname,'.elo');
  process.umask(0o077);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const app=createApp({dbPath:path.join(dir,'elo.sqlite')});
  const server=http.createServer(app);
  server.on('error',err=>{console.error('Não foi possível iniciar o Elo.',err.message);app.close();process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>console.log(`Elo disponível em http://127.0.0.1:${port}`));
  server.on('close',app.close);
}
module.exports={createApp};
