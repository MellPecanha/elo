const {test} = require('node:test');
const assert = require('node:assert/strict');
const {answer} = require('../conversa.js');

function report(id,date,text) {
  return {id,date,type:'exam',status:'recorded',title:'Hemograma',attachments:[{
    id:'file-'+id,name:id+'.txt',text,review:{status:'compatible',identity:'match',data:'found',complete:true}
  }]};
}
const before=report('anterior','2026-03-02','Paciente: Pessoa de Teste\nHemoglobina: 13,8 g/dL');
const after=report('atual','2026-04-10','Paciente: Pessoa de Teste\nHemoglobina: 14,2 g/dL');
const later=report('depois','2026-04-20','Glicemia: 94 mg/dL');
const question='O que mudou desde o último exame?';

test('compares the selected record with the earlier document and cites both exact measurements',()=>{
  const response=answer('Comparar com meu exame anterior',[later,after,before],[],after.id);
  assert.deepEqual(response.sources.map(s=>[s.fileId,s.quote]),[
    ['file-anterior','Hemoglobina: 13,8 g/dL'],['file-atual','Hemoglobina: 14,2 g/dL']
  ]);
  for(const term of ['13,8 g/dL','02/03/2026','14,2 g/dL','10/04/2026']) assert.ok(response.message.includes(term));
  assert.deepEqual(answer(question,[after,before]).sources,response.sources);
  assert.deepEqual(answer('Compare minha hemoglobina',[later,after,before]).sources,response.sources);
});
test('excludes reference values, qualified tests, other units and unverified reports',()=>{
  for(const oldText of ['Hemoglobina: 13,8 g/L','Hemoglobina glicada: 6 %','Referência\nHemoglobina: 13,8 g/dL','Valor de referência\nHemoglobina: 13,8 g/dL','Hemoglobina: 12–16 g/dL','Hemoglobina: <13 g/dL']){
    const result=answer(question,[after,report('f','2026-03-03',oldText)]);
    assert.deepEqual(result.sources.map(s=>s.fileId),['file-atual']);
    assert.match(result.message,/Nenhum laudo anterior/);
  }
  const pending=structuredClone(before);
  pending.attachments[0].review.status='review';
  assert.equal(answer(question,[after,pending]).sources.length,1);
  assert.equal(answer('Compare minha hemoglobina glicada',[before,after]).sources.length,0);
  assert.equal(answer('Compare meu colesterol',[before,after]).sources.length,0);
});
test('does not guess which of two same-day results belongs to a comparison',()=>{
  const duplicate=report('repetido',before.date,'Hemoglobina: 14,0 g/dL');
  assert.match(answer(question,[before,duplicate,after]).message,/mais de uma medida anterior/);
  assert.match(answer(question,[before,duplicate]).message,/mais de um exame/);
  assert.deepEqual(answer(question,[before,after],[],'missing').sources,[]);
});
