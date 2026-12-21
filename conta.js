(() => {
  'use strict';
  const online = location.protocol === 'http:' || location.protocol === 'https:';
  let user = null, version = 0, hooks, channel, sessionCheck, checking = false;
  let testCredentials = null;
  const appName = 'Elo · Área do paciente';
  function blank(name) {
    return {profile:{name, goalSteps:8000, goalSleep:8, goalWater:2, demo:false}, records:[], reminders:[], completed:{}};
  }
  function lock(message) {
    ++version;
    user = null;
    window.CareData.clearAccount();
    window.EloChat?.reset();
    hooks.locked();
    showAuth(false,message);
  }
  async function request(path, options={}, secure=true, binary=false) {
    const expected = version;
    if(secure && !user) throw new Error('Entre para acessar seu prontuário.');
    const headers = {Accept:binary?'application/octet-stream':'application/json'};
    if(secure) headers['X-Elo-User']=user.id;
    else if(options.sessionOwner) headers['X-Elo-User']=options.sessionOwner;
    if(options.revision!==undefined) headers['If-Match']=String(options.revision);
    if(options.body!==undefined) headers['Content-Type']='application/json';
    let response;
    try {
      response=await fetch('/api'+path,{method:options.method||'GET',headers,credentials:'same-origin',
        cache:'no-store',body:options.body===undefined?undefined:JSON.stringify(options.body)});
    } catch { throw new Error('Não foi possível conectar ao Elo. Tente novamente em instantes.'); }
    if(expected!==version) throw new Error('A sessão mudou. Abra o registro novamente.');
    if(!response.ok) {
      const details=await response.json().catch(()=>({}));
      const reviewRoute=path==='/exam-review' || /^\/files\/[^/]+\/(?:accept|review)$/.test(path);
      const oldReviewServer=reviewRoute && response.status===404 && details.error==='Recurso não encontrado.';
      const error=new Error(oldReviewServer
        ? 'Esta ação está indisponível. Seu arquivo continua no prontuário.'
        : details.error||'Não foi possível concluir a operação.');
      error.status=response.status;
      if(secure && (response.status===401 || response.status===403)) lock('A sessão mudou ou expirou. Entre novamente.');
      throw error;
    }
    const result = await (binary?response.blob():response.json());
    if(expected!==version) throw new Error('A sessão mudou. Abra o registro novamente.');
    return result;
  }
  async function saveHabits(next) {
    try {
      const result=await request('/habits',{method:'PUT',body:{habits:next,revision:sessionCheck}});
      sessionCheck=result.revision;
    } catch(error) {
      if(error.status===409 && user) {
        await verify();
        throw new Error('Houve uma alteração em outra aba. Confira os valores atualizados e salve novamente.');
      }
      throw error;
    }
  }
  function sync(session) {
    sessionCheck=session.revision;
    window.CareData.bindAccount(session.habits||blank(session.user.name),saveHabits);
  }
  function enter(session) {
    ++version;
    user=session.user;
    sync(session);
    document.body.classList.remove('auth-page');
    hooks.ready();
  }
  async function verify() {
    if(!user || checking) return;
    checking=true;
    try {
      const session=await request('/session',{},false);
      if(session.user.id!==user?.id) lock('Outra conta foi aberta neste navegador. Entre novamente.');
      else if(session.revision>sessionCheck) {
        sync(session);
        if(!document.querySelector('dialog[open]') && !document.activeElement?.closest('form')) hooks.ready();
      }
    } catch(e) { if(e.status===401 && user) lock('Sua sessão expirou. Entre novamente.'); }
    finally { checking=false; }
  }
  async function logout() {
    try {
      await request('/logout',{method:'POST',body:{}});
      channel?.postMessage('change');
      history.replaceState(null,'',location.pathname+location.search);
      lock('Você saiu da conta.');
    }catch(error){if(user)window.CareUI.toast(error.message);}
  }
  function newTestCpf() {
    const digits=Array.from(crypto.getRandomValues(new Uint8Array(9)), byte=>byte%10);
    if(digits.every(n=>n===digits[0])) digits[8]=(digits[8]+1)%10;
    for(let weight=10;weight<=11;weight++) {
      const sum=digits.reduce((total,n,i)=>total+n*(weight-i),0);
      digits.push((sum*10%11)%10);
    }
    return digits.join('').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  }
  async function prepareTestLogin() {
    if(testCredentials) return testCredentials;
    const password=Array.from(crypto.getRandomValues(new Uint8Array(18)),
      byte=>byte.toString(16).padStart(2,'0')).join('');
    for(let attempt=0;attempt<3;attempt++) {
      const cpf=newTestCpf();
      let result;
      try {
        result=await request('/register',{method:'POST',body:{name:'Lia Nunes Prado',cpf,password,session:false,demoData:true}},false);
      } catch(error) {
        if(error.status===409 && attempt<2) continue;
        throw error;
      }
      // Earlier local servers started a session automatically after registration.
      if(result.user?.id) await request('/logout',{method:'POST',body:{},sessionOwner:result.user.id},false);
      testCredentials={cpf,password};
      return testCredentials;
    }
  }
  function authHeader() {
    document.body.classList.add('auth-page');
    document.title=appName;
    const brand=document.querySelector('.brand');
    brand.href='/';
    brand.setAttribute('aria-label','Elo, página inicial');
    document.querySelector('#nav').replaceChildren();
    const about=document.createElement('a');
    about.href='/';
    about.textContent='Conheça o Elo';
    document.querySelector('#account').replaceChildren(about);
  }
  function showDemoChoice(sessionOwner, startDemo) {
    authHeader();
    const main=document.querySelector('#main');
    main.innerHTML=`<section class="demo-choice auth-content">
      <h1>Já existe uma conta aberta neste navegador</h1>
      <p class="auth-intro">Para experimentar o Elo com dados fictícios, saia da conta atual.</p>
      <div class="auth-form"><a class="primary" href="/app">Continuar na minha conta</a>
      <button class="secondary" type="button">Sair e preparar login de teste</button>
      <p class="auth-message" role="status"></p></div></section>`;
    const button=main.querySelector('button');
    button.onclick=async ()=>{
      button.disabled=true;
      try {
        await request('/logout',{method:'POST',body:{},sessionOwner},false);
        channel?.postMessage('change');
      } catch(error) {
        if(error.status!==401) {
          main.querySelector('[role=status]').textContent=error.status===403
            ? 'A conta ativa mudou. Atualize a página e escolha como continuar.' : error.message;
          button.disabled=false;
          return;
        }
      }
      startDemo();
    };
  }
  function formatCpf(value) {
    const digits=value.replace(/\D/g,'').slice(0,11);
    return digits.replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3}\.\d{3})(\d)/,'$1.$2').replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/,'$1-$2');
  }
  function maskCpf(input) {
    // Mantém o cursor junto do mesmo dígito ao corrigir o meio do número.
    const before=input.value.slice(0,input.selectionStart).replace(/\D/g,'').length;
    const value=formatCpf(input.value);
    if(value===input.value) return;
    input.value=value;
    if(document.activeElement!==input) return;
    let position=0;
    for(let seen=0;position<value.length && seen<before;position++) if(/\d/.test(value[position])) seen++;
    input.setSelectionRange(position,position);
  }
  function showAuth(register=false, message='') {
    authHeader();
    const main=document.querySelector('#main');
    const settled=!!main.querySelector('.auth-shell');
    main.innerHTML=`<section class="auth-shell${settled?' settled':''}"><div class="auth-art">
      <svg class="auth-rings" viewBox="0 0 48 48" fill="none" aria-hidden="true"><ellipse pathLength="1" cx="24" cy="24" rx="7" ry="15" transform="rotate(-43 24 24)"/><ellipse pathLength="1" cx="24" cy="24" rx="7" ry="15" transform="rotate(43 24 24)"/></svg>
      <div class="auth-caption"><h2>Sua história de saúde, em ordem</h2><p>Exames, cirurgias, medicamentos e consultas em um só lugar.</p></div>
      <div class="auth-timeline" aria-hidden="true"><ul>
        <li><i><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M12 10v.01M10 12v.01M14 12v.01M12 14v.01"/></svg></i><div><strong>Artroscopia de joelho</strong><span>Hospital Mirante</span><em>Concluída</em></div><time><b>25</b>jan</time></li>
        <li><i><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v14a2 2 0 0 0 4 0V3M10 11h4"/></svg></i><div><strong>Hemograma</strong><span>Hemoglobina 13,8 g/dL</span><em>2 anexos</em></div><time><b>13</b>dez</time></li>
        <li class="next"><i><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/></svg></i><div><strong>Consulta de retorno</strong><span>Clínica Jardim, às 14h30</span><em>Próxima</em></div><time><b>2</b>jan</time></li>
      </ul><small>Registros fictícios</small></div>
      </div><div class="auth-content"><div class="auth-form-wrap"><h1>${register?'Crie sua conta':'Entre no Elo'}</h1><p class="auth-intro">${register?'Leva um minuto. Depois é só guardar seu primeiro registro.':'Seus exames e consultas estão a uma senha de distância.'}</p>
      <form class="auth-form">${register?'<label>Nome completo do paciente<input required autocomplete="name" name="name" maxlength="60"></label>':''}
      <label>CPF<input required inputmode="numeric" autocomplete="username" name="cpf" maxlength="14" placeholder="000.000.000-00"></label>
      <div class="auth-field"><label for="auth-password">Senha</label><div class="auth-password"><input required id="auth-password" type="password" name="password" autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="10" aria-describedby="auth-hint"':''} maxlength="128"><button type="button" aria-label="Mostrar senha" aria-pressed="false">Mostrar</button></div>
      ${register?'<div class="auth-meter" aria-hidden="true"><i></i></div><small id="auth-hint">Use pelo menos 10 caracteres.</small>':''}</div>
      <p class="auth-message" role="status" aria-live="polite"></p><button class="primary" type="submit">${register?'Criar conta':'Entrar'}</button>
      ${register?'':'<p class="auth-or">Só quer conhecer?</p><button class="secondary" type="button" data-test-login>Preencher login de teste</button>'}</form>
      ${register?'':'<details class="auth-demo-files" hidden><summary>Baixar laudos fictícios para o teste</summary><ul><li><a download href="/demo/01-titular-divergente.txt">Laudo de outro titular (.txt)</a></li><li><a download href="/demo/02-hemograma-lia.txt">Hemograma de Lia (.txt)</a></li></ul></details>'}
      <p class="auth-switch">${register?'Já tem uma conta?':'Primeiro acesso?'} <button type="button">${register?'Entrar':'Criar conta'}</button></p></div></div></section>`;
    const form=main.querySelector('form'), status=form.querySelector('.auth-message');
    function say(text, failed=false) {
      status.textContent=text;
      status.classList.toggle('failed',failed);
    }
    say(message);
    const cpf=form.elements.cpf, password=form.elements.password;
    cpf.oninput=()=>maskCpf(cpf);
    const reveal=form.querySelector('.auth-password button');
    reveal.onclick=()=>{
      const visible=password.type==='password';
      password.type=visible?'text':'password';
      reveal.textContent=visible?'Ocultar':'Mostrar';
      reveal.setAttribute('aria-label',visible?'Ocultar senha':'Mostrar senha');
      reveal.setAttribute('aria-pressed',String(visible));
    };
    if(register) password.oninput=()=>{
      const meter=form.querySelector('.auth-meter');
      meter.firstChild.style.width=Math.min(100,password.value.length*10)+'%';
      meter.classList.toggle('complete',password.value.length>=10);
    };
    const modeSwitch=main.querySelector('.auth-switch button');
    modeSwitch.onclick=()=>{showAuth(!register);main.querySelector('input').focus();};
    const btn=form.querySelector('[type=submit]');
    const fill=form.querySelector('[data-test-login]');
    function setBusy(busy) {
      if(busy) form.dataset.busy='true'; else delete form.dataset.busy;
      btn.disabled=busy;modeSwitch.disabled=busy;
      if(fill) fill.disabled=busy;
    }
    if(fill) fill.onclick=async ()=>{
      if(form.dataset.busy) return;
      setBusy(true);say('Preparando conta de teste…');
      try {
        const credentials=await prepareTestLogin();
        if(!form.isConnected) return;
        cpf.value=credentials.cpf;
        password.value=credentials.password;
        form.classList.add('filled');
        main.querySelector('h1').textContent='Experimentar o Elo';
        main.querySelector('.auth-intro').textContent='A conta fictícia está pronta. Selecione Entrar para explorar o prontuário de exemplo.';
        main.querySelector('.auth-demo-files').hidden=false;
        say('Dados de teste preenchidos. Clique em Entrar.');
      }catch(error){say(error.message,true);}
      finally{setBusy(false);}
      if(form.isConnected && testCredentials) btn.focus();
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(form.dataset.busy) return;
      const payload=Object.fromEntries(new FormData(form));
      setBusy(true);say(register?'Criando conta…':'Abrindo conta…');
      try {
        const data=await request(register?'/register':'/login',{method:'POST',body:payload},false);
        if(!form.isConnected) return;
        channel?.postMessage('change');
        enter(data);
        main.classList.add('entered');
        main.addEventListener('animationend',()=>main.classList.remove('entered'),{once:true});
      }catch(error){say(error.message,true);}
      finally{setBusy(false);}
    };
  }
  async function init(callbacks) {
    hooks=callbacks;
    if(!online) {hooks.ready();return;}
    document.body.classList.add('auth-page');
    document.querySelector('#main').textContent='Abrindo o Elo…';
    if(window.BroadcastChannel) {
      channel=new BroadcastChannel('elo-account-v2');
      channel.onmessage=()=>{if(user)lock('A conta mudou em outra aba. Entre novamente.');};
    }
    window.addEventListener('focus',verify);
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)verify();});
    setInterval(verify,60000);
    const entryUrl=new URL(location.href);
    const wantsDemo=entryUrl.searchParams.get('demo')==='1';
    function startDemo() {
      entryUrl.searchParams.delete('demo');
      history.replaceState(null,'',entryUrl.pathname+entryUrl.search+entryUrl.hash);
      lock('');
      document.querySelector('[data-test-login]').click();
    }
    try {
      const session=await request('/session',{},false);
      if(wantsDemo) showDemoChoice(session.user.id,startDemo);
      else enter(session);
    } catch(error) {
      if(wantsDemo && error.status===401) startDemo();
      else lock(error.status===401?'':error.message);
    }
  }
  async function download(id,name) {
    const blob=await request('/files/'+encodeURIComponent(id),{},true,true);
    const url=URL.createObjectURL(blob),el=document.createElement('a');
    el.href=url;el.download=name;document.body.append(el);el.click();el.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  window.EloAccount=Object.freeze({init,online,get user(){return user;},api:request,download,logout});
})();
