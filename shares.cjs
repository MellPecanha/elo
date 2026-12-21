'use strict';
const {randomBytes, randomUUID, createHash} = require('node:crypto');

const digest = token => createHash('sha256').update(token).digest('hex');
function fail(status, message) {
  throw Object.assign(new Error(message), {status});
}
function createShares(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS history_shares(
    id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL,
    uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL, snapshot TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS share_expiry ON history_shares(expires);`);
  const query = sql => db.prepare(sql);
  // Zero represents a link without a deadline in the existing NOT NULL column.
  const cleanup = () => query('DELETE FROM history_shares WHERE expires > 0 AND expires <= ?').run(Date.now());
  function recordOptions(uid) {
    const records = query('SELECT id, title, date, revision FROM records WHERE uid=? ORDER BY date DESC, rowid DESC').all(uid);
    const byId = new Map(records.map(r => [r.id, Object.assign(r, {files:[]})]));
    for (const file of query('SELECT f.id, f.rid, f.name FROM files f JOIN records r ON r.id=f.rid WHERE r.uid=? ORDER BY f.rowid').all(uid))
      byId.get(file.rid).files.push({id:file.id, name:file.name});
    return records;
  }
  function options(uid) {
    cleanup();
    const active = query('SELECT id, NULLIF(expires,0) AS expires FROM history_shares WHERE uid=? ORDER BY expires').all(uid);
    return {records:recordOptions(uid), active};
  }
  function create(account, input) {
    const {hours, scope='selection'} = input;
    if (![null,1,24,168,720].includes(hours) || !['selection','all'].includes(scope))
      fail(400,'Confira o conteúdo e a validade do link.');
    const saved = query('SELECT habits FROM accounts WHERE id=?').get(account.id);
    const days = new Map((JSON.parse(saved.habits)?.records || []).map(day => [day.date,day]));
    const all = scope === 'all';
    const records = all ? recordOptions(account.id).map(r => ({id:r.id,revision:r.revision,files:r.files.map(f => f.id)})) : input.records;
    const dates = all ? [...days.keys()].sort().reverse() : input.dates;
    const includeNotes = all || input.includeNotes;
    if (typeof includeNotes !== 'boolean' || !Array.isArray(records) || !Array.isArray(dates) ||
        !(records.length + dates.length) || new Set(dates).size !== dates.length)
      fail(400,'Escolha pelo menos um registro para compartilhar.');
    const lookup = query('SELECT title,date,type,status,notes,revision FROM records WHERE id=? AND uid=?');
    const lookupFile = query('SELECT id,name FROM files WHERE id=? AND rid=?');
    const seen = new Set();
    const clinical = records.map(item => {
      if (!item || typeof item.id !== 'string' || seen.has(item.id) || !Array.isArray(item.files))
        fail(400,'Seleção de prontuário inválida.');
      seen.add(item.id);
      const row = lookup.get(item.id, account.id);
      if (!row || row.revision !== item.revision) fail(409,'Um registro mudou. Reabra a seleção antes de compartilhar.');
      const files = [...new Set(item.files)].map(id => {
        const file = typeof id === 'string' && lookupFile.get(id, item.id);
        if (!file) fail(400,'Escolha um anexo do registro selecionado.');
        return file;
      });
      const {title,date,type,status,notes} = row;
      return {title,date,type,status,...(includeNotes ? {notes} : {}),files};
    });
    const habits = dates.map(day => {
      if (!days.has(day)) fail(409,'Um dia selecionado mudou. Reabra o histórico.');
      const {date,steps,sleep,water,pulse,mood} = days.get(day);
      return {date,steps,sleep,water,pulse,mood};
    });
    const token = randomBytes(32).toString('base64url'), id = randomUUID();
    const expires = hours === null ? null : Date.now() + hours*3600000;
    cleanup();
    query('INSERT INTO history_shares(id,token_hash,uid,expires,snapshot) VALUES(?,?,?,?,?)')
      .run(id,digest(token),account.id,expires ?? 0,JSON.stringify({clinical,habits}));
    return {id,token,expires};
  }
  function read(token) {
    const row = typeof token === 'string' && /^[\w-]{43}$/.test(token) &&
      query('SELECT uid,NULLIF(expires,0) AS expires,snapshot FROM history_shares WHERE token_hash=? AND (expires=0 OR expires>?)').get(digest(token),Date.now());
    if (!row) fail(404,'Este link expirou, foi encerrado ou é inválido.');
    return {uid:row.uid, expires:row.expires, ...JSON.parse(row.snapshot)};
  }
  function file(share, id) {
    if (typeof id !== 'string' || !share.clinical.some(r => r.files.some(f => f.id === id)))
      fail(404,'Anexo indisponível.');
    const row = query('SELECT f.name,f.mime,f.bytes FROM files f JOIN records r ON r.id=f.rid WHERE f.id=? AND r.uid=?').get(id,share.uid);
    if (!row) fail(404,'Anexo indisponível.');
    return row;
  }
  function revoke(uid,id) {
    if (!query('DELETE FROM history_shares WHERE uid=? AND id=?').run(uid,id).changes) fail(404,'Link indisponível.');
  }
  cleanup();
  return {options, create, read, file, revoke};
}
module.exports = {createShares};
