// Substitui os controles nativos por componentes do Elo. O campo original continua
// no formulário, com nome, valor, limites e eventos; só a parte visível muda.
(() => {
  'use strict';
  const proto = {SELECT:HTMLSelectElement.prototype, INPUT:HTMLInputElement.prototype};
  const icons = {
    down:'<path d="m6 9 6 6 6-6"/>', up:'<path d="m6 15 6-6 6 6"/>', left:'<path d="m15 6-6 6 6 6"/>', right:'<path d="m9 6 6 6-6 6"/>',
    check:'<path d="m5 12 5 5 9-10"/>', clock:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    calendar:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>'
  };
  const icon = (name,size=18) => '<svg viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
  const two = n => String(n).padStart(2,'0');
  const isoOf = (y,m,d) => String(y).padStart(4,'0')+'-'+two(m)+'-'+two(d);
  const dateOf = iso => new Date(iso+'T12:00:00');
  const isoDate = d => isoOf(d.getFullYear(),d.getMonth()+1,d.getDate());
  const showDate = iso => iso ? iso.split('-').reverse().join('/') : '';
  const long = iso => dateOf(iso).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const monthName = (m,style) => new Date(2024,m,1).toLocaleDateString('pt-BR',{month:style}).replace('.','');
  let serial = 0, open = null;

  // Leitura do que foi digitado. null indica texto que ainda não forma um valor.
  function parseDate(text) {
    const value = text.trim();
    if(!value) return '';
    let parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)?.slice(1);
    if(!parts) parts = /^(\d{1,2})\D(\d{1,2})\D(\d{4})$/.exec(value)?.slice(1).reverse();
    if(!parts) return null;
    const [y,m,d] = parts.map(Number), days = [31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
    return y>0 && m>0 && m<13 && d>0 && d<=days[m-1] ? isoOf(y,m,d) : null;
  }
  function parseTime(text) {
    const value = text.trim();
    if(!value) return '';
    const parts = /^(\d{1,2})[:hH](\d{2})$/.exec(value) || /^(\d{2})(\d{2})$/.exec(value);
    return parts && Number(parts[1])<24 && Number(parts[2])<60 ? two(Number(parts[1]))+':'+parts[2] : null;
  }
  function parseNumber(text, whole) {
    let value = text.trim().replace(/\s/g,'');
    if(!value) return '';
    if(value.includes(',')) value = value.replace(/\./g,'').replace(',','.');
    else if(whole && /^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g,'');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(value) ? String(Number(value)) : null;
  }
  function mask(text, sizes, mark) {
    // "1/" vira "01/", para quem digita a barra.
    if(text.endsWith(mark)) {
      const parts = text.slice(0,-1).split(mark);
      if(parts.length<sizes.length && parts.at(-1)) return parts.map((p,i)=>p.padStart(sizes[i],'0')).join(mark)+mark;
    }
    const digits = text.replace(/\D/g,''), out = [];
    let from = 0;
    for(const size of sizes) {
      if(from<digits.length) out.push(digits.slice(from,from+size));
      from += size;
    }
    return out.join(mark);
  }

  function make(tag, className, attributes={}) {
    const node = document.createElement(tag);
    if(className) node.className = className;
    for(const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
    if(tag==='button') node.type = 'button';
    return node;
  }
  function labelOf(native) {
    const own = native.getAttribute('aria-label');
    if(own) return own;
    const label = native.closest('label')?.cloneNode(true);
    label?.querySelectorAll('small,select,input,textarea,button,svg,.ct,.ct-error').forEach(node=>node.remove());
    return label?.textContent.trim() || '';
  }
  // Toda escrita em .value pelo restante do código atualiza a parte visível.
  function follow(native, sync) {
    for(const key of native.tagName==='SELECT'?['value','selectedIndex']:['value']) {
      const base = Object.getOwnPropertyDescriptor(proto[native.tagName],key);
      Object.defineProperty(native,key,{configurable:true,get(){return base.get.call(this);},set(value){base.set.call(this,value);clearError(native);sync();}});
    }
  }
  function write(native, value) {
    Object.getOwnPropertyDescriptor(proto[native.tagName],'value').set.call(native,value);
  }
  function notify(native) {
    native.dispatchEvent(new Event('input',{bubbles:true}));
    native.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function wrap(native, visible, className) {
    const focused = document.activeElement===native;
    const box = make('span','ct '+className);
    native.before(box);
    box.append(...visible,native);
    native.classList.add('ct-native');
    native.tabIndex = -1;
    native.setAttribute('aria-hidden','true');
    native.ctVisible = visible[0];
    native.addEventListener('focus',()=>visible[0].focus());
    if(focused) visible[0].focus({preventScroll:true});
    return box;
  }

  // Painel flutuante, único por vez, também dentro de janelas modais.
  function show(anchor, panel, trigger) {
    close();
    const host = anchor.closest('dialog') || document.body;
    panel.classList.add('ct-pop');
    host.append(panel);
    if(panel.showPopover) {panel.popover='manual';panel.showPopover();}
    open = {anchor,panel,trigger};
    trigger.setAttribute('aria-expanded','true');
    place();
  }
  function place() {
    if(!open) return;
    const {anchor,panel} = open, box = anchor.getBoundingClientRect();
    if(!anchor.isConnected || box.bottom<0 || box.top>innerHeight) return close();
    if(panel.classList.contains('ct-list')) panel.style.minWidth = box.width+'px';
    const height = panel.offsetHeight, below = innerHeight-box.bottom;
    const top = below>=height+14 || below>=box.top ? box.bottom+6 : box.top-height-6;
    const left = panel.offsetWidth>box.width && (box.left+box.right)/2>innerWidth/2 ? box.right-panel.offsetWidth : box.left;
    panel.style.top = Math.max(8,Math.min(top,innerHeight-height-8))+'px';
    panel.style.left = Math.max(8,Math.min(left,innerWidth-panel.offsetWidth-8))+'px';
  }
  function close(refocus=false) {
    if(!open) return;
    const {panel,trigger} = open;
    open = null;
    panel.remove();
    trigger.setAttribute('aria-expanded','false');
    trigger.removeAttribute('aria-activedescendant');
    trigger.removeAttribute('aria-controls');
    if(refocus) trigger.focus({preventScroll:true});
  }

  function enhanceSelect(native) {
    const button = make('button','ct-select',{role:'combobox','aria-haspopup':'listbox','aria-expanded':'false','aria-label':labelOf(native)});
    const text = make('span');
    button.append(text);
    button.insertAdjacentHTML('beforeend',icon('down',16));
    const sync = () => {text.textContent=native.selectedOptions[0]?.textContent || 'Selecione';};
    const box = wrap(native,[button],'ct-choice'+(native.classList.contains('av-model')?' ct-model':''));
    let active = -1, typed = '', typedAt = 0;
    const isOpen = () => open?.trigger===button;
    function mark(index) {
      const items = open.panel.children;
      items[active]?.classList.remove('active');
      active = Math.max(0,Math.min(items.length-1,index));
      items[active].classList.add('active');
      items[active].scrollIntoView({block:'nearest'});
      button.setAttribute('aria-activedescendant',items[active].id);
    }
    function expand() {
      const id = 'ct-'+(++serial), list = make('div','ct-list',{role:'listbox',id,'aria-label':labelOf(native)});
      Array.from(native.options).forEach((option,i)=>{
        const item = make('div','ct-option',{role:'option',id:id+'-'+i,'aria-selected':String(option.selected)});
        item.append(option.textContent);
        item.insertAdjacentHTML('beforeend',icon('check',16));
        item.onpointermove = () => {if(active!==i) mark(i);};
        item.onclick = () => choose(i);
        list.append(item);
      });
      // O foco fica no botão; a opção ativa é anunciada por aria-activedescendant.
      list.onpointerdown = e => {if(e.pointerType==='mouse') e.preventDefault();};
      show(box,list,button);
      button.setAttribute('aria-controls',id);
      active = -1;
      mark(native.selectedIndex);
    }
    function choose(index) {
      const changed = native.selectedIndex!==index;
      close(true);
      if(!changed) return;
      native.selectedIndex = index;
      notify(native);
    }
    button.onclick = () => isOpen() ? close() : expand();
    button.onkeydown = e => {
      if(e.ctrlKey || e.metaKey) return;
      const moves = {ArrowDown:active+1,ArrowUp:active-1,Home:0,End:native.options.length-1,PageDown:active+8,PageUp:active-8};
      if(e.key==='Tab') return close();
      if(e.key==='Enter' || e.key===' ' && Date.now()-typedAt>700) {
        e.preventDefault();
        return isOpen() ? choose(active) : expand();
      }
      if(Object.hasOwn(moves,e.key)) {
        e.preventDefault();
        return isOpen() ? mark(moves[e.key]) : expand();
      }
      if(e.key.length!==1) return;
      e.preventDefault();
      typed = Date.now()-typedAt>700 ? e.key : typed+e.key;
      typedAt = Date.now();
      if(!isOpen()) expand();
      const plain = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      const found = Array.from(native.options).findIndex(option=>plain(option.textContent.trim()).startsWith(plain(typed)));
      if(found>=0) mark(found);
    };
    follow(native,sync);
    sync();
    return sync;
  }

  // Campo de texto que alimenta um campo nativo de data, hora ou número.
  function textField(native, {parse,format,message,className,extra=[],masked}) {
    const input = make('input','',{type:'text',autocomplete:native.getAttribute('autocomplete')||'off'});
    for(const key of ['placeholder','aria-describedby']) if(native.hasAttribute(key)) input.setAttribute(key,native.getAttribute(key));
    const name = labelOf(native);
    if(name) input.setAttribute('aria-label',name);
    if(native.required) input.setAttribute('aria-required','true');
    const box = wrap(native,[input,...extra],className);
    const sync = () => {native.setCustomValidity('');input.value=format(native.value);};
    function read() {
      const value = parse(input.value), before = native.value;
      write(native,value ?? '');
      native.setCustomValidity(value===null ? message : '');
      if(native.value!==before) notify(native);
      else native.dispatchEvent(new Event('input',{bubbles:true}));
    }
    // Só o campo original avisa o formulário; sem isso, cada edição contaria duas vezes.
    input.addEventListener('input',e=>{
      e.stopPropagation();
      if(masked && input.selectionStart===input.value.length && !e.inputType?.startsWith('delete') && !/^\d{4}-/.test(input.value)) input.value = masked(input.value);
      read();
    });
    input.addEventListener('change',e=>e.stopPropagation());
    input.addEventListener('blur',()=>{if(native.value) input.value=format(native.value);});
    follow(native,sync);
    sync();
    return {input,box,sync,set(value){write(native,value);sync();clearError(native);notify(native);}};
  }

  function enhanceNumber(native) {
    const whole = native.step==='1', step = Number(native.dataset.step || 1);
    const steps = make('span','ct-steps',{'aria-hidden':'true'});
    const buttons = [['up',1],['down',-1]].map(([name,direction])=>{
      const button = make('button','',{tabindex:'-1'});
      button.innerHTML = icon(name,14);
      button.onclick = () => move(direction);
      steps.append(button);
      return button;
    });
    const field = textField(native,{className:'ct-number',extra:[steps],message:'Digite só números.',
      parse:text=>parseNumber(text,whole),format:value=>value.replace('.',',')});
    field.input.inputMode = whole ? 'numeric' : 'decimal';
    function move(direction) {
      const min = native.min===''?-Infinity:Number(native.min), max = native.max===''?Infinity:Number(native.max);
      const now = native.value==='' ? 0 : Number(native.value);
      const raw = direction>0 ? Math.floor(now/step+1e-9)+1 : Math.ceil(now/step-1e-9)-1;
      field.set(String(Math.max(min,Math.min(max,Math.round(raw*step*100)/100))));
    }
    buttons.forEach(button=>button.addEventListener('pointerdown',e=>e.preventDefault()));
    field.input.onkeydown = e => {
      if(e.key!=='ArrowUp' && e.key!=='ArrowDown') return;
      e.preventDefault();
      move(e.key==='ArrowUp'?1:-1);
    };
    return field.sync;
  }

  function trapKeys(panel, onArrow) {
    panel.addEventListener('keydown',e=>{
      if(e.key==='Tab') {
        const stops = Array.from(panel.querySelectorAll('button:not(:disabled):not([tabindex="-1"])'));
        const next = stops.indexOf(document.activeElement)+(e.shiftKey?-1:1);
        e.preventDefault();
        stops[(next+stops.length)%stops.length].focus();
      } else if(onArrow(e.key)) e.preventDefault();
    });
  }

  function calendar(native, box, trigger, pick) {
    const today = isoDate(new Date());
    const min = native.min || '0001-01-01', max = native.max || isoOf(new Date().getFullYear()+10,12,31);
    const clamp = iso => iso<min ? min : iso>max ? max : iso;
    const birthday = native.getAttribute('autocomplete')==='bday';
    let cursor = clamp(native.value || (birthday ? isoOf(new Date().getFullYear()-30,1,1) : today));
    let view = birthday && !native.value ? 'years' : 'days';
    const panel = make('div','ct-calendar',{role:'dialog','aria-label':'Escolher data'});
    const at = () => cursor.split('-').map(Number);
    function shiftDays(amount) {const d=dateOf(cursor);d.setDate(d.getDate()+amount);return clamp(isoDate(d));}
    function shiftMonths(amount) {
      const [y,m,d] = at(), first = new Date(2000,m-1+amount,1,12);
      first.setFullYear(y+Math.floor((m-1+amount)/12));
      const last = new Date(first);last.setMonth(last.getMonth()+1,0);
      return clamp(isoOf(first.getFullYear(),first.getMonth()+1,Math.min(d,last.getDate())));
    }
    function cell(label, {name,selected,current,disabled,focus,action}) {
      const button = make('button','ct-cell',{'aria-label':name||label,tabindex:focus?'0':'-1'});
      button.textContent = label;
      if(selected) button.setAttribute('aria-pressed','true');
      if(current) button.setAttribute('aria-current','date');
      button.disabled = !!disabled;
      button.onclick = action;
      return button;
    }
    function draw(focus=true) {
      const [y,m,d] = at(), [vy,vm] = native.value ? native.value.split('-').map(Number) : [];
      const head = make('div','ct-head'), grid = make('div','ct-grid ct-'+view);
      const title = make('button','ct-title',{'aria-live':'polite'});
      title.innerHTML = '<span></span>'+icon(view==='days'?'down':'left',15);
      title.firstChild.textContent = view==='days' ? monthName(m-1,'long')+' de '+y : view==='months' ? String(y) : 'Escolha o ano';
      title.setAttribute('aria-label',view==='days' ? title.textContent+', escolher mês e ano' : view==='months' ? y+', escolher outro ano' : 'Voltar aos dias');
      title.onclick = () => {view=view==='years'?'days':'years';draw();};
      head.append(title);
      if(view==='days') {
        for(const [name,amount,label] of [['left',-1,'Mês anterior'],['right',1,'Próximo mês']]) {
          const nav = make('button','ct-nav',{'aria-label':label});
          nav.innerHTML = icon(name);
          nav.disabled = amount<0 ? isoOf(y,m,1)<=min : isoOf(y,m,31)>=max;
          nav.onclick = () => {
            cursor=shiftMonths(amount);draw(false);
            const again=panel.querySelector('[aria-label="'+label+'"]');
            (again.disabled ? panel.querySelector('.ct-title') : again).focus();
          };
          head.append(nav);
        }
        for(const day of ['D','S','T','Q','Q','S','S']) {const s=make('small','',{'aria-hidden':'true'});s.textContent=day;grid.append(s);}
        const start = dateOf(isoOf(y,m,1)).getDay(), end = new Date(Date.UTC(2000,m,0)).getUTCDate();
        const last = m===2 ? (y%4===0&&(y%100!==0||y%400===0)?29:28) : end;
        for(let day=1;day<=last;day++) {
          const iso = isoOf(y,m,day);
          const button = cell(String(day),{name:long(iso),selected:iso===native.value,current:iso===today,focus:day===d,disabled:iso<min||iso>max,action:()=>{close(true);pick(iso);}});
          if(day===1) button.style.gridColumnStart = String(start+1);
          grid.append(button);
        }
      } else if(view==='months') {
        for(let month=1;month<=12;month++) grid.append(cell(monthName(month-1,'short'),{name:monthName(month-1,'long')+' de '+y,selected:y===vy&&month===vm,focus:month===m,
          disabled:isoOf(y,month,31)<min||isoOf(y,month,1)>max,action:()=>{cursor=shiftMonths(month-m);view='days';draw();}}));
      } else {
        const lastYear = Number(max.slice(0,4)), firstYear = Math.max(Number(min.slice(0,4)),lastYear-130);
        for(let year=firstYear;year<=lastYear;year++) grid.append(cell(String(year),{selected:year===vy,focus:year===Math.max(firstYear,y),action:()=>{cursor=shiftMonths((year-y)*12);view='months';draw();}}));
      }
      panel.replaceChildren(head,grid);
      if(view==='days' && today>=min && today<=max && !birthday) {
        const now = make('button','ct-today');
        now.textContent = 'Hoje';
        now.onclick = () => {close(true);pick(today);};
        panel.append(now);
      }
      const target = grid.querySelector('[tabindex="0"]');
      if(view==='years') grid.scrollTop = target.offsetTop-grid.clientHeight/2+20;
      if(focus) target.focus({preventScroll:true});
      place();
    }
    trapKeys(panel,key=>{
      if(!document.activeElement.classList.contains('ct-cell')) return false;
      if(view==='days') {
        const weekday = dateOf(cursor).getDay();
        const moves = {ArrowLeft:()=>shiftDays(-1),ArrowRight:()=>shiftDays(1),ArrowUp:()=>shiftDays(-7),ArrowDown:()=>shiftDays(7),
          Home:()=>shiftDays(-weekday),End:()=>shiftDays(6-weekday),PageUp:()=>shiftMonths(-1),PageDown:()=>shiftMonths(1)};
        if(!Object.hasOwn(moves,key)) return false;
        cursor = moves[key]();
        draw();
        return true;
      }
      const row = view==='months'?3:4, step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-row,ArrowDown:row}[key];
      if(!step) return false;
      const cells = Array.from(panel.querySelectorAll('.ct-cell:not(:disabled)'));
      const next = cells[cells.indexOf(document.activeElement)+step];
      if(next) {document.activeElement.tabIndex=-1;next.tabIndex=0;next.focus();}
      return true;
    });
    show(box,panel,trigger);
    draw();
  }

  function enhanceDate(native) {
    const cover = native.closest('.date-picker');
    const trigger = make('button',cover?'ct-cover':'ct-open',{'aria-haspopup':'dialog','aria-expanded':'false'});
    const toggle = (box,pick) => {trigger.onclick=()=>open?.trigger===trigger ? close() : calendar(native,box,trigger,pick);};
    if(cover) {
      const sync = () => trigger.setAttribute('aria-label',labelOf(native)+': '+showDate(native.value));
      wrap(native,[trigger],'ct-over');
      toggle(cover,iso=>{if(iso===native.value)return;native.value=iso;notify(native);});
      follow(native,sync);
      sync();
      return sync;
    }
    trigger.innerHTML = icon('calendar',20);
    trigger.setAttribute('aria-label','Abrir calendário');
    const field = textField(native,{className:'ct-date',extra:[trigger],parse:parseDate,format:showDate,message:'Use uma data válida, como 25/03/1990.',masked:text=>mask(text,[2,2,4],'/')});
    field.input.inputMode = 'numeric';
    field.input.placeholder = 'dd/mm/aaaa';
    toggle(field.box,field.set);
    return field.sync;
  }

  function enhanceTime(native) {
    const trigger = make('button','ct-open',{'aria-haspopup':'dialog','aria-expanded':'false','aria-label':'Escolher horário'});
    trigger.innerHTML = icon('clock',20);
    const field = textField(native,{className:'ct-date',extra:[trigger],parse:parseTime,format:value=>value.slice(0,5),message:'Use um horário válido, como 08:30.',masked:text=>mask(text,[2,2],':')});
    field.input.inputMode = 'numeric';
    field.input.placeholder = 'hh:mm';
    trigger.onclick = () => {
      if(open?.trigger===trigger) return close();
      const panel = make('div','ct-clock',{role:'dialog','aria-label':'Escolher horário'});
      let [hour,minute] = (native.value || '08:00').split(':');
      const columns = [['Hora',Array.from({length:24},(_,i)=>two(i))],['Minuto',Array.from({length:12},(_,i)=>two(i*5))]].map(([label,values],side)=>{
        const column = make('div','ct-column',{role:'group','aria-label':label}), title = make('small');
        title.textContent = label;
        const list = make('div');
        const now = side ? two(Math.floor(Number(minute)/5)*5) : hour;
        for(const value of values) {
          const button = make('button','ct-cell',{'aria-label':label+' '+value,tabindex:value===now?'0':'-1'});
          button.textContent = value;
          if(native.value && value===(side?minute:hour)) button.setAttribute('aria-pressed','true');
          button.onclick = () => {
            list.querySelector('[aria-pressed]')?.removeAttribute('aria-pressed');
            button.setAttribute('aria-pressed','true');
            if(side) minute=value; else hour=value;
            field.set(hour+':'+minute);
            if(side) close(true); else columns[1].querySelector('[tabindex="0"]').focus();
          };
          list.append(button);
        }
        column.append(title,list);
        return column;
      });
      panel.append(...columns);
      trapKeys(panel,key=>{
        const now = document.activeElement, side = columns.findIndex(column=>column.contains(now));
        let next;
        if(key==='ArrowUp') next=now.previousElementSibling;
        else if(key==='ArrowDown') next=now.nextElementSibling;
        else if(key==='ArrowLeft' || key==='ArrowRight') next=columns[1-side].querySelector('[tabindex="0"]');
        else return false;
        if(!next) return true;
        if(columns[side].contains(next)) {now.tabIndex=-1;next.tabIndex=0;}
        next.focus();
        return true;
      });
      show(field.box,panel,trigger);
      for(const column of columns) {const target=column.querySelector('[tabindex="0"]');target.parentNode.scrollTop=target.offsetTop-70;}
      columns[0].querySelector('[tabindex="0"]').focus({preventScroll:true});
    };
    return field.sync;
  }

  // Mensagens de preenchimento no lugar dos balões do navegador.
  function explain(control) {
    const v = control.validity, type = control.type, date = type==='date';
    const show = value => date ? showDate(value) : Number(value).toLocaleString('pt-BR');
    if(v.customError) return control.validationMessage;
    if(v.valueMissing) return type==='radio' || control.tagName==='SELECT' ? 'Escolha uma opção.' : date ? 'Informe a data.' : type==='time' ? 'Informe o horário.' : 'Preencha este campo.';
    if(v.rangeUnderflow) return date ? 'Use uma data a partir de '+show(control.min)+'.' : 'O mínimo é '+show(control.min)+'.';
    if(v.rangeOverflow) return date ? 'Use uma data até '+show(control.max)+'.' : 'O máximo é '+show(control.max)+'.';
    if(v.stepMismatch) return 'Use um número inteiro.';
    if(v.tooShort) return 'Use pelo menos '+control.minLength+' caracteres.';
    return control.validationMessage;
  }
  const errorHost = control => control.type==='radio' ? control.closest('fieldset') : control.closest('label,.auth-field') || control.parentElement;
  function clearError(control) {
    const note = errorHost(control)?.querySelector('.ct-error');
    if(!note) return;
    const visible = control.ctVisible || control, others = (visible.getAttribute('aria-describedby')||'').split(' ').filter(id=>id && id!==note.id);
    note.remove();
    visible.removeAttribute('aria-invalid');
    if(others.length) visible.setAttribute('aria-describedby',others.join(' ')); else visible.removeAttribute('aria-describedby');
  }
  let firstInvalid = null;
  document.addEventListener('invalid',e=>{
    const control = e.target, host = errorHost(control);
    if(!host) return;
    e.preventDefault();
    if(!firstInvalid) {
      firstInvalid = control.ctVisible || control;
      const target = firstInvalid;
      // Os avisos chegam um a um; o foco vai para o primeiro campo.
      setTimeout(()=>{firstInvalid=null;target.focus();});
    }
    clearError(control);
    const visible = control.ctVisible || control, note = make('span','ct-error',{id:'ct-'+(++serial)});
    note.textContent = explain(control);
    host.append(note);
    visible.setAttribute('aria-invalid','true');
    visible.setAttribute('aria-describedby',[visible.getAttribute('aria-describedby'),note.id].filter(Boolean).join(' '));
  },true);
  for(const type of ['input','change']) document.addEventListener(type,e=>{if(e.target.validity) clearError(e.target);});
  document.addEventListener('reset',e=>setTimeout(()=>e.target.querySelectorAll('.ct-native').forEach(native=>native.ctSync())));
  document.addEventListener('pointerdown',e=>{if(open && !open.panel.contains(e.target) && !open.anchor.contains(e.target)) close();},true);
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape' || !open) return;
    e.preventDefault();e.stopPropagation();
    close(true);
  },true);
  addEventListener('resize',place);
  addEventListener('hashchange',()=>close());
  document.addEventListener('scroll',e=>{if(open && !open.panel.contains(e.target)) place();},true);

  const kinds = {date:enhanceDate,time:enhanceTime,number:enhanceNumber};
  function enhance() {
    document.querySelectorAll('select:not(.ct-native),input:is([type=date],[type=time],[type=number]):not(.ct-native)').forEach(native=>{
      native.ctSync = (native.tagName==='SELECT' ? enhanceSelect : kinds[native.type])(native);
    });
    if(open && !open.anchor.isConnected) close();
  }
  new MutationObserver(enhance).observe(document.documentElement,{childList:true,subtree:true});
  enhance();
  window.EloControls = Object.freeze({parseDate,parseTime,parseNumber,mask});
})();
