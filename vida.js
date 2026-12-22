// Linha da vida: um panorama do nascimento até hoje e a história contada ano a ano.
(() => {
  'use strict';
  const plurals = {exam:'Exames',surgery:'Cirurgias',medication:'Medicamentos',consultation:'Consultas',vaccine:'Vacinas',allergy:'Alergias',note:'Notas clínicas'};
  const stages = [[0,'Infância'],[12,'Adolescência'],[18,'Vida adulta'],[60,'60 anos ou mais']];
  const html = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const count = (n,one,many) => n.toLocaleString('pt-BR')+' '+(n===1?one:many);
  const number = (n,digits=1) => n.toLocaleString('pt-BR',{maximumFractionDigits:digits});
  const show = (iso,options) => new Date(iso+'T12:00:00').toLocaleDateString('pt-BR',options);
  const dayNumber = iso => Date.parse(iso+'T00:00:00Z')/86400000;
  const yearOf = iso => Number(iso.slice(0,4));
  function addYears(iso, years) {
    const [y,m,d] = iso.split('-');
    // 29 de fevereiro vira 28 nos anos comuns.
    const year = y*1+years, leap = year%4===0 && (year%100!==0 || year%400===0);
    return String(year).padStart(4,'0')+'-'+m+'-'+(m==='02' && d==='29' && !leap ? '28' : d);
  }
  function ageAt(birth, iso) {
    return yearOf(iso)-yearOf(birth)-(iso.slice(5)<birth.slice(5)?1:0);
  }
  const middle = iso => iso.slice(0,4)+'-07-01';
  // Quando só o ano é conhecido, a marca fica no meio dele, sem passar do nascimento nem de hoje.
  function place(record, birth, today) {
    if(!record.approximate) return record.date;
    const at = middle(record.date);
    return birth && yearOf(at)===yearOf(birth) && at<birth ? birth : at>today ? today : at;
  }
  const ageText = age => age<0 ? 'antes do nascimento' : age===0 ? 'no primeiro ano de vida' : 'com '+count(age,'ano','anos');

  // Organiza a história em ordem cronológica: nascimento, anos, intervalos, hoje e o que vem.
  function story({events, habits, birth, today, start}) {
    const years = new Map();
    const group = year => years.get(year) || years.set(year,{kind:'year',year,events:[],habits:[]}).get(year);
    const next = [];
    for(const event of [...events].sort((a,b)=>a.at.localeCompare(b.at))) (event.at>today ? next : group(yearOf(event.at)).events).push(event);
    for(const day of habits) group(yearOf(day.date)).habits.push(day);
    const whole = Boolean(birth) && start<=birth, list = [];
    let last = whole ? yearOf(birth) : null;
    if(whole) list.push({kind:'birth',date:birth});
    const gap = to => {if(last!==null && to-last>2) list.push({kind:'gap',from:last+1,to:to-1});};
    for(const item of [...years.values()].sort((a,b)=>a.year-b.year)) {
      gap(item.year);
      list.push(item);
      last = Math.max(last ?? item.year,item.year);
    }
    gap(yearOf(today));
    list.push({kind:'today',date:today});
    if(next.length) list.push({kind:'next',events:next});
    return list;
  }
  // Marcas próximas demais viram uma só, com a quantidade.
  function cluster(points, distance) {
    const groups = [];
    for(const point of [...points].sort((a,b)=>a.x-b.x)) {
      const current = groups.at(-1);
      if(current && point.x-current.last<distance) {current.items.push(point.event);current.last=point.x;}
      else groups.push({first:point.x,last:point.x,items:[point.event]});
    }
    return groups.map(({first,last,items})=>({x:(first+last)/2,items}));
  }
  function ticks(start, end, width) {
    const from = yearOf(start), to = yearOf(end), months = (dayNumber(end)-dayNumber(start))/30.44;
    if(months<=30) {
      const step = [1,2,3,6].find(n=>months/n*52<=width) || 12, list = [];
      for(let y=from,m=1;y<to || y===to && m<=12;m+=step) {
        if(m>12) {y++;m-=12;if(y>to) break;}
        const iso = y+'-'+String(m).padStart(2,'0')+'-01';
        if(iso>=start && iso<=end) list.push({iso,year:y,month:true});
      }
      return list;
    }
    const step = [1,2,5,10,20,50].find(n=>(to-from+1)/n*58<=width) || 100, list = [];
    for(let y=Math.ceil(from/step)*step;y<=to;y+=step) {const iso=String(y).padStart(4,'0')+'-01-01';if(iso>=start) list.push({iso,year:y});}
    return list;
  }

  // No prontuário da própria pessoa, a linha da vida é uma seção.
  function render(host) {
    const page = document.createElement('section');
    page.className = 'clinic life';
    page.innerHTML = '<p role="status" class="cl-loading">Montando a sua linha da vida…</p>';
    host.replaceChildren(page);
    window.scrollTo(0,0);
    return window.EloAccount.api('/records').then(({records})=>{if(page.isConnected) build(page,records);}).catch(error=>{
      if(!page.isConnected) return;
      page.innerHTML = `<div class="cl-empty"><h1>Linha da vida</h1><p role="alert">${html(error.message)}</p><button class="secondary">Tentar novamente</button></div>`;
      page.querySelector('button').onclick = () => render(host);
    });
  }
  function build(page, records) {
    const {icon} = window.CareUI, birth = window.EloAccount.user.birthDate, today = window.CareData.today(), age = ageAt(birth,today);
    page.innerHTML = `<header class="page-head"><div><h1>Prontuário</h1><p>${age<1?'Uma história que está começando':count(age,'ano','anos')+' de história'}, ${records.length?count(records.length,'registro guardado','registros guardados'):'ainda sem registros'}.</p></div>
      <div class="head-actions"><a class="secondary" href="#clinical/compartilhar">Compartilhar histórico</a><a class="primary" href="#clinical/novo">${icon('plus',17)} Acrescentar um fato</a></div></header>
      ${window.EloClinic.tabs('vida')}<div></div>`;
    mount(page.lastElementChild,{records:records.map(r=>({...r,files:r.attachments})),habits:window.CareData.getState().records,birth,today,icon,
      categories:window.EloClinic.categories,statuses:window.EloClinic.statuses});
  }
  // open recebe o registro escolhido, ou nada para os hábitos. Só existe na leitura de um link,
  // em que os cartões são botões: o endereço guarda a chave e não pode mudar.
  function mount(page, {records:source, habits:habitDays, birth, today, icon, categories, statuses, open:onOpen}) {
    const reading = Boolean(onOpen), age = birth ? ageAt(birth,today) : 0;
    const records = source.map((r,i)=>({...r,id:String(r.id ?? i),at:place(r,birth,today),original:r}));
    const now = reading ? 'Envio' : 'Hoje';
    const kinds = Object.keys(plurals).filter(kind=>records.some(r=>r.type===kind));
    const periods = [['all',birth?'Vida toda':'Tudo'],...(!birth || age>=10?[['10','Últimos 10 anos']]:[]),...(!birth || age>=1?[['1','Últimos 12 meses']]:[])];
    let period = 'all', kind = '', newest = true;
    const scheduled = r => r.status==='pending' && r.date>today && ['exam','surgery','consultation','vaccine'].includes(r.type);
    const situation = r => scheduled(r) ? 'Agendado' : statuses[r.status];
    const open = r => r.status==='pending';
    const when = (r,options) => r.approximate ? 'Por volta de '+yearOf(r.date) : show(r.date,options);
    const ageOf = r => !birth ? '' : ' · '+(r.approximate && yearOf(r.date)>yearOf(birth) ? 'por volta dos '+count(yearOf(r.date)-yearOf(birth),'ano','anos') : ageText(ageAt(birth,r.at)));
    page.innerHTML = `<div class="life-filters"><div class="cl-chips" role="group" aria-label="Período">${periods.map(([value,label])=>`<button type="button" data-period="${value}">${label}</button>`).join('')}</div>
        ${kinds.length>1?`<label class="cl-situation"><select data-kind aria-label="Tipo de registro"><option value="">Todos os tipos</option>${kinds.map(key=>`<option value="${key}">${plurals[key]}</option>`).join('')}</select></label>`:''}</div>
      <section class="life-map" aria-label="Panorama"><div class="life-lanes"></div>
        <div class="life-key"><span><i class="life-dot"></i>Registro</span><span><i class="life-dot open"></i>Agendado ou pendente</span><span><i class="life-bar"></i>Em acompanhamento${reading?'':' até hoje'}</span></div><div class="life-tip" hidden></div></section>
      <div class="life-head"><h2>${reading?'História':'Sua história'}</h2><button type="button" class="secondary" data-order></button></div><ol class="life-story"></ol>`;
    const lanes = page.querySelector('.life-lanes'), tip = page.querySelector('.life-tip'), map = page.querySelector('.life-map'), list = page.querySelector('.life-story');

    function range() {
      const earliest = records.reduce((min,r)=>r.at<min?r.at:min,birth || today);
      const start = period==='all' ? earliest : addYears(today,-Number(period));
      return {start,events:records.filter(r=>r.at>=start && (!kind || r.type===kind))};
    }
    function hint(target, items) {
      tip.replaceChildren(...items.slice(0,4).map(item=>{
        const row = document.createElement('p'), title = document.createElement('strong'), moment = document.createElement('span');
        title.textContent = item.title;
        moment.textContent = when(item,{day:'numeric',month:'short',year:'numeric'})+ageOf(item);
        row.append(title,moment);
        return row;
      }));
      if(items.length>4) {const more=document.createElement('p');more.textContent='e mais '+(items.length-4);tip.append(more);}
      tip.hidden = false;
      const box = map.getBoundingClientRect(), mark = target.getBoundingClientRect();
      tip.style.left = Math.max(8,Math.min(mark.left-box.left+mark.width/2-tip.offsetWidth/2,box.width-tip.offsetWidth-8))+'px';
      tip.style.top = mark.top-box.top-tip.offsetHeight-6+'px';
    }
    function drawMap() {
      const {start,events} = range();
      const lastDate = events.reduce((max,r)=>r.at>max?r.at:max,today);
      const from = dayNumber(start), span = Math.max(30,dayNumber(lastDate)-from)*1.02;
      const shown = kinds.filter(key=>!kind || key===kind);
      lanes.innerHTML = `<div class="life-row life-stages"><span></span><div class="life-track"></div></div>${shown.map(key=>`<div class="life-row" data-lane="${key}"><span class="life-label">${icon(key,18)}<b>${plurals[key]}</b></span><div class="life-track"></div></div>`).join('')}<div class="life-row life-axis"><span></span><div class="life-track"></div></div>`;
      const width = lanes.querySelector('.life-track').clientWidth, at = iso => (dayNumber(iso)-from)/span*width;
      const put = (track,className,left,text='') => {
        const node = document.createElement('i');
        node.className = className;node.style.left = left+'px';node.textContent = text;
        track.append(node);
        return node;
      };
      const stage = lanes.querySelector('.life-stages .life-track');
      if(birth) stages.forEach(([years,label],i)=>{
        const begin = Math.max(0,at(addYears(birth,years))), finish = Math.min(at(today),i<stages.length-1 ? at(addYears(birth,stages[i+1][0])) : Infinity);
        if(finish-begin<4) return;
        put(stage,'life-stage',begin,finish-begin>label.length*7.5+14 ? label : '').style.width = finish-begin-2+'px';
      });
      const axis = lanes.querySelector('.life-axis .life-track'), todayX = Math.min(at(today),width-34);
      for(const tick of ticks(start,lastDate,width)) {
        const x = at(tick.iso);
        lanes.querySelectorAll('[data-lane] .life-track').forEach(track=>put(track,'life-grid',x));
        // O rótulo Hoje tem prioridade sobre as marcas vizinhas.
        if(x>width-24 || Math.abs(x-todayX)<46) continue;
        const label = put(axis,'life-tick',x), small = document.createElement('small');
        label.textContent = tick.month ? show(tick.iso,{month:'short'}).replace('.','') : tick.year;
        const then = birth ? tick.year-yearOf(birth) : 0;
        small.textContent = tick.month ? (tick.iso.slice(5,7)==='01'?tick.year:'') : then>0 ? count(then,'ano','anos') : '';
        label.append(small);
      }
      shown.forEach(key=>{
        const track = lanes.querySelector('[data-lane='+key+'] .life-track'), own = events.filter(r=>r.type===key);
        put(track,'life-now',at(today));
        own.filter(r=>r.status==='active' && r.at<=today).forEach(r=>{put(track,'life-bar',at(r.at)).style.width=Math.max(3,at(today)-at(r.at))+'px';});
        cluster(own.map(event=>({x:at(event.at),event})),22).forEach(({x,items})=>{
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'life-mark';
          button.style.left = x+'px';
          const dot = document.createElement('i');
          dot.className = 'life-dot'+(items.every(open)?' open':'')+(items.length>1?' many':'');
          if(items.length>1) dot.textContent = items.length;
          button.append(dot);
          button.setAttribute('aria-label',plurals[key]+': '+items.map(r=>r.title+', '+when(r,{day:'numeric',month:'long',year:'numeric'})).join('; ')+'. Ver na história.');
          button.onpointerenter = button.onfocus = () => hint(button,items);
          button.onpointerleave = button.onblur = () => {tip.hidden=true;};
          button.onclick = () => {
            tip.hidden = true;
            page.querySelectorAll('.life-event.found').forEach(node=>node.classList.remove('found'));
            const targets = items.map(r=>list.querySelector('[data-event="'+CSS.escape(r.id)+'"]')).filter(Boolean);
            targets.forEach(node=>node.classList.add('found'));
            const first = newest ? targets.at(-1) : targets[0];
            first?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
            first?.querySelector('.life-card').focus({preventScroll:true});
          };
          track.append(button);
        });
      });
      const mark = put(axis,'life-today',todayX,now);
      mark.title = show(today);
    }
    const card = (href,id,content) => reading ? `<button type="button" class="life-card" data-open="${html(id)}">${content}</button>` : `<a class="life-card" href="${href}">${content}</a>`;
    function eventCard(r) {
      const facts = [categories[r.type],situation(r),r.files.length && count(r.files.length,'anexo','anexos')].filter(Boolean).join(' · ');
      return `<li class="life-event${open(r)?' open':''}" data-event="${html(r.id)}"><span class="home-icon">${icon(r.type,20)}</span>${card('#clinical/'+encodeURIComponent(r.id),r.id,`<time datetime="${html(r.approximate?r.date.slice(0,4):r.date)}">${html(when(r,{day:'numeric',month:'long'}))}${r.at>today?' de '+yearOf(r.date):''}${ageOf(r)}</time><strong>${html(r.title)}</strong><small>${html(facts)}</small>${r.notes?`<span class="life-note">${html(r.notes)}</span>`:''}`)}</li>`;
    }
    function habitCard(days) {
      const mean = key => days.reduce((sum,day)=>sum+day[key],0)/days.length;
      return `<li class="life-event"><span class="home-icon">${icon('activity',20)}</span>${card('#history','',`<time>Hábitos</time><strong>${count(days.length,'dia registrado','dias registrados')}</strong><small>Média por dia: ${number(mean('steps'),0)} passos · ${number(mean('sleep'))} h de sono · ${number(mean('water'))} L de água</small>`)}</li>`;
    }
    function drawStory() {
      const {start,events} = range();
      const items = story({events,habits:kind?[]:habitDays.filter(day=>day.date>=start && day.date<=today),birth,today,start});
      const ordered = array => newest ? [...array].reverse() : array;
      list.innerHTML = ordered(items).map(item=>{
        if(item.kind==='birth') return `<li class="life-node"><span class="life-point">${icon('leaf',20)}</span><div><h3>Nascimento</h3><p>${show(birth,{day:'numeric',month:'long',year:'numeric'})}</p></div></li>`;
        if(item.kind==='today') return `<li class="life-node now"><span class="life-point">${icon('profile',20)}</span><div><h3>${reading?'Envio do link':'Hoje'}</h3><p>${show(today,{day:'numeric',month:'long',year:'numeric'})}${age>0?', '+count(age,'ano','anos'):''}</p></div></li>`;
        if(item.kind==='gap') {
          // Quem lê recebeu uma seleção: a falta aqui não quer dizer que não houve nada.
          if(reading) return `<li class="life-gap"><p><strong>${item.from} a ${item.to}</strong><span>Sem itens neste link</span></p></li>`;
          const ages = [item.from,item.to].map(year=>Math.max(0,year-yearOf(birth)));
          return `<li class="life-gap"><p><strong>${count(item.to-item.from+1,'ano','anos')} sem ${kind?'este tipo de registro':'registros'}</strong><span>${item.from} a ${item.to}, de ${ages[0]} a ${ages[1]} anos de idade</span></p><a href="#clinical/novo/aproximada">Lembrar algo dessa época</a></li>`;
        }
        const turned = birth ? item.year-yearOf(birth) : 0, done = birth && String(item.year)+birth.slice(4)<=today;
        const heading = item.kind==='next' ? '<h3>A seguir</h3>' : `<h3>${item.year}</h3><span>${!birth?'':turned>0?(done?'fez ':'faz ')+count(turned,'ano','anos'):turned===0?'ano em que nasceu':'antes do nascimento'}</span>`;
        const cards = item.events.map(eventCard);
        if(item.habits?.length) cards.push(habitCard(item.habits));
        return `<li class="life-year"><div class="life-when">${heading}</div><ol>${ordered(cards).join('')}</ol></li>`;
      }).join('');
      const order = page.querySelector('[data-order]');
      order.innerHTML = icon('history',17)+(newest?(birth?'Começar pelo nascimento':'Começar pelo mais antigo'):'Começar pelo mais recente');
      order.hidden = period!=='all';
    }
    function draw() {
      page.querySelectorAll('[data-period]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.period===period)));
      drawMap();
      drawStory();
    }
    page.querySelectorAll('[data-period]').forEach(button=>button.onclick=()=>{period=button.dataset.period;if(period!=='all') newest=true;draw();});
    const select = page.querySelector('[data-kind]');
    if(select) select.onchange = () => {kind=select.value;draw();};
    page.querySelector('[data-order]').onclick = () => {newest=!newest;drawStory();};
    if(reading) list.onclick = event => {
      const button = event.target.closest('[data-open]');
      if(button) onOpen(records.find(r=>r.id===button.dataset.open)?.original);
    };
    draw();
    let width = lanes.clientWidth;
    const observer = new ResizeObserver(()=>{
      if(!page.isConnected) return observer.disconnect();
      if(lanes.clientWidth && lanes.clientWidth!==width) {width=lanes.clientWidth;drawMap();}
    });
    observer.observe(lanes);
  }
  window.EloLife = Object.freeze({render,mount,story,cluster,ageAt,ticks,place});
})();
