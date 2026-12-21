const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function bundlePage(document) {
  const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('elo.svg')).toString('base64');
  document = document.replaceAll('elo.svg', icon);
  document = document.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => '<style>\n'+read(file)+'\n</style>');
  document = document.replace(/src="([^"]+\.(jpg|webp))"/g, (_, file, format) => {
    const bytes = fs.readFileSync(path.join(root, file));
    const mime = format === 'jpg' ? 'image/jpeg' : 'image/webp';
    return 'src="data:' + mime + ';base64,' + bytes.toString('base64') + '"';
  });
  const scripts = [];
  document = document.replace(/\s*<script defer src="([^"]+)"><\/script>/g, (_, file) => {
    scripts.push('<script>\n'+read(file)+'\n</script>');
    return '';
  });
  document = document.replace('</body>', () => scripts.join('\n')+'\n</body>');
  return document;
}
const landing = read('scripts/landing.html');
function writeLanding(file, hero, head = '') {
  const document = landing.replace('</head>', head+'\n</head>').replace('    <!-- hero -->', () => read(hero).trimEnd());
  fs.writeFileSync(path.join(root, file), bundlePage(document));
}
writeLanding('index.html', 'scripts/hero-foto.html');
writeLanding('gemeo.html', 'scripts/hero-gemeo.html', [
  '<link rel="stylesheet" href="avatar.css">',
  '<link rel="stylesheet" href="gemeo.css">',
  '<script defer src="avatar.js"></script>',
  '<script defer src="gemeo.js"></script>'
].join('\n'));
fs.mkdirSync(path.join(root, 'dist'), {recursive:true});
fs.writeFileSync(path.join(root, 'dist', 'Elo.html'), bundlePage(read('paciente.html')));
console.log('Landing pronta em index.html e edição portátil em dist/Elo.html');
