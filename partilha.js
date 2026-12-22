(() => {
  'use strict';
  const api = (...args) => window.EloAccount.api(...args);
  const icon = (...args) => window.CareUI.icon(...args);
  const html = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const kinds = {exam:['Exame','Exames'],surgery:['Cirurgia','Cirurgias'],medication:['Medicamento','Medicamentos'],consultation:['Consulta','Consultas'],vaccine:['Vacina','Vacinas'],allergy:['Alergia','Alergias'],note:['Nota clínica','Notas clínicas']};
  const date = iso => new Date(iso+'T12:00:00').toLocaleDateString('pt-BR');
  const plural = (n,one,many) => n.toLocaleString('pt-BR')+' '+(n===1?one:many);
  const moment = ms => new Date(ms).toLocaleString('pt-BR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
  const tile = name => '<span class="share-tile">'+icon(name,20)+'</span>';
  const until = ms => ms===null ? 'Sem prazo, até você encerrar' : 'Até '+moment(ms);
  function contents({records,files,notes,days}) {
    return [records && plural(records,'registro','registros'),files && plural(files,'anexo','anexos'),records && (notes?'com anotações':'sem anotações'),days && plural(days,'dia de hábitos','dias de hábitos')].filter(Boolean).join(' · ');
  }
  function element(tag,text) {
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  }
  function habitCalendar(container, dates, selected, onChange) {
    const available=new Set(dates);
    const months=[...new Set(dates.map(day=>day.slice(0,7)))].sort().reverse();
    const label=element('label','Mês '), month=document.createElement('select');
    for(const value of months) {
      const option=element('option',new Date(value+'-01T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'}));
      option.value=value;
      month.append(option);
    }
    label.append(month);
    const grid=element('div','');
    grid.className='share-calendar';
    container.append(label,grid);
    function draw() {
      const start=new Date(month.value+'-01T12:00:00');
      const end=new Date(start.getFullYear(),start.getMonth()+1,0).getDate();
      grid.replaceChildren();
      for(const name of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'])
        grid.append(element('small',name));
      for(let day=1;day<=end;day++) {
        const iso=month.value+'-'+String(day).padStart(2,'0');
        const cell=element(available.has(iso)?'button':'span',day);
        if(day===1) cell.style.gridColumnStart=String(start.getDay()+1);
        if(available.has(iso)) {
          cell.type='button';
          cell.setAttribute('aria-label',date(iso));
          cell.setAttribute('aria-pressed',String(selected.has(iso)));
          cell.onclick=()=>{
            if(selected.has(iso)) selected.delete(iso); else selected.add(iso);
            cell.setAttribute('aria-pressed',String(selected.has(iso)));
            onChange();
          };
        }
        grid.append(cell);
      }
    }
    month.onchange=draw;
    draw();
  }

  async function render(host,section,{recordId='',start=''}={}) {
    host.innerHTML=`<section class="sharing"><a class="back" href="#${section}">← ${section==='clinical'?'Prontuário':'Registros'}</a><p role="status">Carregando registros…</p></section>`;
    const panel=host.firstElementChild;
    let records, active, accesses;
    try {({records,active,accesses}=await api('/shares'));}
    catch(error) {if(panel.isConnected) panel.querySelector('[role=status]').textContent=error.message;return;}
    if(!panel.isConnected) return;
    const dates=window.CareData.getState().records.map(r=>r.date).sort().reverse();
    const picked=records.find(record=>record.id===recordId);
    const types=Object.keys(kinds).filter(type=>records.some(record=>record.type===type));
    const totalFiles=records.reduce((sum,record)=>sum+record.files.length,0);
    const everything={records:records.length,files:totalFiles,notes:true,days:dates.length};
    const ranges=[['0','Não incluir'],['7','Últimos 7 dias'],['30','Últimos 30 dias'],['all','Todos'],['pick','Escolher dias']];
    const limits=[['1','1 vez'],['3','3 vezes'],['5','5 vezes'],['10','10 vezes'],['none','Sem limite']];
    const steps=[['content','file','O que mostrar'],['details','profile','Para quem'],['ready','send','Enviar']];
    const times=[['1','1 hora'],['24','24 horas'],['168','7 dias'],['720','30 dias'],['none','Sem prazo']];
    panel.innerHTML=`<a class="back" href="#${section}">← ${section==='clinical'?'Prontuário':'Registros'}</a>
      <ol class="share-steps" hidden>${steps.map(([view,name,label])=>`<li data-step="${view}"><span>${icon(name,18)}</span>${label}</li>`).join('')}</ol>
      <section data-view="links" hidden><div class="share-title"><h2 tabindex="-1">Links ativos</h2><button type="button" class="primary" data-new>${icon('plus',17)} Novo link</button></div><ul class="share-links"></ul><div data-accesses></div></section>
      <form>
      <section data-view="content" hidden><h2 tabindex="-1">O que você quer mostrar?</h2>
        <fieldset class="share-scope"><legend class="ec-sr">Conteúdo do link</legend>
          <label><input type="radio" name="scope" value="all" ${picked?'':'checked'}>${tile('clinical')}<span><strong>Todo o histórico</strong><small>${html(contents(everything))}</small></span></label>
          <label><input type="radio" name="scope" value="selection" ${picked?'checked':''}>${tile('plan')}<span><strong>Escolher itens</strong><small>Só os registros, anexos e dias que você marcar.</small></span></label>
        </fieldset>
        <div data-custom hidden>
          <fieldset><legend>${icon('clinical',18)}Prontuário</legend>${records.length?`<div class="share-picks" role="group" aria-label="Marcar por tipo">${[['','Todos'],...types.map(type=>[type,kinds[type][1]])].map(([type,label])=>`<button type="button" data-pick="${type}" aria-pressed="false">${type?icon(type,16):''}${label}</button>`).join('')}</div>
            <div class="choices">${records.map((record,i)=>`<div class="share-record"><label><input type="checkbox" data-record="${i}" ${record===picked?'checked':''}>${tile(record.type)}<span><strong>${html(record.title)}</strong><small>${kinds[record.type][0]} · ${record.approximate?'Por volta de '+record.date.slice(0,4):date(record.date)}</small></span></label>
              ${record.files.length?`<div class="share-files" hidden>${record.files.map(file=>`<label><input type="checkbox" data-file="${html(file.id)}" checked>${icon('file',17)}<span>${html(file.name)}</span></label>`).join('')}</div>`:''}</div>`).join('')}</div>
            <label class="share-notes"><input type="checkbox" name="notes"><span><strong>Incluir as anotações</strong><small>O texto que você escreveu nos registros marcados.</small></span></label>`:'<p>Nenhum registro no prontuário.</p>'}</fieldset>
          <fieldset><legend>${icon('activity',18)}Hábitos</legend>${dates.length?`<p>Passos, sono, água, humor e pulso de cada dia.</p><div class="share-options">${ranges.map(([value,label])=>`<label><input type="radio" name="range" value="${value}" ${value==='0'?'checked':''}><span>${label}</span></label>`).join('')}</div><div data-days hidden></div>`:'<p>Nenhum dia registrado.</p>'}</fieldset>
        </div>
        <div class="share-foot"><p data-count aria-live="polite"></p><button type="button" class="primary" data-next>Continuar ${icon('arrow',17)}</button></div>
      </section>
      <section data-view="details" hidden><h2 tabindex="-1">Para quem e até quando?</h2>
        <label class="share-label">Para quem é este link? <small>Opcional. Só você vê, para reconhecer o link depois.</small><input type="text" name="label" maxlength="60" autocomplete="off" placeholder="Ex. Dra. Ana, cardiologista"></label>
        <fieldset class="share-time"><legend>${icon('clock',18)}Por quanto tempo o link funciona?</legend><div class="share-options">${times.map(([value,label])=>`<label><input type="radio" name="hours" value="${value}" ${value==='24'?'checked':''}><span>${label}</span></label>`).join('')}</div></fieldset>
        <fieldset class="share-time"><legend>${icon('eye',18)}Quantas vezes ele pode ser aberto?</legend><div class="share-options">${limits.map(([value,label])=>`<label><input type="radio" name="opens" value="${value}" ${value==='none'?'checked':''}><span>${label}</span></label>`).join('')}</div><p data-until aria-live="polite"></p></fieldset>
        <div class="share-review"><h3>${icon('eye',18)}Quem abrir o link verá</h3><ul data-review></ul><p>Qualquer pessoa com o endereço consegue abrir. O que você registrar depois não entra neste link.</p><p class="share-hint">${icon('shield',18)}<span><strong>Antes de ver, a pessoa informa nome e motivo.</strong> Você acompanha em Quem abriu.</span></p></div>
        <div class="share-foot"><button type="button" class="secondary" data-back>Voltar</button><button type="submit" class="primary">${icon('link',17)} Criar link</button></div>
      </section></form>
      <section data-view="making" class="share-making" hidden><svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><ellipse pathLength="1" cx="24" cy="24" rx="7" ry="15" transform="rotate(-43 24 24)"/><ellipse pathLength="1" cx="24" cy="24" rx="7" ry="15" transform="rotate(43 24 24)"/></svg><h2 tabindex="-1">Criando o seu link</h2><p>Reunindo só o que você escolheu.</p></section>
      <section data-view="ready" hidden></section>
      <p role="status" class="share-message"></p>`;
    const form=panel.querySelector('form'), message=panel.querySelector('.share-message'), fields=form.elements;
    const ready=panel.querySelector('[data-view=ready]'), next=panel.querySelector('[data-next]');
    const boxes=[...form.querySelectorAll('[data-record]')], selectedDays=new Set();
    const custom=()=>fields.scope.value==='selection';
    const chosen=()=>boxes.filter(box=>box.checked).map(box=>({record:records[box.dataset.record],
      files:[...box.closest('.share-record').querySelectorAll('[data-file]:checked')].map(file=>file.dataset.file)}));
    function chosenDays() {
      const range=dates.length ? fields.range.value : '0';
      if(range==='all') return dates;
      if(range==='pick') return [...selectedDays].sort().reverse();
      const first=window.CareData.dayOffset(1-Number(range));
      return range==='0' ? [] : dates.filter(day=>day>=first);
    }
    function totals() {
      if(!custom()) return everything;
      const list=chosen();
      return {records:list.length,files:list.reduce((sum,item)=>sum+item.files.length,0),notes:!!fields.notes?.checked,days:chosenDays().length};
    }
    function update() {
      const total=totals(), empty=!total.records && !total.days;
      form.querySelector('[data-custom]').hidden=!custom();
      for(const box of boxes) {
        const files=box.closest('.share-record').querySelector('.share-files');
        if(files) files.hidden=!box.checked;
      }
      form.querySelectorAll('[data-pick]').forEach(pick=>{
        const group=boxes.filter(box=>!pick.dataset.pick || records[box.dataset.record].type===pick.dataset.pick);
        pick.setAttribute('aria-pressed',String(group.every(box=>box.checked)));
      });
      if(dates.length) form.querySelector('[data-days]').hidden=fields.range.value!=='pick';
      next.disabled=empty;
      form.querySelector('[data-count]').textContent=empty ? 'Marque pelo menos um item.' : custom() ? contents(total) : '';
      const hours=fields.hours.value, opens=fields.opens.value;
      form.querySelector('[data-until]').textContent='Funciona até '+[hours!=='none' && moment(Date.now()+Number(hours)*3600000),opens!=='none' && 'ser aberto '+plural(Number(opens),'vez','vezes')].filter(Boolean).join(' ou até ')+(hours==='none' && opens==='none'?'você encerrar o acesso.':hours!=='none' && opens!=='none'?', o que vier primeiro. Você pode encerrar antes.':'. Você pode encerrar antes.');
      const review=[['profile','Seu nome: '+window.EloAccount.user.name]];
      if(total.records && window.EloAccount.user.birthDate) review.push(['leaf','Seu nascimento, '+date(window.EloAccount.user.birthDate)+', para situar a linha da vida']);
      if(total.records) review.push(['clinical',plural(total.records,'registro do prontuário','registros do prontuário')+(total.notes?', com as suas anotações':', sem as suas anotações')]);
      if(total.files) review.push(['file',plural(total.files,'anexo para baixar','anexos para baixar')]);
      if(total.days) review.push(['activity',plural(total.days,'dia de hábitos','dias de hábitos')]);
      form.querySelector('[data-review]').innerHTML=review.map(([name,line])=>`<li>${icon(name,18)}<span>${html(line)}</span></li>`).join('');
    }
    function go(view,focus=true) {
      panel.querySelectorAll('[data-view]').forEach(item=>{item.hidden=item.dataset.view!==view;});
      const step=steps.findIndex(([name])=>name===(view==='making'?'ready':view));
      panel.querySelector('.share-steps').hidden=step<0;
      panel.querySelectorAll('[data-step]').forEach((item,i)=>{item.classList.toggle('done',i<step);if(i===step) item.setAttribute('aria-current','step'); else item.removeAttribute('aria-current');});
      message.textContent='';
      update();
      if(!focus) return;
      window.scrollTo({top:0});
      panel.querySelector('[data-view='+view+'] h2').focus({preventScroll:true});
    }
    function drawAccesses() {
      const box=panel.querySelector('[data-accesses]');
      if(!accesses.length) return;
      box.innerHTML=`<h3>${icon('eye',18)}Quem abriu</h3><p>Nome e motivo são informados por quem abriu. O Elo não confirma a identidade.</p><ul class="share-links">${accesses.map(item=>`<li>${tile('profile')}<div><strong>${html(item.name)}</strong><span>${html(item.reason)}</span><small>${html(moment(item.created))} · ${item.label?'Link de '+html(item.label):'Link sem nome'}</small></div></li>`).join('')}</ul>`;
    }
    function drawLinks() {
      const list=panel.querySelector('.share-links');
      list.replaceChildren(...active.map(link=>{
        const item=document.createElement('li');
        const label=link.label || 'Link sem nome';
        const full=link.opens!==null && link.visits>=link.opens;
        const visits=link.opens!==null ? link.visits+' de '+plural(link.opens,'abertura','aberturas')+(full?' · limite atingido':'') : link.visits ? 'Aberto '+plural(link.visits,'vez','vezes') : 'Ainda não aberto';
        item.innerHTML=`${tile(full?'lock':'link')}<div><strong>${html(label)}</strong><span>${html(contents(link))}</span><small class="share-facts"><i>${icon('clock',15)}${html(until(link.expires))}</i><i${full?' class="full"':''}>${icon('eye',15)}${visits}</i></small></div>
          <button type="button" class="secondary" data-end aria-label="Encerrar acesso de ${html(label)}">Encerrar acesso</button>
          <div class="share-confirm" hidden><p>Quem tem este link deixa de ver o histórico na hora.</p><button type="button" class="secondary" data-keep>Manter</button><button type="button" class="primary share-end" data-confirm>Encerrar agora</button></div>`;
        const end=item.querySelector('[data-end]'), confirm=item.querySelector('.share-confirm'), sure=item.querySelector('[data-confirm]');
        end.onclick=()=>{end.hidden=true;confirm.hidden=false;item.querySelector('[data-keep]').focus();};
        item.querySelector('[data-keep]').onclick=()=>{end.hidden=false;confirm.hidden=true;end.focus();};
        sure.onclick=async()=>{
          sure.disabled=true;
          try {
            await api('/shares/'+link.id,{method:'DELETE'});
            active=active.filter(other=>other!==link);
            if(!panel.isConnected) return;
            drawLinks();
            go('links');
            message.textContent='Acesso encerrado.';
          } catch(error) {message.textContent=error.message;sure.disabled=false;}
        };
        return item;
      }));
      if(!active.length) {
        const empty=element('li','Nenhum link ativo. Ninguém consegue abrir o seu histórico.');
        empty.className='share-none';
        list.append(empty);
      }
    }
    function showReady(link,url) {
      const text='Meu histórico de saúde no Elo. '+(link.expires===null?'':'Disponível até '+moment(link.expires)+'. ')+url;
      ready.innerHTML=`<span class="share-done"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="m5 12.5 4.5 4.5L19 7"/></svg></span><h2 tabindex="-1">Link pronto para enviar</h2><p>${link.label?'Para '+html(link.label)+'. ':''}${link.expires===null?'Sem prazo':html(until(link.expires))}.${link.opens?' Limite de '+plural(link.opens,'abertura','aberturas')+'.':''}</p>
        <label class="share-label">Endereço do link<input type="text" readonly value="${html(url)}"></label>
        <div class="share-send"><button type="button" class="primary" data-copy>${icon('copy',17)}<span>Copiar link</span></button><a class="secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${encodeURIComponent(text)}">${icon('message',17)}Enviar pelo WhatsApp</a>${navigator.share?'<button type="button" class="secondary" data-send>'+icon('share',17)+'Mais opções</button>':''}<a class="secondary" target="_blank" rel="noopener" href="${html(url)}~${html(link.preview)}">${icon('eye',17)}Ver como quem recebe</a></div>
        <p class="share-warning">${icon('info',19)}<span>Envie ou copie agora. Por segurança, o Elo não guarda o endereço e não consegue mostrá-lo de novo.</span></p>
        <div class="share-foot"><button type="button" class="secondary" data-links>${icon('link',17)}Ver links ativos</button></div>`;
      const field=ready.querySelector('input'), copy=ready.querySelector('[data-copy]');
      field.onfocus=()=>field.select();
      copy.onclick=async()=>{
        try {
          await navigator.clipboard.writeText(url);
          copy.lastChild.textContent='Link copiado';copy.classList.add('copied');
          setTimeout(()=>{copy.lastChild.textContent='Copiar link';copy.classList.remove('copied');},2500);
          message.textContent='Link copiado.';
        } catch {field.focus();message.textContent='Copie o endereço selecionado.';}
      };
      const send=ready.querySelector('[data-send]');
      if(send) send.onclick=()=>navigator.share({title:'Histórico de saúde',text}).catch(()=>{});
      ready.querySelector('[data-links]').onclick=()=>{ready.replaceChildren();drawLinks();go('links');};
      go('ready');
    }

    if(!records.length && !dates.length && !active.length && !accesses.length) {
      form.remove();
      message.textContent='Seu histórico ainda está vazio. Guarde um registro ou um dia de hábitos para compartilhar.';
      return;
    }
    if(dates.length) habitCalendar(form.querySelector('[data-days]'),dates,selectedDays,update);
    form.addEventListener('change',update);
    form.querySelectorAll('[data-pick]').forEach(pick=>pick.onclick=()=>{
      const mark=pick.getAttribute('aria-pressed')!=='true';
      for(const box of boxes) if(!pick.dataset.pick || records[box.dataset.record].type===pick.dataset.pick) box.checked=mark;
      update();
    });
    next.onclick=()=>go('details');
    form.querySelector('[data-back]').onclick=()=>go('content');
    panel.querySelector('[data-new]').onclick=()=>render(host,section,{start:'content'});
    form.onsubmit=async event=>{
      event.preventDefault();
      const submit=form.querySelector('[type=submit]');
      // Enter só cria o link na última etapa, com o resumo à vista.
      if(submit.disabled || form.querySelector('[data-view=details]').hidden) return;
      const hours=fields.hours.value, total=totals();
      const payload={scope:fields.scope.value,hours:hours==='none'?null:Number(hours),label:fields.label.value.trim(),opens:fields.opens.value==='none'?null:Number(fields.opens.value)};
      if(custom()) {
        payload.includeNotes=total.notes;
        payload.records=chosen().map(({record,files})=>({id:record.id,revision:record.revision,files}));
        payload.dates=chosenDays();
      }
      submit.disabled=true;
      go('making');
      try {
        // A animação dura o bastante para ser vista; um erro interrompe na hora.
        const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
        const [link]=await Promise.all([api('/shares',{method:'POST',body:payload}),new Promise(done=>setTimeout(done,calm?0:1700))]);
        if(!panel.isConnected) return;
        const {id,expires,preview}=link, saved={id,expires,preview,opens:payload.opens,label:payload.label,created:Date.now(),visits:0,...total};
        active=[saved,...active];
        showReady(saved,new URL(link.url,location.origin).href);
      } catch(error) {go('details');message.textContent=error.message;}
      finally {submit.disabled=false;}
    };
    drawLinks();
    drawAccesses();
    // Com links ativos, a tela abre por eles; sem links, direto na criação.
    go((active.length || accesses.length) && !picked && start!=='content' ? 'links' : 'content',start==='content');
    if(picked) boxes[records.indexOf(picked)].closest('.share-record').scrollIntoView({block:'nearest'});
  }
  window.EloShare={render};
})();
