// A conferência em PHP precisa dar o mesmo parecer que a versão em JavaScript.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {reviewExam} = require('../exam-review.cjs');
const src = path.resolve(__dirname, '../php/privado/src');
const hasPhp = spawnSync('php', ['-r', 'exit(extension_loaded("mbstring") ? 0 : 1);']).status === 0;

const patientName = 'Lívia Gomes de Sá';
const fragments = [
  'Paciente: Lívia Gomes de Sá', 'Nome do paciente: LÍVIA  GOMES DE SA', 'Beneficiária:', 'Lívia Gomes de Sá', 'Dados do paciente',
  'Nome: Lívia Gomes de Sá', 'Nome completo: Beatriz Prado', 'Paciente: Lívia Gomes de Sá  Data de nascimento: 01/01/1990', 'Paciente: Lívia', 'Paciente: L. Gomes de Sá',
  'Paciente: Beatriz Prado  Médica: Lívia Gomes de Sá', 'Paciente: João D’Ávila-Souza | Sexo: M', 'Médica do paciente: Lívia Gomes de Sá', 'Paciente: não informado',
  'Laudo laboratorial', 'Hemograma completo', 'Pedido de exames', 'Tabela de referência', 'Valores de referência', 'Comprovante de coleta', 'Protocolo 31508. Data 10/12/2026.',
  'Hemoglobina: 13,8 g/dL', 'Hemoglobina: 13,8 g/dL (Valor de referência: 12 a 16)', 'Hemoglobina: 12 a 16 g/dL', 'Hemácias: 4,5 milhões/mm³', 'Leucócitos: 7.200 /mm³', 'Plaquetas: 210.000 /µL',
  'Hematócrito: 41 %', 'Glicemia em jejum: 94 mg/dL', 'Creatinina', 'Resultado: 0,82 mg/dL', 'TSH — 1,7 mUI/L', 'Sorologia: Não reagente', 'HIV: resultado negativo', 'Resultado: aguardando liberação',
  'Observação do laboratório sobre a amostra recebida em jejum: glicose 90 mg/dL', 'Ultrassonografia de abdome', 'Raio-x do tórax', 'Conclusão: Fígado com dimensões preservadas.', 'Achados:',
  'Campos pulmonares sem opacidades.', 'Conclusão: Retire o laudo no balcão.', 'Conclusão: a esclarecer nódulo', 'Vitamina B12: 350 pg/mL', 'Contrato de prestação de serviços', 'Hemoglobina\u00a0: 13 g/dL', ' '.repeat(3000)+'Ferro: 80 µg/dL'
];

test('o parecer em PHP é igual ao da versão em JavaScript', {skip:!hasPhp}, () => {
  // Gerador com semente fixa: as combinações se repetem em toda execução.
  let seed = 7;
  const next = max => (seed = (seed * 48271) % 2147483647) % max;
  const cases = fragments.map(line => line);
  for (let i = 0; i < 3000; i++)
    cases.push(Array.from({length:1 + next(6)}, () => fragments[next(fragments.length)]).join(next(5) ? '\n' : '\r\n'));
  cases.push('', ' \n ', ('Paciente: Lívia Gomes de Sá\nHemoglobina: 13,8 g/dL\n').padEnd(50000, ' '), 'a '.repeat(24000) + '\nHemoglobina: 13 g/dL');
  const script = 'require $argv[1]."/Text.php"; require $argv[1]."/ExamReview.php";' +
    '$in=json_decode(stream_get_contents(STDIN),true); echo json_encode(array_map(fn($t)=>Elo\\ExamReview::review($t,$in["name"]),$in["cases"]));';
  const run = spawnSync('php', ['-d', 'memory_limit=512M', '-r', script, src], {input:JSON.stringify({name:patientName, cases}), encoding:'utf8', maxBuffer:1 << 26});
  assert.equal(run.status, 0, run.stderr + run.stdout.slice(0, 500));
  const reviews = JSON.parse(run.stdout);
  const seen = new Set();
  cases.forEach((text, i) => {
    const expected = reviewExam({text, patientName});
    seen.add(expected.status);
    assert.deepEqual(reviews[i], expected, JSON.stringify(text.slice(0, 400)));
  });
  assert.deepEqual([...seen].sort(), ['compatible', 'mismatch', 'review']);
});
