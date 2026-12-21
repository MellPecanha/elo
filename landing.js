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

  const conversation = {
    horario: {
      question: 'E que horas eu tenho que estar lá?',
      answer: 'O horário no comprovante é 14h30.',
      source: 'Agendamento de retorno',
      excerpt: '“Horário do retorno: 14h30.”',
      next: ['protocolo', 'pendencia']
    },
    protocolo: {
      question: 'Qual é o protocolo dessa consulta?',
      answer: 'O protocolo do seu retorno é JAR-619.',
      source: 'Agendamento de retorno',
      excerpt: '“Protocolo do retorno: JAR-619.”',
      next: ['pendencia', 'hemograma']
    },
    pendencia: {
      question: 'Ainda falta algum laudo?',
      answer: 'Falta o da ultrassonografia. O exame aparece como agendado e o laudo ainda não foi anexado.',
      source: 'Ultrassonografia agendada',
      excerpt: '“Exame agendado na Unidade Horizonte. O laudo ainda não foi anexado.”',
      next: ['unidade', 'hemograma']
    },
    unidade: {
      question: 'Onde vai ser esse exame?',
      answer: 'A ultrassonografia está marcada na Unidade Horizonte.',
      source: 'Ultrassonografia agendada',
      excerpt: '“Exame agendado na Unidade Horizonte.”',
      next: ['hemograma']
    },
    hemograma: {
      question: 'E o meu hemograma, já saiu?',
      answer: 'Já saiu, sim. O laudo registra hemoglobina de 13,8 g/dL e hematócrito de 41%.',
      source: 'Hemograma de acompanhamento',
      excerpt: '“Hemoglobina: 13,8 g/dL”\n“Hematócrito: 41 %”',
      next: ['coleta']
    },
    coleta: {
      question: 'Qual foi o protocolo dessa coleta?',
      answer: 'Encontrei no comprovante da coleta do hemograma. O protocolo é ELO-4827.',
      source: 'Comprovante de coleta',
      excerpt: '“Protocolo da coleta: ELO-4827.”',
      next: []
    }
  };

  const controls = document.querySelector('.questions');
  const history = document.querySelector('#example-response');
  const initialExchange = history.querySelector('.exchange');
  const firstOptions = ['horario', 'pendencia'];

  function showOptions(options) {
    controls.replaceChildren();
    for (const id of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = conversation[id].question;
      button.addEventListener('click', () => addExchange(conversation[id]));
      controls.append(button);
    }
    if (history.childElementCount > 1) {
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'restart';
      reset.textContent = 'Recomeçar conversa';
      reset.addEventListener('click', () => {
        history.replaceChildren(initialExchange);
        initialExchange.querySelector('details').open = false;
        history.scrollTop = 0;
        showOptions(firstOptions);
        controls.firstElementChild.focus();
      });
      controls.append(reset);
    }
  }

  function addExchange(turn) {
    const exchange = initialExchange.cloneNode(true);
    const answer = exchange.querySelector('.response');
    exchange.querySelector('.question .message').textContent = turn.question;
    answer.querySelector('.message').textContent = turn.answer;
    exchange.querySelector('details').open = false;
    exchange.querySelector('summary span:last-child').textContent = 'Fonte · ' + turn.source;
    exchange.querySelector('details p').textContent = turn.excerpt;
    history.append(exchange);
    showOptions(turn.next);
    history.scrollTop = history.scrollHeight;
    answer.focus({preventScroll: true});
  }

  showOptions(firstOptions);
  controls.hidden = false;

  // O conteúdo só espera pela rolagem quando há suporte e a pessoa aceita movimento.
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  function countReading(figure) {
    const [from, to] = [...figure.querySelectorAll('.readings strong')].map(node => node.firstChild);
    const parse = node => Number(node.data.trim().replace(',', '.'));
    const start = parse(from), end = parse(to), final = to.data;
    let began;
    function step(now) {
      began ??= now;
      const progress = Math.max(0, Math.min(1, (now - began - 500) / 1100));
      if (progress === 1) { to.data = final; return; }
      to.data = (start + (end - start) * progress).toFixed(1).replace('.', ',') + ' ';
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  const observer = new IntersectionObserver(entries => {
    for (const {isIntersecting, target} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      target.classList.remove('waiting');
      target.classList.add('seen');
      if (target.matches('.compare figure')) countReading(target);
    }
  }, {rootMargin: '0px 0px -10% 0px'});
  for (const target of document.querySelectorAll('.split > *, .compare > *, .closing .wrap')) {
    if (target.getBoundingClientRect().top < innerHeight) continue;
    target.classList.add('waiting');
    observer.observe(target);
  }
})();
