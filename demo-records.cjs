'use strict';
// Prontuário fictício do perfil de teste, lido também pela versão PHP.
const demo = require('./php/privado/demo/prontuario.json');

// The PDF's text layer and its search index share the same source lines.
function pdf(lines) {
  const content = 'BT /F1 12 Tf 36 550 Td 19 TL\n' +
    lines.map((line,index) => (index ? 'T* ' : '')+'('+line+') Tj').join('\n')+'\nET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length '+Buffer.byteLength(content)+' >>\nstream\n'+content+'\nendstream'
  ];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((object,index) => {
    const offset = Buffer.byteLength(file);
    file += (index+1)+' 0 obj\n'+object+'\nendobj\n';
    return offset;
  });
  const xref = Buffer.byteLength(file);
  file += 'xref\n0 6\n0000000000 65535 f \n'+
    offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return Buffer.from(file);
}

function makeClinicalExamples(dateAtOffset,patientName) {
  return demo.records.map(({files,offset,date=dateAtOffset(offset),approximate=false,...record}) => ({...record,date,approximate,
    attachments:files.map(({name,lines}) => {
      const text = lines.join('\n').replaceAll('{paciente}',() => patientName).replaceAll('{data}',date.split('-').reverse().join('/'));
      return name.endsWith('.pdf') ? {name,mime:'application/pdf',bytes:pdf(text.split('\n')),text} : {name,mime:'text/plain',bytes:Buffer.from(text),text};
    })}));
}

module.exports = {makeClinicalExamples,birthDate:demo.birthDate,sex:demo.sex};
