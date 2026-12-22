const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('o gêmeo digital acompanha a idade e o sexo biológico informados', () => {
  const RealDate = Date;
  class Today extends RealDate { constructor(...args) { super(...(args.length ? args : [2026, 11, 21, 12])); } }
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../avatar.js'), 'utf8'), {window, Date:Today, localStorage:{getItem:() => 'homem'}});
  const describe = (birthDate, sex) => { const d = window.CareAvatar.describe({birthDate, sex}); return d && [d.model, d.label]; };
  assert.deepEqual(describe('1990-12-21', 'female'), ['mulher', 'Feminino, 36 anos']);
  assert.deepEqual(describe('1990-12-22', 'male'), ['homem', 'Masculino, 35 anos']);
  assert.deepEqual(describe('2014-12-22', 'female'), ['crianca', 'Feminino, 11 anos']);
  assert.deepEqual(describe('2014-12-21', 'male'), ['homem', 'Masculino, 12 anos']);
  assert.deepEqual(describe('2025-12-21', 'male'), ['crianca', 'Masculino, 1 ano']);
  assert.deepEqual(describe('2026-12-01', 'female'), ['crianca', 'Feminino, menos de 1 ano']);
  // Sem a data, o sexo escolhido já define o modelo.
  assert.deepEqual(describe('', 'female'), ['mulher', 'Feminino']);
  assert.deepEqual(describe(null, 'male'), ['homem', 'Masculino']);
  assert.equal(window.CareAvatar.describe({birthDate:null, sex:null}), null);
  assert.equal(window.CareAvatar.describe(null), null);
});
