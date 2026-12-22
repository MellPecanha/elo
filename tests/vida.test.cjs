const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../vida.js'), 'utf8'), {window});
const {story, cluster, ageAt, ticks, place} = window.EloLife;
const plain = value => JSON.parse(JSON.stringify(value));
const event = (id, date) => ({id, date, at:date});

test('a história vai do nascimento ao futuro e mostra os intervalos sem registro', () => {
  const birth = '1988-05-10', today = '2026-12-21';
  const list = plain(story({birth, today, start:birth, habits:[{date:'2026-12-20'}],
    events:[event('retorno', '2027-01-02'), event('fratura', '1997-09-03'), event('exame', '2026-12-13')]}));
  assert.deepEqual(list.map(item => item.kind), ['birth', 'gap', 'year', 'gap', 'year', 'today', 'next']);
  assert.deepEqual(list[1], {kind:'gap', from:1989, to:1996});
  assert.deepEqual([list[4].year, list[4].events.length, list[4].habits.length], [2026, 1, 1]);
  assert.equal(list[6].events[0].id, 'retorno');
  // Em um período recente, o nascimento e o vazio anterior ficam de fora.
  assert.deepEqual(plain(story({birth, today, start:'2025-12-21', habits:[], events:[event('exame', '2026-12-13')]})).map(item => item.kind), ['year', 'today']);
  // Sem registros, a vida ainda aparece.
  assert.deepEqual(plain(story({birth, today, start:birth, habits:[], events:[]})).map(item => item.kind), ['birth', 'gap', 'today']);
});

test('idade, agrupamento e escala respeitam as datas', () => {
  assert.deepEqual([ageAt('1988-05-10', '2026-05-09'), ageAt('1988-05-10', '2026-05-10'), ageAt('1988-05-10', '1988-04-01')], [37, 38, -1]);
  const groups = plain(cluster([{x:100, event:'b'}, {x:90, event:'a'}, {x:300, event:'c'}], 22));
  assert.deepEqual(groups, [{x:95, items:['a', 'b']}, {x:300, items:['c']}]);
  const years = plain(ticks('1988-05-10', '2026-12-21', 800));
  assert.deepEqual([years[0].year, years.at(-1).year], [1990, 2025]);
  const months = plain(ticks('2025-12-21', '2027-01-02', 800));
  assert.deepEqual([months[0].iso, months.at(-1).iso, months.length], ['2026-01-01', '2027-01-01', 13]);
});

test('data aproximada fica no meio do ano, entre o nascimento e hoje', () => {
  const at = (date, approximate=true) => place({date, approximate}, '1988-08-10', '2026-03-02');
  assert.deepEqual([at('1995-01-01'), at('1988-01-01'), at('2026-01-01'), at('1995-01-01', false)], ['1995-07-01', '1988-08-10', '2026-03-02', '1995-01-01']);
  // Um link antigo não traz o nascimento: a história começa no primeiro item.
  assert.deepEqual(plain(story({birth:null, today:'2026-03-02', start:'1995-07-01', habits:[], events:[event('a', '1995-07-01')]})).map(item => item.kind), ['year', 'gap', 'today']);
});
