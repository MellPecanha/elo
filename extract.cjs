'use strict';
const {spawn} = require('node:child_process');
const {accessSync,constants,mkdtempSync,rmSync} = require('node:fs');
const {homedir,tmpdir} = require('node:os');
const path = require('node:path');
const charLimit=50000, pageLimit=12;
const unreadable=()=>({text:'',method:'unreadable',complete:false});

function extractor() {
  if (process.env.PDFTOTEXT_BIN) return process.env.PDFTOTEXT_BIN;
  const candidates=[
    ...(process.env.PATH||'').split(path.delimiter).map(dir=>path.join(dir,'pdftotext')),
    path.join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/native/poppler/poppler/bin/pdftotext')
  ];
  return candidates.find(file=>{try {accessSync(file,constants.X_OK);return true;} catch{return false;}});
}

// Only the helper executable goes on disk. Documents travel over anonymous pipes.
function run(program,args,bytes,timeout) {
  if(!program) return Promise.resolve(null);
  return new Promise(resolve=>{
    const child=spawn(program,args,{stdio:['pipe','pipe','ignore']});
    const chunks=[];
    let length=0;
    const timer=setTimeout(()=>child.kill('SIGKILL'),timeout);
    child.on('error',()=>{clearTimeout(timer);resolve(null);});
    child.stdout.on('data',chunk=>{
      length+=chunk.length;
      if(length>1024*1024) child.kill('SIGKILL'); else chunks.push(chunk);
    });
    child.once('close',code=>{
      clearTimeout(timer);
      resolve(code===0 && length<=1024*1024 ? Buffer.concat(chunks).toString('utf8') : null);
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(bytes);
  });
}

async function extractPdf(bytes) {
  const text=await run(extractor(),['-enc','UTF-8','-layout','-','-'],bytes,10000);
  return (text||'').replace(/\0/g,'').trim();
}

let helperPromise;
function nativeHelper() {
  if(process.platform!=='darwin') return null;
  if(!helperPromise) helperPromise=(async()=>{
    const dir=mkdtempSync(path.join(tmpdir(),'elo-vision-'));
    process.once('exit',()=>rmSync(dir,{recursive:true,force:true}));
    const executable=path.join(dir,'ocr');
    const result=await run('/usr/bin/clang',['-fobjc-arc','-framework','Foundation','-framework','Vision',
      '-framework','PDFKit','-framework','ImageIO','-framework','CoreGraphics',
      path.join(__dirname,'scripts','exam-ocr.m'),'-o',executable],undefined,20000);
    return result===null ? null : executable;
  })().catch(()=>null);
  return helperPromise;
}

function bounded(text,method,complete) {
  text=text.trim();
  if(!text) return unreadable();
  return {text:text.slice(0,charLimit),method,complete:complete && text.length<=charLimit};
}

async function readExamText(bytes,mime) {
  if(!bytes?.length || bytes.length>4*1024*1024) return unreadable();
  if(mime==='text/plain'){
    try {
      const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      return text.includes('\0') ? unreadable() : bounded(text,'text',true);
    } catch {return unreadable();}
  }
  const pdf=mime==='application/pdf';
  if(!pdf && mime!=='image/jpeg' && mime!=='image/png') return unreadable();
  let fallback=unreadable();
  if(pdf) {
    const result=await run(extractor(),['-l',String(pageLimit+1),'-enc','UTF-8','-layout','-','-'],bytes,8000);
    if(result){
      const pages=result.replace(/\0/g,'').split('\f');
      if(pages.at(-1)==='') pages.pop();
      fallback=bounded(pages.slice(0,pageLimit).join('\n\n'),'pdf',
        pages.length<=pageLimit && pages.every(page=>page.trim().length>0));
      if(fallback.complete || pages.length>pageLimit || fallback.text.length===charLimit) return fallback;
    }
  }
  const result=await run(await nativeHelper(),[pdf?'pdf':'image'],bytes,18000);
  if(!result) return fallback;
  try {
    const output=JSON.parse(result);
    const native=bounded(output.text,output.method,output.complete===true);
    return native.text ? native : fallback;
  } catch {return fallback;}
}

module.exports={extractPdf,extractor,readExamText};
