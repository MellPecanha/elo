const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = readFileSync(path.join(__dirname, "../data.js"), "utf8");
const profile = { name: "Alice", goalSteps: 6000, goalSleep: 7.5, goalWater: 2.5 };

function browser(store = new Map()) {
  const localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value)
  };
  const window = { localStorage };
  vm.runInNewContext(script, { window });
  return { api: window.CareData, store, localStorage };
}

test("a demonstração cobre quatro semanas e sobrevive à reabertura", () => {
  const { api, store } = browser();
  const state = api.getState();
  assert.equal(state.records.length, 28);
  assert.equal(state.records[0].date, api.dayOffset(-27));
  assert.equal(state.records.at(-1).date, api.today());
  assert.equal(state.profile.demo, true);
  api.saveProfile(profile);
  assert.equal(browser(store).api.getState().profile.name, "Alice");
  state.profile.name = "Outra pessoa";
  assert.equal(api.getState().profile.name, "Alice");
});

test("histórico pessoal aceita dias anteriores e substitui o registro da mesma data", () => {
  const { api } = browser();
  const state = api.startFresh(profile);
  assert.equal(state.records.length + state.reminders.length + Object.keys(state.completed).length, 0);
  assert.equal(state.profile.demo, false);
  assert.equal(api.getRecommendations()[0].key, "record");
  const record = { date: api.today(), steps: 6000, sleep: "7,5", water: 2.5, mood: 4 };
  api.addRecord(record);
  api.addRecord({ ...record, date: api.dayOffset(-4), steps: 0 });
  api.addRecord({ ...record, steps: 5000 });
  assert.equal(api.getState().records.length, 2);
  assert.equal(api.getState().records[0].steps, 0);
  assert.equal(api.getState().records[1].sleep, 7.5);
  assert.deepEqual(Array.from(api.getRecommendations(), r => r.key), ["steps"]);
  assert.throws(() => api.startFresh(profile));
});

test("validação não altera dados em caso de erro", () => {
  const { api } = browser();
  const previous = api.getState();
  const record = { date: api.today(), steps: 500, sleep: 8, water: 1.5, mood: 3 };
  for (const invalid of [{ date: "2020-02-30" }, { date: api.dayOffset(1) }, { steps: 1.2 }, { steps: -1 },
    { sleep: 24.1 }, { mood: 0 }, { water: "" }, { water: true }, { water: Infinity }]) {
    assert.throws(() => api.addRecord({ ...record, ...invalid }));
  }
  assert.throws(() => api.saveProfile({ ...profile, name: " " }));
  assert.throws(() => api.addReminder({ title: "Pausa", time: "24:00" }));
  assert.throws(() => api.toggleMission("qualquer"));
  assert.deepEqual(api.getState(), previous);
});

test("lembretes e missões mantêm estado entre abas e reversões", () => {
  const { api, store } = browser();
  api.startFresh(profile);
  const other = browser(store).api;
  const id = api.addReminder({ title: "  Caminhar  ", time: "13:30" }).reminders[0].id;
  assert.equal(other.toggleReminder(id).reminders[0].enabled, false);
  assert.equal(api.getState().reminders[0].title, "Caminhar");
  api.toggleMission("walk", api.dayOffset(-1));
  assert.equal(other.getMissions().find(m => m.key === "walk").done, false);
  other.toggleMission("walk");
  assert.equal(api.getMissions().find(m => m.key === "walk").done, true);
  api.toggleMission("walk");
  assert.equal(api.getMissions().find(m => m.key === "walk").done, false);
  assert.equal(other.deleteReminder(id).reminders.length, 0);
  assert.throws(() => api.toggleReminder(id));
});

test("recuperação de snapshot e falha explícita quando a persistência falha", () => {
  const { api, store, localStorage } = browser();
  api.getState();
  api.saveProfile(profile);
  api.addReminder({ title: "Pausa", time: "11:00" });
  store.set("caretwin.state.v1", "inválido");
  assert.equal(api.getState().profile.name, profile.name);
  localStorage.setItem = () => { throw new Error("quota"); };
  assert.throws(() => api.saveProfile({ ...profile, name: "Novo nome" }), /salvar/);
  assert.equal(api.getState().profile.name, profile.name);
});

test("pulso opcional aceita medidas inteiras, preserva edições parciais e pode ser limpo", () => {
  const { api } = browser();
  assert.ok(api.getState().records.every(record => Number.isInteger(record.pulse)));
  api.startFresh(profile);
  const entry = { date: api.today(), steps: 3200, sleep: 7, water: 1, mood: 3 };
  assert.equal(api.addRecord(entry).records[0].pulse, null);
  assert.equal(api.addRecord({ ...entry, pulse: "80" }).records[0].pulse, 80);
  assert.equal(api.addRecord({ ...entry, steps: 3500 }).records[0].pulse, 80);
  for (const pulse of [0, -1, 1000, 60.5, "abc", false]) {
    assert.throws(() => api.addRecord({ ...entry, pulse }), /frequência cardíaca/);
  }
  assert.equal(api.getState().records[0].pulse, 80);
  assert.equal(api.addRecord({ ...entry, pulse: "" }).records[0].pulse, null);
  api.addRecord({ ...entry, pulse: 75 });
  assert.equal(api.addRecord({ ...entry, pulse: null }).records[0].pulse, null);
});

test("snapshots de versões anteriores preservam registros sem pulso", () => {
  const { api, store } = browser();
  const state = api.getState();
  state.records.forEach(record => { delete record.pulse; });
  store.set("caretwin.state.v1", JSON.stringify(state));
  assert.ok(api.getState().records.every(record => record.pulse === null));
  assert.equal(api.addRecord({ ...state.records[0], pulse: 1 }).records[0].pulse, 1);
  assert.equal(api.addRecord({ ...state.records[1], pulse: 999 }).records[1].pulse, 999);
});

test("alerta de hábitos exige três dias consecutivos abaixo da meta escolhida", () => {
  const {api} = browser();
  api.startFresh(profile);
  const habits = {steps:5000, sleep:8, water:3, mood:2};
  for (const d of [-3,-1,0]) api.addRecord({...habits, date:api.dayOffset(d)});
  assert.equal(api.getHabitAlerts().length, 0);
  api.addRecord({...habits,date:api.dayOffset(-2)});
  assert.deepEqual(Array.from(api.getHabitAlerts(), a=>a.key), ["steps"]);
  api.addRecord({...habits,steps:6000,date:api.today()});
  assert.equal(api.getHabitAlerts().length, 0);
});

test('hábitos da conta ficam em memória até confirmação do servidor e preservam a edição local anterior', async ()=>{
  const {api,store}=browser();
  const demo=api.getState();
  const original=new Map(store), checked=[];
  const account={profile:{...profile,demo:false},records:[],reminders:[],completed:{}};
  api.bindAccount(account,async next=>checked.push(next));
  await api.addRecord({date:api.today(),sleep:7,steps:1500,water:1.5,mood:3});
  assert.equal(checked[0].records.length,1);
  assert.equal(api.getState().profile.name,profile.name);
  assert.deepEqual(store,original);
  api.bindAccount(account,async()=>{throw new Error('Falha na gravação');});
  await assert.rejects(api.saveProfile({...profile,name:'Outro'}),/Falha/);
  assert.equal(api.getState().profile.name,profile.name);
  api.clearAccount();
  assert.equal(api.getState().profile.name,demo.profile.name);
});
