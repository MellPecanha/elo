(() => {
  'use strict';
  const status=document.querySelector('#status'), selection=document.querySelector('#selection');
  const categories={exam:'Exame',surgery:'Cirurgia',medication:'Medicamento',consultation:'Consulta',allergy:'Alergia',note:'Nota clínica'};
  const situations={recorded:'Registrado',pending:'Pendente',active:'Em acompanhamento',finished:'Concluído'};
  const moods=['','Muito baixo','Baixo','Neutro','Bom','Muito bom'];
  const day=iso=>new Date(iso+'T12:00:00').toLocaleDateString('pt-BR');
  const token=location.hash.slice(1);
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
    selection.replaceChildren();
    status.textContent=message;
  }
  async function request(file) {
    const response=await fetch('/api/shared',{method:'POST',credentials:'omit',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({token,file})});
    if(!response.ok) throw new Error((await response.json()).error);
    return file ? response.blob() : response.json();
  }
  function attachment(file) {
    const button=element('button','Baixar '+file.name);
    button.className='secondary';
    button.onclick=async()=>{
      button.disabled=true;
      try{
        const blob=await request(file.id);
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
      const time=element('time',day(record.date));
      time.dateTime=record.date;
      const description=element('span','');
      description.className='cl-description';
      description.append(element('small',categories[record.type]),element('strong',record.title));
      const badge=element('span',situations[record.status]);
      badge.className=record.status==='pending'?'cl-status cl-pending':'cl-status';
      row.append(time,description,badge);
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
        item.open=list.childElementCount===0;
      }
      list.append(item);
    }
    return panel;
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
  function show(data) {
    if(data.expires!==null && data.expires<=Date.now()) return clear('O prazo deste link terminou.');
    status.textContent=data.expires===null ? 'Link sem expiração. O paciente pode encerrar o acesso a qualquer momento.' : 'Consulta disponível até '+new Date(data.expires).toLocaleString('pt-BR',{dateStyle:'long',timeStyle:'long'})+'.';
    const sections=[];
    if(data.clinical.length) sections.push(['Prontuário',clinicalPanel(data.clinical)]);
    if(data.habits.length) sections.push(['Hábitos',habitsPanel(data.habits)]);
    if(sections.length>1) {
      const nav=element('div','');
      nav.className='reader-nav';
      nav.setAttribute('role','group');nav.setAttribute('aria-label','Seções do histórico');
      sections.forEach(([label,panel],i)=>{
        panel.id='reader-section-'+i;
        const button=element('button',label);button.type='button';
        button.setAttribute('aria-controls',panel.id);
        button.setAttribute('aria-pressed',String(i===0));panel.hidden=i!==0;
        button.onclick=()=>sections.forEach(([,section],j)=>{
          section.hidden=i!==j;nav.children[j].setAttribute('aria-pressed',String(i===j));
        });
        nav.append(button);
      });
      selection.append(nav);
    }
    for(const [,panel] of sections) selection.append(panel);
    function expire(){
      const delay=data.expires-Date.now();
      if(delay<=0) clear('O prazo deste link terminou.');
      else setTimeout(expire,Math.min(delay,2147483647));
    }
    if(data.expires!==null) expire();
  }
  addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
  addEventListener('hashchange',()=>location.reload());
  request().then(show).catch(error=>clear(error.message || 'Não foi possível consultar este link.'));
})();
