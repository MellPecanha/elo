(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
  const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const mood = ['', 'Muito baixo', 'Baixo', 'Neutro', 'Bom', 'Muito bom'];
  const shapes = {
    plus:'<path d="M12 5v14M5 12h14"/>', down:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    edit:'<path d="m4 16-1 5 5-1L20 8l-4-4zM13 7l4 4"/>', clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20h4"/>', trash:'<path d="M4 7h16m-11 0V4h6v3M6 7l1 14h10l1-14M10 10v7m4-7v7"/>',
    steps:'<path d="M13 5a2 2 0 1 0 0-.1zM6 13l4-5 4 1 3 4h3m-8-4-2 6 4 3 2 4M10 15l-2 5H4"/>',
    water:'<path d="M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13z"/>', sleep:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z"/>',
    mood:'<circle cx="12" cy="12" r="9"/><path d="M8 14q4 5 8 0m-8-5h.01m7.99 0h.01"/>',
    record:'<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 11h16"/>',
    check:'<path d="m5 12 4 4L19 6"/>', leaf:'<path d="M20 3S6 1 4 12c-1 8 11 11 15-2zM4 21l10-12"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>', person:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-9 16-9 16 0"/>'
  };
  const icon = name => '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (shapes[name] || shapes.leaf) + '</svg>';
  const data = () => window.CareData;
  const ui = () => window.CareUI;
  const displaySleep = value => {
    const minutes = Math.round(value * 60);
    return Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '');
  };
  const dateObject = iso => new Date(iso + 'T12:00:00');
  const empty = (title, detail) => '<div class="rv-empty"><strong>' + title + '</strong><p>' + detail + '</p></div>';
  const rowCount = n => n + (n === 1 ? ' registro' : ' registros');

  function renderReport(section, state) {
    const fields = [
      ['steps','Passos', v => num.format(Math.round(v))],
      ['sleep','Sono', displaySleep],
      ['water','Água', v => num.format(v) + ' L'],
      ['pulse','Pulso', v => num.format(Math.round(v)) + ' bpm']
    ];
    const dayCount = n => n + (n === 1 ? ' dia' : ' dias');
    const select = section.querySelector('select');
    const body = section.querySelector('[data-rv=report-body]');
    function drawReport() {
      const days = Number(select.value);
      const span = (start, end) => state.records.filter(r => r.date >= start && r.date <= end);
      const start = data().dayOffset(1 - days);
      const end = data().today();
      const current = span(start, end);
      const prevStart = data().dayOffset(1 - 2 * days);
      const prevEnd = data().dayOffset(-days);
      const previous = span(prevStart, prevEnd);
      const range = (a,b) => dateFormat.formatRange(dateObject(a), dateObject(b));
      const stats = (rows, key) => {
        const values = rows.map(r => r[key]).filter(Number.isFinite);
        return {count:values.length, avg:values.length ? values.reduce((a,b) => a+b,0) / values.length : null};
      };
      const periodLabel = range(start, end);
      body.innerHTML = `<p class="rv-report-dates">${periodLabel} · ${dayCount(current.length)} com registro</p>`;
      if (!current.length) {
        body.innerHTML += empty('Sem registros no período', 'Adicione um registro para calcular suas médias ou selecione outro período.');
        return;
      }
      const rows = fields.map(([key,label,format]) => {
        const now = stats(current,key);
        const before = stats(previous,key);
        const item = v => v.count ? `<strong>${format(v.avg)}</strong><small>${dayCount(v.count)} com dado</small>` : '<span class="rv-no-value">Sem dado</span>';
        return `<tr><th scope="row">${label}</th><td>${item(now)}</td>${previous.length ? `<td>${item(before)}</td>` : ''}</tr>`;
      }).join('');
      body.innerHTML += `<table class="rv-report-table"><caption class="rv-sr">Médias diárias observadas no período</caption><thead><tr><th scope="col">Indicador</th><th scope="col">Média atual</th>${previous.length ? '<th scope="col">Média anterior</th>' : ''}</tr></thead><tbody>${rows}</tbody></table><p class="rv-report-note">${previous.length ? 'Período anterior · '+range(prevStart,prevEnd)+' · '+dayCount(previous.length)+' com registro.' : 'Sem registros nos '+days+' dias anteriores para comparar.'}</p>`;
    }
    select.onchange = drawReport;
    section.querySelector('[data-rv=print]').onclick = () => window.print();
    drawReport();
  }

  function renderHistory(host, state) {
    let period = 'all', shown = 10;
    const records = [...state.records].sort((a,b) => b.date.localeCompare(a.date));
    const filtered = () => records.filter(record => period === 'all' || record.date >= data().dayOffset(1 - Number(period)));
    host.innerHTML = `<section class="rv-panel rv-report"><header class="rv-panel-head"><div><h2>Relatório periódico</h2><p>Médias dos dias com dados registrados.</p></div><div class="rv-report-actions"><label class="rv-inline"><span class="rv-sr">Período do relatório</span><select><option value="7">Últimos 7 dias</option><option value="28">Últimos 28 dias</option></select></label>${window.EloAccount.online?'<a class="rv-btn" href="#history/compartilhar">Compartilhar histórico</a>':''}<button class="rv-btn" data-rv="print">Imprimir relatório</button></div></header><div class="rv-report-print">Elo · ${escape(state.profile.name)}${state.profile.demo ? ' · Dados de demonstração' : ''}</div><div data-rv="report-body" aria-live="polite"></div></section><section class="rv-panel"><header class="rv-panel-head"><div><h2>Registros diários</h2><p>Passos, sono, hidratação, pulso e humor ao longo do tempo.</p></div><button class="rv-btn rv-primary" data-rv="add">${icon('plus')}Novo registro</button></header>
      <div class="rv-toolbar"><label class="rv-inline">Período <select data-rv="period"><option value="all">Todo o histórico</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option></select></label><button class="rv-btn" data-rv="csv">${icon('down')}Exportar CSV</button></div>
      <div data-rv="list"></div><div class="rv-more"><span class="rv-count" aria-live="polite" data-rv="count"></span><button type="button" class="rv-btn" data-rv="more">Mostrar mais</button></div></section>`;
    renderReport(host.querySelector('.rv-report'), state);
    const list = host.querySelector('[data-rv=list]');
    function draw() {
      const rows = filtered();
      const count = host.querySelector('[data-rv=count]');
      count.textContent = rows.length > shown ? shown + ' de ' + rowCount(rows.length) : rowCount(rows.length);
      host.querySelector('[data-rv=more]').hidden = rows.length <= shown;
      host.querySelector('[data-rv=csv]').disabled = !rows.length;
      if (!rows.length) {
        list.innerHTML = empty('Nenhum registro neste período', 'Escolha outro período ou adicione seu primeiro registro.');
        return;
      }
      list.innerHTML = `<div class="rv-table-wrap"><table class="rv-table"><caption class="rv-sr">Registros diários, ordenados do mais recente ao mais antigo</caption><thead><tr><th scope="col">Data</th><th scope="col">Passos</th><th scope="col">Sono</th><th scope="col">Água</th><th scope="col">Pulso</th><th scope="col">Humor</th><th scope="col"><span class="rv-sr">Ações</span></th></tr></thead><tbody>` + rows.slice(0,shown).map(r => {
        const date = dateObject(r.date);
        const label = dateFormat.format(date);
        return `<tr><th scope="row"><time datetime="${escape(r.date)}">${label}</time><small>${weekdayFormat.format(date)}</small></th><td data-label="Passos">${num.format(r.steps)}</td><td data-label="Sono">${displaySleep(r.sleep)}</td><td data-label="Água">${num.format(r.water)} L</td><td data-label="Pulso">${Number.isFinite(r.pulse) ? num.format(r.pulse) + ' bpm' : 'Sem dado'}</td><td data-label="Humor"><span class="rv-mood">${mood[r.mood]}</span></td><td><button class="rv-icon-btn" data-date="${escape(r.date)}" aria-label="Editar registro de ${label}" title="Editar registro">${icon('edit')}</button></td></tr>`;
      }).join('') + '</tbody></table></div>';
    }
    draw();
    host.querySelector('[data-rv=period]').onchange = e => { period = e.target.value; shown = 10; draw(); };
    host.querySelector('[data-rv=more]').onclick = () => {
      const first = shown; shown += 20; draw();
      list.querySelectorAll('[data-date]')[first]?.focus({preventScroll:true});
    };
    host.querySelector('[data-rv=add]').onclick = () => ui().openRecord();
    list.onclick = e => { const button = e.target.closest('[data-date]'); if (button) ui().openRecord(button.dataset.date); };
    host.querySelector('[data-rv=csv]').onclick = () => {
      const rows = filtered().map(r => [r.date, r.steps, String(r.sleep).replace('.', ','), String(r.water).replace('.', ','), r.pulse ?? '', mood[r.mood]]);
      const lines = [['Data','Passos','Horas de sono','Água (L)','Pulso (bpm)','Humor'], ...rows].map(row => row.join(';'));
      const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\r\n')], { type:'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'elo-registros-' + data().today() + '.csv'; document.body.append(link);
      link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
  }

  function renderPlan(host, state) {
    const missions = data().getMissions(state);
    const suggestions = data().getRecommendations(state);
    const alerts = data().getHabitAlerts(state);
    const alertBlock = alerts.length ? `<section class="rv-panel"><header class="rv-panel-head"><div><h2>Alertas de hábitos</h2></div></header><ul class="rv-items">${alerts.map(a => `<li class="rv-suggestion"><span class="rv-glyph">${icon(a.key)}</span><div><strong>${escape(a.title)}</strong><small>${escape(a.detail)}</small></div></li>`).join('')}</ul></section>` : '';
    const done = missions.filter(m => m.done);
    const points = done.reduce((sum,m) => sum + m.points, 0);
    const earnedByDay = Object.values(state.completed);
    const totalPoints = earnedByDay.reduce((sum,keys) =>
      sum + missions.reduce((points,m) => points + (keys.includes(m.key) ? m.points : 0),0),0);
    const achievements = [
      {title:'Primeiro passo',detail:'Conclua sua primeira missão.',earned:totalPoints > 0},
      {title:'Dia completo',detail:'Conclua todas as missões de um dia.',earned:earnedByDay.some(keys => missions.every(m => keys.includes(m.key)))}
    ];
    const reminders = [...state.reminders].sort((a,b) => a.time.localeCompare(b.time));
    host.innerHTML = `<div class="rv-cols"><div class="rv-stack"><section class="rv-panel">
      <header class="rv-panel-head"><div><h2>Missões de hoje</h2><p>Marque as ações que você já fez.</p></div><span class="rv-points">${points} pts</span></header>
      <div class="rv-progress"><div><strong>${done.length} de ${missions.length}</strong> concluídas</div><progress max="${missions.length || 1}" value="${done.length}" aria-label="Missões concluídas"></progress></div>
      <div class="rv-items">${missions.map((m,i) => `<button class="rv-mission" data-mission="${i}" aria-pressed="${!!m.done}"><span class="rv-tick">${m.done ? icon('check') : ''}</span><span><strong>${escape(m.title)}</strong><small>${escape(m.detail)}</small></span><b>+${m.points} pts</b></button>`).join('')}</div></section>
      ${alertBlock}<section class="rv-panel"><header class="rv-panel-head"><div><h2>Sugestões para você</h2><p>Com base nos seus registros e metas.</p></div></header><ul class="rv-items">${suggestions.map(s => `<li class="rv-suggestion"><span class="rv-glyph">${icon(s.key)}</span><div><strong>${escape(s.title)}</strong><small>${escape(s.detail)}</small></div></li>`).join('')}</ul></section></div>
      <div class="rv-stack"><section class="rv-panel"><header class="rv-panel-head"><div><h2>Conquistas</h2><p>${num.format(totalPoints)} ${totalPoints === 1 ? 'ponto acumulado' : 'pontos acumulados'}</p></div></header><ul class="rv-items rv-awards">${achievements.map(a => `<li class="rv-suggestion"><span class="rv-glyph">${icon(a.earned ? 'check' : 'leaf')}</span><div><strong>${a.title}</strong><small>${a.detail}</small><span class="rv-award-state">${a.earned ? 'Conquistada' : 'Em aberto'}</span></div></li>`).join('')}</ul></section><section class="rv-panel rv-reminders"><header class="rv-panel-head"><div><h2>Lembretes</h2><p>Os avisos aparecem enquanto o Elo está aberto.</p></div></header>
      <div class="rv-items">${reminders.length ? reminders.map((r,i) => `<div class="rv-reminder"><div><span class="rv-time">${icon('clock')}${escape(r.time)}</span><strong>${escape(r.title)}</strong><small>${r.enabled ? 'Ativo' : 'Pausado'}</small></div><button class="rv-switch" role="switch" aria-checked="${!!r.enabled}" aria-label="Lembrete ${escape(r.title)}" data-switch="${i}"><span></span></button><button class="rv-icon-btn" data-delete="${i}" aria-label="Excluir lembrete ${escape(r.title)}" title="Excluir lembrete">${icon('trash')}</button></div>`).join('') : empty('Sem lembretes', 'Adicione um horário para uma ação da sua rotina.')}</div>
      <details class="rv-add"><summary class="rv-btn">${icon('plus')}Adicionar lembrete</summary><form class="rv-form" data-rv="reminder"><label>Nome do lembrete<input name="title" required maxlength="80" placeholder="Ex. Pausa para caminhar"></label><label>Horário<input name="time" type="time" required></label><p class="rv-error" role="alert"></p><button class="rv-btn rv-primary">Salvar lembrete</button></form></details></section></div></div>`;
    const redraw = async (action, selector, msg) => {
      try { await action(); if(!host.isConnected)return; renderPlan(host, data().getState()); host.querySelector(selector)?.focus(); if(msg) ui().toast(msg); }
      catch (e) { ui().toast(e.message); }
    };
    host.querySelectorAll('[data-mission]').forEach(button => button.onclick = () => {
      const i = button.dataset.mission;
      redraw(() => data().toggleMission(missions[i].key, data().today()), '[data-mission="'+i+'"]');
    });
    host.querySelectorAll('[data-switch]').forEach(button => button.onclick = () => {
      const i = button.dataset.switch;
      redraw(() => data().toggleReminder(reminders[i].id), '[data-switch="'+i+'"]');
    });
    host.querySelectorAll('[data-delete]').forEach(button => button.onclick = () => {
      redraw(() => data().deleteReminder(reminders[button.dataset.delete].id), '.rv-add summary', 'Lembrete excluído.');
    });
    host.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const form = e.currentTarget;
      try { await data().addReminder(Object.fromEntries(new FormData(form))); if(!host.isConnected)return; renderPlan(host,data().getState()); host.querySelector('.rv-add summary').focus(); ui().toast('Lembrete adicionado.'); }
      catch(error) { form.querySelector('.rv-error').textContent = error.message; }
    };
  }
  function renderProfile(host, state) {
    const p = state.profile, person = window.EloAccount?.user;
    host.innerHTML = `<div class="rv-cols"><section class="rv-panel"><header class="rv-panel-head"><div><h2>Seu perfil</h2><p>O Elo usa suas metas para acompanhar seu progresso.</p></div><span class="rv-glyph">${icon('person')}</span></header>
      <form class="rv-form rv-profile-form"><label>Como quer ser chamado?<input name="name" value="${escape(p.name)}" autocomplete="given-name" maxlength="60" required></label>
      ${person ? `<div class="rv-person"><label>Data de nascimento<input type="date" name="birthDate" value="${escape(person.birthDate)}" min="${window.EloAccount.oldestBirth()}" max="${data().today()}" autocomplete="bday" required></label>
      <label>Sexo biológico<select name="sex" required><option value="female" ${person.sex==='female'?'selected':''}>Feminino</option><option value="male" ${person.sex==='male'?'selected':''}>Masculino</option></select></label></div><p class="rv-person-note">Esses dois dados definem o seu gêmeo digital.</p>` : ''}
      <fieldset><legend>Metas diárias</legend><div class="rv-goals"><label>Passos<input type="number" data-step="500" name="goalSteps" value="${escape(p.goalSteps)}" required min="1" max="100000" step="1"></label>
      <label>Sono (horas)<input type="number" data-step="0.5" name="goalSleep" value="${escape(p.goalSleep)}" required min="0" max="24" step="any"></label>
      <label>Água (litros)<input type="number" data-step="0.25" name="goalWater" value="${escape(p.goalWater)}" required min="0" max="20" step="any"></label></div></fieldset><p class="rv-error" role="alert"></p><button class="rv-btn rv-primary">Salvar alterações</button></form></section>
      <section class="rv-panel rv-data-panel"><header class="rv-panel-head"><div><h2>${p.demo ? 'Dados de demonstração' : 'Seus dados'}</h2><p>${p.demo ? 'Você está explorando o Elo com um histórico fictício.' : 'Onde ficam e como levar com você.'}</p></div></header>
      <div class="rv-data-body"><p>${window.EloAccount?.online?'Os registros ficam vinculados à sua conta.':'Os registros ficam neste navegador.'} Para guardar uma cópia dos hábitos, exporte o CSV em <a href="#history">Registros</a>.</p>${window.EloAccount?.online?'<div class="rv-data-links"><a class="rv-btn" href="#clinical/compartilhar">Compartilhar histórico</a><a class="rv-btn" href="#clinical">Abrir prontuário</a></div>':''}
      ${p.demo ? `<details class="rv-reset"><summary class="rv-btn">Começar meu histórico ${icon('arrow')}</summary><div><h3>Iniciar um histórico vazio?</h3><p>Isso apaga os registros, as missões concluídas e os lembretes desta demonstração. Seu nome e as metas preenchidas serão usados no novo perfil.</p><button class="rv-btn rv-primary" data-rv="confirm">Confirmar e começar</button><button class="rv-btn" data-rv="cancel">Cancelar</button></div></details>` : ''}</div></section></div>`;
    const form = host.querySelector('form');
    const save = async fresh => {
      if (!form.reportValidity()) return;
      const values = Object.fromEntries(new FormData(form));
      ['goalSteps','goalSleep','goalWater'].forEach(k => { values[k] = Number(values[k]); });
      const {birthDate, sex} = values;
      delete values.birthDate; delete values.sex;
      try { if(person) await window.EloAccount.saveIdentity({birthDate,sex}); if(fresh) await data().startFresh(values); else await data().saveProfile(values); if(!host.isConnected)return; ui().refresh(); ui().toast(fresh ? 'Seu histórico pessoal está pronto.' : 'Perfil atualizado.'); }
      catch(error) { form.querySelector('.rv-error').textContent = error.message; }
    };
    form.onsubmit = e => { e.preventDefault(); save(false); };
    if (p.demo) {
      host.querySelector('[data-rv=confirm]').onclick = () => save(true);
      host.querySelector('[data-rv=cancel]').onclick = () => {
        const details = host.querySelector('.rv-reset');
        details.open = false; details.querySelector('summary').focus();
      };
    }
  }

  window.CareViews = Object.freeze({
    render(route,host) {
      const views = {history:renderHistory,plan:renderPlan,profile:renderProfile};
      if (views[route]) views[route](host,data().getState());
    }
  });
})();
