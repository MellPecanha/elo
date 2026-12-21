const {test}=require('node:test');
const assert=require('node:assert/strict');
const {extractor,readExamText}=require('../extract.cjs');

// Tiny PDF with a separate content stream per page, including explicit blank pages.
function pdfWithPages(lines) {
  const pages=lines.map((_,i)=>4+i*2);
  const objs=['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids ['+pages.map(id=>id+' 0 R').join(' ')+'] /Count '+lines.length+' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  lines.forEach((line,i)=>{
    const stream=line?'BT /F1 12 Tf 20 150 Td ('+line+') Tj ET':'';
    objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(pages[i]+1)+' 0 R >>',
      '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
  });
  let pdf='%PDF-1.4\n';
  const offsets=objs.map((obj,i)=>{const n=pdf.length;pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';return n;});
  const xref=pdf.length;
  pdf+='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return Buffer.from(pdf);
}

test('leitura de exame distingue texto válido de entrada ilegível e marca o limite de caracteres',async()=>{
  const text='Paciente: Ana Clara Lopes\nHemoglobina: 13,9 g/dL';
  assert.deepEqual(await readExamText(Buffer.from(text),'text/plain'),{text,method:'text',complete:true});
  assert.equal((await readExamText(Buffer.from(text+'a'.repeat(50000)),'text/plain')).complete,false);
  assert.deepEqual(await readExamText(Buffer.from([0xff,0x00]),'text/plain'),{text:'',method:'unreadable',complete:false});
});

test('exame PDF com página sem texto ou páginas além do limite permanece incompleto',{skip:!extractor()},async()=>{
  const line='Paciente: Ana Clara Lopes';
  const full=await readExamText(pdfWithPages([line,'Hemoglobina 13,9 g/dL']),'application/pdf');
  assert.equal(full.complete,true);assert.match(full.text,/Ana Clara Lopes/);assert.match(full.text,/13,9/);
  const partial=await readExamText(pdfWithPages([line,'']),'application/pdf');
  assert.equal(partial.complete,false);assert.match(partial.text,/Ana Clara Lopes/);
  const limited=await readExamText(pdfWithPages(Array(13).fill(line)),'application/pdf');
  assert.equal(limited.complete,false);
});

test('imagem sem conteúdo legível fica pendente',async()=>{
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPgoAAAAASUVORK5CYII=','base64');
  assert.deepEqual(await readExamText(image,'image/png'),{text:'',method:'unreadable',complete:false});
});
