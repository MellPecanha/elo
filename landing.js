(() => {
  const appBase = location.protocol === 'file:' ? 'http://127.0.0.1:4173' : '';
  if (appBase) {
    for (const link of document.querySelectorAll('a[href^="/app"]')) {
      link.href = appBase + link.getAttribute('href');
    }
  }
  const legacyRoutes = new Set(['chat', 'clinical', 'overview', 'history', 'plan', 'profile']);
  if (legacyRoutes.has(location.hash.slice(1).split('/')[0])) {
    location.replace(appBase + '/app' + location.hash);
    return;
  }

  const examples = {
    exame: {
      question: 'O que consta no meu hemograma?',
      answer: 'O laudo registra hemoglobina de 13,8 g/dL e hematócrito de 41%.',
      source: 'Hemograma de acompanhamento',
      excerpt: '“Hemoglobina: 13,8 g/dL”\n“Hematócrito: 41 %”'
    },
    pendencia: {
      question: 'Qual exame ainda está pendente?',
      answer: 'A ultrassonografia está agendada na Unidade Horizonte. O laudo ainda precisa ser anexado ao prontuário.',
      source: 'Ultrassonografia agendada',
      excerpt: '“Exame agendado na Unidade Horizonte. O laudo ainda não foi anexado.”'
    },
    consulta: {
      question: 'Onde será minha consulta de retorno?',
      answer: 'O comprovante indica a Clínica Jardim, consultório 2. O horário registrado é 14h30.',
      source: 'Agendamento de retorno',
      excerpt: '“Horário do retorno: 14h30.”\n“Local: Clínica Jardim, consultório 2.”'
    }
  };
  const controls = document.querySelector('.questions');
  const result = document.querySelector('#example-response');
  controls.hidden = false;
  controls.addEventListener('click', event => {
    const selected = event.target.closest('button[data-example]');
    if (!selected || selected.getAttribute('aria-pressed') === 'true') return;
    for (const button of controls.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button === selected));
    }
    const example = examples[selected.dataset.example];
    result.querySelector('.question').textContent = example.question;
    result.querySelector('.response').textContent = example.answer;
    result.querySelector('details').open = false;
    result.querySelector('summary span:last-child').textContent = 'Fonte · ' + example.source;
    result.querySelector('details p').textContent = example.excerpt;
  });
})();
