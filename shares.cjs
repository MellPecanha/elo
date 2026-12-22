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
    CREATE INDEX IF NOT EXISTS share_expiry ON history_shares(expires);
    CREATE TABLE IF NOT EXISTS share_accesses(
    token_hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    share_id TEXT NOT NULL, label TEXT NOT NULL, name TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS access_account ON share_accesses(uid,created);`);
  const query = sql => db.prepare(sql);
  // Zero represents a link without a deadline in the existing NOT NULL column.
  const cleanup = () => query('DELETE FROM history_shares WHERE expires > 0 AND expires <= ?').run(Date.now());
  function recordOptions(uid) {
    const records = query('SELECT id, title, date, approximate, type, revision FROM records WHERE uid=? ORDER BY date DESC, rowid DESC').all(uid);
    const byId = new Map(records.map(r => [r.id, Object.assign(r, {approximate:!!r.approximate, files:[]})]));
    for (const file of query('SELECT f.id, f.rid, f.name FROM files f JOIN records r ON r.id=f.rid WHERE r.uid=? ORDER BY f.rowid').all(uid))
      byId.get(file.rid).files.push({id:file.id, name:file.name});
    return records;
  }
  function options(uid) {
    cleanup();
    const visits = new Map(query('SELECT share_id, COUNT(*) AS total FROM share_accesses WHERE uid=? GROUP BY share_id').all(uid).map(v => [v.share_id,v.total]));
    const accesses = query('SELECT name, reason, label, created FROM share_accesses WHERE uid=? ORDER BY created DESC, rowid DESC LIMIT 50').all(uid);
    const active = query('SELECT id, NULLIF(expires,0) AS expires, snapshot FROM history_shares WHERE uid=?').all(uid).map(({id,expires,snapshot}) => {
      const {clinical, habits, label='', created=null, opens=null} = JSON.parse(snapshot);
      return {id, expires, label, created, records:clinical.length, files:clinical.reduce((sum,r) => sum+r.files.length,0),
        notes:clinical.some(r => Object.hasOwn(r,'notes')), days:habits.length, visits:visits.get(id) ?? 0, opens};
    }).sort((a,b) => (b.created ?? 0) - (a.created ?? 0));
    return {records:recordOptions(uid), active, accesses};
  }
  function create(account, input) {
    const {hours, scope='selection', label='', opens=null} = input;
    if (![null,1,24,168,720].includes(hours) || !['selection','all'].includes(scope))
      fail(400,'Confira o conteúdo e a validade do link.');
    if (typeof label !== 'string' || label.length > 60) fail(400,'Use até 60 caracteres para identificar o link.');
    if (opens !== null && !(Number.isInteger(opens) && opens >= 1 && opens <= 100)) fail(400,'Confira quantas vezes o link pode ser aberto.');
    const saved = query('SELECT habits, birth_date FROM accounts WHERE id=?').get(account.id);
    const days = new Map((JSON.parse(saved.habits)?.records || []).map(day => [day.date,day]));
    const all = scope === 'all';
    const records = all ? recordOptions(account.id).map(r => ({id:r.id,revision:r.revision,files:r.files.map(f => f.id)})) : input.records;
    const dates = all ? [...days.keys()].sort().reverse() : input.dates;
    const includeNotes = all || input.includeNotes;
    if (typeof includeNotes !== 'boolean' || !Array.isArray(records) || !Array.isArray(dates) ||
        !(records.length + dates.length) || new Set(dates).size !== dates.length)
      fail(400,'Escolha pelo menos um registro para compartilhar.');
    const lookup = query('SELECT title,date,approximate,type,status,notes,revision FROM records WHERE id=? AND uid=?');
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
      const {title,date,approximate,type,status,notes} = row;
      return {title,date,...(approximate ? {approximate:true} : {}),type,status,...(includeNotes ? {notes} : {}),files};
    });
    const habits = dates.map(day => {
      if (!days.has(day)) fail(409,'Um dia selecionado mudou. Reabra o histórico.');
      const {date,steps,sleep,water,pulse,mood} = days.get(day);
      return {date,steps,sleep,water,pulse,mood};
    });
    // A prévia deixa o paciente conferir o link sem gastar uma abertura.
    const preview = randomBytes(32).toString('base64url');
    const token = randomBytes(32).toString('base64url'), id = randomUUID();
    const created = Date.now(), expires = hours === null ? null : created + hours*3600000;
    cleanup();
    query('INSERT INTO history_shares(id,token_hash,uid,expires,snapshot) VALUES(?,?,?,?,?)')
      .run(id,digest(token),account.id,expires ?? 0,JSON.stringify({clinical,habits,name:account.name,birthDate:saved.birth_date,label:label.trim(),created,opens,preview:digest(preview)}));
    return {id,token,preview,expires};
  }
  function read(token) {
    const row = typeof token === 'string' && /^[\w-]{43}$/.test(token) &&
      query('SELECT id,uid,NULLIF(expires,0) AS expires,snapshot FROM history_shares WHERE token_hash=? AND (expires=0 OR expires>?)').get(digest(token),Date.now());
    if (!row) fail(404,'Este link expirou, foi encerrado ou é inválido.');
    // A identificação do link é só do paciente e não segue para quem consulta.
    const {clinical, habits, name=null, birthDate=null, created=null, label='', opens=null, preview=null} = JSON.parse(row.snapshot);
    return {id:row.id, label, opens, preview, uid:row.uid, expires:row.expires, name, birthDate, created, clinical, habits};
  }
  // Um link válido não basta: quem abre informa nome e motivo, que o paciente consulta depois.
  function checkOpens(share) {
    if (share.opens !== null && query('SELECT COUNT(*) AS total FROM share_accesses WHERE uid=? AND share_id=?').get(share.uid,share.id).total >= share.opens)
      fail(410,'Este link já foi aberto o número de vezes permitido.');
  }
  function justify(share, visitor) {
    checkOpens(share);
    const text = (value,min,max) => {
      const clean = typeof value === 'string' ? value.trim() : '';
      if (clean.length < min || clean.length > max) fail(400,'Informe seu nome e o motivo do acesso.');
      return clean;
    };
    const name = text(visitor?.name,3,80), reason = text(visitor?.reason,5,200);
    const access = randomBytes(32).toString('base64url');
    query('INSERT INTO share_accesses(token_hash,uid,share_id,label,name,reason,created) VALUES(?,?,?,?,?,?,?)')
      .run(digest(access),share.uid,share.id,share.label,name,reason,Date.now());
    return access;
  }
  function requireAccess(share, access) {
    const since = Date.now()-12*3600000, hash = typeof access === 'string' ? digest(access) : '';
    if (hash && hash === share.preview && share.created > since) return;
    if (!hash || !query('SELECT 1 FROM share_accesses WHERE token_hash=? AND share_id=? AND created>?').get(hash,share.id,since)) {
      checkOpens(share);
      fail(403,'Informe seu nome e o motivo para abrir este histórico.');
    }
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
  return {options, create, read, justify, requireAccess, file, revoke};
}
module.exports = {createShares};
