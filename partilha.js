(() => {
  'use strict';
  const api = (...args) => window.EloAccount.api(...args);
  const date = iso => new Date(iso+'T12:00:00').toLocaleDateString('pt-BR');
  const validity = ms => ms===null ? 'Sem expiração' : 'Válido até '+new Date(ms).toLocaleString('pt-BR',{dateStyle:'long',timeStyle:'long'});
  function element(tag,text) {
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  }
  function choice(parent,label) {
    const row=document.createElement('label'), input=document.createElement('input');
    input.type='checkbox';
    row.append(input,document.createTextNode(label));
    parent.append(row);
    return input;
  }
  function habitCalendar(container, dates, selected, onChange) {
    if(!dates.length) {
      container.textContent='Nenhum dia registrado.';
      return;
    }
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
  async function render(host,section) {
    host.innerHTML=`<section class="sharing"><a class="back">← Voltar</a>
      <form hidden>
      <fieldset class="share-scope"><legend>O que deseja compartilhar?</legend>
        <label><input type="radio" name="scope" value="all" checked><span><strong>Todo o histórico</strong><small>Todos os registros atuais, anotações, anexos e dias de hábitos.</small></span></label>
        <label><input type="radio" name="scope" value="selection"><span><strong>Escolher itens</strong><small>Selecione registros, arquivos ou dias específicos.</small></span></label>
      </fieldset>
      <div data-custom hidden><fieldset><legend>Prontuário</legend><div class="choices" data-records></div></fieldset>
      <fieldset><legend>Hábitos por dia</legend><p>Selecione os dias de passos, sono, água, humor e pulso que deseja incluir.</p><div data-days></div>
      <p data-count aria-live="polite"></p></fieldset></div>
      <label>Validade do link <select name="hours"><option value="1">1 hora</option><option selected value="24">24 horas</option><option value="168">7 dias</option><option value="720">30 dias</option><option value="none">Sem expiração</option></select></label>
      <p data-permanent hidden>O link ficará disponível até você encerrar o acesso.</p>
      <button class="primary" type="submit" disabled>Compartilhar tudo</button></form>
      <p role="status">Carregando registros…</p><div data-result></div><section data-active></section></section>`;
    const panel=host.firstElementChild, form=panel.querySelector('form'), message=panel.querySelector('[role=status]');
    panel.querySelector('.back').href='#'+section;
    try {
      const {records,active}=await api('/shares');
      if(!panel.isConnected) return;
      const list=form.querySelector('[data-records]'), days=form.querySelector('[data-days]');
      const entries=records.map(record=>{
        const group=document.createElement('div'), files=document.createElement('div');
        const selected=choice(group,date(record.date)+' · '+record.title);
        files.className='share-files';
        const checks=record.files.map(file=>({id:file.id,input:choice(files,file.name)}));
        files.hidden=true;
        selected.onchange=()=>{files.hidden=!selected.checked;};
        group.append(files);
        list.append(group);
        return {record,selected,checks};
      });
      if(!records.length) list.textContent='Nenhum registro clínico.';
      const notes=records.length && choice(list,'Incluir as anotações dos registros selecionados');
      const dates=window.CareData.getState().records.map(r=>r.date);
      const selectedDays=new Set();
      const selectedRecords=()=>entries.filter(r=>r.selected.checked);
      const submit=form.querySelector('[type=submit]');
      const result=panel.querySelector('[data-result]');
      let busy=false;
      function update(){
        const all=form.elements.scope.value==='all';
        form.querySelector('[data-custom]').hidden=all;
        form.querySelector('[data-permanent]').hidden=form.elements.hours.value!=='none';
        form.querySelector('[data-count]').textContent=dates.length ? selectedDays.size+(selectedDays.size===1?' dia selecionado':' dias selecionados') : '';
        submit.textContent=all?'Compartilhar tudo':'Gerar link da seleção';
        const count=all ? records.length+dates.length : selectedRecords().length+selectedDays.size;
        submit.disabled=busy || !count;
      }
      function selectionChanged(){
        message.textContent='';
        result.replaceChildren();
        update();
      }
      habitCalendar(days,dates,selectedDays,selectionChanged);
      form.onchange=selectionChanged;
      update();
      const activePanel=panel.querySelector('[data-active]');
      function addActive(link) {
        const row=element('div',''), end=element('button','Encerrar acesso');
        row.className='share-line';
        end.className='secondary';
        end.onclick=async()=>{
          end.disabled=true;
          try {
            await api('/shares/'+link.id,{method:'DELETE'});
            row.remove();
            if(result.dataset.id===link.id) result.replaceChildren();
            if(!activePanel.querySelector('.share-line')) activePanel.replaceChildren();
            message.textContent='Acesso encerrado.';
          } catch(error){message.textContent=error.message;end.disabled=false;}
        };
        if(!activePanel.firstChild) activePanel.append(element('h3','Links ativos'));
        row.append(element('span',validity(link.expires)),end);
        activePanel.append(row);
      }
      active.forEach(addActive);
      form.hidden=false;
      message.textContent=(records.length || dates.length) ? '' : 'Seu histórico ainda está vazio.';
      form.onsubmit=async event=>{
        event.preventDefault();
        if(submit.disabled) return;
        busy=true;update();
        const duration=form.elements.hours.value;
        const payload={scope:form.elements.scope.value,hours:duration==='none'?null:Number(duration)};
        if(payload.scope==='selection') {
          payload.includeNotes=!!notes.checked;
          payload.records=selectedRecords().map(({record,checks})=>({id:record.id,revision:record.revision,files:checks.filter(f=>f.input.checked).map(f=>f.id)}));
          payload.dates=[...selectedDays].sort().reverse();
        }
        form.inert=true;
        result.replaceChildren();
        try{
          const link=await api('/shares',{method:'POST',body:payload});
          if(!panel.isConnected) return;
          const url=new URL(link.url,location.origin);
          const until=validity(link.expires)+'.';
          const shareText='Histórico compartilhado pelo Elo. '+until+'\n'+url.href;
          const label=element('label','Link para consulta'), field=document.createElement('input');
          field.readOnly=true;field.value=url.href;label.append(field);
          const copy=element('button','Copiar link e validade');
          copy.className='secondary';
          copy.onclick=async()=>{
            try {await navigator.clipboard.writeText(shareText);message.textContent='Link e validade copiados.';}
            catch {field.focus();field.select();message.textContent='Copie o endereço selecionado. '+until;}
          };
          result.dataset.id=link.id;
          result.append(element('h3','Link criado'),element('p',until),label,copy);
          addActive(link);
          message.textContent='Link pronto para consulta.';
        }catch(error){message.textContent=error.message;}
        finally{busy=false;form.inert=false;update();}
      };
    }catch(error){message.textContent=error.message;}
  }
  window.EloShare={render};
})();
