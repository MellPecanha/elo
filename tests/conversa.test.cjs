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
  assert.equal(answer('Quais medicamentos estão ativos?',records).message,'“Medicamento A” aparece como ativo no seu prontuário.');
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

test('o aceite encerra a pendência do paciente e preserva os limites da conferência automática',()=>{
  const scan={id:'aceito',name:'coleta.txt',text:'Dado inconclusivo 47391',review:{status:'review',identity:'missing',data:'missing'},acceptance:{acceptedBy:'Lia',acceptedAt:'2026-12-21T13:00:00Z'}};
  const pending={...scan,id:'aberto',name:'outro.txt',acceptance:null};
  const mismatch={...scan,id:'divergente',name:'outro-titular.txt',review:{status:'mismatch',identity:'mismatch',data:'found'}};
  const rows=[{...records[0],attachments:[scan,pending,mismatch]}];
  const list=q=>answer(q,rows).sources.map(s=>s.fileId);
  assert.deepEqual(list('Quais documentos eu aceitei?'),['aceito','divergente']);
  assert.deepEqual(list('Quais documentos faltam aceitar?'),['aberto']);
  assert.deepEqual(list('Quais exames precisam de revisão?'),['aberto','divergente']);
  assert.deepEqual(list('Quais exames foram conferidos?'),[]);
  assert.deepEqual(list('Encontre 47391'),[]);
  const reply=answer('Resuma coleta.txt',rows);
  assert.match(reply.message,/aceite está registrado/);
  assert.equal(reply.sources[0].quote,'');
});

test('acompanha a conversa sobre o retorno e cita somente o agendamento escolhido',()=>{
  const appointment={id:'visit',type:'consultation',title:'Consulta de retorno',status:'pending',date:'2099-04-19',notes:'Retorno agendado.',attachments:[
    {id:'booking',name:'retorno.txt',text:'Local: Clínica Jardim, consultório 2.\nHorário do retorno: 14h30.\nProtocolo do retorno: JAR-619.'}
  ]};
  const other={...appointment,id:'old',date:'2000-01-01',attachments:[{id:'old-booking',name:'anterior.txt',text:'Protocolo: ANT-123.'}]};
  const rows=[appointment,other,...records];
  let reply=answer('Oi, você pode me dizer quando é minha próxima consulta?',rows);
  assert.match(reply.message,/19\/04\/2099/);
  for(const [question,expected] of [['E onde vai ser?',/Clínica Jardim/],['E que horas?',/14h30/],['Qual é o protocolo?',/JAR-619/],['De onde veio isso?',/retorno.txt/]]){
    reply=answer(question,rows,reply.sources);
    assert.match(reply.message,expected);
    assert.deepEqual(reply.sources.map(s=>s.fileId),['booking']);
  }
  assert.deepEqual(answer('E quando?',rows).sources,[]);
  assert.equal(answer('Obrigada, Elo!',[]).social,true);
  assert.equal(answer('Oi! Isso é normal?',rows).social,undefined);
  assert.deepEqual(answer('Onde vai ser minha consulta sobre joelho?',rows).sources,[]);
});

test('segue do laudo pendente para o local do exame e aceita mudar de assunto',()=>{
  const ultrasound={id:'us',type:'exam',title:'Ultrassonografia agendada',date:'2099-06-12',status:'pending',attachments:[],notes:'Exemplo fictício. Exame agendado na Unidade Horizonte. O laudo ainda não foi anexado.'};
  const rows=[...records,ultrasound];
  const pending=answer('Ainda falta algum laudo?',rows);
  assert.deepEqual(pending.sources.map(s=>s.id),['us']);
  for(const [q,prior] of [['Onde vai ser esse exame?',pending.sources],['Onde vai ser minha ultrassonografia?',[]],['Onde vai ser meu ultrassom?',[]]]){
    const place=answer(q,rows,prior);
    assert.match(place.message,/Unidade Horizonte/);
    assert.deepEqual(place.sources.map(s=>s.id),['us']);
  }
  const report=answer('Como está meu hemograma?',rows,pending.sources);
  assert.match(report.message,/13,4 g\/dL/);
  assert.deepEqual(report.sources.map(s=>s.fileId),['f1']);
  assert.doesNotMatch(report.message,/normal|saudável/);
});

test('encontra vacinas e trata a data aproximada como ano',()=>{
  const base={status:'finished',notes:'Caderneta de vacinação.',attachments:[]};
  const list=[{...base,id:'v1',type:'vaccine',title:'Febre amarela',date:'2018-01-27'},{...base,id:'v2',type:'vaccine',title:'Hepatite B',date:'1995-01-01',approximate:true},{...base,id:'c1',type:'consultation',title:'Retorno',date:'2020-01-01'}];
  assert.deepEqual(answer('Quais vacinas tenho?',list).sources.map(s=>s.id),['v1','v2']);
  assert.match(answer('Qual a data da vacina hepatite?',list).message,/é 1995 \(data aproximada\)/);
  assert.equal(answer('Vacinas de janeiro',list).sources.length,1);
  assert.deepEqual(answer('Quando tive hepatite?',list).sources.map(s=>s.id),['v2']);
  assert.match(answer('Comparar',[{...list[1],type:'exam'}],[],'v2').message,/só tem o ano/);
});
