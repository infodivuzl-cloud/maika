// Storage for the admin: one Supabase table (see supabase/schema.sql), used through its REST API.
// Set SUPABASE_URL and SUPABASE_SERVICE_KEY in Vercel to switch it on. Without them, store() returns null
// and the site keeps working the old way (orders only in WhatsApp and Razorpay).
// For local testing only: MAIKA_STORE_FILE=/path/file.json keeps everything in one JSON file.
const fs = require('fs');

const TABLE = 'maika_store';

function supabase(url, key) {
  const base = url.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '') + '/rest/v1/' + TABLE; // accepts the URL with or without /rest/v1
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (/^eyJ/.test(key)) headers.Authorization = 'Bearer ' + key; // legacy JWT keys; new sb_secret_ keys go in apikey only
  async function call(method, query, body, extra) {
    const r = await fetch(base + (query ? '?' + query : ''), { method, headers: Object.assign({}, headers, extra || {}), body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    if (!r.ok) { const err = new Error('Database error ' + r.status + ': ' + text.slice(0, 200)); err.status = 502; throw err; }
    return text ? JSON.parse(text) : null;
  }
  const enc = encodeURIComponent;
  const row = r => r && Object.assign({}, r.data, { id: r.id, _created: r.created_at, _updated: r.updated_at });
  return {
    kind: 'supabase',
    async get(col, id) {
      const rows = await call('GET', `collection=eq.${enc(col)}&id=eq.${enc(id)}&select=id,data,created_at,updated_at`);
      return row(rows && rows[0]) || null;
    },
    // where: [[field, op, value]] with op eq | gte | lte, on top-level fields of data
    async list(col, opts) {
      opts = opts || {};
      let q = `collection=eq.${enc(col)}&select=id,data,created_at,updated_at&order=created_at.desc`;
      (opts.where || []).forEach(([f, op, v]) => { q += `&data->>${enc(f)}=${op}.${enc(v)}`; });
      const out = [], page = 1000, max = opts.limit || 20000;
      for (let from = 0; from < max; from += page) {
        const rows = await call('GET', q + `&limit=${Math.min(page, max - from)}&offset=${from}`);
        out.push(...rows.map(row));
        if (rows.length < page) break;
      }
      return out;
    },
    async put(col, id, data) {
      const clean = Object.assign({}, data); delete clean.id; delete clean._created; delete clean._updated;
      const rows = await call('POST', 'on_conflict=collection,id', [{ collection: col, id, data: clean, updated_at: new Date().toISOString() }],
        { Prefer: 'resolution=merge-duplicates,return=representation' });
      return row(rows && rows[0]);
    },
    // insert only if new; returns false if the id is taken
    async add(col, id, data) {
      try {
        const clean = Object.assign({}, data); delete clean.id;
        await call('POST', '', [{ collection: col, id, data: clean }], { Prefer: 'return=minimal' });
        return true;
      } catch (e) { if (/ 409:/.test(e.message)) return false; throw e; }
    },
    async del(col, id) { await call('DELETE', `collection=eq.${enc(col)}&id=eq.${enc(id)}`); return true; },
  };
}

function fileStore(file) {
  const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return {}; } };
  const save = db => fs.writeFileSync(file, JSON.stringify(db, null, 1));
  const now = () => new Date().toISOString();
  const row = (id, r) => Object.assign({}, r.data, { id, _created: r.created_at, _updated: r.updated_at });
  const ops = { eq: (a, b) => String(a) === String(b), gte: (a, b) => String(a) >= String(b), lte: (a, b) => String(a) <= String(b) };
  return {
    kind: 'file',
    async get(col, id) { const r = (load()[col] || {})[id]; return r ? row(id, r) : null; },
    async list(col, opts) {
      opts = opts || {};
      const c = load()[col] || {};
      return Object.keys(c).map(id => row(id, c[id]))
        .filter(r => (opts.where || []).every(([f, op, v]) => r[f] != null && ops[op](r[f], v)))
        .sort((a, b) => (a._created < b._created ? 1 : -1)).slice(0, opts.limit || 20000);
    },
    async put(col, id, data) {
      const db = load(); db[col] = db[col] || {};
      const clean = Object.assign({}, data); delete clean.id; delete clean._created; delete clean._updated;
      const old = db[col][id];
      db[col][id] = { data: clean, created_at: old ? old.created_at : now(), updated_at: now() };
      save(db); return row(id, db[col][id]);
    },
    async add(col, id, data) {
      const db = load(); db[col] = db[col] || {};
      if (db[col][id]) return false;
      const clean = Object.assign({}, data); delete clean.id;
      db[col][id] = { data: clean, created_at: now(), updated_at: now() }; save(db); return true;
    },
    async del(col, id) { const db = load(); if (db[col]) delete db[col][id]; save(db); return true; },
  };
}

let cached;
function store() {
  if (cached !== undefined) return cached;
  const url = process.env.SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (url && key) cached = supabase(url, key);
  else if (process.env.MAIKA_STORE_FILE) cached = fileStore(process.env.MAIKA_STORE_FILE);
  else cached = null;
  return cached;
}

module.exports = { store };
