(() => {
  'use strict';
  const categories = {exam:'Exame', surgery:'Cirurgia', medication:'Medicamento', consultation:'Consulta', vaccine:'Vacina', allergy:'Alergia', note:'Nota clínica'};
  const statuses = {recorded:'Registrado', pending:'Pendente', active:'Em acompanhamento', finished:'Concluído'};
  const guidance = {
    exam:'Copie do laudo o laboratório, a data e os resultados com as unidades.',
    surgery:'Registre o procedimento, o hospital, a equipe e a origem dessas informações.',
    medication:'Transcreva o nome, a dose, a frequência e o prescritor conforme a receita.',
    consultation:'Informe a especialidade, o profissional e o que consta no registro da consulta.',
    vaccine:'Informe a vacina, a dose e o local, conforme a caderneta ou o comprovante. O lote ajuda, se constar.',
    allergy:'Descreva o que foi relatado e indique quem forneceu a informação.',
    note:'Identifique a origem da informação, como um documento, um profissional ou seu próprio relato.'
  };
  const types = {pdf:'application/pdf', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', txt:'text/plain'};
  const html = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const plural = (n,one,many) => n+' '+(n===1?one:many);
  const scheduled = r => r.status==='pending' && r.date>window.CareData.today() && ['exam','surgery','consultation','vaccine'].includes(r.type);
  const tabs = current => `<nav class="tabs" aria-label="Seções do prontuário">${[['','Registros'],['vida','Linha da vida']].map(([key,label])=>`<a href="#clinical${key&&'/'+key}" ${key===current?'aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
  const options = (map,selected) => Object.entries(map).map(([k,label]) => `<option value="${k}" ${k===selected?'selected':''}>${html(label)}</option>`).join('');
  const normalize = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const dateLabel = iso => new Date(iso+'T12:00:00').toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric'});
  const fileSize = bytes => bytes>=1048576 ? (bytes/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MiB' : Math.max(1,Math.ceil(bytes/1024))+' KiB';
  const pathFor = id => '/records/'+encodeURIComponent(id);
  const fileData = file => new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(new Error('Não foi possível ler '+file.name+'. Selecione o arquivo novamente.'));
    reader.readAsDataURL(file);
  });

  function reviewPanel(review) {
    if(!review) return '<p class="cl-review-wait">Conferência do anexo indisponível.</p>';
    const titles={compatible:'Documento conferido', mismatch:'O nome no arquivo é de outra pessoa', review:'Confira se este documento é seu'};
    const identity={match:'O nome no arquivo é o mesmo do seu cadastro.',mismatch:'O nome no arquivo é diferente do seu cadastro.',missing:'Não encontramos um nome de paciente no arquivo.',ambiguous:'Não foi possível confirmar o nome do paciente.'};
    const data={found:'Há resultados de exame.',missing:'Não encontramos resultados de exame.',unreadable:'Não conseguimos ler o conteúdo.'};
    const method={ocr:'Reconhecimento de texto (OCR)',pdf:'Texto do PDF',text:'Texto do arquivo',unreadable:'Leitura indisponível'};
    return `<div class="cl-review cl-review-${html(review.status)}"><strong>${html(titles[review.status])}</strong>
      <p>${html(identity[review.identity])} ${html(data[review.data])}</p>
      <details ${review.status==='mismatch'?'open':''}><summary>Detalhes da conferência automática</summary><dl><div><dt>Nome no cadastro</dt><dd>${html(review.patientName)}</dd></div><div><dt>Nome no arquivo</dt><dd>${html(review.documentName||'Não identificado')}</dd></div><div><dt>Leitura</dt><dd>${html(method[review.method]||'Texto do arquivo')}${review.complete===false && review.data!=='unreadable'?', parcial':''}</dd></div></dl>
      ${review.evidence && review.identity==='match' ? '<blockquote>'+html(review.evidence)+'</blockquote>' : ''}</details></div>`;
  }

  function acceptancePanel(file,index) {
    if(file.acceptance){
      const {acceptedBy,acceptedAt}=file.acceptance;
      const when=new Date(acceptedAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
      return `<div class="cl-acceptance"><strong>Aceite pessoal registrado</strong><p>Aceito por ${html(acceptedBy)} em <time datetime="${html(acceptedAt)}">${html(when)}</time>.</p>
        <p>Ao retirar o aceite, o arquivo continua no prontuário.</p>
        <button type="button" class="secondary" data-revoke="${index}" aria-label="Retirar aceite de ${html(file.name)}">Retirar aceite</button>
        <p class="cl-error" role="alert"></p></div>`;
    }
    if(file.review?.status!=='review')return '';
    if(!Object.hasOwn(file,'acceptance'))return '<p class="cl-acceptance">O aceite deste documento está indisponível.</p>';
    return `<details class="cl-acceptance"><summary>Aceitar documento</summary>
      <p>Baixe e confira o arquivo original. Ao confirmar, você declara que o documento é seu e que deseja mantê-lo no prontuário. O resultado da conferência automática não muda.</p>
      <button type="button" class="primary" data-accept="${index}" aria-label="Confirmar aceite de ${html(file.name)}">Confirmar aceite</button>
      <p class="cl-error" role="alert"></p></details>`;
  }

  async function render(host,{sourceId,fileId}={}) {
    const page=document.createElement('section');
    page.className='clinic';
    host.replaceChildren(page);
    // 'novo' vem da linha da vida, sem data preenchida: o fato pode ser de qualquer época.
    const fromLife=sourceId==='novo', fromHome=fromLife || sourceId==='novo-exame';
    let records=[], opened=fromHome||sourceId==null?null:String(sourceId);
    let query='', category='', status='', focusedFile=fileId;
    const ui=window.CareUI, api=window.EloAccount.api;
    const announce = msg=>{if(page.isConnected)ui.toast(msg);};

    function reload({afterSave=false}={}) {
      page.innerHTML='<p role="status" class="cl-loading">Carregando prontuário…</p>';
      return api('/records').then(({records:items})=>{
        if (!page.isConnected) return;
        records=[...items].sort((a,b)=>b.date.localeCompare(a.date));
        showList();
        if (opened !== null) {
          const current = Array.from(page.querySelectorAll('[data-open]')).find(el=>el.dataset.open===opened);
          if(current){
            const detail=current.closest('article');
            const file=Array.from(detail.querySelectorAll('[data-file-id]')).find(el=>el.dataset.fileId===focusedFile);
            if(focusedFile && !file)announce('Este documento já não está disponível no registro.');
            const target=file || (afterSave && detail.querySelector('.cl-compare')) || current;
            target.focus();
          }
          else {announce('O registro não está disponível no seu prontuário.');opened=null;}
        }
      }).catch(err=>{
        if(!page.isConnected)return;
        page.innerHTML=`<div class="cl-empty"><h1>Prontuário</h1><p role="alert">${html(err.message)}</p><button class="secondary" data-retry>Tentar novamente</button></div>`;
        page.querySelector('[data-retry]').onclick=reload;
      });
    }
    function showList() {
      const kinds=Object.keys(categories).filter(key=>records.some(r=>r.type===key));
      const documents=records.reduce((sum,r)=>sum+r.attachments.length,0);
      page.innerHTML=`<header class="page-head"><div><h1>Prontuário</h1><p>${records.length?plural(records.length,'registro','registros')+' e '+plural(documents,'documento guardado','documentos guardados')+'.':'Exames, consultas e receitas em ordem de data.'}</p></div><div class="head-actions"><a class="secondary" href="#clinical/compartilhar">Compartilhar histórico</a><button class="primary" data-new>${ui.icon('plus',17)} Novo registro</button></div></header>
        ${tabs('')}
        ${records.length?`<div class="cl-tools"><label class="cl-search">${ui.icon('search',20)}<input type="search" aria-label="Buscar no prontuário" placeholder="Buscar por título, anotação ou arquivo" value="${html(query)}" data-query></label><label class="cl-situation"><select data-status aria-label="Situação"><option value="">Todas as situações</option>${options(statuses,status)}</select></label></div>
        <div class="cl-chips" role="group" aria-label="Categoria">${[['','Tudo'],...kinds.map(key=>[key,categories[key]])].map(([key,label])=>`<button type="button" data-category="${key}" aria-pressed="${category===key}">${key?ui.icon(key,17):''}${html(label)}</button>`).join('')}</div>`:''}
        <p class="cl-count ec-sr" aria-live="polite"></p><div class="cl-list"></div>`;
      page.querySelector('[data-new]').onclick=()=>edit();
      if(records.length){
        page.querySelector('[data-query]').oninput=e=>{query=e.target.value;showRows();};
        page.querySelector('[data-status]').onchange=e=>{status=e.target.value;showRows();};
        const chips=page.querySelectorAll('[data-category]');
        chips.forEach(chip=>chip.onclick=()=>{
          category=chip.dataset.category;
          chips.forEach(item=>item.setAttribute('aria-pressed',String(item===chip)));
          showRows();
        });
      }
      showRows();
    }
    function showRows() {
      const needle=normalize(query.trim());
      const visible=records.filter(r=>(!category||r.type===category)&&(!status||r.status===status)&&
        normalize([r.title,r.notes,categories[r.type],...r.attachments.map(a=>a.name)].join(' ')).includes(needle));
      page.querySelector('.cl-count').textContent=visible.length===1?'1 registro':visible.length+' registros';
      const list=page.querySelector('.cl-list');
      list.onclick=null;
      if(!visible.length) {
        list.innerHTML=records.length?'<div class="cl-empty"><h2>Nenhum registro encontrado</h2><p>Tente outra palavra ou mude os filtros.</p><button class="secondary" data-clear>Limpar filtros</button></div>'
          :`<div class="cl-empty"><span class="home-icon">${ui.icon('file',24)}</span><h2>Seu histórico começa aqui</h2><p>Guarde um exame, uma consulta, uma vacina ou uma receita. O Elo organiza por data e encontra depois para você.</p><button class="primary" data-first>Guardar primeiro registro</button></div>`;
        if(records.length)list.querySelector('[data-clear]').onclick=()=>{query=category=status='';showList();page.querySelector('[data-query]').focus();};
        else list.querySelector('[data-first]').onclick=()=>edit();
        return;
      }
      const year=window.CareData.today().slice(0,4);
      const row=r=>{
        const i=visible.indexOf(r), selected=String(r.id)===opened, when=new Date(r.date+'T12:00:00');
        const month=r.approximate?'aprox.':when.toLocaleDateString('pt-BR',{month:'short'}).replace('.','')+(r.date.startsWith(year)?'':' '+r.date.slice(0,4));
        const facts=[categories[r.type],r.attachments.length?plural(r.attachments.length,'anexo','anexos'):''].filter(Boolean).join(' · ');
        return `<article class="cl-entry"><button type="button" class="cl-row" data-open="${html(r.id)}" aria-expanded="${selected}" aria-controls="cl-body-${i}"><time datetime="${html(r.date)}"><b${r.approximate?' class="year"':''}>${r.approximate?r.date.slice(0,4):when.getDate()}</b>${html(month)}</time><span class="home-icon">${ui.icon(r.type,21)}</span><span class="cl-description"><strong>${html(r.title)}</strong><small>${html(facts)}</small></span><span class="cl-status cl-${scheduled(r)?'scheduled':html(r.status)}">${scheduled(r)?'Agendado':html(statuses[r.status])}</span><span class="cl-chevron">${ui.icon(selected?'down':'right',17)}</span></button>
          <div id="cl-body-${i}" class="cl-detail" ${selected?'':'hidden'}>${selected?detail(r):''}</div></article>`;
      };
      // O que ainda vai acontecer vem primeiro, do mais próximo ao mais distante.
      const groups=[['Agendados',visible.filter(scheduled).reverse()]];
      for(const r of visible.filter(item=>!scheduled(item))){
        const label=r.approximate?'Por volta de '+r.date.slice(0,4):new Date(r.date+'T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
        if(groups.at(-1)[0]!==label) groups.push([label,[]]);
        groups.at(-1)[1].push(r);
      }
      list.innerHTML=groups.filter(([,items])=>items.length).map(([label,items])=>`<section class="cl-group"><h2>${html(label)}</h2><div>${items.map(row).join('')}</div></section>`).join('');
      list.onclick=async event=>{
        const el=event.target.closest('button');
        if(!el || !list.contains(el))return;
        const toggle=el.closest('article').querySelector('[data-open]');
        const id=toggle.dataset.open, r=records.find(item=>String(item.id)===id);
        if(el===toggle){opened=opened===id?null:id;showRows();Array.from(list.querySelectorAll('[data-open]')).find(b=>b.dataset.open===id)?.focus({preventScroll:true});}
        else if(el.hasAttribute('data-edit'))edit(r);
        else if(el.hasAttribute('data-correct'))edit(r,Number(el.dataset.correct));
        else if(el.hasAttribute('data-delete')){
          el.closest('.cl-actions').hidden=true;
          const confirm=el.closest('.cl-detail').querySelector('.cl-confirm');
          confirm.hidden=false;confirm.querySelector('[data-cancel]').focus();
        }else if(el.hasAttribute('data-cancel')){showRows();list.querySelector('[data-delete]')?.focus();}
        else if(el.hasAttribute('data-confirm')){
          const confirm=el.closest('.cl-confirm');
          confirm.querySelectorAll('button').forEach(b=>b.disabled=true);
          try{await api(pathFor(r.id),{method:'DELETE',revision:r.revision});if(!page.isConnected)return;
            opened=null;announce('Registro excluído.');await reload();}
          catch(err){announce(err.message);confirm.querySelectorAll('button').forEach(b=>b.disabled=false);}
        }else if(el.hasAttribute('data-accept') || el.hasAttribute('data-revoke')){
          const revoking=el.hasAttribute('data-revoke');
          const att=r.attachments[Number(revoking?el.dataset.revoke:el.dataset.accept)];
          const error=el.parentElement.querySelector('[role=alert]');
          error.textContent='';
          el.disabled=true;el.textContent=revoking?'Retirando aceite…':'Registrando aceite…';
          try{
            await api('/files/'+encodeURIComponent(att.id)+'/accept',revoking?{method:'DELETE'}:{method:'POST',body:{}});
            if(!list.isConnected)return;
            if(opened===id)focusedFile=String(att.id);
            announce(revoking?'Aceite retirado.':'Aceite pessoal registrado.');await reload();
          }catch(err){
            error.textContent=err.message;
            el.disabled=false;el.textContent=revoking?'Retirar aceite':'Confirmar aceite';
            if(el.isConnected)el.focus();
          }
        }else if(el.hasAttribute('data-recheck')){
          const att=r.attachments[Number(el.dataset.recheck)];
          el.disabled=true;el.textContent='Conferindo…';
          try{await api('/files/'+encodeURIComponent(att.id)+'/review',{method:'POST',body:{}});if(list.isConnected){focusedFile=String(att.id);await reload();}}
          catch(err){announce(err.message);el.disabled=false;el.textContent='Conferir novamente';}
        }else if(el.hasAttribute('data-download')){
          const att=r.attachments[Number(el.dataset.download)];
          el.disabled=true;
          try{await window.EloAccount.download(att.id,att.name);}catch(err){announce(err.message);}finally{el.disabled=false;}
        }
      };
    }
    function detail(r) {
      const compare=r.type==='exam' && !r.approximate && r.attachments.some(a=>a.review?.status==='compatible');
      const files=r.attachments.map((a,i)=>`<li data-file-id="${html(a.id)}" tabindex="-1" aria-label="${html(a.name)}">
        <div class="cl-file-head"><span class="home-icon">${ui.icon('file',21)}</span><div><strong>${html(a.name)}</strong><small>${fileSize(a.size)}</small></div><button class="secondary" data-download="${i}" aria-label="Baixar ${html(a.name)}">${ui.icon('download',16)} Baixar</button></div>
        ${r.type==='exam'?reviewPanel(a.review)+acceptancePanel(a,i):''}
        ${a.text ? `<details class="cl-transcript" ${String(a.id)===focusedFile?'open':''}><summary>Ler texto extraído</summary><p class="cl-notes">${html(a.text)}</p></details>` : '<small>Sem texto extraído. Consulte o arquivo original.</small>'}
        <div class="cl-file-actions"><button type="button" class="cl-link" data-correct="${i}" aria-label="Corrigir ${html(a.name)}">Corrigir arquivo</button>${r.type==='exam'?`<button type="button" class="cl-link" data-recheck="${i}">Conferir novamente</button>`:''}</div></li>`).join('');
      return `<h3>Anotações e origem</h3><p class="cl-notes">${html(r.notes || 'Nenhuma anotação informada.')}</p>
        ${compare?`<a class="primary cl-compare" href="#chat/comparar/${encodeURIComponent(r.id)}">Comparar com meu exame anterior</a>`:''}
        <h3>Documentos</h3>${files?`<ul class="cl-files">${files}</ul>`:'<p>Nenhum anexo.</p>'}
        <div class="cl-actions"><button class="secondary" data-edit>${ui.icon('edit',16)} Editar registro</button><a class="secondary" href="#clinical/compartilhar/${html(r.id)}">Compartilhar</a><button class="cl-text" data-delete>Excluir registro</button></div><div class="cl-confirm" hidden><p>Excluir este registro e todos os anexos? Não será possível recuperar.</p><button class="secondary" data-cancel>Cancelar</button><button class="cl-danger" data-confirm>Confirmar exclusão</button></div>`;
    }
    function edit(record,correctionIndex) {
      const original=record || {type:'exam',title:'',date:fromLife?'':window.CareData.today(),approximate:fileId==='aproximada',status:'recorded',notes:'',attachments:[]};
      const attachments=original.attachments.map(a=>({...a}));
      let replacementTarget;
      page.innerHTML=`<header class="page-head"><div><h1>${record?'Editar registro':'Novo registro'}</h1><p>${record?'Atualize as informações ou corrija os documentos.':'Escolha o tipo, dê um título e anexe o documento, se tiver.'}</p></div></header>
        <form class="cl-form"><fieldset class="cl-fields">
        <div class="cl-form-main"><fieldset class="cl-types"><legend>O que você quer guardar?</legend>${Object.entries(categories).map(([key,label])=>`<label><input type="radio" name="type" value="${key}" ${key===original.type?'checked':''}><span>${ui.icon(key,22)}${html(label)}</span></label>`).join('')}</fieldset>
        <label>Título<input name="title" required maxlength="180" placeholder="Ex. Hemograma de acompanhamento" value="${html(original.title)}"></label>
        <div class="cl-fields-row"><div class="cl-when"><label data-exact>Data<input type="date" name="date" value="${original.approximate?'':html(original.date)}"></label><label data-year>Ano aproximado<input type="text" name="year" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" title="Informe o ano com quatro números." placeholder="Ex. 1995" autocomplete="off" value="${original.approximate?html(original.date.slice(0,4)):''}"></label><label class="cl-approximate"><input type="checkbox" name="approximate" ${original.approximate?'checked':''}><span>Só sei o ano</span></label></div><label>Situação<select name="status">${options({...statuses,pending:'Agendado ou pendente'},original.status)}</select></label></div>
        <label>Anotações e origem <small class="cl-guidance">${html(guidance[original.type])}</small><textarea name="notes" maxlength="20000" rows="5">${html(original.notes)}</textarea></label></div>
        <div class="cl-form-files"><h2>Documentos</h2>
        <div class="cl-drop">${ui.icon('upload',28)}<strong>Escolha ou arraste um arquivo</strong><small id="cl-drop-help">PDF, PNG, JPEG ou TXT. Até 3 arquivos de 4 MiB.</small><input type="file" name="files" multiple accept=".pdf,.png,.jpg,.jpeg,.txt" aria-label="Adicionar documentos" aria-describedby="cl-drop-help"></div><input type="file" name="replacement" accept=".pdf,.png,.jpg,.jpeg,.txt" hidden>
        <p class="cl-exam-help">Em exames, o Elo confere se o nome no arquivo é o seu e procura os resultados.</p>
        <div class="cl-attached" aria-live="polite"></div></div>
        <div class="cl-form-foot"><p class="cl-error" role="alert"></p><button class="secondary" type="button" data-back>Cancelar</button><button class="primary" type="submit">Salvar registro</button></div></fieldset></form>`;
      window.scrollTo(0,0);
      const form=page.querySelector('form'), fields=form.elements;
      const error=form.querySelector('.cl-form-foot .cl-error'), files=form.querySelector('.cl-attached');
      let statusChosen=!!record;
      fields.status.onchange=()=>{statusChosen=true;};
      fields.date.onchange=()=>{
        // Um evento futuro começa como agendado, até a pessoa escolher outra situação.
        if(!statusChosen) fields.status.value=fields.date.value>window.CareData.today()?'pending':'recorded';
      };
      const chooseDate=()=>{
        const approximate=fields.approximate.checked;
        form.querySelector('[data-exact]').hidden=approximate;form.querySelector('[data-year]').hidden=!approximate;
        fields.date.required=!approximate;fields.year.required=approximate;
      };
      fields.approximate.onchange=()=>{
        if(fields.approximate.checked && !fields.year.value) fields.year.value=fields.date.value.slice(0,4);
        chooseDate();
        if(fields.approximate.checked) fields.year.focus();
      };
      chooseDate();
      form.querySelector('.cl-types').onchange=()=>{
        page.querySelector('.cl-guidance').textContent=guidance[fields.type.value];
        showFiles();if(fields.type.value==='exam')attachments.forEach(checkFile);
      };
      async function checkFile(a) {
        if(fields.type.value!=='exam' || a.review || a.checking || !form.isConnected) return;
        a.checking=true;a.checkError='';showFiles();
        try{
          const payload=a.file ? {name:a.name,mime:a.mime,base64:await fileData(a.file)} : {fileId:a.id};
          if(!form.isConnected || !attachments.includes(a))return;
          a.review=(await api('/exam-review',{method:'POST',body:payload})).review;
        }catch(err){a.checkError=err.message;}
        finally{
          a.checking=false;
          if(form.isConnected)showFiles();
        }
      }
      function showFiles(){
        const exam=fields.type.value==='exam';
        form.querySelector('.cl-exam-help').hidden=!exam;
        form.querySelector('[type=submit]').disabled=exam && attachments.some(a=>a.checking || a.checkError || a.review?.status==='mismatch');
        files.innerHTML=attachments.length?`<ul class="cl-files">${attachments.map((a,i)=>`<li><div class="cl-file-head"><span class="home-icon">${ui.icon('file',21)}</span><div><strong>${html(a.name)}</strong><small>${fileSize(a.size)}</small></div></div>${exam ? (a.checking?'<p role="status">Conferindo nome e dados do exame…</p>':a.checkError?'<p class="cl-error" role="alert">'+html(a.checkError)+'</p><button type="button" class="secondary" data-review-retry="'+i+'">Tentar novamente</button>':reviewPanel(a.review)):''}${exam && a.review?.status==='review' && !a.acceptance?'<p class="cl-accept-hint">Depois de salvar, abra “Aceitar documento” para registrar que este exame é seu.</p>':''}${exam && a.review?.status==='mismatch'?'<p class="cl-error">Substitua ou remova este anexo para salvar o registro.</p>':''}<div class="cl-file-actions"><button type="button" class="cl-link" data-replace="${i}" aria-label="Substituir ${html(a.name)}">Substituir</button><button type="button" class="cl-text" data-remove="${i}" aria-label="Remover ${html(a.name)}">Remover</button></div></li>`).join('')}</ul>`:'';
      }
      files.onclick=e=>{
        const button=e.target.closest('button');
        if(!button)return;
        if(button.hasAttribute('data-review-retry'))checkFile(attachments[Number(button.dataset.reviewRetry)]);
        if(button.hasAttribute('data-replace')){
          replacementTarget=attachments[Number(button.dataset.replace)];
          fields.replacement.click();
        }
        if(button.hasAttribute('data-remove')){
          attachments.splice(Number(button.dataset.remove),1);
          error.textContent='';showFiles();fields.files.focus();
        }
      };
      showFiles();if(fields.type.value==='exam')attachments.forEach(checkFile);
      (files.querySelector(`[data-replace="${correctionIndex}"]`) || fields.title).focus();
      function selectFiles(input,target){
        const selected=Array.from(input.files);input.value='';
        if(!selected.length)return;
        error.textContent='';
        if(!target && attachments.length+selected.length>3){error.textContent='Você pode anexar até três documentos por registro.';return;}
        const batch=[];
        for(const file of selected){
          const mime=types[file.name.split('.').pop().toLowerCase()];
          if(!mime || !file.size || file.size>4*1024*1024){error.textContent='Confira o formato e o tamanho de '+file.name+'. O arquivo deve ter conteúdo e até 4 MiB.';return;}
          batch.push({name:file.name,mime,size:file.size,file});
        }
        if(target){
          const index=attachments.indexOf(target);
          if(index<0)return;
          attachments.splice(index,1,batch[0]);
        }else attachments.push(...batch);
        showFiles();batch.forEach(checkFile);
      }
      fields.files.onchange=()=>selectFiles(fields.files);
      fields.replacement.onchange=()=>selectFiles(fields.replacement,replacementTarget);
      page.querySelector('[data-back]').onclick=()=>{
        if(fromLife){location.hash='clinical/vida';return;}
        if(fromHome)history.replaceState(null,'','#clinical');
        showList();
        (page.querySelector(`[data-correct="${correctionIndex}"]`) || page.querySelector('[data-edit]') || page.querySelector('[data-new]')).focus();
      };
      form.onsubmit=async e=>{
        e.preventDefault();
        const fieldset=form.querySelector('.cl-fields');
        if(fieldset.disabled || form.querySelector('[type=submit]').disabled)return;
        const body={type:fields.type.value,title:fields.title.value.trim(),date:fields.approximate.checked?fields.year.value+'-01-01':fields.date.value,approximate:fields.approximate.checked,status:fields.status.value,notes:fields.notes.value.trim()};
        if(!body.title){error.textContent='Informe um título para o registro.';fields.title.focus();return;}
        fieldset.disabled=true;error.textContent='';const submit=form.querySelector('[type=submit]');submit.textContent='Salvando…';
        try{
          body.attachments=await Promise.all(attachments.map(async a=>a.file?{name:a.name,mime:a.mime,base64:await fileData(a.file)}:{id:a.id}));
          if(!form.isConnected)return;
          if(record) body.revision=record.revision;
          const result=await api(record?pathFor(record.id):'/records',{method:record?'PUT':'POST',body});
          if(!form.isConnected)return;
          opened=String(record?.id ?? result?.record?.id ?? result?.id ?? '');if(!opened)opened=null;
          focusedFile=null;
          if(opened)history.replaceState(null,'','#clinical/'+encodeURIComponent(opened));
          query=category=status='';announce('Registro salvo.');await reload({afterSave:true});
        }catch(err){if(form.isConnected){error.textContent=err.message;fieldset.disabled=false;submit.textContent='Salvar registro';}}
      };
    }
    await reload();
    if(fromHome && page.isConnected && page.querySelector('[data-new]'))edit();
  }
  window.EloClinic=Object.freeze({render,tabs,categories,statuses,scheduled,openSource:id=>{location.hash='clinical/'+encodeURIComponent(id);}});
})();
