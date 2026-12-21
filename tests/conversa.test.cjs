const { test } = require('node:test');
const assert = require('node:assert/strict');
const {answer} = require('../conversa.js');

const records = [
  {id:'r1',type:'exam',date:'2026-03-02',status:'recorded',title:'Hemograma',notes:'Coleta registrada.',attachments:[
    {id:'f1',name:'resultado-marco.pdf',review:{status:'compatible',identity:'match',data:'found'},text:'Coleta em março. Hemoglobina 13,4 g/dL.'},
    {id:'f2',name:'scan.jpg',review:{status:'review',identity:'missing',data:'unreadable'},text:''}]},
  {id:'r2',type:'surgery',date:'2026-03-06',status:'pending',title:'Cirurgia de joelho',notes:'Levar pedido impresso.',attachments:[]},
  {id:'r3',type:'medication',date:'2026-02-03',status:'active',title:'Medicamento A',notes:'Cadastro pelo paciente.',attachments:[]},
  {id:'r4',type:'medication',date:'2026-02-01',status:'finished',title:'Medicamento B',notes:'Registro anterior.',attachments:[]}
];

test('localiza metadados e trechos do documento com sua fonte', () => {
  const response=answer('Qual foi o valor de hemoglobina?',records);
  assert.equal(response.sources.length,1);
  assert.equal(response.sources[0].id,'r1');
  assert.equal(response.sources[0].file,'resultado-marco.pdf');
  assert.match(response.sources[0].quote,/13,4 g\/dL/);
  assert.equal(answer('Localize meus documentos',records).sources.length,2);
});
test('resumo continua na fonte selecionada e reconhece imagem sem texto', () => {
  const previous=answer('Localize resultado-marco.pdf',records).sources;
  const follow=answer('Resuma esse documento',records,previous);
  assert.deepEqual(follow.sources.map(s=>s.fileId),['f1']);
  const scan=answer('Resuma scan.jpg',records).sources[0];
  assert.ok(scan.unreadable);
  assert.equal(scan.quote,'');
});
test('consulta realiza filtros explícitos e não infere pendências', () => {
  assert.deepEqual(answer('Quais são minhas pendências?', records).sources.map(s=>s.id),['r2']);
  assert.deepEqual(answer('Quais medicamentos estão ativos?',records).sources.map(s=>s.id),['r3']);
  assert.deepEqual(answer('Quando foi minha última cirurgia?',records).sources.map(s=>s.date),['06/03/2026']);
  assert.equal(answer('Exame de colesterol',records).sources.length,0);
  assert.match(answer('O que consta?',[]).message,/vazio/);
});
test('limita respostas clínicas a recuperação de informação e exige fonte inequívoca',()=>{
  for(const q of ['Qual é o meu diagnóstico?', 'Meu exame é normal?', 'Devo aumentar a dose?','Interprete meu hemograma']) {
    const reply=answer(q,records);
    assert.equal(reply.sources.length,0);
    assert.match(reply.message,/profissional/);
  }
  assert.match(answer('Resuma esse documento',records,answer('Localize meus documentos',records).sources).message,/Qual registro/);
});

test('identifica a imagem pelo nome presente em uma pergunta livre',()=>{
  const response=answer('O que aparece na scan.jpg?',records);
  assert.equal(response.sources.length,1);
  assert.equal(response.sources[0].fileId,'f2');
  assert.ok(response.sources[0].unreadable);
  assert.match(response.sources[0].reviewNote,/Sem texto legível/);
});

test('documentos com titular divergente ou ainda em revisão só expõem metadados nas respostas',()=>{
  const docs=['mismatch','legacy'].map((id,i)=>({id,name:id+'.txt',text:'Identificador sigiloso 91734',...(i===0?{review:{status:'mismatch',identity:'mismatch',data:'found'}}:{})}));
  const sample=[{...records[0],attachments:docs}];
  for(const file of docs){
    const summary=answer('Resuma '+file.name,sample);
    assert.equal(summary.sources[0].quote,'');
    assert.ok(summary.sources[0].reviewNote);
    assert.doesNotMatch(JSON.stringify(summary),/91734/);
  }
  assert.deepEqual(answer('Encontre 91734',sample).sources,[]);
  assert.equal(answer('Quais exames precisam de revisão?',sample).sources.length,2);
  assert.deepEqual(answer('Quais exames foram conferidos?',records).sources.map(s=>s.fileId),['f1']);
});

test('pergunta sobre um resultado cita o laudo confirmado sem listar o comprovante do mesmo evento',()=>{
  const rows=[{id:'g',type:'exam',title:'Glicemia em jejum',date:'2026-12-02',status:'recorded',notes:'',attachments:[
    {id:'a',name:'laudo.txt',text:'Glicemia em jejum: 94 mg/dL',review:{identity:'match',status:'compatible',data:'found'}},
    {id:'b',name:'coleta.txt',text:'Protocolo de coleta.',review:{identity:'match',status:'review',data:'missing'}}
  ]}];
  const response=answer('Qual foi o resultado da minha glicemia?',rows);
  assert.deepEqual(response.sources.filter(s=>s.file).map(s=>s.file),['laudo.txt']);
});
