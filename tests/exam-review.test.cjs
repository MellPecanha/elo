const {test}=require('node:test');
const assert=require('node:assert/strict');
const {reviewExam}=require('../exam-review.cjs');
const patientName='Lívia Gomes de Sá';
const specimen='Hemoglobina: 13,8 g/dL';
const analyze=text=>reviewExam({text,patientName});

test('laudo com titular e resultado explícitos preserva o trecho da fonte',()=>{
  for(const field of ['Nome do paciente: LÍVIA  GOMES DE SA','Beneficiária:\nLívia Gomes de Sá','Dados do paciente\nNome: Lívia Gomes de Sá','Paciente: Lívia Gomes de Sá  Data de nascimento: 01/01/1990']){
    const result=analyze(field+'\nLaudo laboratorial\n'+specimen+' (Valor de referência: consultar laboratório)');
    assert.equal(result.status,'compatible');
    assert.ok(result.evidence.startsWith(specimen));
  }
});
test('laudos com resultado qualitativo ou achado descritivo identificável',()=>{
  for(const example of ['Sorologia: Não reagente','Ultrassonografia de abdome\nConclusão: Fígado com dimensões preservadas.','Radiografia do tórax\nAchados:\nCampos pulmonares sem opacidades.']){
    assert.equal(analyze('Paciente: Lívia Gomes de Sá\n'+example).status,'compatible',example);
  }
});
test('indícios administrativos, modelos, limites e títulos sem resultado permanecem em revisão',()=>{
  for(const text of ['Hemoglobina', 'Protocolo 31508. Data 10/12/2026.', 'Pedido: hemoglobina 12 g/dL','Tabela de referência\nHemoglobina: 12 g/dL','Pedido de exames\nHemoglobina: 12 g/dL','Valor de referência: Hemoglobina 12 g/dL','Hemoglobina: valor de referência 12 g/dL','Hemoglobina: 12 a 16 g/dL','Ultrassom\nConclusão: Retire o laudo no balcão.','Ultrassonografia\nConclusão: ______','Hemograma completo\nResultado: aguardando liberação']){
    const r=analyze('Paciente: Lívia Gomes de Sá\n'+text);
    assert.equal(r.status,'review',text);assert.equal(r.data,'missing',text);
  }
});
test('nomes parciais, de solicitantes ou de pacientes diferentes não confirmam titularidade',()=>{
  for(const [label,identity] of [['Médica: Lívia Gomes de Sá','missing'],['Médica do paciente: Lívia Gomes de Sá','missing'],['Mãe do paciente: Lívia Gomes de Sá','missing'],['Lívia Gomes de Sá','missing'],['Paciente: Lívia','ambiguous'],['Paciente: Lívia Gomes','ambiguous'],['Paciente: Lívia Gomes de Sá\nPaciente: Beatriz Prado','ambiguous'],['Paciente: Beatriz Prado  Médica: Lívia Gomes de Sá','mismatch']]){
    const result=analyze(label+'\n'+specimen);
    assert.equal(result.identity,identity,label);
    assert.equal(result.status,identity==='mismatch'?'mismatch':'review',label);
  }
});
test('sem texto extraído é inconclusivo',()=>{
  assert.deepEqual(analyze(''),{status:'review',identity:'missing',data:'unreadable',documentName:'',evidence:''});
});

test('texto no limite de indexação exige conferência do arquivo inteiro',()=>{
  const text=('Paciente: Lívia Gomes de Sá\n'+specimen+'\n').padEnd(50000,' ');
  const r=analyze(text);
  assert.equal(r.status,'review');
  assert.equal(r.identity,'ambiguous');
});

test('laudo curto com glicemia e unidade é reconhecido, mas uma medição copiada em um pedido fica em revisão',()=>{
  assert.equal(analyze('Paciente: Lívia Gomes de Sá\nGlicemia em jejum: 94 mg/dL').status,'compatible');
  assert.equal(analyze('Pedido de exames\nPaciente: Lívia Gomes de Sá\nColeta a agendar\nHemoglobina: 12 g/dL').status,'review');
});
