const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const window = {}, nothing = () => {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../controles.js'), 'utf8'), {window, addEventListener:nothing,
  HTMLSelectElement:class {}, HTMLInputElement:class {}, MutationObserver:class { observe() {} },
  document:{addEventListener:nothing, querySelectorAll:() => []}});
const {parseDate, parseTime, parseNumber, mask} = window.EloControls;

test('datas digitadas viram o formato do servidor e datas impossíveis são recusadas', () => {
  for (const [text, iso] of [['25/03/1990', '1990-03-25'], ['1/5/1988', '1988-05-01'], ['1988-05-10', '1988-05-10'], ['29/02/2024', '2024-02-29'], ['', ''],
    ['29/02/2023', null], ['31/04/2020', null], ['12/13/2020', null], ['10/05/88', null], ['00/01/2020', null], ['10/05', null]])
    assert.equal(parseDate(text), iso, text);
  assert.equal(mask('25031990', [2, 2, 4], '/'), '25/03/1990');
  assert.equal(mask('1/', [2, 2, 4], '/'), '01/');
  assert.equal(mask('25/3/', [2, 2, 4], '/'), '25/03/');
  assert.equal(mask('250', [2, 2, 4], '/'), '25/0');
});

test('horários e números aceitam a escrita brasileira', () => {
  for (const [text, value] of [['8:30', '08:30'], ['0830', '08:30'], ['24:00', null], ['12:60', null], ['', '']]) assert.equal(parseTime(text), value, text);
  for (const [text, whole, value] of [['7,5', false, '7.5'], ['7.5', false, '7.5'], ['1.500', false, '1.5'], ['6.500', true, '6500'], ['10.000,0', true, '10000'], ['7,', false, '7'], ['abc', false, null], ['1e5', true, null], ['', true, '']])
    assert.equal(parseNumber(text, whole), value, text);
});
