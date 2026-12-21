'use strict';

function textFile(name, lines) {
  const text = lines.join('\n');
  return {name, mime:'text/plain', bytes:Buffer.from(text, 'utf8'), text};
}

// The PDF's text layer and its search index share the same source lines.
function collectionReceipt(day) {
  const lines = [
    'Comprovante de coleta',
    'Exemplo ficticio para demonstracao.',
    'Protocolo da coleta: ELO-4827.',
    'Data da coleta: '+day+'.',
    'Local: Unidade Horizonte, sala 3.'
  ];
  const content = 'BT /F1 12 Tf 36 550 Td 19 TL\n' +
    lines.map((line,index) => (index ? 'T* ' : '')+'('+line+') Tj').join('\n')+'\nET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length '+Buffer.byteLength(content)+' >>\nstream\n'+content+'\nendstream'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object,index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += (index+1)+' 0 obj\n'+object+'\nendobj\n';
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += 'xref\n0 6\n0000000000 65535 f \n'+
    offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return {name:'comprovante-coleta.pdf',mime:'application/pdf',bytes:Buffer.from(pdf),text:lines.join('\n')};
}

function sampleLabReport(patientName) {
  return textFile('hemograma-exemplo.txt',[
    'Laudo laboratorial fictício para demonstração',
    'Paciente: '+patientName,
    'Hemoglobina: 13,8 g/dL',
    'Hematócrito: 41 %',
    'Origem: laboratório fictício da Unidade Horizonte.'
  ]);
}

function makeClinicalExamples(dateAtOffset,patientName) {
  const dateBR = offset => dateAtOffset(offset).split('-').reverse().join('/');
  const event = (type,title,offset,status,note,attachments=[]) => ({
    type,title,date:dateAtOffset(offset),status,notes:'Exemplo fictício. '+note,attachments
  });
  return [
    event('surgery','Artroscopia de joelho',-330,'finished',
      'Procedimento registrado a partir do comprovante de internação.',[
        textFile('comprovante-internacao.txt',[
          'Comprovante de internação fictício para demonstração.',
          'Procedimento registrado: artroscopia de joelho.',
          'Unidade fictícia: Hospital Mirante.',
          'Protocolo de internação: MIR-2036.',
          'Data de entrada: '+dateBR(-330)+'.'
        ])
      ]),
    event('allergy','Relato de sensibilidade a adesivo',-240,'recorded',
      'Relato simulado do paciente sobre contato com adesivo de curativo.'),
    event('medication','Medicamento de exemplo A',-90,'finished',
      'O registro anterior foi encerrado na revisão do histórico de medicamentos.'),
    event('consultation','Consulta de acompanhamento',-35,'finished',
      'Atendimento realizado na Unidade Horizonte. O histórico foi revisado durante o encontro.'),
    event('medication','Medicamento de exemplo B',-30,'active',
      'Item listado como em uso na ficha de acompanhamento fictícia.'),
    event('exam','Hemograma de acompanhamento',-8,'recorded',
      'Coleta registrada. O comprovante identifica o protocolo e o local da coleta.',[
        collectionReceipt(dateBR(-8)), sampleLabReport(patientName)
      ]),
    event('exam','Ultrassonografia agendada',4,'pending',
      'Exame agendado na Unidade Horizonte. O laudo ainda não foi anexado.'),
    event('consultation','Consulta de retorno',12,'pending',
      'Retorno agendado. Os detalhes do atendimento constam no comprovante.',[
        textFile('agendamento-retorno.txt',[
          'Agendamento fictício para demonstração.',
          'Data do retorno: '+dateBR(12)+'.',
          'Horário do retorno: 14h30.',
          'Local: Clínica Jardim, consultório 2.',
          'Protocolo do retorno: JAR-619.'
        ])
      ])
  ];
}

module.exports = {makeClinicalExamples,sampleLabReport};
