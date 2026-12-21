const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

test('a edição portátil contém a versão atual de todos os scripts, estilos e imagens', () => {
  const portable = fs.readFileSync(path.join(root, 'dist/Elo.html'), 'utf8');
  const entry = fs.readFileSync(path.join(root, 'paciente.html'), 'utf8');
  for (const match of entry.matchAll(/(?:href|src)="([^"#]+\.(?:js|css))"/g)) {
    const source = fs.readFileSync(path.join(root, match[1]), 'utf8');
    assert.ok(portable.includes(source), match[1]);
    if (match[1].endsWith('.js')) assert.doesNotThrow(() => new vm.Script(source));
  }
  assert.doesNotMatch(portable, /<script[^>]* src=|rel="stylesheet"|src="elo.svg"/);
  assert.match(portable, /data:image\/svg\+xml;base64,/);
});
