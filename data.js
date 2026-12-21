(() => {
  "use strict";

  const STORAGE_KEY = "caretwin.state.v1";
  const BACKUP_KEY = STORAGE_KEY + ".backup";
  const defaults = { name: "Alex", goalSteps: 8000, goalSleep: 8, goalWater: 2 };
  const missions = [
    { key: "walk", title: "Faça uma caminhada", detail: "Escolha um trajeto curto que combine com o seu dia.", points: 20 },
    { key: "water", title: "Faça uma pausa para água", detail: "Deixe um copo ou uma garrafa por perto.", points: 10 },
    { key: "pause", title: "Reserve um momento para você", detail: "Faça uma pausa e observe como está se sentindo.", points: 15 }
  ];
  const missionKeys = new Set(missions.map(mission => mission.key));

  function localDate(date) {
    return [String(date.getFullYear()).padStart(4, "0"), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function dayOffset(days) {
    if (!Number.isInteger(days)) throw new Error("Informe um número inteiro de dias.");
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + days);
    return localDate(date);
  }

  const today = () => dayOffset(0);

  function validatedDate(input, allowFuture = false) {
    if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input) ||
        input < "0001-01-01" || localDate(new Date(input + "T12:00:00")) !== input) {
      throw new Error("Informe uma data válida.");
    }
    if (!allowFuture && input > today()) throw new Error("Escolha hoje ou uma data anterior.");
    return input;
  }

  function number(value, label, min, max, integer = false) {
    if (typeof value === "string" && value.trim()) value = Number(value.trim().replace(",", "."));
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new Error("Confira o valor de " + label + ".");
    }
    return value;
  }

  function label(value, title, max) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
      throw new Error("Informe " + title + " com até " + max + " caracteres.");
    }
    return value.trim();
  }

  function recordFields(fields, allowFuture = false) {
    return {
      date: validatedDate(fields.date, allowFuture),
      steps: number(fields.steps, "passos", 0, 100000, true),
      sleep: number(fields.sleep, "sono", 0, 24),
      water: number(fields.water, "água", 0, 20),
      mood: number(fields.mood, "humor", 1, 5, true),
      pulse: fields.pulse == null || fields.pulse === "" ? null : number(fields.pulse, "frequência cardíaca", 1, 999, true)
    };
  }

  function profileFields(fields) {
    return {
      name: label(fields.name, "um nome", 60),
      goalSteps: number(fields.goalSteps, "meta de passos", 1, 100000, true),
      goalSleep: number(fields.goalSleep, "meta de sono", Number.MIN_VALUE, 24),
      goalWater: number(fields.goalWater, "meta de água", Number.MIN_VALUE, 20)
    };
  }

  function reminderFields(fields) {
    if (typeof fields.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time)) {
      throw new Error("Informe um horário válido.");
    }
    return { title: label(fields.title, "um título", 80), time: fields.time };
  }

  function makeDemo() {
    const records = Array.from({ length: 28 }, (_, i) => ({
      date: dayOffset(i - 27),
      steps: [6400, 7650, 5900, 8400, 7100, 9200, 8050][i % 7] + Math.floor(i / 7) * 190,
      water: [1.5, 1.8, 1.7, 2.0, 1.9, 2.2, 1.8][i % 7],
      sleep: [7, 7.2, 6.8, 7.5, 7.8, 8, 7.5][i % 7],
      mood: [3, 4, 3, 4, 4, 5, 4][i % 7],
      pulse: [74, 70, 77, 68, 72, 76, 71][i % 7] + Math.floor(i / 7)
    }));
    return {
      records, profile: { ...defaults, demo: true }, completed: {},
      reminders: [
        { id: "water", title: "Pausa para água", time: "10:00", enabled: true },
        { id: "walk", title: "Caminhada da tarde", time: "17:30", enabled: true }
      ]
    };
  }

  function decode(raw) {
    const state = JSON.parse(raw);
    if (!state || !Array.isArray(state.records) || !Array.isArray(state.reminders) ||
        !state.completed || typeof state.completed !== "object" || Array.isArray(state.completed) ||
        typeof state.profile?.demo !== "boolean") throw new Error("Estado inválido.");
    const profile = { ...profileFields(state.profile), demo: state.profile.demo };
    const records = sortRecords(state.records.map(record => recordFields(record, true)));
    const reminders = state.reminders.map(item => {
      if (typeof item.id !== "string" || !item.id || typeof item.enabled !== "boolean") throw new Error("Lembrete inválido.");
      return { ...reminderFields(item), id: item.id, enabled: item.enabled };
    });
    const completed = {};
    for (const [date, keys] of Object.entries(state.completed)) {
      validatedDate(date, true);
      if (!Array.isArray(keys) || keys.some(key => !missionKeys.has(key))) throw new Error("Missão inválida.");
      completed[date] = [...new Set(keys)];
    }
    if (new Set(records.map(record => record.date)).size !== records.length ||
        new Set(reminders.map(item => item.id)).size !== reminders.length) throw new Error("Dados duplicados.");
    return { records, profile, reminders, completed };
  }

  function sortRecords(records) {
    return records.sort((a, b) => a.date.localeCompare(b.date));
  }

  // Each action reads the current snapshot. A previous snapshot covers interrupted or corrupt storage.
  let accountStore = null;
  function bindAccount(state, save) {
    const raw = JSON.stringify(state);
    decode(raw);
    accountStore = {raw, save, writing:false};
  }
  function clearAccount() { accountStore = null; }
  function readSaved() {
    if (accountStore) return {state:decode(accountStore.raw),raw:accountStore.raw};
    if (window.EloAccount?.online) throw new Error("Entre para acessar seus hábitos.");
    let found = false;
    for (const key of [STORAGE_KEY, BACKUP_KEY]) {
      let raw;
      try {
        raw = window.localStorage.getItem(key);
      } catch {
        throw new Error("O armazenamento local está indisponível. Permita o uso de armazenamento neste navegador.");
      }
      if (raw === null) continue;
      found = true;
      try { return { state: decode(raw), raw }; } catch { /* Try the previous valid snapshot. */ }
    }
    if (found) throw new Error("Os dados locais não puderam ser lidos. Abra a aplicação em outro perfil para começar uma nova sessão.");
    return { state: null, raw: null };
  }

  function persist(state, previous) {
    if (accountStore) {
      const store=accountStore;
      if (store.writing) throw new Error("Aguarde o salvamento em andamento.");
      store.writing=true;
      return store.save(state).then(()=>{
        if (store !== accountStore) throw new Error("A conta foi atualizada. Confira os dados novamente.");
        store.raw=JSON.stringify(state);
        return state;
      }).finally(()=>{store.writing=false;});
    }
    if (window.EloAccount?.online) throw new Error("Entre para salvar seus hábitos.");
    try {
      if (previous) window.localStorage.setItem(BACKUP_KEY, previous);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      throw new Error("Não foi possível salvar neste navegador. Verifique o espaço e a permissão de armazenamento.");
    }
    return state;
  }

  function getState() {
    const { state } = readSaved();
    return state || persist(makeDemo(), null);
  }

  function update(edit) {
    const { state, raw } = readSaved();
    const next = state || makeDemo();
    edit(next);
    return persist(next, raw);
  }

  function addRecord(fields) {
    const record = recordFields(fields);
    return update(state => {
      if (fields.pulse === undefined) {
        record.pulse = state.records.find(item => item.date === record.date)?.pulse ?? null;
      }
      state.records = sortRecords([...state.records.filter(item => item.date !== record.date), record]);
    });
  }

  function saveProfile(fields) {
    const profile = profileFields(fields);
    return update(state => { state.profile = { ...profile, demo: state.profile.demo }; });
  }

  function startFresh(fields) {
    const profile = profileFields(fields);
    const { state } = readSaved();
    if (state && !state.profile.demo) throw new Error("Seu perfil pessoal já está ativo.");
    const fresh = { profile: { ...profile, demo: false }, records: [], completed: {}, reminders: [] };
    return persist(fresh, JSON.stringify(fresh));
  }

  function addReminder(fields) {
    const reminder = reminderFields(fields);
    return update(state => {
      const id = globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2));
      state.reminders.push({ ...reminder, id, enabled: true });
    });
  }

  function editReminder(id, edit) {
    return update(state => {
      const index = state.reminders.findIndex(reminder => reminder.id === id);
      if (index < 0) throw new Error("Este lembrete já foi removido.");
      edit(state.reminders, index);
    });
  }

  const toggleReminder = id => editReminder(id, (items, i) => { items[i].enabled = !items[i].enabled; });
  const deleteReminder = id => editReminder(id, (items, i) => { items.splice(i, 1); });

  function toggleMission(key, date = today()) {
    validatedDate(date);
    if (!missionKeys.has(key)) throw new Error("Missão inválida.");
    return update(state => {
      const keys = state.completed[date] || [];
      state.completed[date] = keys.includes(key) ? keys.filter(item => item !== key) : [...keys, key];
    });
  }

  function getMissions(state = getState()) {
    const keys = state.completed[today()] || [];
    return missions.map(mission => ({ ...mission, done: keys.includes(mission.key) }));
  }

  function getHabitAlerts(state = getState()) {
    const days = new Set([today(), dayOffset(-1), dayOffset(-2)]);
    const recent = state.records.filter(record => days.has(record.date));
    if (recent.length !== 3) return [];
    return [
      {key: "steps", goal: "goalSteps", title: "Movimento"},
      {key: "sleep", goal: "goalSleep", title: "Sono"},
      {key: "water", goal: "goalWater", title: "Hidratação"}
    ].filter(item => recent.every(record => record[item.key] < state.profile[item.goal]))
      .map(item => ({key: item.key, title: item.title, detail: "Os registros dos últimos três dias ficaram abaixo da sua meta atual."}));
  }

  function getRecommendations(state = getState()) {
    const entry = state.records.find(record => record.date === today());
    if (!entry) return [{ key: "record", title: "Como está o seu dia?", detail: "Registre seus hábitos de hoje para acompanhar suas metas." }];
    const result = [];
    if (entry.water < state.profile.goalWater) result.push({ key: "water", title: "Deixe a água por perto", detail: "Uma garrafa à vista pode ajudar você a lembrar da sua meta de hoje." });
    if (entry.steps < state.profile.goalSteps) result.push({ key: "steps", title: "Inclua movimento na rotina", detail: "Se fizer sentido para você, aproveite um intervalo para caminhar." });
    if (entry.sleep < state.profile.goalSleep) result.push({ key: "sleep", title: "Organize o fim do dia", detail: "Escolha um horário para desacelerar antes de dormir." });
    if (entry.mood <= 2) result.push({ key: "mood", title: "Abra espaço para uma pausa", detail: "Reserve um momento para uma atividade de que você gosta." });
    if (!result.length) result.push({ key: "record", title: "Você alcançou suas metas de hoje", detail: "Explore seu histórico e veja quais hábitos gostaria de repetir." });
    return result;
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { dayOffset, makeDemo, validateHabits: value => decode(JSON.stringify(value)) };
    return;
  }
  window.CareData = Object.freeze({ bindAccount, clearAccount, getState, addRecord, saveProfile, startFresh, addReminder, toggleReminder,
    deleteReminder, toggleMission, getHabitAlerts, getRecommendations, getMissions, today, dayOffset });
})();
