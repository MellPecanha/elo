const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
let document = read('paciente.html');
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('elo.svg')).toString('base64');
document = document.replaceAll('elo.svg', icon);
document = document.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => '<style>\n'+read(file)+'\n</style>');
const scripts = [];
document = document.replace(/\s*<script defer src="([^"]+)"><\/script>/g, (_, file) => {
  scripts.push('<script>\n'+read(file)+'\n</script>');
  return '';
});
document = document.replace('</body>', () => scripts.join('\n')+'\n</body>');
fs.mkdirSync(path.join(root, 'dist'), {recursive:true});
fs.writeFileSync(path.join(root, 'dist', 'Elo.html'), document);
console.log('Distribuição offline pronta em dist/Elo.html');
