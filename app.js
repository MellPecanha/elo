(() => {
  'use strict';
  const D = window.CareData;
  const main = document.querySelector('#main');
  const dialog = document.querySelector('#record-dialog');
  const names = { overview: 'Visão geral', history: 'Histórico', plan: 'Plano pessoal', profile: 'Perfil e metas', clinical:'Prontuário', chat:'Assistente' };
  const paths = {
    clinical:'<path d="M4 5h6l2 2h8v13H4zM11 11v6m-3-3h6"/>', chat:'<path d="M4 4h16v12H9l-5 4zM8 8h8m-8 4h5"/>',
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
    history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-5v6l4 2"/>',
    plan: '<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 3h6v3H9zM8.5 11l1.5 1.5 3-3M9 16h6"/>',
    profile: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/>',
    steps: '<path d="m8 21 2-7 3-3m-7 2 3-4 3-1 3 4 4 1M11 14l4 3 1 4"/><circle cx="14" cy="4.5" r="2"/>',
    sleep: '<path d="M20.6 14.1A8.8 8.8 0 0 1 9.9 3.4a9 9 0 1 0 10.7 10.7Z"/>',
    water: '<path d="M12 2C10.3 5.5 4.5 11 4.5 15a7.5 7.5 0 1 0 15 0c0-4-5.8-9.5-7.5-13Z"/><path d="M8.4 15.4a3.8 3.8 0 0 0 3.4 3.5"/>',
    mood: '<circle cx="12" cy="12" r="9"/><path d="M8 14.4a4.4 4.4 0 0 0 8 0M8.5 9h.01m7 0h.01" stroke-width="2.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', down:'<path d="m6 9 6 6 6-6"/>', left:'<path d="m14.5 5-7 7 7 7"/>', right:'<path d="m9.5 5 7 7-7 7"/>',
    trend:'<path d="m3 16 6-6 4 3 7-8m-6 0h6v6"/>', chart:'<path d="M3 3v18h18M6 15l4-5 4 2 6-6"/>',
    activity:'<path d="M2 12h5l3-8 4 16 3-8h5"/>', sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>', check:'<path d="m5 12 4 4L19 6"/>', arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
    twin:'<path d="M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4m0 6v4a1 1 0 0 1-1 1h-4m-6 0H5a1 1 0 0 1-1-1v-4"/><circle cx="12" cy="9" r="2"/><path d="M8 16a4 4 0 0 1 8 0"/>',
    bell:'<path d="M5 17h14l-2-4V9A5 5 0 0 0 7 9v4zM10 20a2.4 2.4 0 0 0 4 0"/>',
    leaf:'<path d="M20 3c-2 5 2 11-5 15-5 3-11 0-10-5C6 7 13 8 20 3ZM5 21c2-5 6-9 11-12"/>',
    trophy:'<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 2v5m-4 2h8"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 3v8m4-8v8"/>', edit:'<path d="m4 16 12-12 4 4L8 20l-5 1zM14 6l4 4"/>'
  };
  function icon(name, size = 18) {
    return '<svg aria-hidden="true" focusable="false" width="' + Number(size) + '" height="' + Number(size) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.leaf) + '</svg>';
  }
  const esc = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
  const number = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const dateLabel = (date, opts) => new Date(date + 'T12:00:00').toLocaleDateString('pt-BR', opts);
  function shift(date, offset) {
    const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  }
  const moodLabels = ['', 'Muito baixo', 'Baixo', 'Neutro', 'Bom', 'Muito bom'];
  const metrics = {
    steps: {name:'Passos', label:'Movimento', unit:'passos', goal:'goalSteps', color:'#547d40'},
    sleep: {name:'Sono', label:'Sono', unit:'h', goal:'goalSleep', color:'#706395'},
    water: {name:'Água', label:'Hidratação', unit:'L', goal:'goalWater', color:'#376f89'},
    mood: {name:'Humor', label:'Humor', unit:'/ 5', color:'#a45f37'}
  };
  let metric = 'steps', period = 7, date = D.today(), disposeAvatar, toastTimer, lastRoute;
  function route() { const key = location.hash.slice(1).split('/')[0]; if(!window.EloAccount.online && ['clinical','chat'].includes(key))return 'overview'; return Object.hasOwn(names, key) ? key : window.EloAccount.online ? 'chat' : 'overview'; }
  function toast(message) {
    const el = document.querySelector('#toast');
    el.textContent = message; el.classList.add('shown'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('shown'), 4800);
  }
  function header(r,s) {
    const brand=document.querySelector('.brand');
    brand.href=window.EloAccount.online?'#chat':'#overview';
    brand.setAttribute('aria-label',window.EloAccount.online?'Elo, assistente':'Elo, visão geral');
    document.querySelector('#nav').innerHTML = (window.EloAccount.online?['chat','clinical','overview','history','plan']:['overview','history','plan']).map(k => `<a href="#${k}" ${r === k ? 'aria-current="page"':''}>${icon(k,16)}<span>${names[k]}</span></a>`).join('');
    const initials = s.profile.name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toLocaleUpperCase('pt-BR');
    document.querySelector('#account').innerHTML = `${s.profile.demo ? '<a href="#profile" class="demo" title="Ver perfil e começar um histórico pessoal"><i></i> Demonstração</a>':''}<a class="account-link" href="#profile" title="Perfil e metas" aria-label="Perfil e metas" ${r==='profile'?'aria-current="page"':''}>${esc(initials)}</a>${window.EloAccount.online?'<button type="button" class="logout-action">Sair</button>':''}`;
    const logout=document.querySelector('.logout-action');
    if(logout) logout.onclick=window.EloAccount.logout;
  }
  function metricCards(s,rec) {
    return Object.entries(metrics).map(([k,m]) => {
      const value = rec ? number(rec[k]) : '—';
      const goal = s.profile[m.goal];
      const caption = goal ? 'Meta de '+number(goal)+' '+m.unit : (rec ? moodLabels[rec.mood] : 'Escala de 1 a 5');
      const width = rec ? Math.min(100,rec[k]/(goal||5)*100) : 0;
      return `<button type="button" class="metric-card ${k} ${metric===k?'chosen':''}" data-metric="${k}" aria-pressed="${metric===k}" aria-label="Ver evolução de ${m.label.toLowerCase()}"><span class="tile-head"><span class="metric-icon">${icon(k,17)}</span>${m.label}</span><span class="tile-value">${value}<small>${m.unit}</small></span><span class="tile-caption">${esc(caption)}</span><span class="meter"><i style="width:${width}%"></i></span></button>`;
    }).join('');
  }
  function chart(s) {
    const m = metrics[metric], byDate = new Map(s.records.map(r=>[r.date,r]));
    const days = Array.from({length:period},(_,i)=>shift(date,i-period+1));
    const values = days.map(d=>byDate.get(d)?.[metric]);
    const existing = values.filter(v=>v!==undefined);
    const avg = existing.length ? existing.reduce((a,b)=>a+b,0)/existing.length : null;
    const goal = s.profile[m.goal];
    const maxValue = Math.max(1, goal || 5, ...existing);
    const scaleStep = metric === 'steps' ? (maxValue >= 3000 ? 3000 : 500) : metric==='mood'?1:metric==='sleep'?3:0.75;
    const max = Math.ceil(maxValue/scaleStep)*scaleStep;
    const left=42,right=433,top=16,bottom=122;
    const x=i=>left+(right-left)*i/(period-1), y=v=>bottom-(bottom-top)*v/max;
    const axis=v=>metric==='steps' && v>=1000 ? number(v/1000)+' mil' : number(v);
    const ticks=[0,max/3,2*max/3,max];
    if(metric==='mood') ticks.splice(0,ticks.length,0,1,3,5);
    const grid=ticks.map(v=>`<line x1="${left}" x2="${right+1}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/><text x="${left-8}" y="${y(v)+4}" text-anchor="end">${axis(v)}</text>`).join('');
    const labels = [...new Set(Array.from({length:period===7?7:5},(_,i)=>Math.round(i*(period-1)/(period===7?6:4))))].map(i=>`<text x="${x(i)}" y="145" text-anchor="middle">${dateLabel(days[i],{day:'2-digit',month:'2-digit'})}</text>`).join('');
    let segments=[],seg=[];
    for(let i=0;i<period;i++) {
      if(values[i]===undefined) { if(seg.length)segments.push(seg); seg=[]; }
      else seg.push([x(i),y(values[i])]);
    }
    if(seg.length) segments.push(seg);
    const line = points=>points.map(([a,b],i)=>`${i?'L':'M'}${a.toFixed(2)} ${b.toFixed(2)}`).join(' ');
    const series = segments.map(points=>`<path d="${line(points)} L${points.at(-1)[0]} ${bottom} L${points[0][0]} ${bottom}Z" fill="url(#area)"/><path d="${line(points)}" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
    const dots=values.map((v,i)=>v===undefined?'':`<circle cx="${x(i)}" cy="${y(v)}" r="${period===7?3.8:2.3}" fill="var(--paper)" stroke="currentColor" stroke-width="1.8"><title>${dateLabel(days[i])} · ${number(v)} ${m.unit}</title></circle>`).join('');
    return `<section class="chart-panel panel"><div class="panel-title"><h2>Evolução dos hábitos</h2><label class="period"><select aria-label="Período do gráfico" id="period">${[7,14,28].map(n=>`<option value="${n}" ${n===period?'selected':''}>${n} dias</option>`).join('')}</select>${icon('down',13)}</label></div>
      <div class="chart-tabs" aria-label="Indicador do gráfico">${Object.entries(metrics).map(([k,item])=>`<button data-metric="${k}" type="button" aria-pressed="${metric===k}">${item.name}</button>`).join('')}</div>
      <div class="average"><strong>${avg===null?'—':number(metric==='steps'?Math.round(avg):Math.round(avg*10)/10)}</strong><span>${m.unit} <span class="average-divider">/</span> média diária</span></div>
      <figure class="plot" style="color:${m.color}"><svg viewBox="0 0 452 151" role="img" aria-label="${esc('Evolução de '+m.label+' nos últimos '+period+' dias. '+existing.length+' dias com registro.')}"><defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".20"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>${grid}${series}${goal ? `<line x1="${left}" x2="${right}" y1="${y(goal)}" y2="${y(goal)}" class="goal-line"/>`:''}${dots}${labels}</svg>${!existing.length?'<span class="plot-empty">Sem registros neste período</span>':''}</figure>
      <div class="chart-key"><span><i style="--key:${m.color}"></i>${m.label}</span>${goal?`<span><i class="dashed"></i>Meta de ${number(goal)} ${m.unit}</span>`:'<span>Escala de 1 a 5</span>'}</div></section>`;
  }
  function summary(s) {
    const rec = s.records.find(r=>r.date===date);
    const recs = D.getRecommendations(s), missions = D.getMissions(s);
    const timelineDates = [...new Set([...s.records.map(r=>r.date),date])].sort();
    const timeline = timelineDates.length>1 ? `<label class="twin-time" title="Percorrer as datas registradas"><input id="twin-timeline" type="range" min="0" max="${timelineDates.length-1}" value="${timelineDates.indexOf(date)}" aria-label="Linha do tempo do gêmeo digital" aria-valuetext="${dateLabel(date)}"><output>${dateLabel(date,{day:'2-digit',month:'2-digit'})}</output></label>` : '';
    const top = recs[0], done = missions.filter(m=>m.done).length;
    return `<div class="dashboard-grid"><section class="twin-panel"><div class="twin-top"><div><div class="twin-label"><i></i>ELO TWIN</div><h2>Seu gêmeo digital</h2></div><span class="scan-symbol">${icon('twin',23)}</span></div><div id="avatar"></div><div class="twin-foot"><span>${icon('activity',15)} ${rec?'Brilho conforme as metas do dia':'Sem registro neste dia'}</span>${timeline}</div></section>${chart(s)}</div>
    <section class="indicators"><div class="section-title"><h2>Indicadores do dia</h2><span>${dateLabel(date,{day:'numeric',month:'long'})}</span></div><div class="metric-grid">${metricCards(s,rec)}</div></section>
    <section class="daily-plan"><div class="section-title"><h2>Seu plano de hoje</h2><a href="#plan">Abrir plano ${icon('arrow',15)}</a></div><div class="plan-summary"><div class="plan-rec"><span class="plan-ic">${icon('leaf',21)}</span><div><strong>${esc(top?.title||'Registre seu dia')}</strong><p>${esc(top?.detail||'Inclua seus hábitos para acompanhar seu plano.')}</p></div></div><a class="mission-short" href="#plan">${icon('trophy',19)} ${done} de ${missions.length} missões <span>${icon('right',14)}</span></a></div></section>`;
  }
  const descriptions = { clinical:'Consulte e organize os eventos e documentos do seu histórico clínico.', chat:'Faça perguntas sobre os registros e documentos do seu prontuário.', history:'Consulte seus registros e revisite cada dia.', plan:'Pequenas ações e lembretes para a sua rotina.', profile:'Personalize suas metas e o seu espaço no Elo.' };
  function render() {
    if(window.EloAccount.online && !window.EloAccount.user) return;
    const r=route(), s=D.getState();
    if (disposeAvatar) {disposeAvatar(); disposeAvatar=null;}
    header(r,s); document.title='Elo · '+names[r];
    const dayLong = dateLabel(D.today(),{weekday:'long',day:'numeric',month:'long'});
    main.innerHTML=r==='chat' ? '<div id="surface"></div>' : `<div class="page-head"><div><div class="date-line">${icon('calendar',14)} ${esc(dayLong)}</div><h1>${names[r]}</h1><p>${r==='overview'?'Olá, '+esc(s.profile.name.split(' ')[0])+'. Acompanhe seus hábitos e seu gêmeo digital.':descriptions[r]}</p></div>${r==='overview'?`<div class="head-actions"><label class="date-picker">${icon('calendar',16)}<span>${date===D.today()?'Hoje':dateLabel(date,{day:'2-digit',month:'short'})}</span>${icon('down',12)}<input type="date" id="view-date" aria-label="Data do painel" min="0001-02-01" value="${date}" max="${D.today()}"></label><button class="primary" id="add-record">${icon('plus',17)} Registrar dia</button></div>`:''}</div><div id="surface"></div>`;
    if(!window.EloAccount.online){
      const notice=document.createElement('div');
      notice.className='legacy-banner';
      notice.innerHTML='<span>Modo local de hábitos. Para usar o prontuário e o assistente, inicie o servidor com Abrir Elo.command.</span><a href="http://127.0.0.1:4173/app">Abrir área de pacientes</a>';
      main.prepend(notice);
    }
    const host=document.querySelector('#surface');
    if(r==='overview'){
      host.innerHTML=summary(s);
      disposeAvatar=window.CareAvatar.mount(document.querySelector('#avatar'),{state:s,selectedDate:date,selected:metric,onSelect:selectMetric});
      document.querySelector('#add-record').onclick=()=>openRecord(date);
      const timeline=document.querySelector('#twin-timeline');
      if(timeline){
        const dates=[...new Set([...s.records.map(r=>r.date),date])].sort();
        timeline.oninput=()=>{const d=dates[Number(timeline.value)];timeline.nextElementSibling.textContent=dateLabel(d,{day:'2-digit',month:'2-digit'});timeline.setAttribute('aria-valuetext',dateLabel(d));};
        timeline.onchange=()=>{date=dates[Number(timeline.value)];render();document.querySelector('#twin-timeline')?.focus({preventScroll:true});};
      }
      document.querySelector('#view-date').onchange=e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)&&e.target.validity.valid&&e.target.value<=D.today()){date=e.target.value;render();document.querySelector('#view-date')?.focus();}};
      document.querySelector('#period').onchange=e=>{period=Number(e.target.value);render();document.querySelector('#period').focus();};
      host.querySelectorAll('[data-metric]').forEach(btn=>btn.onclick=()=>selectMetric(btn.dataset.metric,btn.classList.contains('metric-card')?'tile':'tab'));
    }else if(r==='clinical'){
      const [, sourceId, fileId]=location.hash.split('/');
      window.EloClinic.render(host,{sourceId,fileId});
    }else if(r==='chat') window.EloChat.render(host);
    else window.CareViews.render(r,host);
    if (lastRoute && lastRoute!==r) { window.scrollTo(0,0); main.focus({preventScroll:true}); }
    lastRoute=r;
  }
  function selectMetric(k,origin){
    if(!Object.hasOwn(metrics,k)) return;
    metric=k;render();
    const selector=origin==='tile'?'.metric-card':origin==='tab'?'.chart-tabs button':null;
    if(selector) document.querySelector(selector+'[data-metric="'+k+'"]')?.focus({preventScroll:true});
    else document.querySelector('#avatar button[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  let dialogTrigger;
  function openRecord(initial = D.today()) {
    dialogTrigger = document.activeElement;
    dialog.innerHTML = `<form id="record-form"><div class="dialog-head"><div><h2 id="record-title">Registro diário</h2><p id="record-hint"></p></div><button type="button" class="close-btn" aria-label="Fechar registro">${icon('close')}</button></div>
      <label class="field">Data do registro<input name="date" type="date" required min="0001-01-01" max="${D.today()}" value="${esc(initial)}"></label>
      <div class="fields"><label class="field">Passos<input name="steps" type="number" min="0" max="100000" step="1" placeholder="Ex. 6000" required></label>
      <label class="field">Sono (horas)<input name="sleep" type="number" min="0" max="24" step="any" placeholder="Ex. 7,5" required></label>
      <label class="field">Água (litros)<input name="water" type="number" min="0" max="20" step="any" placeholder="Ex. 1,5" required></label></div>
      <label class="field">Frequência cardíaca (bpm, opcional)<input name="pulse" type="number" min="1" max="999" step="1" placeholder="Valor observado"></label>
      <fieldset class="mood-field"><legend>Como foi seu humor?</legend><div class="mood-options">${moodLabels.slice(1).map((m,i)=>`<label><input name="mood" type="radio" value="${i+1}" required><span>${i+1}</span><small>${m}</small></label>`).join('')}</div></fieldset>
      <p class="form-error" role="alert"></p><div class="dialog-foot"><button type="button" class="secondary" data-cancel>Cancelar</button><button class="primary" type="submit">${icon('check',16)} Salvar registro</button></div></form>`;
    const form=dialog.querySelector('form');
    const populate=d=>{
      const r=D.getState().records.find(v=>v.date===d);
      for(const k of ['steps','sleep','water','pulse']) form.elements[k].value=r?.[k]??'';
      form.querySelectorAll('[name=mood]').forEach(input=>input.checked=!!r&&Number(input.value)===r.mood);
      document.querySelector('#record-hint').textContent=r?'Você está editando o registro desta data.':'Informe passos, sono, água e humor. O pulso é opcional.';
    };
    populate(initial);
    form.elements.date.onchange=e=>{if(e.target.validity.valid) populate(e.target.value);};
    form.querySelectorAll('.close-btn,[data-cancel]').forEach(b=>b.onclick=()=>dialog.close());
    form.onsubmit=async e=>{
      e.preventDefault();
      const button=form.querySelector('[type=submit]');
      button.disabled=true;
      try {
        const values=Object.fromEntries(new FormData(form)); await D.addRecord(values); date=values.date;
        dialog.close(); render(); toast('Registro salvo.');
      }catch(err){form.querySelector('.form-error').textContent=err.message;}finally{button.disabled=false;}
    };
    dialog.showModal();
  }
  dialog.addEventListener('close',()=>{
    if(dialogTrigger?.isConnected) dialogTrigger.focus();
    else if(route()==='overview') document.querySelector('#add-record')?.focus({preventScroll:true});
    else main.focus({preventScroll:true});
  });
  const delivered=new Set();
  let lastDay=D.today();
  function clockTick() {
    if(window.EloAccount.online && !window.EloAccount.user) return;
    const now=new Date(), today=D.today();
    if(lastDay!==today) {if(date===lastDay) date=today;lastDay=today;delivered.clear();if(!dialog.open)render();}
    const time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
    const due=[];
    D.getState().reminders.forEach(item=>{
      const key=[today,time,item.id].join('|');
      if(item.enabled && item.time===time && !delivered.has(key)) {delivered.add(key);due.push(item.title);}
    });
    if(due.length)toast('Lembrete · '+due.join(' · '));
  }
  function start(){
    try { render(); }
    catch(err){
      main.innerHTML='<section class="load-error"><h1>Não foi possível abrir o painel</h1><p>'+esc(err.message)+'</p><button class="secondary" id="retry">Tentar novamente</button></section>';
      document.querySelector('#retry').onclick=()=>location.reload();return;
    }
    clockTick();

  }
  window.CareUI=Object.freeze({icon,toast,refresh:render,openRecord});
  window.addEventListener('hashchange',render);
  window.addEventListener('storage',e=>{if(e.key==='caretwin.state.v1'&&!dialog.open)render();});
  setInterval(clockTick,15000);
  window.addEventListener('focus',clockTick);
  window.EloAccount.init({ready:start,locked(){
    if(disposeAvatar){disposeAvatar();disposeAvatar=null;}
    if(dialog.open) dialog.close();
    dialog.replaceChildren();
    dialogTrigger=null;
    clearTimeout(toastTimer);
    const status=document.querySelector('#toast');
    status.replaceChildren();status.classList.remove('shown');
    main.replaceChildren();lastRoute=null;date=D.today();metric='steps';period=7;delivered.clear();
  }});
})();
