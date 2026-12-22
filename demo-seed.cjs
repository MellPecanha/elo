'use strict';
const {randomUUID} = require('node:crypto');
const {dayOffset, makeDemo, validateHabits} = require('./data.js');
const {makeClinicalExamples, birthDate, sex} = require('./demo-records.cjs');

// Works inside the registration transaction as well as against a running local database.
function seedDemoAccount(db, uid) {
  db.exec('SAVEPOINT seed_demo');
  try {
    db.exec('CREATE TABLE IF NOT EXISTS demo_fixtures (uid TEXT PRIMARY KEY REFERENCES accounts(id), applied_at TEXT NOT NULL)');
    const applied = db.prepare("INSERT OR IGNORE INTO demo_fixtures(uid,applied_at) VALUES (?,datetime('now'))").run(uid);
    const counts = {habits:0, records:0, files:0, pending:0};
    if (applied.changes) {
      const account = db.prepare('SELECT name,habits FROM accounts WHERE id=?').get(uid);
      if (!account) throw new Error('Conta de teste não encontrada.');
      const demo = makeDemo();
      const state = account.habits ? validateHabits(JSON.parse(account.habits)) : {
        ...demo, records:[], profile:{...demo.profile, demo:false, name:account.name}
      };
      db.prepare('UPDATE accounts SET birth_date=COALESCE(birth_date,?),sex=COALESCE(sex,?) WHERE id=?').run(birthDate,sex,uid);
      const existingDays = new Set(state.records.map(record=>record.date));
      const additions = demo.records.filter(record=>!existingDays.has(record.date));
      if (additions.length) {
        state.records.push(...additions);
        db.prepare('UPDATE accounts SET habits=?,revision=revision+1 WHERE id=?')
          .run(JSON.stringify(validateHabits(state)),uid);
        counts.habits = additions.length;
      }
      const addRecord = db.prepare('INSERT INTO records(id,uid,type,title,date,approximate,status,notes) VALUES(?,?,?,?,?,?,?,?)');
      const addFile = db.prepare('INSERT INTO files(id,rid,name,mime,bytes,text) VALUES(?,?,?,?,?,?)');
      for (const item of makeClinicalExamples(dayOffset,account.name)) {
        const id = randomUUID();
        addRecord.run(id,uid,item.type,item.title,item.date,Number(item.approximate),item.status,item.notes);
        counts.records++;
        if (item.status==='pending') counts.pending++;
        for (const attachment of item.attachments) {
          addFile.run(randomUUID(),id,attachment.name,attachment.mime,attachment.bytes,attachment.text);
          counts.files++;
        }
      }
    }
    db.exec('RELEASE seed_demo');
    return counts;
  } catch (error) {
    db.exec('ROLLBACK TO seed_demo; RELEASE seed_demo');
    throw error;
  }
}

module.exports = {seedDemoAccount};
