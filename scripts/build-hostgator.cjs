// Monta o pacote de hospedagem compartilhada em dist/hostgator:
// publico/ (raiz do subdomínio) e elo-privado/ (fora da raiz pública).
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist', 'hostgator');
const origin = new URL(process.env.ELO_ORIGIN || 'https://elo.mellpecanha.tech');
const files = ['index.html','gemeo.html','paciente.html','compartilhado.html','elo.svg',
  'app.js','avatar.js','clinica.js','conta.js','controles.js','conversa.js','data.js','leitura.js','partilha.js','rotina.js','vida.js',
  'style.css','avatar.css','clinica.css','conta.css','controles.css','conversa.css','partilha.css','rotina.css','vida.css',
  'avatar-mulher.webp','avatar-homem.webp','avatar-crianca.webp',
  'demo/01-titular-divergente.txt','demo/02-hemograma-lia.txt'];

if (!fs.existsSync(path.join(root, 'php/privado/vendor/autoload.php'))) {
  console.error('Execute antes: composer install --no-dev --working-dir=php/privado');
  process.exit(1);
}
execFileSync(process.execPath, [path.join(__dirname, 'build.cjs')], {stdio:'inherit'});
const pub = path.join(out, 'publico'), priv = path.join(out, 'elo-privado');
// Só a pasta gerada por este script é refeita.
fs.rmSync(out, {recursive:true, force:true});
fs.mkdirSync(path.join(pub, 'demo'), {recursive:true});
for (const file of files) fs.copyFileSync(path.join(root, file), path.join(pub, file));
fs.cpSync(path.join(root, 'php/api'), path.join(pub, 'api'), {recursive:true});
// Configuração e anexos de uso local nunca entram no pacote.
const secret = new Set(['config.php', 'documentos'].map(name => path.join(root, 'php/privado', name)));
fs.cpSync(path.join(root, 'php/privado'), priv, {recursive:true, filter:source => !secret.has(source)});

const hashes = new Set();
for (const page of ['index.html', 'gemeo.html'])
  for (const [, code] of fs.readFileSync(path.join(pub, page), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g))
    hashes.add("'sha256-" + createHash('sha256').update(code).digest('base64') + "'");
const rules = fs.readFileSync(path.join(root, 'php/publico.htaccess'), 'utf8')
  .replaceAll('{{ORIGIN}}', origin.origin)
  .replaceAll('{{HOST}}', origin.hostname.replaceAll('.', '\\.'))
  .replaceAll('{{HASHES}}', [...hashes].join(' '));
fs.writeFileSync(path.join(pub, '.htaccess'), rules);
// Os .zip levam os arquivos ocultos, que o Finder não mostra.
try {
  execFileSync('zip', ['-qr', '../publico.zip', '.'], {cwd:pub});
  execFileSync('zip', ['-qr', 'elo-privado.zip', 'elo-privado'], {cwd:out});
} catch { console.warn('Comando zip indisponível. Envie as pastas, incluindo os arquivos ocultos.'); }
console.log('Pacote de publicação pronto em dist/hostgator');
