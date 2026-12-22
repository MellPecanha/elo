(() => {
  'use strict';
  const status=document.querySelector('#status'), selection=document.querySelector('#selection');
  const categories={exam:'Exame',surgery:'Cirurgia',medication:'Medicamento',consultation:'Consulta',vaccine:'Vacina',allergy:'Alergia',note:'Nota clínica'};
  const situations={recorded:'Registrado',pending:'Pendente',active:'Em acompanhamento',finished:'Concluído'};
  const moods=['','Muito baixo','Baixo','Neutro','Bom','Muito bom'];
  const day=iso=>new Date(iso+'T12:00:00').toLocaleDateString('pt-BR');
  const [token,preview]=location.hash.slice(1).split('~'), saved='elo-acesso:'+token;
  // Vale só para esta aba: recarregar a página não pede a justificativa de novo.
  let access;
  try {access=sessionStorage.getItem(saved) ?? undefined;} catch {}
  if(preview) {
    // A chave da prévia sai do endereço, para não ser copiada junto com o link.
    access=preview;
    try {sessionStorage.setItem(saved,access);sessionStorage.setItem(saved+':previa','1');} catch {}
    history.replaceState(null,'','#'+token);
  }
  let previewing=!!preview;
  try {previewing=previewing || sessionStorage.getItem(saved+':previa')==='1';} catch {}
  const paths={
    vaccine:'<path d="m17 3 4 4M19 5l-3.5 3.5M11 5l8 8M17 11l-7.5 7.5H5.5v-4L13 7M5.5 18.5 2.5 21.5M9 11l2 2M12 8l2 2"/>',
    leaf:'<path d="M20 3c-2 5 2 11-5 15-5 3-11 0-10-5C6 7 13 8 20 3ZM5 21c2-5 6-9 11-12"/>',
    history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-5v6l4 2"/>',
    exam:'<path d="M9 3h6M10 3v14a2 2 0 0 0 4 0V3M10 11h4"/>',
    surgery:'<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M12 8v8m-4-4h8"/>',
    medication:'<rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9 9 6 6"/>',
    consultation:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>',
    allergy:'<path d="M12 4 2.8 20h18.4zM12 10v4m0 3v.01"/>',
    note:'<path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/>',
    clinical:'<path d="M4 5h6l2 2h8v13H4zM11 11v6m-3-3h6"/>',
    activity:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    print:'<path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
    shield:'<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6zM9 12l2 2 4-4"/>',
    lock:'<rect x="4" y="10.5" width="16" height="10.5" rx="3"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5M12 15v2"/>',
    edit:'<path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/>',
    search:'<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    profile:'<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/>'
  };
  const icon=(name,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
  function tile(name) {
    const node=document.createElement('span');
    node.className='share-tile';node.innerHTML=icon(name,20);
    return node;
  }
  // O fragmento contém a chave do link. O atalho de teclado deve preservá-la.
  document.querySelector('.skip').onclick=event=>{
    event.preventDefault();
    document.querySelector('main').focus();
  };
  function element(tag,text) {
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  }
  function clear(message) {
    document.querySelector('h1').textContent='Histórico indisponível';
    status.textContent=message;
    const help=element('p','Se você ainda precisa consultar, peça um novo link a quem compartilhou.');
    help.className='reader-end';
    selection.replaceChildren(tile('lock'),help);
    selection.className='reader-closed';
  }
  async function request(data={}) {
    const response=await fetch('/api/shared',{method:'POST',credentials:'omit',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({token,access,...data})});
    if(!response.ok) throw Object.assign(new Error((await response.json()).error),{status:response.status});
    return data.file ? response.blob() : response.json();
  }
  function attachment(file) {
    const button=element('button','Baixar '+file.name);
    button.className='secondary';button.insertAdjacentHTML('afterbegin',icon('download',17));
    button.onclick=async()=>{
      button.disabled=true;
      try{
        const blob=await request({file:file.id});
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob);link.download=file.name;
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      }catch(error){status.textContent=error.message;}
      finally{button.disabled=false;}
    };
    return button;
  }
  function clinicalPanel(records) {
    const panel=element('section','');
    panel.className='cl-page';
    const heading=element('header','');
    heading.className='cl-head';
    heading.append(element('h2','Linha do tempo clínica'),element('small',records.length+(records.length===1?' registro':' registros')));
    const list=element('div','');
    list.className='cl-list';
    panel.append(heading,list);
    for(const record of records) {
      const hasDetails=Boolean(record.notes || record.files.length);
      const item=element(hasDetails?'details':'div','');
      item.className='cl-entry';
      const row=element(hasDetails?'summary':'div','');
      row.className='cl-row';
      const time=element('time',record.approximate?'Por volta de '+record.date.slice(0,4):day(record.date));
      time.dateTime=record.approximate?record.date.slice(0,4):record.date;
      const description=element('span','');
      description.className='cl-description';
      description.append(element('small',categories[record.type]),element('strong',record.title));
      const badge=element('span',situations[record.status]);
      badge.className=record.status==='pending'?'cl-status cl-pending':'cl-status';
      row.append(time,tile(record.type),description,badge);
      if(hasDetails) {
        const arrow=element('span','');
        arrow.className='cl-chevron';arrow.setAttribute('aria-hidden','true');
        row.append(arrow);
      }
      item.append(row);
      if(hasDetails) {
        const detail=element('div','');
        detail.className='cl-detail';
        if(record.notes) {
          const notes=element('p',record.notes);
          notes.className='cl-notes';
          detail.append(element('h3','Anotações'),notes);
        }
        if(record.files.length) {
          const files=element('div','');
          files.className='reader-files';
          for(const file of record.files) files.append(attachment(file));
          detail.append(element('h3','Anexos'),files);
        }
        item.append(detail);
        item.open=!list.querySelector('details');
      }
      list.append(item);
    }
    return panel;
  }
  function lifePanel(data,open) {
    const panel=element('section','');
    panel.className='clinic life';
    // A linha vai até o dia do envio: o que veio depois não está no link.
    const sent=new Date(data.created ?? Date.now());
    const today=sent.getFullYear()+'-'+String(sent.getMonth()+1).padStart(2,'0')+'-'+String(sent.getDate()).padStart(2,'0');
    return {panel,draw:()=>window.EloLife.mount(panel,{records:data.clinical,habits:data.habits,birth:data.birthDate,today,icon,categories,statuses:situations,open})};
  }
  function habitsPanel(records) {
    const panel=element('section','');
    panel.className='rv-panel reader-habits';
    const heading=element('header','');
    heading.className='rv-panel-head';
    heading.append(element('h2','Hábitos por dia'),element('small',records.length+(records.length===1?' dia':' dias')));
    const wrap=element('div','');
    wrap.className='rv-table-wrap';
    const table=element('table','');
    table.className='rv-table';
    table.setAttribute('aria-label','Hábitos por dia');
    const columns=['Data','Passos','Sono','Água','Pulso','Humor'];
    const headers=table.createTHead().insertRow();
    for(const label of columns) {
      const th=element('th',label); th.scope='col'; headers.append(th);
    }
    const body=table.createTBody();
    for(const r of records) {
      const row=body.insertRow();
      const dateCell=element('th',day(r.date)); dateCell.scope='row'; row.append(dateCell);
      const values=[r.steps.toLocaleString('pt-BR'),r.sleep.toLocaleString('pt-BR')+' h',r.water.toLocaleString('pt-BR')+' L',r.pulse==null?'Sem dado':r.pulse+' bpm',moods[r.mood]];
      values.forEach((value,i)=>{
        const cell=row.insertCell();cell.dataset.label=columns[i+1];cell.textContent=value;
      });
    }
    wrap.append(table);panel.append(heading,wrap);
    return panel;
  }
  function askReason() {
    document.querySelector('h1').textContent='Antes de abrir o histórico';
    status.textContent='Alguém compartilhou informações de saúde com você. Diga quem você é e por que precisa consultar.';
    const reasons=[['consultation','Consulta ou atendimento'],['search','Segunda opinião'],['profile','Acompanhar um familiar'],['activity','Urgência ou emergência'],['edit','Outro motivo']];
    selection.innerHTML=`<form class="sharing reader-gate"><label class="share-label">Seu nome<input type="text" name="name" required minlength="3" maxlength="80" autocomplete="name"></label>
      <fieldset class="share-time"><legend>Motivo do acesso</legend><div class="share-options">${reasons.map(([name,reason],i)=>`<label><input type="radio" name="reason" value="${i===reasons.length-1?'':reason}" required><span>${icon(name,17)}${reason}</span></label>`).join('')}</div></fieldset>
      <label class="share-label" data-other hidden>Explique o motivo<textarea name="other" rows="3" minlength="5" maxlength="200"></textarea></label>
      <p class="share-review share-hint">${icon('shield',20)}<span>Seu nome, o motivo e o horário aparecem para o paciente. O link pode ter limite de aberturas, então mantenha esta aba aberta enquanto consulta.</span></p>
      <p role="alert" class="share-message" hidden></p>
      <div class="share-foot"><button type="submit" class="primary">${icon('clinical',17)}<span>Abrir histórico</span></button></div></form>`;
    const form=selection.firstElementChild, fields=form.elements, message=form.querySelector('.share-message'), submit=form.querySelector('[type=submit]');
    const other=()=>form.querySelector('[name=reason]:checked')?.value==='';
    form.onchange=()=>{form.querySelector('[data-other]').hidden=!other();fields.other.required=other();};
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled) return;
      submit.disabled=true;submit.lastChild.textContent='Abrindo…';message.hidden=true;
      try {
        ({access}=await request({visitor:{name:fields.name.value,reason:other()?fields.other.value:fields.reason.value}}));
        try {sessionStorage.setItem(saved,access);} catch {}
        const data=await request();
        selection.replaceChildren();
        show(data);
        selection.classList.add('reader-open');
        document.querySelector('main').focus({preventScroll:true});
        window.scrollTo(0,0);
      } catch(error) {
        if([404,410].includes(error.status)) return clear(error.message);
        message.textContent=error.status ? error.message : 'Não foi possível conectar. Tente novamente.';
        message.hidden=false;submit.disabled=false;submit.lastChild.textContent='Abrir histórico';
      }
    };
  }
  function show(data) {
    if(data.expires!==null && data.expires<=Date.now()) return clear('O prazo deste link terminou.');
    const moment=ms=>new Date(ms).toLocaleString('pt-BR',{dateStyle:'long',timeStyle:'short'});
    if(data.name) document.querySelector('h1').textContent='Histórico de '+data.name;
    if(previewing) {
      const note=element('p','');
      note.className='share-warning share-hint';
      note.innerHTML=icon('shield',18)+'<span>Esta é a sua prévia. Ela não conta como abertura. Quem receber o link informa nome e motivo antes.</span>';
      selection.append(note);
    }
    status.textContent=(data.created?'Compartilhado em '+moment(data.created)+'. ':'')+(data.expires===null ? 'O paciente pode encerrar o acesso a qualquer momento.' : 'Disponível até '+moment(data.expires)+'.');
    const tools=element('div','');
    tools.className='reader-tools';
    selection.append(tools);
    const sections=[];
    let choose=()=>{}, life;
    if(data.clinical.length) {
      const list=clinicalPanel(data.clinical);
      life=lifePanel(data,record=>{
        choose(record?'Registros':'Hábitos');
        const item=record && list.querySelectorAll('.cl-entry')[data.clinical.indexOf(record)];
        if(!item) return window.scrollTo(0,0);
        if(item.tagName==='DETAILS') item.open=true;
        item.scrollIntoView({block:'center'});
        (item.querySelector('summary') || item).focus({preventScroll:true});
      });
      sections.push(['Linha da vida',life.panel],['Registros',list]);
    }
    if(data.habits.length) sections.push(['Hábitos',habitsPanel(data.habits)]);
    if(sections.length>1) {
      const nav=element('div','');
      nav.className='reader-nav';
      nav.setAttribute('role','group');nav.setAttribute('aria-label','Seções do histórico');
      sections.forEach(([label,panel],i)=>{
        panel.id='reader-section-'+i;
        const button=element('button',label);button.type='button';button.insertAdjacentHTML('afterbegin',icon({'Linha da vida':'leaf',Registros:'clinical','Hábitos':'activity'}[label],16));
        button.setAttribute('aria-controls',panel.id);
        button.setAttribute('aria-pressed',String(i===0));panel.hidden=i!==0;
        button.onclick=()=>sections.forEach(([,section],j)=>{
          section.hidden=i!==j;nav.children[j].setAttribute('aria-pressed',String(i===j));
        });
        nav.append(button);
      });
      choose=label=>nav.children[sections.findIndex(([name])=>name===label)]?.click();
      tools.append(nav);
    }
    const print=element('button','Imprimir ou salvar em PDF');
    print.type='button';print.className='secondary';print.insertAdjacentHTML('afterbegin',icon('print',17));print.onclick=()=>window.print();
    tools.append(print);
    // A impressão leva as anotações de todos os registros, não só dos abertos.
    let closed=[];
    addEventListener('beforeprint',()=>{closed=[...selection.querySelectorAll('details:not([open])')];closed.forEach(item=>{item.open=true;});});
    addEventListener('afterprint',()=>closed.forEach(item=>{item.open=false;}));
    for(const [,panel] of sections) selection.append(panel);
    life?.draw();
    function expire(){
      const delay=data.expires-Date.now();
      if(delay<=0) clear('O prazo deste link terminou.');
      else setTimeout(expire,Math.min(delay,2147483647));
    }
    if(data.expires!==null) expire();
  }
  addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
  addEventListener('hashchange',()=>location.reload());
  request().then(show).catch(error=>error.status===403 ? askReason() : clear(error.status ? error.message : 'Não foi possível conectar. Recarregue a página para tentar de novo.'));
})();
