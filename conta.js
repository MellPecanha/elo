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
    } catch { throw new Error('Não foi possível conectar ao Elo. Verifique se o servidor está aberto e tente novamente.'); }
    if(expected!==version) throw new Error('A sessão mudou. Abra o registro novamente.');
    if(!response.ok) {
      const details=await response.json().catch(()=>({}));
      const reviewRoute=path==='/exam-review' || /^\/files\/[^/]+\/(?:accept|review)$/.test(path);
      const oldReviewServer=reviewRoute && response.status===404 && details.error==='Recurso não encontrado.';
      const error=new Error(oldReviewServer
        ? 'Esta versão do servidor não oferece essa ação. Abra “Abrir Elo.command” na pasta do projeto e continue na aba que ele abrir. Seu arquivo continua no prontuário.'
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
  function showAuth(register=false, message='') {
    authHeader();
    const main=document.querySelector('#main');
    main.innerHTML=`<section class="auth-shell"><div class="auth-art"><div class="auth-orbits" aria-hidden="true"><i></i><i></i><i></i><b></b></div><div class="auth-caption"><span>Prontuário pessoal</span><h2>Sua história de saúde</h2><p>Exames, cirurgias, medicamentos e anotações, organizados por data.</p></div></div><div class="auth-content"><div class="auth-form-wrap"><h1>${register?'Criar conta':'Entrar no Elo'}</h1><p class="auth-intro">${register?'Cadastre seu CPF e escolha uma senha para acessar seu prontuário.':'Use seu CPF e sua senha para acessar seus registros.'}</p>
      <form class="auth-form">${register?'<label>Nome completo do paciente<input required autocomplete="name" name="name" maxlength="60"></label>':''}
      <label>CPF<input required inputmode="numeric" autocomplete="username" name="cpf" maxlength="14" placeholder="000.000.000-00"></label>
      <label>Senha<input required type="password" name="password" autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="10"':''} maxlength="128"></label>
      ${register?'<small>Use pelo menos 10 caracteres.</small>':''}
      <p class="auth-message" role="status" aria-live="polite"></p><button class="primary" type="submit">${register?'Criar conta':'Entrar'}</button>
      ${register?'':'<button class="secondary" type="button" data-test-login>Preencher login de teste</button>'}</form>
      ${register?'':'<details class="auth-demo-files" hidden><summary>Baixar laudos fictícios para o teste</summary><ul><li><a download href="/demo/01-titular-divergente.txt">Laudo de outro titular (.txt)</a></li><li><a download href="/demo/02-hemograma-lia.txt">Hemograma de Lia (.txt)</a></li></ul></details>'}
      <p class="auth-switch">${register?'Já tem uma conta?':'Primeiro acesso?'} <button type="button">${register?'Entrar':'Criar conta'}</button></p></div></div></section>`;
    const form=main.querySelector('form'), status=form.querySelector('.auth-message');
    status.textContent=message;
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
      setBusy(true);status.textContent='Preparando conta de teste…';
      try {
        const credentials=await prepareTestLogin();
        if(!form.isConnected) return;
        form.elements.cpf.value=credentials.cpf;
        form.elements.password.value=credentials.password;
        main.querySelector('h1').textContent='Experimentar o Elo';
        main.querySelector('.auth-intro').textContent='A conta fictícia está pronta. Selecione Entrar para explorar o prontuário de exemplo.';
        main.querySelector('.auth-demo-files').hidden=false;
        status.textContent='Dados de teste preenchidos. Clique em Entrar.';
      }catch(error){status.textContent=error.message;}
      finally{setBusy(false);}
      if(form.isConnected && testCredentials) btn.focus();
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(form.dataset.busy) return;
      const payload=Object.fromEntries(new FormData(form));
      setBusy(true);status.textContent=register?'Criando conta…':'Abrindo conta…';
      try {
        const data=await request(register?'/register':'/login',{method:'POST',body:payload},false);
        if(!form.isConnected) return;
        channel?.postMessage('change');
        enter(data);
      }catch(error){status.textContent=error.message;}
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
