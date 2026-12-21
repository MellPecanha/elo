const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function bundlePage(entry) {
  let document = read(entry);
  const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('elo.svg')).toString('base64');
  document = document.replaceAll('elo.svg', icon);
  document = document.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => '<style>\n'+read(file)+'\n</style>');
  document = document.replace(/src="([^"]+\.jpg)"/g, (_, file) => {
    const bytes = fs.readFileSync(path.join(root, file));
    return 'src="data:image/jpeg;base64,' + bytes.toString('base64') + '"';
  });
  const scripts = [];
  document = document.replace(/\s*<script defer src="([^"]+)"><\/script>/g, (_, file) => {
    scripts.push('<script>\n'+read(file)+'\n</script>');
    return '';
  });
  document = document.replace('</body>', () => scripts.join('\n')+'\n</body>');
  return document;
}
fs.writeFileSync(path.join(root, 'index.html'), bundlePage('scripts/landing.html'));
fs.mkdirSync(path.join(root, 'dist'), {recursive:true});
fs.writeFileSync(path.join(root, 'dist', 'Elo.html'), bundlePage('paciente.html'));
console.log('Landing pronta em index.html e edição portátil em dist/Elo.html');
