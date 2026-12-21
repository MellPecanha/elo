(() => {
  const host = document.getElementById('twin-view');
  if (!document.createElement('canvas').getContext('2d')) return;
  const reading = document.querySelector('.twin-reading');
  const record = {date:'2026-12-01', sleep:7, water:1.5, steps:6000};
  const state = {records:[record], profile:{goalSleep:8, goalWater:2, goalSteps:8000}};
  const labels = {
    sleep:['Sono', '7 h de uma meta de 8 h'],
    water:['Hidratação', '1,5 L de uma meta de 2 L'],
    steps:['Movimento', '6.000 passos de uma meta de 8.000']
  };
  let dispose;
  function show(selected) {
    const restoreFocus = host.contains(document.activeElement);
    dispose?.();
    dispose = window.CareAvatar.mount(host, {state, selectedDate:record.date, selected, onSelect:show});
    const [name, value] = labels[selected];
    const title = document.createElement('strong');
    title.textContent = name;
    reading.replaceChildren(title, ' · ' + value);
    if (restoreFocus) host.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  }
  show('sleep');
})();
