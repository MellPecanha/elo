(() => {
  'use strict';
  const metrics = [
    {key:'sleep', label:'Sono', goal:'goalSleep'},
    {key:'water', label:'Hidratação', goal:'goalWater'},
    {key:'steps', label:'Movimento', goal:'goalSteps'}
  ];
  const preference = 'elo.preview.gemeo.modelo';
  let model = 'mulher';
  try { model = localStorage.getItem(preference) || model; } catch {}

  function mount(host, {state, selectedDate, selected, onSelect}) {
    const images = document.querySelector('#avatar-modelos').content.querySelectorAll('img');
    const frame = document.createElement('div');
    frame.className = 'care-avatar';
    const portrait = document.createElement('img');
    portrait.className = 'av-portrait';
    const picker = document.createElement('select');
    picker.className = 'av-model';
    picker.setAttribute('aria-label','Modelo do gêmeo digital');
    for (const image of images) picker.add(new Option(image.alt,image.dataset.model));
    picker.value = model;
    if (!picker.value) picker.selectedIndex = 0;

    function scan() {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        frame.classList.remove('av-scanning');
        void frame.offsetWidth;
        frame.classList.add('av-scanning');
      }
    }
    function displayModel() {
      const source = images[picker.selectedIndex];
      portrait.src = source.getAttribute('src');
      portrait.alt = 'Gêmeo digital de frente · '+source.alt;
    }
    displayModel();
    picker.onchange = () => {
      model = picker.value;
      try { localStorage.setItem(preference,model); } catch {}
      displayModel();
      scan();
    };
    frame.append(portrait,picker);
    const record = state.records.find(day => day.date === selectedDate);
    let progress = 0;
    for (const {key,label,goal} of metrics) {
      const ratio = record ? record[key] / state.profile[goal] : null;
      if (ratio !== null) progress += Math.min(1,ratio);
      const amount = document.createElement('small');
      amount.textContent = ratio === null ? 'Sem registro' : Math.round(ratio*100)+'%';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'av-pin av-'+key;
      button.setAttribute('aria-pressed',String(key === selected));
      button.setAttribute('aria-label','Explorar '+label.toLocaleLowerCase('pt-BR')+', '+amount.textContent+(record?' da meta':''));
      button.append(label,amount);
      button.onclick = () => onSelect(key);
      frame.append(button);
    }
    portrait.style.filter = 'brightness('+(0.86+0.14*progress/metrics.length)+')';
    host.replaceChildren(frame);
    if (!('IntersectionObserver' in window)) {
      scan();
      return () => frame.remove();
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        scan();
        observer.disconnect();
      }
    },{threshold:0.2});
    observer.observe(frame);
    return () => {observer.disconnect();frame.remove();};
  }
  window.CareAvatar = {mount};
})();
